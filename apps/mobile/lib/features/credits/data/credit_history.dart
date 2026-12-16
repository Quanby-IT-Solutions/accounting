import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/credits/data/credit_memo_source.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'credit_history.g.dart';

/// The server answered something that is not a credit history or a memo PDF.
/// Shown as failed, never guessed.
class MalformedCreditHistory implements Exception {
  const MalformedCreditHistory();
}

/// Where a credit memo or refund is in its workflow (`approvalStatus`): the
/// server's value, shown as it came (M15).
enum CreditStatus {
  pending('pending', 'Pending'),
  approved('approved', 'Approved'),
  rejected('rejected', 'Rejected'),
  posted('posted', 'Posted');

  const CreditStatus(this.wire, this.label);
  final String wire;
  final String label;

  static CreditStatus? fromWire(Object? value) {
    for (final status in values) {
      if (status.wire == value) return status;
    }
    return null;
  }
}

/// One credit memo from `invoiceCredits.listCreditMemos`. Amounts stay
/// decimal strings (P05); numbers stay strings.
class CreditMemo {
  const CreditMemo({
    required this.id,
    required this.returnNo,
    required this.priceReduction,
    required this.salesInvoiceId,
    required this.sourceInvoiceNo,
    required this.customerName,
    required this.itemName,
    required this.quantityReturned,
    required this.itemCondition,
    required this.restock,
    required this.reason,
    required this.amount,
    required this.vat,
    required this.status,
    required this.posted,
    required this.documentNo,
    required this.hasDocument,
    required this.linkedRefundRef,
    required this.requestedAt,
    required this.postedAt,
    this.lineId,
    this.branchId,
  });

  final int id;
  final String returnNo;

  /// The source invoice's branch (CRD-8), when the server names one.
  final int? branchId;

  /// The invoice line it credits (`salesInvoiceLineId`), when the server
  /// names one. CRD-2 nets a line's remaining values by it.
  final int? lineId;

  /// A price reduction (no returned quantity), not a quantity return.
  final bool priceReduction;
  final int salesInvoiceId;

  /// The source invoice's number (`originalReceiptNo`), leading zeros kept.
  final String sourceInvoiceNo;
  final String? customerName;
  final String itemName;
  final String quantityReturned;
  final String itemCondition;
  final bool restock;
  final String reason;
  final String amount;
  final String vat;
  final CreditStatus status;

  /// `postingStatus == posted`.
  final bool posted;

  /// The issued credit memo document's number, once posted.
  final String? documentNo;
  final bool hasDocument;
  final String? linkedRefundRef;
  final DateTime? requestedAt;
  final DateTime? postedAt;

  /// Only a posted memo with its issued document has a PDF (AC3).
  bool get hasPdf => posted && hasDocument;

  String get kindLabel =>
      priceReduction ? 'Price reduction' : 'Quantity return';

  /// The memo's status in the web's words (RON-415): a memo waiting for
  /// posting is "Not posted", whatever its approval record says.
  String get statusLabel => posted
      ? 'Posted'
      : status == CreditStatus.rejected
      ? 'Rejected'
      : 'Not posted';
}

/// One refund from `invoiceCredits.listRefunds`.
class CreditRefund {
  const CreditRefund({
    required this.id,
    required this.refundNo,
    required this.salesInvoiceId,
    required this.sourceInvoiceNo,
    required this.method,
    required this.amount,
    required this.linkedReturnRef,
    required this.reason,
    required this.status,
    required this.posted,
    required this.requestedAt,
  });

  final int id;
  final String refundNo;
  final int salesInvoiceId;
  final String sourceInvoiceNo;
  final String method;
  final String amount;

  /// The credit memo this refund settles (its return number).
  final String? linkedReturnRef;
  final String reason;
  final CreditStatus status;
  final bool posted;
  final DateTime? requestedAt;

  String get methodLabel => switch (method) {
    'cash' => 'Cash',
    'card' => 'Card',
    'ewallet' => 'E-wallet',
    'bank_transfer' => 'Bank transfer',
    'check' => 'Check',
    'credit' => 'Store credit',
    _ => method,
  };
}

Map<Object?, Object?> _map(Object? json) =>
    json is Map ? json : throw const MalformedCreditHistory();

int _id(Map<Object?, Object?> json, String key) {
  final value = json[key];
  if (value is int && value > 0) return value;
  throw const MalformedCreditHistory();
}

String _text(Map<Object?, Object?> json, String key) {
  final value = json[key];
  if (value is String) return value;
  throw const MalformedCreditHistory();
}

String? _optional(Map<Object?, Object?> json, String key) {
  final value = json[key];
  return value is String && value.trim().isNotEmpty ? value : null;
}

/// A decimal string, or the whole answer is refused (never a number, P05).
String _money(Map<Object?, Object?> json, String key) {
  final value = json[key];
  if (value is String && isDecimalString(value)) return value;
  throw const MalformedCreditHistory();
}

CreditStatus _status(Map<Object?, Object?> json) =>
    CreditStatus.fromWire(json['approvalStatus']) ??
    (throw const MalformedCreditHistory());

bool _posted(Map<Object?, Object?> json) => switch (json['postingStatus']) {
  'posted' => true,
  'unposted' => false,
  _ => throw const MalformedCreditHistory(),
};

/// An instant from the server; the epoch marks "not yet" (an unposted
/// memo's `returnedAt`).
DateTime? _instant(Map<Object?, Object?> json, String key) {
  final value = json[key];
  final parsed = value is String ? DateTime.tryParse(value) : null;
  if (parsed == null || parsed.millisecondsSinceEpoch <= 0) return null;
  return parsed;
}

CreditMemo parseCreditMemo(Object? body) {
  final json = _map(body);
  final kind = json['memoKind'];
  if (kind != 'quantity_return' && kind != 'price_reduction') {
    throw const MalformedCreditHistory();
  }
  final restock = json['restock'];
  final quantity = json['quantityReturned'];
  if (restock is! bool || quantity is! String) {
    throw const MalformedCreditHistory();
  }
  final posted = _posted(json);
  return CreditMemo(
    id: _id(json, 'id'),
    returnNo: _text(json, 'returnNo'),
    priceReduction: kind == 'price_reduction',
    salesInvoiceId: _id(json, 'salesInvoiceId'),
    sourceInvoiceNo: _text(json, 'originalReceiptNo'),
    customerName: _optional(json, 'customerName'),
    itemName: _text(json, 'itemName'),
    quantityReturned: quantity,
    itemCondition: _text(json, 'itemCondition'),
    restock: restock,
    reason: _text(json, 'returnReason'),
    amount: _money(json, 'returnAmount'),
    vat: _money(json, 'outputVatAmount'),
    status: _status(json),
    posted: posted,
    documentNo: _optional(json, 'adjustmentDocumentNo'),
    hasDocument: json['adjustmentDocumentId'] is int,
    linkedRefundRef: _optional(json, 'linkedRefundRef'),
    requestedAt: _instant(json, 'createdAt'),
    postedAt: posted ? _instant(json, 'returnedAt') : null,
    lineId: json['salesInvoiceLineId'] is int
        ? json['salesInvoiceLineId'] as int
        : null,
    branchId: json['branchId'] is int ? json['branchId'] as int : null,
  );
}

CreditRefund parseCreditRefund(Object? body) {
  final json = _map(body);
  return CreditRefund(
    id: _id(json, 'id'),
    refundNo: _text(json, 'refundNo'),
    salesInvoiceId: _id(json, 'salesInvoiceId'),
    sourceInvoiceNo: _text(json, 'originalReceiptNo'),
    method: _text(json, 'refundMethod'),
    amount: _money(json, 'refundAmount'),
    linkedReturnRef: _optional(json, 'linkedReturnRef'),
    reason: _text(json, 'refundReason'),
    status: _status(json),
    posted: _posted(json),
    requestedAt: _instant(json, 'createdAt'),
  );
}

List<T> _list<T>(Object? body, T Function(Object?) parse) {
  if (body is! List) throw const MalformedCreditHistory();
  return [for (final item in body) parse(item)];
}

/// A posted memo's PDF, decoded from `invoiceCredits.creditMemoPdf`.
class CreditMemoPdf {
  const CreditMemoPdf({required this.fileName, required this.bytes});

  final String fileName;
  final Uint8List bytes;
}

/// Whether [bytes] start with `%PDF-`.
bool isPdfBytes(List<int> bytes) =>
    bytes.length >= 5 &&
    bytes[0] == 0x25 &&
    bytes[1] == 0x50 &&
    bytes[2] == 0x44 &&
    bytes[3] == 0x46 &&
    bytes[4] == 0x2d;

CreditMemoPdf parseCreditMemoPdf(Object? body) {
  final json = _map(body);
  if (json['mimeType'] != 'application/pdf') {
    throw const MalformedCreditHistory();
  }
  final Uint8List bytes;
  try {
    bytes = base64Decode(_text(json, 'base64'));
  } on FormatException {
    throw const MalformedCreditHistory();
  }
  // %PDF-
  if (bytes.length < 5 ||
      bytes[0] != 0x25 ||
      bytes[1] != 0x50 ||
      bytes[2] != 0x44 ||
      bytes[3] != 0x46 ||
      bytes[4] != 0x2d) {
    throw const MalformedCreditHistory();
  }
  final name = _text(json, 'fileName');
  return CreditMemoPdf(
    // A name for share and print only; never a path.
    fileName: RegExp(r'^[A-Za-z0-9._-]+\.pdf$').hasMatch(name)
        ? name
        : 'credit-memo.pdf',
    bytes: bytes,
  );
}

/// `invoiceCredits.listCreditMemos`, `listRefunds` and `creditMemoPdf`. The
/// server checks the page grant, company and branch on each; reads are
/// always fresh (`no-store`).
class CreditHistoryRepository {
  CreditHistoryRepository(this._dio);

  final Dio _dio;

  static final _noStore = Options(headers: {'Cache-Control': 'no-store'});

  Future<List<CreditMemo>> creditMemos(int salesInvoiceId) async {
    final response = await _dio.get<Object?>(
      ApiConstants.invoiceCredits,
      queryParameters: {'salesInvoiceId': '$salesInvoiceId'},
      options: _noStore,
    );
    return _list(response.data, parseCreditMemo);
  }

  Future<List<CreditRefund>> refunds(int salesInvoiceId) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.invoiceCredits}/refunds',
      queryParameters: {'salesInvoiceId': '$salesInvoiceId'},
      options: _noStore,
    );
    return _list(response.data, parseCreditRefund);
  }

  /// The workspace's credit memo register (CRD-8): `listCreditMemos` with
  /// no invoice, as the web's Credit Memo page reads it. In a branch
  /// workspace it asks for that branch, and keeps only that branch's memos.
  Future<List<CreditMemo>> register({int? branchId}) async {
    final response = await _dio.get<Object?>(
      ApiConstants.invoiceCredits,
      queryParameters: {'branchId': ?branchId?.toString()},
      options: _noStore,
    );
    final memos = _list(response.data, parseCreditMemo);
    return branchId == null
        ? memos
        : [
            for (final memo in memos)
              if (memo.branchId == branchId) memo,
          ];
  }

  /// What a credit memo for the invoice will print
  /// (`invoiceCredits.creditMemoSource`, RON-406).
  Future<CreditMemoSource> source(int salesInvoiceId) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.invoiceCredits}/source',
      queryParameters: {'salesInvoiceId': '$salesInvoiceId'},
      options: _noStore,
    );
    return parseCreditMemoSource(response.data);
  }

  /// The credit memo layout with example data (CRD-9), as the server drew
  /// it. Refused unless it is a PDF.
  Future<Uint8List> templatePdf() async {
    final response = await _dio.get<List<int>>(
      ApiConstants.creditMemoTemplatePdf,
      options: Options(
        responseType: ResponseType.bytes,
        headers: {'Accept': 'application/pdf', 'Cache-Control': 'no-store'},
      ),
    );
    final type = response.headers.value(Headers.contentTypeHeader) ?? '';
    final bytes = Uint8List.fromList(response.data ?? const []);
    if (!type.startsWith('application/pdf') ||
        response.headers.value('x-qacctg-offline-data') == '1' ||
        !isPdfBytes(bytes)) {
      throw const MalformedCreditHistory();
    }
    return bytes;
  }

  Future<CreditMemoPdf> creditMemoPdf(int memoId) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.invoiceCredits}/$memoId/pdf',
      options: _noStore,
    );
    return parseCreditMemoPdf(response.data);
  }
}

@riverpod
CreditHistoryRepository creditHistoryRepository(Ref ref) =>
    CreditHistoryRepository(ref.watch(dioProvider));
