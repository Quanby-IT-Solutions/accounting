import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// What the end of a long list shows (list UX spec, section 3.2).
enum ListFooterState {
  /// The next page or chunk is loading.
  loading,

  /// The next page failed; the loaded rows stay.
  error,

  /// More may exist: a visible fallback button.
  hasMore,

  /// Everything is shown.
  end,

  /// Nothing to show (for example an empty list).
  none,
}

/// The footer of a long list: an inline spinner, an inline error with
/// Retry, a "Load more" fallback button (so TalkBack users never depend on
/// scroll events), or an end cap. State changes are a live region.
class ListFooter extends StatelessWidget {
  const ListFooter({
    super.key,
    required this.state,
    this.onLoadMore,
    this.onRetry,
    this.loadMoreLabel = 'Load more',
    this.endText,
    this.errorText = "Couldn't load more. Check your connection.",
  });

  final ListFooterState state;
  final VoidCallback? onLoadMore;
  final VoidCallback? onRetry;
  final String loadMoreLabel;

  /// The end cap, such as "End of the list." or "All 31 shown".
  final String? endText;
  final String errorText;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final Widget child = switch (state) {
      ListFooterState.loading => Center(
        child: SizedBox.square(
          dimension: 24,
          child: CircularProgressIndicator(
            strokeWidth: 2.5,
            color: BrandColors.accentInk(colors),
            semanticsLabel: 'Loading more',
          ),
        ),
      ),
      ListFooterState.error => Row(
        children: [
          ExcludeSemantics(
            child: Icon(
              Icons.cloud_off_outlined,
              size: 20,
              color: colors.onSurfaceVariant,
            ),
          ),
          const SizedBox(width: AppSpacing.s8),
          Expanded(child: Text(errorText, style: AppTypography.helper(theme))),
          TextButton(
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 48),
              foregroundColor: BrandColors.accentInk(colors),
              shape: const StadiumBorder(),
            ),
            onPressed: onRetry,
            child: const Text('Retry'),
          ),
        ],
      ),
      // UIUX-P5: a quiet pill, centred; the list is the content.
      ListFooterState.hasMore => Center(
        child: OutlinedButton(
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(140, AppSizes.controlSmall),
            foregroundColor: colors.onSurface,
            side: AppSurfaces.hairline(colors),
            shape: const StadiumBorder(),
            textStyle: theme.textTheme.labelLarge?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
          onPressed: onLoadMore,
          child: Text(loadMoreLabel),
        ),
      ),
      ListFooterState.end when endText != null => Text(
        endText!,
        textAlign: TextAlign.center,
        style: AppTypography.helper(theme),
      ),
      _ => const SizedBox(height: 24),
    };
    return Semantics(
      liveRegion: true,
      container: true,
      child: Padding(padding: const EdgeInsets.all(16), child: child),
    );
  }
}
