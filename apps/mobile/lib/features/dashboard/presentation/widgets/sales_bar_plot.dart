import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/data/sales_movement.dart';

/// The bars of "Net sales by …" over their axis (RON-423). A bar can be
/// narrower than a 48 dp target, so for a screen reader the chart is one
/// control that steps through them; by touch, the whole height above a date
/// picks it.
class SalesBarPlot extends StatelessWidget {
  const SalesBarPlot({
    super.key,
    required this.sales,
    required this.active,
    required this.onPick,
  });

  final SalesMovement sales;

  /// The index of the bar that is read out.
  final int active;
  final ValueChanged<int> onPick;

  static const double _height = 168;
  static const double _widestBar = 24;

  String? _spoken(int index) {
    if (index < 0 || index >= sales.buckets.length) return null;
    final bucket = sales.buckets[index];
    return '${sales.label(bucket)}, net sales ${centsMoney(bucket.net)}, '
        '${formatCount(bucket.issued)} posted';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final small = (theme.textTheme.labelSmall ?? const TextStyle()).copyWith(
      fontSize: 11,
      fontFeatures: const [FontFeature.tabularFigures()],
      color: theme.colorScheme.onSurfaceVariant,
    );
    final buckets = sales.buckets;
    final most = buckets.fold(
      BigInt.zero,
      (max, bucket) => bucket.net > max ? bucket.net : max,
    );
    final unit = sales.unit.name;
    final next = _spoken(active + 1);
    final previous = _spoken(active - 1);
    return Semantics(
      container: true,
      excludeSemantics: true,
      label:
          'Net sales by $unit, ${buckets.length} '
          '${buckets.length == 1 ? unit : '${unit}s'}',
      value: _spoken(active),
      increasedValue: next,
      decreasedValue: previous,
      onIncrease: next == null ? null : () => onPick(active + 1),
      onDecrease: previous == null ? null : () => onPick(active - 1),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            height: _height,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                for (final cents in [most, most ~/ BigInt.two, BigInt.zero])
                  Text(axisMoney(cents), style: small.copyWith(height: 1)),
              ],
            ),
          ),
          const SizedBox(width: AppSpacing.s8),
          Expanded(
            child: LayoutBuilder(
              builder: (context, box) =>
                  _plot(context, small, most, box.maxWidth / buckets.length),
            ),
          ),
        ],
      ),
    );
  }

  Widget _plot(
    BuildContext context,
    TextStyle small,
    BigInt most,
    double slot,
  ) {
    final colors = Theme.of(context).colorScheme;
    final buckets = sales.buckets;
    void pickAt(double dx) =>
        onPick((dx / slot).floor().clamp(0, buckets.length - 1));
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      excludeFromSemantics: true,
      onTapUp: (details) => pickAt(details.localPosition.dx),
      onHorizontalDragUpdate: (details) => pickAt(details.localPosition.dx),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          SizedBox(
            height: _height,
            child: Stack(
              children: [
                for (final at in const [-1.0, 0.0, 1.0])
                  Align(
                    alignment: Alignment(0, at),
                    child: Divider(
                      height: 1,
                      thickness: 1,
                      color: colors.outlineVariant,
                    ),
                  ),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (var i = 0; i < buckets.length; i++)
                      Expanded(child: _bar(colors, i, most, slot)),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.s4),
          _dates(context, small, slot),
        ],
      ),
    );
  }

  Widget _bar(ColorScheme colors, int index, BigInt most, double slot) {
    final bucket = sales.buckets[index];
    final chosen = index == active;
    final soft = colors.brightness == Brightness.dark ? 0.65 : 0.55;
    return Container(
      key: ValueKey('sales-bar-${bucket.from}'),
      // The picked bar is marked by its band too, not by colour alone.
      color: chosen
          ? colors.primary.withValues(alpha: 0.14)
          : Colors.transparent,
      alignment: Alignment.bottomCenter,
      child: Container(
        width: math.min(slot * 0.7, _widestBar),
        height: _height * portion(bucket.net, most) / 10000,
        decoration: BoxDecoration(
          color: chosen
              ? colors.primary
              : colors.primary.withValues(alpha: soft),
          borderRadius: const BorderRadius.vertical(top: Radius.circular(3)),
        ),
      ),
    );
  }

  /// The dates under the bars: as many as fit beside each other.
  Widget _dates(BuildContext context, TextStyle style, double slot) {
    final buckets = sales.buckets;
    final scaler = MediaQuery.textScalerOf(context);
    final texts = [
      for (final bucket in buckets)
        sales.unit == SalesUnit.month
            ? monthName(bucket.from)
            : bucket.from.label.split(',').first,
    ];
    var widest = 0.0;
    for (final text in texts) {
      final painter = TextPainter(
        text: TextSpan(text: text, style: style),
        textDirection: Directionality.of(context),
        textScaler: scaler,
        maxLines: 1,
      )..layout();
      widest = math.max(widest, painter.width.ceilToDouble());
      painter.dispose();
    }
    final every = ((widest + AppSpacing.s4) / slot).ceil().clamp(
      1,
      buckets.length,
    );
    // Centred under its bar, inside the plot's edges.
    final most = math.max(0.0, slot * buckets.length - widest);
    return SizedBox(
      height: scaler.scale(style.fontSize!) * 1.5,
      child: Stack(
        children: [
          for (var i = 0; i < buckets.length; i += every)
            Positioned(
              left: (slot * (i + 0.5) - widest / 2).clamp(0.0, most),
              width: widest,
              child: Text(
                texts[i],
                style: style,
                textAlign: TextAlign.center,
                maxLines: 1,
                softWrap: false,
              ),
            ),
        ],
      ),
    );
  }
}
