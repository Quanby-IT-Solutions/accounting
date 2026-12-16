import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'offline_reconciliation.g.dart';

/// One historical reserved offline number block (M26). Read-only: new
/// reservations stay gated on the server, and the app never asks for one.
class OfflineNumberBlock {
  const OfflineNumberBlock({
    required this.id,
    required this.deviceId,
    required this.branchCode,
    required this.documentType,
    required this.startNo,
    required this.endNo,
    required this.nextNo,
    required this.unused,
  });

  final int id;
  final String deviceId;
  final String branchCode;
  final String documentType;
  final int startNo;
  final int endNo;
  final int nextNo;
  final int unused;
}

/// An offline draft and the serial the server gave it. Every number is the
/// server's string, shown unchanged (P07).
class OfflineMapping {
  const OfflineMapping({
    required this.id,
    required this.status,
    this.invoiceNo,
    this.provisionalNumber,
    this.finalNumber,
    this.deviceId,
    this.offlineCreatedAt,
    this.syncedAt,
    this.renumberedAt,
    this.reason,
    this.reviewReasons = const [],
  });

  final int id;
  final String status;
  final String? invoiceNo;
  final String? provisionalNumber;
  final String? finalNumber;
  final String? deviceId;
  final DateTime? offlineCreatedAt;
  final DateTime? syncedAt;
  final DateTime? renumberedAt;
  final String? reason;

  /// Why the server says this invoice needs review, in its words.
  final List<String> reviewReasons;
}

/// An Offline Sync Adjustment Notice.
class OfflineSyncNotice {
  const OfflineSyncNotice({
    required this.id,
    required this.documentNo,
    required this.documentName,
    required this.provisionalNumber,
    required this.reason,
    required this.deviceId,
    required this.outcome,
    this.salesInvoiceId,
    this.finalNumber,
    this.offlineCreatedAt,
    this.syncedAt,
    this.userName,
  });

  final int id;
  final String documentNo;
  final String documentName;
  final int? salesInvoiceId;
  final String provisionalNumber;
  final String? finalNumber;
  final DateTime? offlineCreatedAt;
  final DateTime? syncedAt;
  final String reason;
  final String deviceId;
  final String? userName;
  final String outcome;
}

/// The reconciliation read: mappings and notices, in the caller's scope.
class OfflineReconciliation {
  const OfflineReconciliation({required this.mappings, required this.notices});

  final List<OfflineMapping> mappings;
  final List<OfflineSyncNotice> notices;

  bool get isEmpty => mappings.isEmpty && notices.isEmpty;

  OfflineSyncNotice? notice(int id) {
    for (final notice in notices) {
      if (notice.id == id) return notice;
    }
    return null;
  }
}

int _int(Object? value) {
  if (value is int) return value;
  throw const FormatException('Expected an integer');
}

String _string(Object? value) {
  if (value is String) return value;
  throw const FormatException('Expected a string');
}

String? _text(Object? value) => value is String ? value : null;

DateTime? _instant(Object? value) =>
    value is String && value.isNotEmpty ? DateTime.tryParse(value) : null;

/// Parses `GET /einvoice/offline-blocks`.
List<OfflineNumberBlock> parseOfflineBlocks(Object? data) {
  if (data is! List) throw const FormatException('Expected a list');
  return [
    for (final row in data.cast<Map<String, dynamic>>())
      OfflineNumberBlock(
        id: _int(row['id']),
        deviceId: _string(row['deviceId']),
        branchCode: _string(row['branchCode']),
        documentType: _string(row['documentType']),
        startNo: _int(row['startNo']),
        endNo: _int(row['endNo']),
        nextNo: _int(row['nextNo']),
        unused: _int(row['unused']),
      ),
  ];
}

/// Parses `GET /einvoice/offline-reconciliation`.
OfflineReconciliation parseOfflineReconciliation(Object? data) {
  if (data is! Map<String, dynamic>) {
    throw const FormatException('Expected an object');
  }
  final invoices = data['invoices'];
  final notices = data['notices'];
  if (invoices is! List || notices is! List) {
    throw const FormatException('Expected lists');
  }
  return OfflineReconciliation(
    mappings: [
      for (final row in invoices.cast<Map<String, dynamic>>())
        OfflineMapping(
          id: _int(row['id']),
          status: _string(row['status']),
          invoiceNo: _text(row['invoiceNo']),
          provisionalNumber: _text(row['provisionalNumber']),
          finalNumber: _text(row['finalNumber']),
          deviceId: _text(row['deviceId']),
          offlineCreatedAt: _instant(row['offlineCreatedAt']),
          syncedAt: _instant(row['syncedAt']),
          renumberedAt: _instant(row['renumberedAt']),
          reason: _text(row['reason']),
          reviewReasons: [
            if (row['reviewReasons'] case final List<Object?> reasons)
              ...reasons.whereType<String>(),
          ],
        ),
    ],
    notices: [
      for (final row in notices.cast<Map<String, dynamic>>())
        OfflineSyncNotice(
          id: _int(row['id']),
          documentNo: _string(row['documentNo']),
          documentName: _string(row['documentName']),
          salesInvoiceId: row['salesInvoiceId'] is int
              ? row['salesInvoiceId'] as int
              : null,
          provisionalNumber: _string(row['provisionalNumber']),
          finalNumber: _text(row['finalNumber']),
          offlineCreatedAt: _instant(row['offlineCreatedAt']),
          syncedAt: _instant(row['syncedAt']),
          reason: _string(row['reason']),
          deviceId: _string(row['deviceId']),
          userName: _text(row['userName']),
          outcome: _string(row['outcome']),
        ),
    ],
  );
}

/// The OFF-6 reads. Every read is fresh (`no-store`) and never cached; the
/// server checks the page grant, scopes staff to their branch, and audits a
/// refusal. There is deliberately no reservation call (REL-1).
class OfflineReconciliationRepository {
  OfflineReconciliationRepository(this._dio);

  final Dio _dio;

  static final _noStore = Options(headers: {'Cache-Control': 'no-store'});

  Future<List<OfflineNumberBlock>> blocks() async {
    final response = await _dio.get<Object?>(
      ApiConstants.offlineBlocks,
      options: _noStore,
    );
    return parseOfflineBlocks(response.data);
  }

  Future<OfflineReconciliation> reconciliation() async {
    final response = await _dio.get<Object?>(
      ApiConstants.offlineReconciliation,
      options: _noStore,
    );
    return parseOfflineReconciliation(response.data);
  }

  /// The server-rendered notice, exactly as sent (base64 in JSON).
  Future<Uint8List> noticePdf(int id) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.offlineSyncNotices}/$id/pdf',
      options: _noStore,
    );
    final data = response.data;
    if (data is! Map<String, dynamic> || data['pdfBase64'] is! String) {
      throw const FormatException('Expected a PDF');
    }
    final bytes = base64Decode(data['pdfBase64'] as String);
    if (bytes.length < 5 || String.fromCharCodes(bytes.take(5)) != '%PDF-') {
      throw const FormatException('Not a PDF');
    }
    return bytes;
  }
}

@riverpod
OfflineReconciliationRepository offlineReconciliationRepository(Ref ref) =>
    OfflineReconciliationRepository(ref.watch(dioProvider));
