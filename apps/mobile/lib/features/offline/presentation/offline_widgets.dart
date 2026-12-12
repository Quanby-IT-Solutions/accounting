import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/lists/chunked_list.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';

/// A label and value read together by a screen reader. Nothing is shown for
/// a missing value.
class OfflineFact extends StatelessWidget {
  const OfflineFact(this.label, this.value, {super.key});

  final String label;
  final String? value;

  @override
  Widget build(BuildContext context) {
    final value = this.value;
    if (value == null || value.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Semantics(
      container: true,
      label: '$label, $value',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: AppSpacing.s4),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: Text(label, style: AppTypography.helper(theme))),
            const SizedBox(width: AppSpacing.s12),
            Flexible(
              child: Text(
                value,
                textAlign: TextAlign.end,
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The facts that have a value, one per row of a soft card.
class OfflineFactsCard extends StatelessWidget {
  const OfflineFactsCard(this.facts, {super.key});

  final List<(String, String?)> facts;

  @override
  Widget build(BuildContext context) => GroupedListCard(
    children: [
      for (final (label, value) in facts)
        if (value != null && value.isNotEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s16,
              vertical: AppSpacing.s8,
            ),
            child: OfflineFact(label, value),
          ),
    ],
  );
}

/// The title above a group (19 / 700), announced as a header.
class OfflineSectionTitle extends StatelessWidget {
  const OfflineSectionTitle(this.title, {super.key});

  final String title;

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    child: Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s12),
      child: Text(title, style: AppTypography.sectionTitle(Theme.of(context))),
    ),
  );
}

/// A full-array list as one grouped card, revealed 25 rows at a time
/// (client chunking); [resetKey] starts again from the first chunk.
class OfflineChunkedCard<T> extends StatefulWidget {
  const OfflineChunkedCard({
    super.key,
    required this.items,
    required this.rowBuilder,
    this.resetKey,
  });

  final List<T> items;
  final Widget Function(T item) rowBuilder;
  final Object? resetKey;

  @override
  State<OfflineChunkedCard<T>> createState() => _OfflineChunkedCardState<T>();
}

class _OfflineChunkedCardState<T> extends State<OfflineChunkedCard<T>> {
  final _chunks = ChunkedList<T>();

  @override
  Widget build(BuildContext context) {
    _chunks.update(widget.items, resetKey: widget.resetKey);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        GroupedListCard(
          children: [
            for (final item in _chunks.visible) widget.rowBuilder(item),
          ],
        ),
        if (_chunks.hasMore)
          ListFooter(
            state: ListFooterState.hasMore,
            onLoadMore: () => setState(_chunks.showMore),
          ),
      ],
    );
  }
}
