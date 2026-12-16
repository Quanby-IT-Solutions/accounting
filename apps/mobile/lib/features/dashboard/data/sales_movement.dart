import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';

// The figures of the dashboard's "Sales movement" section (RON-423), worked
// out from the server's daily series as the web's report panel does
// (`invoice-report-panel.tsx`): whole-number arithmetic on the cents, never
// a `double` (P05). Dates are Philippine calendar dates (P06).

/// A server amount in whole cents. The report's amounts always have two
/// decimals (`InvoiceReportOverviewSchema`).
BigInt moneyCents(String value) {
  final text = value.trim();
  final negative = text.startsWith('-');
  final digits = negative ? text.substring(1) : text;
  final dot = digits.indexOf('.');
  final whole = dot < 0 ? digits : digits.substring(0, dot);
  final fraction = dot < 0 ? '' : digits.substring(dot + 1);
  final cents = BigInt.parse(
    '$whole${fraction.padRight(2, '0').substring(0, 2)}',
  );
  return negative ? -cents : cents;
}

/// [cents] as a decimal string, for [formatMoney] and `AmountText`.
String centsText(BigInt cents) {
  final digits = cents.abs().toString().padLeft(3, '0');
  final at = digits.length - 2;
  return '${cents.isNegative ? '-' : ''}'
      '${digits.substring(0, at)}.${digits.substring(at)}';
}

String centsMoney(BigInt cents) => formatMoney(centsText(cents));

/// An amount for the chart's axis: `₱1.2M` from ₱1,000 up, in full below.
String axisMoney(BigInt cents) {
  if (cents < BigInt.from(100000)) return centsMoney(cents);
  final pesos = cents ~/ BigInt.from(100);
  const units = ['K', 'M', 'B', 'T'];
  var unit = BigInt.from(1000);
  for (var i = 0; ; i++, unit *= BigInt.from(1000)) {
    // Tenths of the unit, half up.
    final tenths = (pesos * BigInt.from(20) + unit) ~/ (unit * BigInt.two);
    if (tenths < BigInt.from(10000) || i == units.length - 1) {
      return '₱${tenthsLabel(tenths.toInt())}${units[i]}';
    }
  }
}

/// The change from [before] to [now] in tenths of a percent, or null when
/// there is nothing to compare with.
int? salesChange(BigInt now, BigInt before) => before <= BigInt.zero
    ? null
    : ((now - before) * BigInt.from(1000) ~/ before).toInt();

/// A number of tenths without its sign: `125` is `12.5`, `-660` is `66`.
String tenthsLabel(int tenths) {
  final size = tenths.abs();
  final rest = size % 10;
  return '${formatCount(size ~/ 10)}${rest == 0 ? '' : '.$rest'}';
}

/// [part] in hundredths of a percent of [total]; 0 when there is no total.
int portion(BigInt part, BigInt total) =>
    total <= BigInt.zero ? 0 : (part * BigInt.from(10000) ~/ total).toInt();

/// [part] as a percentage of [total] with at most one decimal.
String shareLabel(BigInt part, BigInt total) =>
    tenthsLabel((portion(part, total) + 5) ~/ 10);

enum SalesUnit { day, week, month }

/// Days up to 16, weeks up to 112 days, then months.
SalesUnit salesUnit(BusinessDate from, BusinessDate to) {
  final days = from.daysInclusiveTo(to);
  return days <= 16
      ? SalesUnit.day
      : days <= 112
      ? SalesUnit.week
      : SalesUnit.month;
}

/// One bar: its days, their net sales in cents and their posted invoices.
class SalesBucket {
  const SalesBucket({
    required this.from,
    required this.to,
    required this.net,
    required this.issued,
  });

  final BusinessDate from;
  final BusinessDate to;
  final BigInt net;
  final int issued;
}

BusinessDate _monthEnd(BusinessDate date) =>
    BusinessDate.fromPicked(DateTime.utc(date.year, date.month + 1, 0));

/// The bars of a period. Weeks are counted from its first day.
List<SalesBucket> salesBuckets(
  BusinessDate from,
  BusinessDate to,
  List<ReportDay> daily,
) {
  final unit = salesUnit(from, to);
  final buckets = <SalesBucket>[];
  for (var start = from; start.compareTo(to) <= 0;) {
    final last = switch (unit) {
      SalesUnit.day => start,
      SalesUnit.week => start.daysBefore(-6),
      SalesUnit.month => _monthEnd(start),
    };
    final stop = last.compareTo(to) > 0 ? to : last;
    var net = BigInt.zero;
    var issued = 0;
    for (final day in daily) {
      if (day.date.compareTo(start) < 0 || day.date.compareTo(stop) > 0) {
        continue;
      }
      net += moneyCents(day.netInvoiced);
      issued += day.issuedCount;
    }
    buckets.add(SalesBucket(from: start, to: stop, net: net, issued: issued));
    start = last.daysBefore(-1);
  }
  return buckets;
}

/// The chart of a period: its bars, their names and which may be compared.
class SalesMovement {
  SalesMovement(this.from, this.to, List<ReportDay> daily)
    : unit = salesUnit(from, to),
      buckets = salesBuckets(from, to, daily);

  final BusinessDate from;
  final BusinessDate to;
  final SalesUnit unit;
  final List<SalesBucket> buckets;

  /// The latest bar with sales, shown until another is picked; -1 for none.
  late final int latest = buckets.lastIndexWhere((b) => b.net > BigInt.zero);

  bool _whole(SalesBucket bucket) => switch (unit) {
    SalesUnit.day => true,
    SalesUnit.week => bucket.from.daysInclusiveTo(bucket.to) == 7,
    SalesUnit.month =>
      bucket.from.day == 1 && bucket.to == _monthEnd(bucket.from),
  };

  /// `Nov 2026`, `Dec 2026 (so far)`, `Dec 2025 (part)`, or the days.
  String label(SalesBucket bucket) {
    if (unit != SalesUnit.month) return bucket.from.rangeLabelTo(bucket.to);
    final name = '${monthName(bucket.from)} ${bucket.from.year}';
    if (_whole(bucket)) return name;
    return bucket.to == to ? '$name (so far)' : '$name (part)';
  }

  /// The bar before [index], or null when either is only a part of its week
  /// or month: a part is never compared with a whole.
  SalesBucket? previous(int index) {
    if (index < 1) return null;
    final before = buckets[index - 1];
    return _whole(buckets[index]) && _whole(before) ? before : null;
  }

  /// The change of the bar at [index] in tenths of a percent, or null.
  int? change(int index) {
    final before = previous(index);
    return before == null ? null : salesChange(buckets[index].net, before.net);
  }
}

/// `Dec`.
String monthName(BusinessDate date) => date.label.split(' ').first;

/// The latest month shown, up to the period's last day, and the same days of
/// the month before (`before` is null when the period doesn't hold them).
typedef MonthToDateSales = ({
  BusinessDate from,
  BigInt net,
  ({BusinessDate from, BusinessDate to, BigInt net})? before,
});

MonthToDateSales monthToDateSales(
  BusinessDate from,
  BusinessDate to,
  List<ReportDay> daily,
) {
  BigInt total(BusinessDate first, BusinessDate last) => daily.fold(
    BigInt.zero,
    (sum, day) => day.date.compareTo(first) < 0 || day.date.compareTo(last) > 0
        ? sum
        : sum + moneyCents(day.netInvoiced),
  );
  final monthStart = to.startOfMonth;
  final start = monthStart.compareTo(from) < 0 ? from : monthStart;
  final lastEnd = monthStart.daysBefore(1);
  final lastStart = lastEnd.startOfMonth;
  // A finished month is compared with all of the one before; a day the
  // shorter month doesn't have ends at its last day.
  final lastTo = to == _monthEnd(to) || to.day > lastEnd.day
      ? lastEnd
      : lastStart.daysBefore(1 - to.day);
  return (
    from: start,
    net: total(start, to),
    before: from.compareTo(lastStart) > 0
        ? null
        : (from: lastStart, to: lastTo, net: total(lastStart, lastTo)),
  );
}

/// The day with the highest net sales (the first of equals), or null.
({BusinessDate date, BigInt net})? bestDay(List<ReportDay> daily) {
  ({BusinessDate date, BigInt net})? best;
  for (final day in daily) {
    final net = moneyCents(day.netInvoiced);
    if (net > (best?.net ?? BigInt.zero)) best = (date: day.date, net: net);
  }
  return best;
}

/// Net sales over posted invoices, to the nearest cent; null with none.
BigInt? averageInvoice(ReportTotals totals) {
  if (totals.issuedCount == 0) return null;
  final issued = BigInt.from(totals.issuedCount);
  return (moneyCents(totals.netInvoiced) + issued ~/ BigInt.two) ~/ issued;
}
