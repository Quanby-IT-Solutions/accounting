import 'package:flutter/material.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// One stacked bar showing how much of [total] is [part] (UIUX-P5; the
/// composition bars of Mercury and Stripe). Drawing only: the two server
/// strings are compared as whole numbers to size the segments, and no
/// figure is shown or spoken here. The amounts themselves stay where the
/// screen already shows them, as the server sent them (P05).
class CompositionBar extends StatelessWidget {
  const CompositionBar({
    super.key,
    required this.total,
    required this.part,
    required this.title,
    required this.restLabel,
    required this.partLabel,
  });

  /// Decimal strings from the server: the whole, and the part taken off it.
  final String total;
  final String part;

  /// What the bar is a share of ("Share of original invoiced").
  final String title;

  /// The legend for the part that is left, and for [part].
  final String restLabel;
  final String partLabel;

  static const _scale = 6;

  /// [value] as a whole number of millionths, or null when it is not a
  /// decimal string.
  static BigInt? _scaled(String value) {
    final text = value.trim();
    if (!isDecimalString(text)) return null;
    final negative = text.startsWith('-');
    final digits = negative ? text.substring(1) : text;
    final dot = digits.indexOf('.');
    final whole = dot < 0 ? digits : digits.substring(0, dot);
    final fraction = (dot < 0 ? '' : digits.substring(dot + 1))
        .padRight(_scale, '0')
        .substring(0, _scale);
    final number = BigInt.tryParse('$whole$fraction');
    if (number == null) return null;
    return negative ? -number : number;
  }

  /// [part] in thousandths of [total] (0 to 1000), for the segment widths
  /// only. Null when the bar can't be drawn honestly: either string is not
  /// a number, the total is not positive, or the part is outside it.
  static int? share(String part, String total) {
    final whole = _scaled(total);
    final piece = _scaled(part);
    if (whole == null || piece == null) return null;
    if (whole <= BigInt.zero || piece < BigInt.zero || piece > whole) {
      return null;
    }
    return (piece * BigInt.from(1000) ~/ whole).toInt();
  }

  /// A sliver that exists is never drawn thinner than this.
  static const _least = 20;

  @override
  Widget build(BuildContext context) {
    final taken = share(part, total);
    if (taken == null) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final partFlex = taken == 0 ? 0 : taken.clamp(_least, 1000 - _least);
    final restFlex = taken == 1000 ? 0 : 1000 - partFlex;
    final restColor = colors.primary;
    final partColor = colors.outline;
    Widget legend(Color color, String label) => Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: AppSpacing.s8),
        Flexible(child: Text(label, style: AppTypography.helper(theme))),
      ],
    );
    return ExcludeSemantics(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(title, style: AppTypography.helper(theme)),
          const SizedBox(height: AppSpacing.s8),
          ClipRRect(
            borderRadius: BorderRadius.circular(AppRadii.circle),
            child: SizedBox(
              height: 10,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (restFlex > 0)
                    Expanded(
                      flex: restFlex,
                      child: ColoredBox(color: restColor),
                    ),
                  if (restFlex > 0 && partFlex > 0) const SizedBox(width: 2),
                  if (partFlex > 0)
                    Expanded(
                      flex: partFlex,
                      child: ColoredBox(color: partColor),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          Wrap(
            spacing: AppSpacing.s16,
            runSpacing: AppSpacing.s4,
            children: [
              legend(restColor, restLabel),
              legend(partColor, partLabel),
            ],
          ),
        ],
      ),
    );
  }
}
