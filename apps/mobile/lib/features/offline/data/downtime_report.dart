import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/dashboard/data/csv_safety.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'downtime_report.g.dart';

/// Where a downtime report row comes from (M27). Each keeps its own label.
enum DowntimeSource {
  offline('Offline draft'),
  paperRegister('Paper register'),
  legacyManual('Legacy manual invoice');

  const DowntimeSource(this.label);
  final String label;
}

/// One row of the server's downtime report. Money stays the server's decimal
/// strings (P05), and serials are shown unchanged (P07).
class DowntimeReportRow {
  const DowntimeReportRow({
    required this.id,
    required this.source,
    required this.provisionalNumber,
    required this.created,
    required this.vatable,
    required this.vat,
    required this.exempt,
    required this.zeroRated,
    required this.total,
    required this.status,
    this.finalNumber,
    this.syncedAt,
    this.deviceId,
    this.issuedBy,
    this.customerName,
    this.noticeNumber,
    this.customerTin,
    this.paperRecordId,
  });

  final String id;
  final DowntimeSource source;
  final String provisionalNumber;
  final String? finalNumber;

  /// The server's value: a `YYYY-MM-DD` date stays date-only; anything else
  /// is an exact UTC instant.
  final String created;
  final DateTime? syncedAt;
  final String? deviceId;
  final String? issuedBy;
  final String? customerName;
  final String? customerTin;

  /// The paper register record behind the row, which has a non-posting
  /// copy; `null` for every other row.
  final int? paperRecordId;
  final String vatable;
  final String vat;
  final String exempt;
  final String zeroRated;
  final String total;
  final String status;
  final String? noticeNumber;

  static final _day = RegExp(r'^\d{4}-\d{2}-\d{2}$');

  /// True when the evidence only has a calendar date (never given a time).
  bool get dateOnly => _day.hasMatch(created);

  /// The date as recorded: a date-only value as its date, an instant in
  /// Manila time. No time is ever invented for a date-only value.
  String get createdLabel {
    if (dateOnly) return BusinessDate.tryParse(created)?.label ?? created;
    final instant = DateTime.tryParse(created);
    return instant == null ? created : formatManilaInstant(instant);
  }
}

/// The server's totals for the rows shown.
class DowntimeTotals {
  const DowntimeTotals({
    required this.count,
    required this.vatable,
    required this.vat,
    required this.exempt,
    required this.zeroRated,
    required this.total,
  });

  final int count;
  final String vatable;
  final String vat;
  final String exempt;
  final String zeroRated;
  final String total;
}

class DowntimeReport {
  const DowntimeReport({required this.rows, required this.totals});

  final List<DowntimeReportRow> rows;
  final DowntimeTotals totals;
}

/// The filters one report and its export share.
class DowntimeReportFilters {
  const DowntimeReportFilters(this.from, this.to, {this.deviceOrUser = ''});

  final BusinessDate from;
  final BusinessDate to;
  final String deviceOrUser;

  Map<String, String> get query => {
    'from': from.toIso(),
    'to': to.toIso(),
    if (deviceOrUser.trim().isNotEmpty) 'deviceOrUser': deviceOrUser.trim(),
  };

  @override
  bool operator ==(Object other) =>
      other is DowntimeReportFilters &&
      other.from == from &&
      other.to == to &&
      other.deviceOrUser.trim() == deviceOrUser.trim();

  @override
  int get hashCode => Object.hash(from, to, deviceOrUser.trim());
}

String _string(Object? value) {
  if (value is String) return value;
  throw const FormatException('Expected a string');
}

/// A decimal string; a number is refused (P05).
String _money(Object? value) {
  if (value is String && RegExp(r'^-?\d+(\.\d+)?$').hasMatch(value)) {
    return value;
  }
  throw const FormatException('Expected a decimal string');
}

String? _text(Object? value) => value is String ? value : null;

DowntimeSource _source(Map<String, dynamic> row) {
  final id = _string(row['id']);
  if (row['source'] == 'offline') return DowntimeSource.offline;
  if (id.startsWith('manual-paper:')) return DowntimeSource.legacyManual;
  return DowntimeSource.paperRegister;
}

/// The web's `paperCopyPath` rule: a positive ID on a `paper` row.
int? _paperRecordId(Map<String, dynamic> row) {
  final id = row['paperRecordId'];
  return row['source'] == 'paper' && id is int && id > 0 ? id : null;
}

/// Parses `GET /einvoice/downtime-invoices`.
DowntimeReport parseDowntimeReport(Object? data) {
  if (data is! Map<String, dynamic> ||
      data['rows'] is! List ||
      data['totals'] is! Map<String, dynamic>) {
    throw const FormatException('Expected a report');
  }
  final totals = data['totals'] as Map<String, dynamic>;
  final count = totals['count'];
  if (count is! int) throw const FormatException('Expected a count');
  return DowntimeReport(
    rows: [
      for (final row in (data['rows'] as List).cast<Map<String, dynamic>>())
        DowntimeReportRow(
          id: _string(row['id']),
          source: _source(row),
          provisionalNumber: _string(row['provisionalNumber']),
          finalNumber: _text(row['finalNumber']),
          created: _string(row['offlineCreatedAt']),
          syncedAt: row['syncedAt'] is String
              ? DateTime.tryParse(row['syncedAt'] as String)
              : null,
          deviceId: _text(row['deviceId']),
          issuedBy: _text(row['issuedBy']),
          customerName: _text(row['customerName']),
          customerTin: _text(row['customerTin']),
          paperRecordId: _paperRecordId(row),
          vatable: _money(row['vatable']),
          vat: _money(row['vat']),
          exempt: _money(row['exempt']),
          zeroRated: _money(row['zeroRated']),
          total: _money(row['total']),
          status: _string(row['status']),
          noticeNumber: _text(row['noticeNumber']),
        ),
    ],
    totals: DowntimeTotals(
      count: count,
      vatable: _money(totals['vatable']),
      vat: _money(totals['vat']),
      exempt: _money(totals['exempt']),
      zeroRated: _money(totals['zeroRated']),
      total: _money(totals['total']),
    ),
  );
}

/// An export file as the server made it.
class DowntimeExportFile {
  const DowntimeExportFile(this.filename, this.bytes);

  final String filename;
  final Uint8List bytes;
}

/// Why an export CSV is refused before it is shared.
enum DowntimeCsvRejection { malformed, rowCount, unsafeCell }

/// Checks the server's downtime CSV: strict UTF-8, well-formed, exactly
/// [rowCount] data rows (the report the user is looking at, with the same
/// filters), and no cell that could run as a spreadsheet formula. A cell
/// that is a plain decimal (an amount) is allowed to start with `-`.
DowntimeCsvRejection? checkDowntimeCsv(Uint8List bytes, int rowCount) {
  final String text;
  try {
    text = const Utf8Decoder(allowMalformed: false).convert(bytes);
  } on FormatException {
    return DowntimeCsvRejection.malformed;
  }
  final records = parseCsv(text.startsWith('﻿') ? text.substring(1) : text);
  if (records == null) return DowntimeCsvRejection.malformed;
  final header = records.indexWhere(
    (record) => record.isNotEmpty && record.first == 'Provisional offline no.',
  );
  if (header < 0 || records.last.firstOrNull != 'TOTALS') {
    return DowntimeCsvRejection.malformed;
  }
  if (records.length - header - 2 != rowCount) {
    return DowntimeCsvRejection.rowCount;
  }
  final amount = RegExp(r'^-?\d+(\.\d+)?$');
  for (final record in records) {
    for (final cell in record) {
      if (isUnsafeCsvCell(cell) && !amount.hasMatch(cell)) {
        return DowntimeCsvRejection.unsafeCell;
      }
    }
  }
  return null;
}

/// The downtime report reads (OFF-7). Fresh (`no-store`), never cached; the
/// server scopes assigned-branch staff to their branch and audits refusals.
class DowntimeReportRepository {
  DowntimeReportRepository(this._dio);

  final Dio _dio;

  static final _noStore = Options(headers: {'Cache-Control': 'no-store'});

  Future<DowntimeReport> report(DowntimeReportFilters filters) async {
    final response = await _dio.get<Object?>(
      ApiConstants.downtimeInvoices,
      queryParameters: filters.query,
      options: _noStore,
    );
    return parseDowntimeReport(response.data);
  }

  /// The export for exactly [filters]: `csv` or `pdf`.
  Future<DowntimeExportFile> export(
    DowntimeReportFilters filters,
    String format,
  ) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.downtimeInvoices}/export',
      queryParameters: {...filters.query, 'format': format},
      options: _noStore,
    );
    final data = response.data;
    if (data is! Map<String, dynamic> ||
        data['bodyBase64'] is! String ||
        data['filename'] is! String) {
      throw const FormatException('Expected an export');
    }
    final bytes = base64Decode(data['bodyBase64'] as String);
    if (format == 'pdf' &&
        (bytes.length < 5 || String.fromCharCodes(bytes.take(5)) != '%PDF-')) {
      throw const FormatException('Not a PDF');
    }
    return DowntimeExportFile(data['filename'] as String, bytes);
  }
}

@riverpod
DowntimeReportRepository downtimeReportRepository(Ref ref) =>
    DowntimeReportRepository(ref.watch(dioProvider));
