import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'dashboard_report.g.dart';

/// Invoice statuses the report filters by (`InvoiceReportStatusSchema`).
enum ReportStatus {
  draft('draft', 'Draft'),
  posted('posted', 'Posted'),
  paid('paid', 'Paid'),
  partiallyPaid('partially_paid', 'Partially paid'),
  voided('voided', 'Voided'),
  refunded('refunded', 'Refunded'),
  cancelled('cancelled', 'Cancelled');

  const ReportStatus(this.wire, this.label);
  final String wire;
  final String label;
}

/// Delivery states the report filters by (`InvoiceReportDeliverySchema`).
/// "Sent" is what the server can confirm: SMTP accepted the message, not
/// that it reached the inbox.
enum ReportDelivery {
  notSent('not_sent', 'No recorded send'),
  pending('pending', 'Send attempt pending'),
  sent('sent', 'SMTP accepted'),
  failed('failed', 'Send failed'),
  unknown('unknown', 'Unknown (legacy)');

  const ReportDelivery(this.wire, this.label);
  final String wire;
  final String label;
}

/// What the dashboard asks for. The company and branch come from the
/// workspace headers; [branchId] only narrows "All branches" to one branch.
class ReportFilters {
  const ReportFilters({
    required this.from,
    required this.to,
    this.branchId,
    this.status,
    this.delivery,
    this.search = '',
  });

  /// This month so far, in Manila.
  factory ReportFilters.monthToDate([DateTime? now]) {
    final today = BusinessDate.todayInManila(now);
    return ReportFilters(from: today.startOfMonth, to: today);
  }

  final BusinessDate from;
  final BusinessDate to;
  final int? branchId;
  final ReportStatus? status;
  final ReportDelivery? delivery;
  final String search;

  /// Why this period cannot be asked for, or `null`.
  String? get periodError => reportPeriodError(from, to);

  ReportFilters copyWith({
    BusinessDate? from,
    BusinessDate? to,
    int? Function()? branchId,
    ReportStatus? Function()? status,
    ReportDelivery? Function()? delivery,
    String? search,
  }) => ReportFilters(
    from: from ?? this.from,
    to: to ?? this.to,
    branchId: branchId == null ? this.branchId : branchId(),
    status: status == null ? this.status : status(),
    delivery: delivery == null ? this.delivery : delivery(),
    search: search ?? this.search,
  );

  /// The `GET /invoice-reports` query.
  Map<String, String> toQuery() => {
    'from': from.toIso(),
    'to': to.toIso(),
    'branchId': ?branchId?.toString(),
    'status': ?status?.wire,
    'deliveryStatus': ?delivery?.wire,
    if (search.trim().isNotEmpty) 'search': search.trim(),
  };

  @override
  bool operator ==(Object other) =>
      other is ReportFilters &&
      other.from == from &&
      other.to == to &&
      other.branchId == branchId &&
      other.status == status &&
      other.delivery == delivery &&
      other.search == search;

  @override
  int get hashCode => Object.hash(from, to, branchId, status, delivery, search);
}

/// The server's totals for the period (`InvoiceReportTotalsSchema`). Amounts
/// stay decimal strings (P05); nothing here is computed on the device.
class ReportTotals {
  const ReportTotals({
    required this.recordCount,
    required this.issuedCount,
    required this.draftCount,
    required this.voidedCount,
    required this.cancelledCount,
    required this.originalInvoiced,
    required this.credits,
    required this.netInvoiced,
    required this.outstanding,
    required this.tenderRefunds,
  });

  final int recordCount;
  final int issuedCount;
  final int draftCount;
  final int voidedCount;
  final int cancelledCount;
  final String originalInvoiced;
  final String credits;
  final String netInvoiced;
  final String outstanding;
  final String tenderRefunds;
}

class DashboardReport {
  const DashboardReport({required this.generatedAt, required this.totals});

  final DateTime generatedAt;
  final ReportTotals totals;
}

/// The server answered something that is not a report. Shown as "failed",
/// never as numbers.
class MalformedReport implements Exception {
  const MalformedReport();
}

DashboardReport parseDashboardReport(Object? body) {
  if (body is! Map) throw const MalformedReport();
  final totals = body['totals'];
  final generatedAt = DateTime.tryParse('${body['generatedAt']}');
  if (totals is! Map || generatedAt == null) throw const MalformedReport();
  int count(String key) {
    final value = totals[key];
    if (value is int && value >= 0) return value;
    throw const MalformedReport();
  }

  String money(String key) {
    final value = totals[key];
    if (value is String && isDecimalString(value)) return value;
    throw const MalformedReport();
  }

  return DashboardReport(
    generatedAt: generatedAt,
    totals: ReportTotals(
      recordCount: count('recordCount'),
      issuedCount: count('issuedCount'),
      draftCount: count('draftCount'),
      voidedCount: count('voidedCount'),
      cancelledCount: count('cancelledCount'),
      originalInvoiced: money('originalInvoiced'),
      credits: money('credits'),
      netInvoiced: money('netInvoiced'),
      outstanding: money('outstanding'),
      tenderRefunds: money('tenderRefunds'),
    ),
  );
}

/// `invoiceReports.overview` (`GET /invoice-reports`). The server checks the
/// page grant, the workspace and the period again, and audits a refusal.
class DashboardRepository {
  DashboardRepository(this._dio);

  final Dio _dio;

  Future<DashboardReport> overview(ReportFilters filters) async {
    final response = await _dio.get<Object?>(
      ApiConstants.invoiceReports,
      queryParameters: filters.toQuery(),
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseDashboardReport(response.data);
  }
}

@riverpod
DashboardRepository dashboardRepository(Ref ref) =>
    DashboardRepository(ref.watch(dioProvider));
