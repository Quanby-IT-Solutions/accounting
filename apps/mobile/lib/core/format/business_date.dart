/// Business dates (P06, DSH-1).
///
/// Business issue and report dates are Asia/Manila calendar dates
/// (`YYYY-MM-DD`). The Philippines keeps UTC+8 all year (no daylight saving),
/// so "today in Manila" is the UTC instant plus eight hours, whatever the
/// phone's own time zone. Instants such as `generatedAt` are a different
/// field: shown converted to Manila time and labelled so.
library;

const _manilaOffset = Duration(hours: 8);

const _months = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', //
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/// A calendar date with no time and no zone.
class BusinessDate implements Comparable<BusinessDate> {
  const BusinessDate._(this.year, this.month, this.day);

  final int year;
  final int month;
  final int day;

  /// Today's date in Manila at the instant [now] (default: the device
  /// clock's instant; only the instant is used, never its zone).
  factory BusinessDate.todayInManila([DateTime? now]) {
    final manila = (now ?? DateTime.now()).toUtc().add(_manilaOffset);
    return BusinessDate._(manila.year, manila.month, manila.day);
  }

  /// A real calendar date, or `null` (`2026-02-30` is not one).
  static BusinessDate? tryCreate(int year, int month, int day) {
    if (year < 1 || month < 1 || month > 12 || day < 1) return null;
    final probe = DateTime.utc(year, month, day);
    if (probe.year != year || probe.month != month || probe.day != day) {
      return null;
    }
    return BusinessDate._(year, month, day);
  }

  /// Strict `YYYY-MM-DD` of a real date, or `null`.
  static BusinessDate? tryParse(String value) {
    final match = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(value);
    if (match == null) return null;
    return tryCreate(
      int.parse(match.group(1)!),
      int.parse(match.group(2)!),
      int.parse(match.group(3)!),
    );
  }

  /// The first day of this date's month.
  BusinessDate get startOfMonth => BusinessDate._(year, month, 1);

  /// The calendar date [days] before this one.
  BusinessDate daysBefore(int days) =>
      BusinessDate.fromPicked(toUtcMidnight().subtract(Duration(days: days)));

  /// `YYYY-MM-DD`, as the API takes it.
  String toIso() =>
      '${year.toString().padLeft(4, '0')}-${month.toString().padLeft(2, '0')}-'
      '${day.toString().padLeft(2, '0')}';

  /// `Dec 10, 2026`.
  String get label => '${_months[month - 1]} $day, $year';

  /// The period from this date to [other], without repeating what the two
  /// share: `Dec 1 – 15, 2026`, `Nov 20 – Dec 5, 2026`, or both in full.
  String rangeLabelTo(BusinessDate other) {
    if (this == other) return label;
    if (year != other.year) return '$label – ${other.label}';
    final from = '${_months[month - 1]} $day';
    return month == other.month
        ? '$from – ${other.day}, $year'
        : '$from – ${other.label}';
  }

  /// The same calendar day as a UTC midnight, for date pickers.
  DateTime toUtcMidnight() => DateTime.utc(year, month, day);

  /// From a date picker's day (its year, month and day only).
  factory BusinessDate.fromPicked(DateTime picked) =>
      BusinessDate._(picked.year, picked.month, picked.day);

  /// Calendar days from this date to [other], counting both.
  int daysInclusiveTo(BusinessDate other) =>
      other.toUtcMidnight().difference(toUtcMidnight()).inDays + 1;

  @override
  int compareTo(BusinessDate other) => toIso().compareTo(other.toIso());

  @override
  bool operator ==(Object other) =>
      other is BusinessDate && other.toIso() == toIso();

  @override
  int get hashCode => toIso().hashCode;

  @override
  String toString() => toIso();
}

/// The longest report period the server accepts (calendar days).
const maxReportDays = 366;

/// Why [from]–[to] cannot be asked for, or `null` when it can: the end
/// before the start, or longer than [maxReportDays] (the server's rule,
/// checked first so the request is never sent).
String? reportPeriodError(BusinessDate from, BusinessDate to) {
  final days = from.daysInclusiveTo(to);
  if (days < 1) return 'The end date is before the start date.';
  if (days > maxReportDays) {
    return 'Choose a period of 1 to $maxReportDays days. This one is $days days.';
  }
  return null;
}

/// An instant (`generatedAt`) as Manila wall time: `Dec 10, 2026, 7:47 AM`.
String formatManilaInstant(DateTime instant) {
  final manila = instant.toUtc().add(_manilaOffset);
  return '${_months[manila.month - 1]} ${manila.day}, ${manila.year}, '
      '${_clock(manila)}';
}

/// The web's long form (`dateStyle: "long"`), `December 17, 2026 at 9:05 AM`
/// (RON-398).
String formatManilaInstantLong(DateTime instant) {
  final manila = instant.toUtc().add(_manilaOffset);
  return '${_longMonths[manila.month - 1]} ${manila.day}, ${manila.year} at '
      '${_clock(manila)}';
}

String _clock(DateTime manila) {
  final hour12 = manila.hour % 12 == 0 ? 12 : manila.hour % 12;
  final minute = manila.minute.toString().padLeft(2, '0');
  return '$hour12:$minute ${manila.hour < 12 ? 'AM' : 'PM'}';
}

const _longMonths = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
