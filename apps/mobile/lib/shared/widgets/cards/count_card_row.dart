import 'package:flutter/material.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/shared/widgets/amount_text.dart';

/// One figure of a [CountCardRow]: a count, or with [money] a decimal
/// amount string, its label and an optional line under it.
///
/// Give it a figure only when it covers the whole list: one the server sent,
/// or one counted over a list that is loaded whole. Never one loaded page.
class CountCard {
  const CountCard(
    this.label,
    this.value, {
    this.caption,
    this.hue,
    this.money = false,
  });

  final String label;
  final String value;
  final String? caption;

  /// Colours the figure; the label still says what it is.
  final StatusHue? hue;
  final bool money;
}

/// The summary figures above a list (RON-379): hairline cards that share one
/// line, two to a line (or one, with captions) at large text. Each card
/// reads as one node.
class CountCardRow extends StatelessWidget {
  const CountCardRow(this.cards, {super.key, this.collapsed = false});

  final List<CountCard> cards;

  /// Put away, for a list that keeps the cards above it: see [collapses].
  final bool collapsed;

  /// Whether the cards above a list scrolled to [metrics] should be put
  /// away: past the first rows, and only when the list is long enough to
  /// stay scrolled once it has the cards' height too.
  static bool collapses(ScrollMetrics metrics, {required bool collapsed}) {
    if (metrics.pixels <= 0) return false;
    if (metrics.pixels > 24 && metrics.maxScrollExtent > 200) return true;
    return collapsed;
  }

  @override
  Widget build(BuildContext context) {
    final captions = cards.any((card) => card.caption != null);
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    final perLine = !large
        ? cards.length
        : captions
        ? 1
        : 2;
    final rows = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var start = 0; start < cards.length; start += perLine) ...[
          if (start > 0) const SizedBox(height: AppSpacing.s8),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (
                  var i = start;
                  i < start + perLine && i < cards.length;
                  i++
                ) ...[
                  if (i > start) const SizedBox(width: AppSpacing.s8),
                  Expanded(child: _Card(cards[i], start: captions)),
                ],
              ],
            ),
          ),
        ],
      ],
    );
    return ClipRect(
      child: AnimatedAlign(
        duration: AppMotion.of(context, AppMotion.durationFast),
        alignment: Alignment.bottomCenter,
        heightFactor: collapsed ? 0 : 1,
        child: ExcludeSemantics(excluding: collapsed, child: rows),
      ),
    );
  }
}

class _Card extends StatelessWidget {
  const _Card(this.card, {required this.start});

  final CountCard card;

  /// Left-aligned, for the wider cards with a caption; else centred.
  final bool start;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final hue = card.hue;
    final figure = AppTypography.moneyKpi(theme).copyWith(
      fontSize: 20,
      color: hue == null ? null : BrandColors.status(colors, hue).$2,
    );
    final align = start
        ? AlignmentDirectional.centerStart
        : AlignmentDirectional.center;
    Widget line(String text) => FittedBox(
      fit: BoxFit.scaleDown,
      alignment: align,
      child: Text(text, maxLines: 1, style: AppTypography.helper(theme)),
    );
    final label = line(card.label);
    final value = card.money
        ? AmountText(card.value, style: figure, alignment: align)
        : FittedBox(
            fit: BoxFit.scaleDown,
            alignment: align,
            child: Text(card.value, maxLines: 1, style: figure),
          );
    return Semantics(
      container: true,
      label: [
        card.label,
        card.money ? formatMoney(card.value) : card.value,
        ?card.caption,
      ].join(', '),
      excludeSemantics: true,
      child: Container(
        padding: EdgeInsets.symmetric(
          horizontal: start ? AppSpacing.s16 : AppSpacing.s4,
          vertical: AppSpacing.s12,
        ),
        decoration: AppSurfaces.card(colors),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (start) ...[label, value] else ...[value, label],
            if (card.caption case final text?) line(text),
          ],
        ),
      ),
    );
  }
}
