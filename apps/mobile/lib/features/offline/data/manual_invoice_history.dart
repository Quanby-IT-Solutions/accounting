import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'manual_invoice_history.g.dart';

/// Where a manual invoice record comes from (OFF-5, M25). The two never share
/// an identity: a paper register record is its own row, a legacy manual
/// invoice is a `sales_invoice` with a paper serial.
enum ManualRecordKind {
  /// `downtime_paper_invoices`: the report-only paper register.
  paperRegister('paper', 'Paper register'),

  /// `sales_invoice.manual_serial`: a legacy manual invoice.
  legacy('legacy', 'Legacy manual invoice');

  const ManualRecordKind(this.wire, this.label);
  final String wire;
  final String label;
}

/// One read-only manual invoice record. Money stays the server's decimal
/// strings (P05); nothing is computed on the phone.
class ManualInvoiceRecord {
  const ManualInvoiceRecord({
    required this.kind,
    required this.id,
    required this.serial,
    required this.status,
    required this.total,
    this.date,
    this.instant,
    this.invoiceNo,
    this.grossAmount,
    this.customerName,
    this.customerTin,
    this.vatable,
    this.vat,
    this.exempt,
    this.zeroRated,
    this.downtimeReason,
    this.downtimeFrom,
    this.downtimeTo,
    this.recordedBy,
    this.recordedAt,
  });

  final ManualRecordKind kind;

  /// The server's ID in its own table (paper register or `sales_invoice`).
  final int id;

  /// The paper serial: the booklet serial, or the manual serial.
  final String serial;
  final String status;

  /// Net (legacy) or total (paper register), as a decimal string.
  final String total;

  /// The calendar date printed on the paper, or the legacy transaction date.
  final BusinessDate? date;

  /// A paper register record saved with its UTC timestamp instead of a date.
  final DateTime? instant;

  /// Legacy only: the recorded invoice reference.
  final String? invoiceNo;
  final String? grossAmount;
  final String? customerName;
  final String? customerTin;
  final String? vatable;
  final String? vat;
  final String? exempt;
  final String? zeroRated;
  final String? downtimeReason;
  final String? downtimeFrom;
  final String? downtimeTo;
  final String? recordedBy;
  final DateTime? recordedAt;

  /// The route key: `paper-7`, `legacy-12`.
  String get key => '${kind.wire}-$id';

  /// The date shown for the record.
  String get dateLabel {
    if (date != null) return date!.label;
    if (instant != null) return '${formatManilaInstant(instant!)} (Manila)';
    return 'No date recorded';
  }
}

/// The history of one period: the workspace branch's legacy rows and, in All
/// branches only, the paper register (it has no verified branch).
class ManualInvoiceHistory {
  const ManualInvoiceHistory({
    required this.legacy,
    required this.paperRegister,
    required this.paperInScope,
  });

  final List<ManualInvoiceRecord> legacy;
  final List<ManualInvoiceRecord> paperRegister;

  /// Whether the paper register was read (All branches only).
  final bool paperInScope;

  bool get isEmpty => legacy.isEmpty && paperRegister.isEmpty;

  ManualInvoiceRecord? find(String key) {
    for (final record in [...paperRegister, ...legacy]) {
      if (record.key == key) return record;
    }
    return null;
  }
}

String? _text(Object? value) =>
    value is String && value.trim().isNotEmpty ? value.trim() : null;

String _money(Object? value) {
  final text = value is String ? value.trim() : '';
  if (!isDecimalString(text)) {
    throw FormatException('Not a decimal amount', value);
  }
  return text;
}

String? _optionalMoney(Object? value) =>
    value == null || value == '' ? null : _money(value);

/// `GET /einvoice/manual-invoices` rows (`ManualInvoiceRowSchema`).
List<ManualInvoiceRecord> parseLegacyManualInvoices(Object? data) {
  if (data is! List) throw const FormatException('Not a list');
  return [
    for (final row in data.whereType<Map<String, dynamic>>())
      if (row['id'] is int)
        ManualInvoiceRecord(
          kind: ManualRecordKind.legacy,
          id: row['id'] as int,
          serial: _text(row['manualSerial']) ?? 'No serial recorded',
          invoiceNo: _text(row['invoiceNo']),
          status: _text(row['status']) ?? 'unknown',
          date: _text(row['transactionDate']) == null
              ? null
              : BusinessDate.tryParse(row['transactionDate'] as String),
          grossAmount: _money(row['grossAmount']),
          total: _money(row['netAmount']),
          downtimeReason: _text(row['downtimeReason']),
          downtimeFrom: _text(row['downtimeFrom']),
          downtimeTo: _text(row['downtimeTo']),
        ),
  ];
}

/// The paper register rows of a downtime report (`DowntimeReportSchema`):
/// only rows carrying a `paperRecordId`. Offline rows and legacy rows in the
/// report are left out (legacy rows come from [parseLegacyManualInvoices]).
List<ManualInvoiceRecord> parsePaperRegister(Object? data) {
  if (data is! Map<String, dynamic> || data['rows'] is! List) {
    throw const FormatException('Not a downtime report');
  }
  final records = <ManualInvoiceRecord>[];
  for (final row in (data['rows'] as List).whereType<Map<String, dynamic>>()) {
    final id = row['paperRecordId'];
    if (id is! int || id <= 0 || row['source'] != 'paper') continue;
    final created = _text(row['offlineCreatedAt']);
    final date = created == null ? null : BusinessDate.tryParse(created);
    records.add(
      ManualInvoiceRecord(
        kind: ManualRecordKind.paperRegister,
        id: id,
        serial: _text(row['provisionalNumber']) ?? 'No serial recorded',
        status: _text(row['status']) ?? 'recorded',
        date: date,
        instant: date == null && created != null
            ? DateTime.tryParse(created)
            : null,
        customerName: _text(row['customerName']),
        customerTin: _text(row['customerTin']),
        vatable: _optionalMoney(row['vatable']),
        vat: _optionalMoney(row['vat']),
        exempt: _optionalMoney(row['exempt']),
        zeroRated: _optionalMoney(row['zeroRated']),
        total: _money(row['total']),
        recordedBy: _text(row['issuedBy']),
        recordedAt: _text(row['syncedAt']) == null
            ? null
            : DateTime.tryParse(row['syncedAt'] as String),
      ),
    );
  }
  return records;
}

/// The manual invoice reads (OFF-5). Every read is fresh (`no-store`), never
/// cached; the server checks the page grant and audits a refusal.
class ManualInvoiceHistoryRepository {
  ManualInvoiceHistoryRepository(this._dio);

  final Dio _dio;

  static final _noStore = Options(headers: {'Cache-Control': 'no-store'});

  Map<String, String> _period(BusinessDate from, BusinessDate to) => {
    'from': from.toIso(),
    'to': to.toIso(),
  };

  Future<List<ManualInvoiceRecord>> legacy(
    BusinessDate from,
    BusinessDate to,
  ) async {
    final response = await _dio.get<Object?>(
      ApiConstants.manualInvoices,
      queryParameters: _period(from, to),
      options: _noStore,
    );
    return parseLegacyManualInvoices(response.data);
  }

  Future<List<ManualInvoiceRecord>> paperRegister(
    BusinessDate from,
    BusinessDate to,
  ) async {
    final response = await _dio.get<Object?>(
      ApiConstants.downtimeInvoices,
      queryParameters: _period(from, to),
      options: _noStore,
    );
    return parsePaperRegister(response.data);
  }

  /// The server-rendered copy of a paper register record, exactly as sent.
  /// Not an original scan. The server refuses a concrete branch (403).
  Future<Uint8List> paperCopy(int id) async {
    final response = await _dio.get<List<int>>(
      '${ApiConstants.downtimePaperInvoices}/$id/copy',
      options: Options(
        responseType: ResponseType.bytes,
        headers: {'Cache-Control': 'no-store'},
      ),
    );
    final bytes = Uint8List.fromList(response.data ?? const []);
    if (bytes.length < 5 || String.fromCharCodes(bytes.take(5)) != '%PDF-') {
      throw const FormatException('Not a PDF');
    }
    return bytes;
  }
}

@riverpod
ManualInvoiceHistoryRepository manualInvoiceHistoryRepository(Ref ref) =>
    ManualInvoiceHistoryRepository(ref.watch(dioProvider));
