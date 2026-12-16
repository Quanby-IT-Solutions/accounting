import 'package:flutter/material.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// One day the server reported: its date, its amount as the server's decimal
/// string, and how many invoices were issued.
class DailyBar {
  const DailyBar({
    required this.date,
    required this.amount,
    required this.count,
  });

  final BusinessDate date;
  final String amount;
  final int count;
}

/// One bar per calendar day of a period (DSH-3; the day charts of Revolut
/// Business, Turo, Origin and Stripe). Drawn with ordinary widgets, no
/// chart package.
///
/// Drawing only: each server string is read as a whole number to size its
/// bar against the tallest, and nothing is added up. The one figure shown
/// (beside the dashed line) is the tallest day's own string through
/// [formatMoney] (P05). A day the server did not list is a short neutral
/// stub: nothing was issued, and it cannot be selected.
class DailyBarChart extends StatelessWidget {
  const DailyBarChart({
    super.key,
    required this.from,
    required this.to,
    required this.bars,
    this.selected,
    this.onSelected,
    this.today,
    this.barColor,
    this.title = 'Net invoiced by day',
    this.emptyText = 'No invoices issued in this period',
  });

  /// The period, both days included.
  final BusinessDate from;
  final BusinessDate to;

  /// The days with data; days outside the period are ignored.
  final List<DailyBar> bars;

  /// The selected day, or null for none.
  final BusinessDate? selected;

  /// A day was chosen, or null to go back to the period. Tapping the
  /// selected bar again sends null.
  final ValueChanged<BusinessDate?>? onSelected;

  /// Drawn in the full colour while nothing is selected.
  final BusinessDate? today;

  /// The colour of a bar that is not marked; a soft primary by default.
  final Color? barColor;

  /// What screen readers hear the chart is.
  final String title;
  final String emptyText;

  /// The height of the bars; the label above the dashed line adds to it.
  static const double barsHeight = 112;

  /// A stub, and the least a bar with data is drawn.
  static const double stubHeight = 2;

  static const double _leastSlot = 3;
  static const double _maxBar = 20;
  static const int _scale = 6;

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

  /// Each amount in thousandths of the largest (0 to 1000), for the bar
  /// heights only. Null (no data), zero, negative and unreadable amounts
  /// are 0. Whole-number arithmetic on the strings: no `double`.
  static List<int> heights(List<String?> amounts) {
    final values = [
      for (final amount in amounts) amount == null ? null : _scaled(amount),
    ];
    var most = BigInt.zero;
    for (final value in values) {
      if (value != null && value > most) most = value;
    }
    return [
      for (final value in values)
        value == null || value <= BigInt.zero || most == BigInt.zero
            ? 0
            : (value * BigInt.from(1000) ~/ most).toInt(),
    ];
  }

  /// How many of [days] fit [width]: every bar at least 2 wide with a gap
  /// of at least 1. When they don't all fit, the most recent ones are shown.
  static int visibleDays(int days, double width) {
    if (days * _leastSlot <= width) return days;
    return (width ~/ _leastSlot).clamp(1, days);
  }

  /// A bar's width in a slot of [slot]: 60 % of it, at most 20, at least 2.
  static double barWidth(double slot) =>
      (slot * 0.6).clamp(2.0, _maxBar).toDouble();

  /// Which of [count] days get a label under them: every day up to 7;
  /// first, last and every 7th up to 31; first and last beyond that or at
  /// large text.
  static List<int> labelIndexes(int count, {bool largeText = false}) {
    if (count <= 0) return const [];
    final last = count - 1;
    if (count == 1) return const [0];
    if (largeText || count > 31) return [0, last];
    if (count <= 7) return [for (var i = 0; i < count; i++) i];
    return [
      0,
      // A 7th day too near the last one would run into its label.
      for (var i = 7; i < last; i += 7)
        if (last - i >= 4) i,
      last,
    ];
  }

  /// `Dec 9`.
  static String dayLabel(BusinessDate date) => date.label.split(',').first;

  /// `Dec 1 to Dec 13, 2026`.
  static String rangeLabel(BusinessDate from, BusinessDate to) {
    if (from == to) return from.label;
    return from.year == to.year
        ? '${dayLabel(from)} to ${to.label}'
        : '${from.label} to ${to.label}';
  }

  /// What a bar says to a screen reader: `Dec 9, ₱1,200.00, 3 invoices`.
  static String barLabel(DailyBar bar) =>
      '${dayLabel(bar.date)}, ${formatMoney(bar.amount)}, '
      '${bar.count == 1 ? '1 invoice' : '${formatCount(bar.count)} invoices'}';

  @override
  Widget build(BuildContext context) {
    final total = from.daysInclusiveTo(to).clamp(0, maxReportDays);
    if (total < 1) return const SizedBox.shrink();
    return LayoutBuilder(
      builder: (context, constraints) =>
          _build(context, constraints.maxWidth, total),
    );
  }

  Widget _build(BuildContext context, double width, int total) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final scaler = MediaQuery.textScalerOf(context);
    final largeText = scaler.scale(10) / 10 > 1.3;
    final shown = visibleDays(total, width);
    final start = from.toUtcMidnight().add(Duration(days: total - shown));
    final dates = [
      for (var i = 0; i < shown; i++)
        BusinessDate.fromPicked(start.add(Duration(days: i))),
    ];
    final byDate = {for (final bar in bars) bar.date: bar};
    final slots = [for (final date in dates) byDate[date]];
    final levels = heights([for (final slot in slots) slot?.amount]);
    final withData = [
      for (var i = 0; i < shown; i++)
        if (slots[i] != null) i,
    ];
    final tallest = levels.indexOf(1000);
    final picked = selected == null ? -1 : dates.indexOf(selected!);
    final chosen = picked >= 0 && slots[picked] != null ? picked : -1;
    final slotWidth = width / shown;
    final select = onSelected;

    // 3:1 against the hero wash in both themes; the selected bar is also
    // marked by its rule, never by colour alone.
    final dark = colors.brightness == Brightness.dark;
    final full = colors.primary;
    final soft =
        barColor ?? colors.primary.withValues(alpha: dark ? 0.65 : 0.55);
    final faint = colors.onSurfaceVariant.withValues(alpha: 0.4);
    final small = (theme.textTheme.labelSmall ?? const TextStyle()).copyWith(
      fontSize: 11,
      fontFeatures: const [FontFeature.tabularFigures()],
      color: colors.onSurfaceVariant,
    );
    final labelHeight = scaler.scale(11) * 1.5;

    void pick(double dx, {required bool toggle}) {
      if (select == null) return;
      final index = (dx / slotWidth).floor().clamp(0, shown - 1);
      if (slots[index] == null) return;
      if (index == chosen) {
        if (toggle) select(null);
      } else {
        select(dates[index]);
      }
    }

    // For a screen reader the chart is one control stepping from the
    // period total through the days with invoices, in date order.
    final at = withData.indexOf(chosen);
    int after(int by) => (at + by).clamp(-1, withData.length - 1);
    String spoken(int position) =>
        position < 0 ? 'Period total' : barLabel(slots[withData[position]]!);
    void step(int by) {
      final next = after(by);
      if (select == null || next == at) return;
      select(next < 0 ? null : dates[withData[next]]);
    }

    Widget barsRow(double grown) => Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < shown; i++)
          Expanded(
            child: _Slot(
              key: slots[i] == null
                  ? null
                  : ValueKey('daily-bar-${dates[i].toIso()}'),
              bar: slots[i],
              height: slots[i] == null
                  ? stubHeight
                  : (levels[i] * barsHeight / 1000 * grown).clamp(
                      stubHeight,
                      barsHeight,
                    ),
              width: barWidth(slotWidth),
              color: slots[i] == null
                  ? faint
                  : i == chosen || (chosen < 0 && dates[i] == today)
                  ? full
                  : soft,
              rule: i == chosen ? colors.onSurface : null,
              selected: i == chosen,
              // A slot narrower than a 48 dp target is read, not tapped:
              // the chart's own increase and decrease step through days.
              onTap: select == null || slotWidth < AppSpacing.s48
                  ? null
                  : () => select(i == chosen ? null : dates[i]),
            ),
          ),
      ],
    );

    final days = withData.length;
    final adjustable = select != null && days > 0;
    final plot = Semantics(
      container: true,
      explicitChildNodes: true,
      label:
          '$title, ${rangeLabel(dates.first, dates.last)}. '
          '${days == 0
              ? '$emptyText.'
              : days == 1
              ? '1 day with invoices.'
              : '$days days with invoices.'}',
      value: adjustable ? spoken(at) : null,
      increasedValue: adjustable ? spoken(after(1)) : null,
      decreasedValue: adjustable ? spoken(after(-1)) : null,
      onIncrease: adjustable ? () => step(1) : null,
      onDecrease: adjustable ? () => step(-1) : null,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        excludeFromSemantics: true,
        onTapUp: (details) => pick(details.localPosition.dx, toggle: true),
        onHorizontalDragStart: (details) =>
            pick(details.localPosition.dx, toggle: false),
        onHorizontalDragUpdate: (details) =>
            pick(details.localPosition.dx, toggle: false),
        child: SizedBox(
          height: labelHeight + barsHeight + 1,
          child: Stack(
            children: [
              if (tallest >= 0) ...[
                // The tallest day's own figure, as the server sent it.
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  height: labelHeight,
                  child: ExcludeSemantics(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: AlignmentDirectional.centerEnd,
                      child: Text(
                        formatMoney(slots[tallest]!.amount),
                        style: small,
                        maxLines: 1,
                      ),
                    ),
                  ),
                ),
                Positioned(
                  top: labelHeight,
                  left: 0,
                  right: 0,
                  height: 1,
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      for (var x = 0.0; x + 6 <= width; x += 6) ...[
                        SizedBox(width: 3, child: ColoredBox(color: faint)),
                        const SizedBox(width: 3),
                      ],
                    ],
                  ),
                ),
              ],
              if (days == 0)
                Positioned.fill(
                  bottom: 1,
                  child: ExcludeSemantics(
                    child: Center(
                      child: Text(
                        emptyText,
                        textAlign: TextAlign.center,
                        style: AppTypography.helper(theme),
                      ),
                    ),
                  ),
                ),
              Positioned(
                top: labelHeight,
                left: 0,
                right: 0,
                height: barsHeight,
                child: AppMotion.reduced(context)
                    ? barsRow(1)
                    : TweenAnimationBuilder<double>(
                        tween: Tween(begin: 0, end: 1),
                        duration: AppMotion.durationStandard,
                        curve: AppMotion.decelerate,
                        builder: (context, grown, _) => barsRow(grown),
                      ),
              ),
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                height: 1,
                child: ColoredBox(color: faint),
              ),
            ],
          ),
        ),
      ),
    );

    final labelled = labelIndexes(shown, largeText: largeText);
    String axisText(int at) {
      final index = labelled[at];
      final date = dates[index];
      if (at == 0 || at == labelled.length - 1) return dayLabel(date);
      return dates[labelled[at - 1]].month == date.month
          ? '${date.day}'
          : dayLabel(date);
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        plot,
        const SizedBox(height: AppSpacing.s4),
        ExcludeSemantics(
          child: SizedBox(
            height: labelHeight,
            child: Stack(
              children: [
                for (var at = 0; at < labelled.length; at++)
                  // Centred under its bar, and kept inside the edges.
                  Align(
                    alignment: Alignment(
                      shown == 1
                          ? 0
                          : ((labelled[at] + 0.5) / shown * 2 - 1).clamp(
                              -1.0,
                              1.0,
                            ),
                      0,
                    ),
                    child: Text(
                      axisText(at),
                      style: small.copyWith(
                        fontWeight: labelled[at] == chosen
                            ? FontWeight.w700
                            : null,
                        color: labelled[at] == chosen ? colors.onSurface : null,
                      ),
                      maxLines: 1,
                      softWrap: false,
                    ),
                  ),
              ],
            ),
          ),
        ),
        if (shown < total) ...[
          const SizedBox(height: AppSpacing.s4),
          Text(
            'Showing the last $shown days of this period',
            style: AppTypography.helper(theme),
          ),
        ],
        if (chosen >= 0 && select != null)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              style: TextButton.styleFrom(
                minimumSize: const Size(AppSpacing.s48, AppSpacing.s48),
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s4),
                foregroundColor: colors.onSurface,
              ),
              onPressed: () => select(null),
              child: const Text('Show period total'),
            ),
          ),
      ],
    );
  }
}

class _Slot extends StatelessWidget {
  const _Slot({
    super.key,
    required this.bar,
    required this.height,
    required this.width,
    required this.color,
    required this.rule,
    required this.selected,
    required this.onTap,
  });

  final DailyBar? bar;
  final double height;
  final double width;
  final Color color;

  /// The colour of the vertical rule marking the selected day.
  final Color? rule;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final data = bar;
    final line = rule;
    final drawing = Stack(
      alignment: Alignment.bottomCenter,
      children: [
        if (line != null)
          Positioned(
            top: 0,
            bottom: 0,
            width: 1,
            child: ColoredBox(color: line.withValues(alpha: 0.5)),
          ),
        Container(
          width: width,
          height: height,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.vertical(
              top: Radius.circular(data == null ? 0 : 3),
            ),
          ),
        ),
      ],
    );
    if (data == null) return drawing;
    return Semantics(
      container: true,
      label: DailyBarChart.barLabel(data),
      selected: selected,
      button: onTap != null,
      onTap: onTap,
      // The whole slot is the day's target, not only its bar.
      child: MetaData(behavior: HitTestBehavior.opaque, child: drawing),
    );
  }
}
