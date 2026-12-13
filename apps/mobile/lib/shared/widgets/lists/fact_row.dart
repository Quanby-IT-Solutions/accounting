import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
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
    this.joined = false,
  });

  /// A compact fact (UIUX-P5) drawn as one text that still reads
  /// "label: value": the label at the left, the value at the right edge
  /// of the same line. When both don't fit on a line it wraps as the
  /// sentence it is. An empty [value] shows the label alone.
  final bool joined;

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
    if (joined) return _joined(context, style);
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

  Widget _joined(BuildContext context, TextStyle? valueStyle) {
    final theme = Theme.of(context);
    final muted = labelStyle ?? AppTypography.helper(theme);
    final strong = (valueStyle ?? const TextStyle()).copyWith(
      fontFeatures: _tabular,
    );
    if (value.isEmpty) return Text(label, style: muted);
    return LayoutBuilder(
      builder: (context, box) {
        final scaler = MediaQuery.textScalerOf(context);
        double width(String text, TextStyle style) {
          final painter = TextPainter(
            text: TextSpan(text: text, style: style),
            textDirection: Directionality.of(context),
            textScaler: scaler,
            maxLines: 1,
          )..layout();
          final width = painter.width;
          painter.dispose();
          return width;
        }

        // What is left of the line once "label: " and the value are set;
        // the one space between them is stretched over it.
        final gap = box.maxWidth.isFinite
            ? box.maxWidth - width('$label: ', muted) - width(value, strong) - 1
            : 0.0;
        final spread = gap > 0;
        return Text.rich(
          TextSpan(
            children: [
              TextSpan(text: '$label:', style: muted),
              TextSpan(
                text: ' ',
                style: spread
                    ? muted.copyWith(
                        letterSpacing: (muted.letterSpacing ?? 0) + gap,
                      )
                    : muted,
              ),
              TextSpan(text: value, style: strong),
            ],
          ),
          softWrap: !spread,
          maxLines: spread ? 1 : null,
        );
      },
    );
  }
}
