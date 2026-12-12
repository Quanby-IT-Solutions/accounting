import 'package:flutter/material.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

/// One label and its value, read together by a screen reader (UIUX-P4 P1,
/// P5). The value sits at the right edge in tabular figures, so amounts in
/// a column line up; a long label or value wraps inside its own share.
///
/// [strong] is for the figure a card is about. [status] shows the value as
/// a [StatusPill] (a word and an icon) instead of plain text.
class FactRow extends StatelessWidget {
  const FactRow(
    this.label,
    this.value, {
    super.key,
    this.strong = false,
    this.status = false,
    this.labelStyle,
    this.valueStyle,
  });

  final String label;
  final String value;
  final bool strong;
  final bool status;
  final TextStyle? labelStyle;
  final TextStyle? valueStyle;

  static const _tabular = [FontFeature.tabularFigures()];

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final style =
        valueStyle ??
        (strong
            ? theme.textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w600)
            : theme.textTheme.bodyMedium);
    return Semantics(
      container: true,
      label: value.isEmpty ? label : '$label, $value',
      excludeSemantics: true,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Both sides take a fixed share, so the value always ends at the
          // row's right edge and a column of amounts lines up.
          Expanded(
            flex: 3,
            child: Text(label, style: labelStyle ?? theme.textTheme.bodyMedium),
          ),
          const SizedBox(width: 12),
          Expanded(
            flex: 4,
            child: status && value.isNotEmpty
                ? Align(
                    alignment: AlignmentDirectional.centerEnd,
                    child: StatusPill(value),
                  )
                : Text(
                    value,
                    textAlign: TextAlign.end,
                    style: style?.copyWith(fontFeatures: _tabular),
                  ),
          ),
        ],
      ),
    );
  }
}
