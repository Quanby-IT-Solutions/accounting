import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';

/// The payment summary of the report's period (DSH-4), from the
/// `analytics` block of `invoiceReports.overview`: the payments applied to
/// the selected invoices (withholding included), how many have no balance
/// due and how many still have one. Every figure is the server's; the
/// amount stays a decimal string (P05).
class PaymentSummary {
  const PaymentSummary({
    required this.appliedPayments,
    required this.fullySettledCount,
    required this.openBalanceCount,
  });

  final String appliedPayments;
  final int fullySettledCount;
  final int openBalanceCount;
}

/// The three summary figures of [analytics], strictly: anything that is not
/// a decimal string or a whole count makes the whole report "failed". Null
/// when the server sent no `analytics` (an older server): the dashboard then
/// shows no payment summary rather than a figure worked out on the phone.
PaymentSummary? parsePaymentSummary(Object? analytics) {
  if (analytics == null) return null;
  if (analytics is! Map) throw const MalformedReport();
  final applied = analytics['appliedPayments'];
  final settled = analytics['fullySettledCount'];
  final open = analytics['openBalanceCount'];
  if (applied is! String ||
      !isDecimalString(applied) ||
      settled is! int ||
      settled < 0 ||
      open is! int ||
      open < 0) {
    throw const MalformedReport();
  }
  return PaymentSummary(
    appliedPayments: applied,
    fullySettledCount: settled,
    openBalanceCount: open,
  );
}

/// `ownBillingAvailable`: whether this workspace may narrow the report to
/// ESP own billing. Missing (an older server) is false; anything but a
/// boolean is malformed.
bool parseOwnBillingAvailable(Object? value) {
  if (value == null) return false;
  if (value is bool) return value;
  throw const MalformedReport();
}

/// One of the dashboard's quick periods (DSH-4), as the web offers them.
class ReportPreset {
  const ReportPreset(this.label, this.from, this.to);

  final String label;
  final BusinessDate from;
  final BusinessDate to;

  bool matches(ReportFilters filters) =>
      filters.from == from && filters.to == to;
}

/// Month to date, last month, the last 90 days and the last 12 months (365
/// days, RON-412), today included, as the web offers them, each in Philippine dates from [today] (`BusinessDate.todayInManila`).
List<ReportPreset> reportPresets(BusinessDate today) {
  final monthStart = today.startOfMonth;
  final lastMonthEnd = monthStart.daysBefore(1);
  return [
    ReportPreset('Month to date', monthStart, today),
    ReportPreset('Last month', lastMonthEnd.startOfMonth, lastMonthEnd),
    ReportPreset('Last 90 days', today.daysBefore(89), today),
    ReportPreset('Last 12 months', today.daysBefore(364), today),
  ];
}

/// The period chips (RON-376): the web's [reportPresets], with Today and This
/// week (Monday to today) after the month. Philippine dates.
List<ReportPreset> periodChips(BusinessDate today) {
  final [month, ...earlier] = reportPresets(today);
  final weekday = today.toUtcMidnight().weekday;
  return [
    month,
    ReportPreset('Today', today, today),
    ReportPreset('This week', today.daysBefore(weekday - 1), today),
    ...earlier,
  ];
}
