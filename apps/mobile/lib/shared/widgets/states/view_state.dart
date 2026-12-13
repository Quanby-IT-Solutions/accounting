import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';

/// The shared screen states (P11, FND-4). Every screen uses these instead of
/// its own spinners or error text, so loading, denied, failed, offline and
/// unconfirmed always look and read the same.
enum ViewState {
  /// First load, nothing to show yet.
  loading,

  /// Showing earlier data while a reload runs.
  refreshing,

  /// Loaded; there is nothing to list.
  empty,

  /// The server refused (403), or the page grant is missing.
  denied,

  /// The server failed (5xx) or answered something unusable.
  failed,

  /// No answer: timeout or no connection. Never a sign-out (P01).
  offline,

  /// A write whose answer was lost: its result must be checked before any
  /// retry (P08).
  unconfirmed,
}

/// The state for a failed load, by status and type only (never message text).
ViewState viewStateForError(Object? error) {
  if (error is SessionCheckFailed) return ViewState.offline;
  if (error is DioException) {
    final stale = error.error;
    if (stale is StaleContextResponse && stale.unconfirmed) {
      return ViewState.unconfirmed;
    }
    switch (error.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.connectionError:
        return ViewState.offline;
      case DioExceptionType.badResponse:
        final status = error.response?.statusCode ?? 0;
        if (status == 403) return ViewState.denied;
        return ViewState.failed;
      case DioExceptionType.badCertificate:
      case DioExceptionType.cancel:
      case DioExceptionType.unknown:
        return ViewState.failed;
    }
  }
  return ViewState.failed;
}

/// A full-screen state message. [onRetry] adds a Retry button where it helps.
class StateView extends StatelessWidget {
  const StateView(
    this.state, {
    super.key,
    this.title,
    this.message,
    this.onRetry,
  });

  final ViewState state;

  /// Overrides the default title for [state].
  final String? title;

  /// Overrides the default explanation for [state].
  final String? message;
  final VoidCallback? onRetry;

  static ({IconData icon, String title, String message}) defaults(
    ViewState state,
  ) => switch (state) {
    ViewState.loading => (
      icon: Icons.hourglass_empty,
      title: 'Loading',
      message: 'Getting the latest information.',
    ),
    ViewState.refreshing => (
      icon: Icons.sync,
      title: 'Refreshing',
      message: 'Showing what was loaded earlier while it updates.',
    ),
    ViewState.empty => (
      icon: Icons.inbox_outlined,
      title: 'Nothing here yet',
      message: 'There is nothing to show for this workspace.',
    ),
    ViewState.denied => (
      icon: Icons.lock_outline,
      title: 'You don’t have access',
      message:
          'Your account does not have access to this page in this workspace. '
          'Ask your administrator if you need it.',
    ),
    ViewState.failed => (
      icon: Icons.error_outline,
      title: 'Something went wrong',
      message: 'The server could not load this. Try again shortly.',
    ),
    ViewState.offline => (
      icon: Icons.cloud_off_outlined,
      title: 'You’re offline',
      message: 'Check your connection and try again. Nothing was lost.',
    ),
    ViewState.unconfirmed => (
      icon: Icons.help_outline,
      title: 'Not confirmed yet',
      message:
          'The last change may or may not have been saved. Refresh to check '
          'before trying again.',
    ),
  };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final copy = defaults(state);
    final loading = state == ViewState.loading;
    return Center(
      child: SingleChildScrollView(
        padding: AppLayout.scrollPadding(context, const EdgeInsets.all(24)),
        child: Semantics(
          liveRegion: true,
          container: true,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (loading)
                const SizedBox.square(
                  dimension: 32,
                  child: CircularProgressIndicator(semanticsLabel: 'Loading'),
                )
              else
                _StateIcon(copy.icon),
              const SizedBox(height: 16),
              Text(
                title ?? copy.title,
                style: AppTypography.subScreenTitle(theme),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 8),
              Text(
                message ?? copy.message,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
                textAlign: TextAlign.center,
              ),
              if (onRetry != null && !loading) ...[
                const SizedBox(height: 16),
                FilledButton(onPressed: onRetry, child: const Text('Retry')),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// The state's icon on a soft tile (UIUX-P4, P4 and P6): it settles into
/// place once, so a new state is noticed; with reduced motion it is simply
/// there. The words beside it never move.
class _StateIcon extends StatelessWidget {
  const _StateIcon(this.icon);

  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final tile = DecoratedBox(
      decoration: BoxDecoration(
        color: colors.surfaceContainer,
        shape: BoxShape.circle,
      ),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s20),
        child: Icon(icon, size: 32, color: colors.onSurfaceVariant),
      ),
    );
    if (AppMotion.reduced(context)) return tile;
    // A built-in tween: it needs no timer, so a screen shown for one frame
    // (as many tests do) leaves nothing pending.
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: AppMotion.durationStandard,
      curve: AppMotion.decelerate,
      child: tile,
      builder: (context, t, child) => Opacity(
        opacity: 0.3 + 0.7 * t,
        child: Transform.scale(scale: 0.85 + 0.15 * t, child: child),
      ),
    );
  }
}

/// A thin progress bar over content that is being refreshed.
class RefreshingIndicator extends StatelessWidget {
  const RefreshingIndicator({super.key, required this.active});

  final bool active;

  @override
  Widget build(BuildContext context) => active
      ? const LinearProgressIndicator(semanticsLabel: 'Refreshing')
      : const SizedBox(height: 4);
}

/// The two empty variants (spec 2.8, UIUX P9): nothing exists yet, or the
/// filters hide everything.
enum EmptyKind { noData, noMatch }

/// An empty state inside the card area (not full screen): icon tile, title,
/// one line, and the screen's main action ([noData]) or Clear filters
/// ([noMatch]).
class AppEmptyState extends StatelessWidget {
  const AppEmptyState({
    super.key,
    required this.kind,
    required this.message,
    this.title,
    this.actionLabel,
    this.onAction,
    this.onClearFilters,
    this.icon,
  });

  final EmptyKind kind;

  /// The screen's existing sentence ("No invoices match these filters.").
  final String message;
  final String? title;

  /// The main action for [EmptyKind.noData] ("New invoice").
  final String? actionLabel;
  final VoidCallback? onAction;

  /// "Clear filters" for [EmptyKind.noMatch].
  final VoidCallback? onClearFilters;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final noMatch = kind == EmptyKind.noMatch;
    return _StateCard(
      icon: icon ?? (noMatch ? Icons.search_off : Icons.inbox_outlined),
      title: title,
      message: message,
      action: noMatch
          ? (onClearFilters == null
                ? null
                : FilledButton.tonal(
                    onPressed: onClearFilters,
                    child: const Text('Clear filters'),
                  ))
          : (actionLabel == null || onAction == null
                ? null
                : FilledButton(onPressed: onAction, child: Text(actionLabel!))),
    );
  }
}

/// Failed, offline, unconfirmed or denied inside the card area, with
/// [StateView.defaults] copy. Denied is a lock card with no Retry.
class AppErrorState extends StatelessWidget {
  const AppErrorState(
    this.state, {
    super.key,
    this.title,
    this.message,
    this.onRetry,
    this.retryWhenDenied = false,
  });

  final ViewState state;
  final String? title;
  final String? message;
  final VoidCallback? onRetry;

  /// Offers Retry even on a refusal (the server may allow it later).
  final bool retryWhenDenied;

  @override
  Widget build(BuildContext context) {
    final copy = StateView.defaults(state);
    final denied = state == ViewState.denied;
    return _StateCard(
      icon: copy.icon,
      title: title ?? copy.title,
      message: message ?? copy.message,
      action: denied && !retryWhenDenied || onRetry == null
          ? null
          : FilledButton(onPressed: onRetry, child: const Text('Retry')),
    );
  }
}

class _StateCard extends StatelessWidget {
  const _StateCard({
    required this.icon,
    required this.message,
    this.title,
    this.action,
  });

  final IconData icon;
  final String? title;
  final String message;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final heading = title;
    return Semantics(
      container: true,
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 28),
        decoration: AppSurfaces.card(colors),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(
                color: colors.surfaceContainer,
                shape: BoxShape.circle,
              ),
              child: ExcludeSemantics(
                child: Icon(icon, color: colors.onSurfaceVariant),
              ),
            ),
            const SizedBox(height: 12),
            if (heading != null) ...[
              Text(
                heading,
                style: theme.textTheme.titleMedium,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 4),
            ],
            Text(
              message,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: colors.onSurfaceVariant,
              ),
              textAlign: TextAlign.center,
            ),
            if (action != null) ...[
              const SizedBox(height: 16),
              ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 48),
                child: action,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// The banner under the top bar for offline or unconfirmed access (spec
/// 2.8): surfaceContainerHigh, icon, text, Retry (48 dp), a live region.
class AppOfflineBanner extends StatelessWidget {
  const AppOfflineBanner({
    super.key,
    required this.message,
    this.onRetry,
    this.icon = Icons.cloud_off_outlined,
  });

  final String message;
  final VoidCallback? onRetry;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      container: true,
      liveRegion: true,
      child: Material(
        color: theme.colorScheme.surfaceContainerHigh,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
          child: Row(
            children: [
              Icon(icon, color: theme.colorScheme.onSurfaceVariant),
              const SizedBox(width: 12),
              Expanded(child: Text(message, style: theme.textTheme.bodyMedium)),
              if (onRetry != null)
                TextButton(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: onRetry,
                  child: const Text('Retry'),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
