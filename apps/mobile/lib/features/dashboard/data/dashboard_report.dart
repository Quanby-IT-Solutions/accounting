import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/dashboard/data/payment_summary.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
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
  sent('sent', 'Email sent'),
  failed('failed', 'Email failed'),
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
    this.ownBillingOnly = false,
  });

  /// This month so far, in Manila.
  factory ReportFilters.monthToDate([DateTime? now]) {
    final today = BusinessDate.todayInManila(now);
    return ReportFilters(from: today.startOfMonth, to: today);
  }

  /// The period the dashboard opens on (RON-412), as on the web: 365 days
  /// ending today in Manila, inside the report's 366-day limit.
  factory ReportFilters.lastTwelveMonths([DateTime? now]) {
    final today = BusinessDate.todayInManila(now);
    return ReportFilters(from: today.daysBefore(364), to: today);
  }

  final BusinessDate from;
  final BusinessDate to;
  final int? branchId;
  final ReportStatus? status;
  final ReportDelivery? delivery;
  final String search;

  /// Only ESP own billing (DSH-4). Offered only when the server says the
  /// workspace may ask for it (`ownBillingAvailable`); it refuses otherwise.
  final bool ownBillingOnly;

  /// Why this period cannot be asked for, or `null`.
  String? get periodError => reportPeriodError(from, to);

  ReportFilters copyWith({
    BusinessDate? from,
    BusinessDate? to,
    int? Function()? branchId,
    ReportStatus? Function()? status,
    ReportDelivery? Function()? delivery,
    String? search,
    bool? ownBillingOnly,
  }) => ReportFilters(
    from: from ?? this.from,
    to: to ?? this.to,
    branchId: branchId == null ? this.branchId : branchId(),
    status: status == null ? this.status : status(),
    delivery: delivery == null ? this.delivery : delivery(),
    search: search ?? this.search,
    ownBillingOnly: ownBillingOnly ?? this.ownBillingOnly,
  );

  /// The `GET /invoice-reports` query.
  Map<String, String> toQuery() => {
    'from': from.toIso(),
    'to': to.toIso(),
    'branchId': ?branchId?.toString(),
    'status': ?status?.wire,
    'deliveryStatus': ?delivery?.wire,
    if (search.trim().isNotEmpty) 'search': search.trim(),
    if (ownBillingOnly) 'ownBillingOnly': 'true',
  };

  @override
  bool operator ==(Object other) =>
      other is ReportFilters &&
      other.from == from &&
      other.to == to &&
      other.branchId == branchId &&
      other.status == status &&
      other.delivery == delivery &&
      other.search == search &&
      other.ownBillingOnly == ownBillingOnly;

  @override
  int get hashCode =>
      Object.hash(from, to, branchId, status, delivery, search, ownBillingOnly);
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

/// One invoice behind the totals (`InvoiceReportRowSchema`), shown in the
/// preview (DSH-2). Amounts stay decimal strings (P05); the app never sums
/// rows, the totals are the server's.
class ReportRow {
  const ReportRow({
    required this.id,
    required this.invoiceNo,
    required this.issueDate,
    required this.branchName,
    required this.customerName,
    required this.status,
    required this.delivery,
    required this.originalAmount,
    required this.creditAmount,
    required this.netAmount,
    required this.outstanding,
    required this.tenderRefunds,
    required this.includedInTotals,
  });

  final int id;

  /// As the server wrote it: leading zeros are kept. Empty for a draft,
  /// which gets its number when it is posted (RON-418).
  final String invoiceNo;
  final BusinessDate issueDate;
  final String? branchName;
  final String? customerName;
  final ReportStatus status;
  final ReportDelivery delivery;
  final String originalAmount;
  final String creditAmount;
  final String netAmount;
  final String outstanding;

  /// Recorded tender refunds. Shown apart from the net amount: they are
  /// never subtracted from it (M05).
  final String tenderRefunds;

  /// False for drafts, voided or cancelled invoices and historical imports,
  /// which the server leaves out of the amounts.
  final bool includedInTotals;
}

/// One Manila day of the period (`analytics.daily`, DSH-3). The server
/// lists only days with at least one issued invoice. Amounts stay decimal
/// strings (P05).
class ReportDay {
  const ReportDay({
    required this.date,
    required this.netInvoiced,
    required this.appliedPayments,
    required this.issuedCount,
  });

  final BusinessDate date;
  final String netInvoiced;

  /// Settled on that day's invoices, including withholding.
  final String appliedPayments;
  final int issuedCount;
}

/// One of the customers with the highest net sales
/// (`analytics.topCustomers`, RON-423).
class ReportCustomer {
  const ReportCustomer({
    required this.name,
    required this.netInvoiced,
    required this.issuedCount,
  });

  /// Null when the invoices carry no customer name.
  final String? name;
  final String netInvoiced;
  final int issuedCount;
}

typedef ReportChannelTotals = ({int issuedCount, String netInvoiced});

typedef ReportDeliveryCounts = ({
  int emailSent,
  int emailPending,
  int emailFailed,
  int received,
  int qrViewed,
  int? invoiceViewed,
});

/// The server's settlement figures and per-day series for the period
/// (`analytics`, DSH-3). Older servers leave it out.
class ReportAnalytics {
  const ReportAnalytics({
    required this.appliedPayments,
    required this.fullySettledCount,
    required this.openBalanceCount,
    required this.daily,
    this.topCustomers,
    this.salesChannels,
    this.delivery,
  });

  final String appliedPayments;
  final int fullySettledCount;
  final int openBalanceCount;

  /// In date order, one entry per day, at most [maxReportDays].
  final List<ReportDay> daily;

  /// Highest first, at most [maxTopCustomers]; null when an older server
  /// sent none.
  final List<ReportCustomer>? topCustomers;

  final Map<InvoiceSalesChannel, ReportChannelTotals>? salesChannels;
  final ReportDeliveryCounts? delivery;
}

/// The most customers the server lists in `analytics.topCustomers`.
const maxTopCustomers = 5;

class DashboardReport {
  const DashboardReport({
    required this.generatedAt,
    required this.totals,
    this.analytics,
    this.rows = const [],
    this.rowLimit = previewRowLimit,
    this.truncated = false,
    this.payment,
    this.ownBillingAvailable = false,
  });

  final DateTime generatedAt;
  final ReportTotals totals;

  /// The payment summary (DSH-4), from the report's `analytics`; null when
  /// the server sent none.
  final PaymentSummary? payment;

  /// Whether this workspace may narrow the report to ESP own billing (DSH-4).
  final bool ownBillingAvailable;

  /// Null when the server sent none: the dashboard then draws no chart.
  final ReportAnalytics? analytics;

  /// The first matching invoices, at most [rowLimit] (DSH-2). They come from
  /// the same request, and so the same filters, as [totals].
  final List<ReportRow> rows;
  final int rowLimit;

  /// More invoices match than [rows] holds.
  final bool truncated;
}

/// The most rows the server previews (`INVOICE_REPORT_PREVIEW_LIMIT`).
const previewRowLimit = 100;

/// The most invoices one CSV may hold (`INVOICE_REPORT_EXPORT_LIMIT`). Above
/// it the app asks for a narrower range and sends nothing.
const csvExportLimit = 10000;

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

  final rowLimit = body['rowLimit'];
  final truncated = body['truncated'];
  final rows = body['rows'];
  if (rowLimit is! int ||
      rowLimit < 1 ||
      rowLimit > previewRowLimit ||
      truncated is! bool ||
      rows is! List ||
      rows.length > rowLimit) {
    throw const MalformedReport();
  }

  return DashboardReport(
    rowLimit: rowLimit,
    truncated: truncated,
    rows: [for (final row in rows) parseReportRow(row)],
    payment: parsePaymentSummary(body['analytics']),
    ownBillingAvailable: parseOwnBillingAvailable(body['ownBillingAvailable']),
    generatedAt: generatedAt,
    analytics: body['analytics'] == null
        ? null
        : parseReportAnalytics(body['analytics']),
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

/// The analytics block, strictly: a figure that is not a decimal string, a
/// date that is not one, a day listed twice or more days than a period can
/// hold makes the whole report "failed".
ReportAnalytics parseReportAnalytics(Object? analytics) {
  if (analytics is! Map) throw const MalformedReport();
  String money(Map<Object?, Object?> from, String key) {
    final value = from[key];
    if (value is String && isDecimalString(value)) return value;
    throw const MalformedReport();
  }

  int count(Map<Object?, Object?> from, String key) {
    final value = from[key];
    if (value is int && value >= 0) return value;
    throw const MalformedReport();
  }

  final daily = analytics['daily'];
  if (daily is! List || daily.length > maxReportDays) {
    throw const MalformedReport();
  }
  final days = <ReportDay>[];
  final seen = <BusinessDate>{};
  for (final day in daily) {
    if (day is! Map) throw const MalformedReport();
    final issueDate = day['issueDate'];
    final date = issueDate is String ? BusinessDate.tryParse(issueDate) : null;
    final issued = day['issuedCount'];
    if (date == null || !seen.add(date) || issued is! int || issued < 1) {
      throw const MalformedReport();
    }
    days.add(
      ReportDay(
        date: date,
        netInvoiced: money(day, 'netInvoiced'),
        appliedPayments: money(day, 'appliedPayments'),
        issuedCount: issued,
      ),
    );
  }
  days.sort((a, b) => a.date.compareTo(b.date));
  final top = analytics['topCustomers'];
  if (top != null && (top is! List || top.length > maxTopCustomers)) {
    throw const MalformedReport();
  }
  ReportCustomer customer(Object? row) {
    if (row is! Map) throw const MalformedReport();
    final name = row['customerName'];
    final issued = row['issuedCount'];
    if (name is! String? || issued is! int || issued < 1) {
      throw const MalformedReport();
    }
    return ReportCustomer(
      name: name,
      netInvoiced: money(row, 'netInvoiced'),
      issuedCount: issued,
    );
  }

  final channelRows = analytics['salesChannels'];
  Map<InvoiceSalesChannel, ReportChannelTotals>? salesChannels;
  if (channelRows != null) {
    if (channelRows is! List ||
        channelRows.length > InvoiceSalesChannel.values.length) {
      throw const MalformedReport();
    }
    salesChannels = {};
    for (final row in channelRows) {
      if (row is! Map) throw const MalformedReport();
      final channel = switch (row['salesChannel']) {
        'online' => InvoiceSalesChannel.online,
        'physical' => InvoiceSalesChannel.physical,
        'unclassified' => InvoiceSalesChannel.unclassified,
        _ => throw const MalformedReport(),
      };
      if (salesChannels.containsKey(channel)) throw const MalformedReport();
      salesChannels[channel] = (
        issuedCount: count(row, 'issuedCount'),
        netInvoiced: money(row, 'netInvoiced'),
      );
    }
  }
  final delivery = analytics['delivery'];
  if (delivery != null && delivery is! Map) throw const MalformedReport();

  return ReportAnalytics(
    appliedPayments: money(analytics, 'appliedPayments'),
    fullySettledCount: count(analytics, 'fullySettledCount'),
    openBalanceCount: count(analytics, 'openBalanceCount'),
    daily: days,
    topCustomers: top is List ? [for (final row in top) customer(row)] : null,
    salesChannels: salesChannels,
    delivery: delivery is Map
        ? (
            emailSent: count(delivery, 'emailSent'),
            emailPending: count(delivery, 'emailPending'),
            emailFailed: count(delivery, 'emailFailed'),
            received: count(delivery, 'received'),
            qrViewed: count(delivery, 'qrViewed'),
            invoiceViewed: delivery['invoiceViewed'] == null
                ? null
                : count(delivery, 'invoiceViewed'),
          )
        : null,
  );
}

/// One preview row, strictly: anything unexpected makes the whole report
/// "failed" rather than showing a guess.
ReportRow parseReportRow(Object? row) {
  if (row is! Map) throw const MalformedReport();
  String money(String key) {
    final value = row[key];
    if (value is String && isDecimalString(value)) return value;
    throw const MalformedReport();
  }

  String? optionalText(String key) {
    final value = row[key];
    if (value == null || value is String) return value as String?;
    throw const MalformedReport();
  }

  final id = row['id'];
  final invoiceNo = row['invoiceNo'];
  final issueDate = row['issueDate'] is String
      ? BusinessDate.tryParse(row['issueDate'] as String)
      : null;
  final status = ReportStatus.values
      .where((s) => s.wire == row['status'])
      .firstOrNull;
  final delivery = ReportDelivery.values
      .where((d) => d.wire == row['deliveryStatus'])
      .firstOrNull;
  final included = row['includedInTotals'];
  if (id is! int ||
      id <= 0 ||
      invoiceNo is! String ||
      issueDate == null ||
      status == null ||
      delivery == null ||
      included is! bool) {
    throw const MalformedReport();
  }
  return ReportRow(
    id: id,
    invoiceNo: invoiceNo,
    issueDate: issueDate,
    branchName: optionalText('branchName'),
    customerName: optionalText('customerName'),
    status: status,
    delivery: delivery,
    originalAmount: money('originalAmount'),
    creditAmount: money('creditAmount'),
    netAmount: money('netAmount'),
    outstanding: money('outstanding'),
    tenderRefunds: money('tenderRefunds'),
    includedInTotals: included,
  );
}

/// The server's CSV of the report (`invoiceReports.exportCsv`, DSH-2): the
/// exact bytes it wrote, unchanged.
class CsvExport {
  const CsvExport({
    required this.fileName,
    required this.bytes,
    required this.rowCount,
  });

  final String fileName;
  final Uint8List bytes;
  final int rowCount;
}

/// The server answered something that is not a CSV export.
class MalformedCsvExport implements Exception {
  const MalformedCsvExport();
}

CsvExport parseCsvExport(Object? body) {
  if (body is! Map) throw const MalformedCsvExport();
  final fileName = body['fileName'];
  final mimeType = body['mimeType'];
  final encoded = body['bodyBase64'];
  final rowCount = body['rowCount'];
  if (fileName is! String ||
      mimeType != 'text/csv' ||
      encoded is! String ||
      rowCount is! int ||
      rowCount < 0 ||
      rowCount > csvExportLimit) {
    throw const MalformedCsvExport();
  }
  final Uint8List bytes;
  try {
    bytes = base64Decode(encoded);
  } on FormatException {
    throw const MalformedCsvExport();
  }
  return CsvExport(fileName: fileName, bytes: bytes, rowCount: rowCount);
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

  /// `invoiceReports.exportCsv` (`GET /invoice-reports/csv`) with the same
  /// query as [overview], so the file matches the totals and the preview.
  /// Up to 10,000 rows travel as base64 JSON, so this request alone waits
  /// up to a minute. A refusal is 403, audited by the server.
  Future<CsvExport> exportCsv(ReportFilters filters) async {
    final response = await _dio.get<Object?>(
      ApiConstants.invoiceReportsCsv,
      queryParameters: filters.toQuery(),
      options: Options(
        headers: {'Cache-Control': 'no-store'},
        receiveTimeout: const Duration(seconds: 60),
      ),
    );
    return parseCsvExport(response.data);
  }
}

@riverpod
DashboardRepository dashboardRepository(Ref ref) =>
    DashboardRepository(ref.watch(dioProvider));
