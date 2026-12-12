import 'package:flutter/material.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';

/// The pinned bar above a long list (list UX spec, section 3.1): the
/// search field first, then optional extra rows (tabs, switches), a
/// horizontally scrolling row of filter chips with a trailing
/// "Clear filters", and a small live-region count line.
///
/// It sits above the list in a `Column(bar, Expanded(list))`, so the list
/// stays the first vertical scrollable and the filters never scroll away.
class ListFilterBar extends StatelessWidget {
  const ListFilterBar({
    super.key,
    required this.search,
    this.top = const [],
    this.below = const [],
    this.filters = const [],
    this.onClearFilters,
    this.countText,
  });

  /// The search field. Kept first so it is first in focus order.
  final Widget search;

  /// Rows shown above the search, such as tabs.
  final List<Widget> top;

  /// Rows shown under the search, such as an archived switch.
  final List<Widget> below;

  /// The filter chips ([ListFilterChip]s).
  final List<Widget> filters;

  /// Shows a "Clear filters" button when set (only when a filter is on).
  final VoidCallback? onClearFilters;

  /// "Showing X of Y …" or "Showing X …"; hidden when null.
  final String? countText;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final chips = <Widget>[
      for (final chip in filters) ...[chip, const SizedBox(width: 8)],
      if (onClearFilters != null)
        TextButton(
          style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
          onPressed: onClearFilters,
          child: const Text('Clear filters'),
        ),
    ];
    final content = Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          for (final row in top) ...[row, const SizedBox(height: 8)],
          search,
          ...below,
          if (chips.isNotEmpty) ...[
            const SizedBox(height: 8),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(children: chips),
            ),
          ],
          if (countText != null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Semantics(
                liveRegion: true,
                container: true,
                child: Text(countText!, style: theme.textTheme.bodySmall),
              ),
            ),
        ],
      ),
    );
    // REL-2: on a short screen (large text, or the keyboard up) the bar
    // takes at most 40 % of the height left and scrolls inside it, so the
    // list and every filter stay reachable. Taller screens keep it as is.
    return Material(
      color: theme.colorScheme.surface,
      child: ViewHeightBuilder(
        child: content,
        builder: (context, available, content) => available >= compactHeight
            ? content
            : ConstrainedBox(
                constraints: BoxConstraints(
                  maxHeight: (available * 0.4).clamp(0, double.infinity),
                ),
                child: SingleChildScrollView(child: content),
              ),
      ),
    );
  }

  /// Below this height (logical pixels, keyboard excluded) the bar scrolls.
  static const compactHeight = 480.0;
}

/// A filter chip for [ListFilterBar]. Unset it shows just its [label]
/// ("Status"); set it shows "Status: Posted" with a check, so its state is
/// never colour only. [semanticsLabel] replaces what it reads aloud.
class ListFilterChip extends StatelessWidget {
  const ListFilterChip({
    super.key,
    required this.label,
    required this.value,
    required this.onTap,
    this.semanticsLabel,
  });

  final String label;

  /// The chosen value's text, or null when unset.
  final String? value;
  final VoidCallback onTap;
  final String? semanticsLabel;

  @override
  Widget build(BuildContext context) {
    final chip = FilterChip(
      materialTapTargetSize: MaterialTapTargetSize.padded,
      selected: value != null,
      label: Text(value == null ? label : '$label: $value'),
      onSelected: (_) => onTap(),
    );
    if (semanticsLabel == null) return chip;
    return Semantics(
      button: true,
      label: semanticsLabel,
      excludeSemantics: true,
      onTap: onTap,
      child: chip,
    );
  }
}

/// Opens a bottom sheet of radio [options] for a filter chip. Returns the
/// chosen option wrapped in a record (so "none" can be chosen), or null
/// when dismissed.
Future<({T? value})?> showListFilterSheet<T>(
  BuildContext context, {
  required String title,
  required T? selected,
  required List<(T?, String)> options,
}) => showModalBottomSheet<({T? value})>(
  context: context,
  showDragHandle: true,
  isScrollControlled: true,
  builder: (context) => SafeArea(
    child: SingleChildScrollView(
      child: RadioGroup<int>(
        groupValue: options.indexWhere((o) => o.$1 == selected),
        onChanged: (index) {
          if (index == null) return;
          Navigator.of(context).pop((value: options[index].$1));
        },
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: Semantics(
                header: true,
                child: Text(
                  title,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
            ),
            for (var i = 0; i < options.length; i++)
              RadioListTile<int>(value: i, title: Text(options[i].$2)),
          ],
        ),
      ),
    ),
  ),
);

/// "1 invoice" / "3 invoices".
String countNoun(int count, String singular, [String? plural]) =>
    '$count ${count == 1 ? singular : (plural ?? '${singular}s')}';
