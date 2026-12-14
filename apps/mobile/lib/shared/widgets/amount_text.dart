import 'package:flutter/material.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Money as the server sent it (UI/UX spec 1.4): formatted once through
/// [formatMoney], tabular figures, the centavos smaller, and scaled down
/// (never abbreviated) when it does not fit.
class AmountText extends StatelessWidget {
  const AmountText(
    this.amount, {
    super.key,
    this.style,
    this.centsScale = 0.62,
    this.alignment = AlignmentDirectional.centerStart,
    this.semanticsLabel,
    this.prefix = '',
  });

  /// A decimal string from the server ("1234567.50").
  final String amount;

  /// The size and weight of the whole part; defaults to the row money style.
  final TextStyle? style;

  /// The centavos' size relative to the whole part (about 58-68 %).
  final double centsScale;
  final AlignmentGeometry alignment;

  /// Replaces what screen readers hear (defaults to the formatted amount).
  final String? semanticsLabel;

  /// Words before the amount on the same line ("Net ").
  final String prefix;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final base = (style ?? AppTypography.moneyRow(theme)).copyWith(
      fontFeatures: const [FontFeature.tabularFigures()],
    );
    final formatted = isDecimalString(amount.trim())
        ? formatMoney(amount)
        : amount;
    final dot = formatted.lastIndexOf('.');
    final whole = dot < 0 ? formatted : formatted.substring(0, dot);
    final cents = dot < 0 ? '' : formatted.substring(dot);
    return Semantics(
      label: semanticsLabel ?? '$prefix$formatted',
      excludeSemantics: true,
      child: FittedBox(
        fit: BoxFit.scaleDown,
        alignment: alignment,
        child: Text.rich(
          TextSpan(
            text: '$prefix$whole',
            style: base,
            children: [
              if (cents.isNotEmpty)
                TextSpan(
                  text: cents,
                  style: base.copyWith(
                    fontSize: (base.fontSize ?? 16) * centsScale,
                  ),
                ),
            ],
          ),
          maxLines: 1,
          softWrap: false,
        ),
      ),
    );
  }
}
