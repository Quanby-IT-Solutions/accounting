import 'package:flutter/material.dart';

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
    final Widget child = switch (state) {
      ListFooterState.loading => const Center(
        child: CircularProgressIndicator(semanticsLabel: 'Loading more'),
      ),
      ListFooterState.error => Row(
        children: [
          Expanded(child: Text(errorText, style: theme.textTheme.bodyMedium)),
          TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: onRetry,
            child: const Text('Retry'),
          ),
        ],
      ),
      ListFooterState.hasMore => OutlinedButton(
        style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
        onPressed: onLoadMore,
        child: Text(loadMoreLabel),
      ),
      ListFooterState.end when endText != null => Text(
        endText!,
        textAlign: TextAlign.center,
        style: theme.textTheme.bodySmall,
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
