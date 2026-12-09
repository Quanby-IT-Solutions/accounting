import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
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
        padding: const EdgeInsets.all(24),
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
                Icon(copy.icon, size: 48, color: theme.colorScheme.outline),
              const SizedBox(height: 16),
              Text(
                title ?? copy.title,
                style: theme.textTheme.titleMedium,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 8),
              Text(
                message ?? copy.message,
                style: theme.textTheme.bodyMedium,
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

/// A thin progress bar over content that is being refreshed.
class RefreshingIndicator extends StatelessWidget {
  const RefreshingIndicator({super.key, required this.active});

  final bool active;

  @override
  Widget build(BuildContext context) => active
      ? const LinearProgressIndicator(semanticsLabel: 'Refreshing')
      : const SizedBox(height: 4);
}
