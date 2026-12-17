import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/invoices/data/invoice_draft_review.dart';
import 'package:mobile/features/invoices/data/invoice_number.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_documents.g.dart';

/// The server answered something that is not what was asked for. Shown as
/// failed, never guessed.
class MalformedDocument implements Exception {
  const MalformedDocument();
}

/// One saved line of an invoice, as the server stored it (P05: strings).
class InvoiceLine {
  const InvoiceLine({
    required this.lineNo,
    required this.description,
    required this.quantity,
    required this.unitPrice,
    required this.netAmount,
    this.id,
    this.vatAmount,
    this.vatInclusive,
    this.unit = '',
    this.taxType,
  });

  /// RON-406: the line's tax class (`vatable`, `vat_exempt`, `zero_rated`),
  /// when the server sends it.
  final String? taxType;

  /// RON-377: the saved unit ("month"), empty when not sent.
  final String unit;

  final int lineNo;
  final String description;
  final String quantity;
  final String unitPrice;
  final String netAmount;

  /// The saved line's ID (CRD-2 credits a line by it); `null` from a server
  /// that does not send it.
  final int? id;

  /// The line's saved output VAT and whether its price included it (CRD-2:
  /// the credit value and VAT follow the saved allocation).
  final String? vatAmount;
  final bool? vatInclusive;
}

/// The saved facts of an invoice (`salesInvoices.get`), never rebuilt from
/// today's profile or catalog.
class InvoiceDetail {
  const InvoiceDetail({
    required this.id,
    required this.number,
    required this.documentLabel,
    required this.date,
    required this.dueDate,
    required this.status,
    required this.paymentStatus,
    required this.source,
    required this.buyer,
    required this.lines,
    required this.gross,
    required this.discount,
    required this.vat,
    required this.net,
    required this.withholding,
    required this.totalDue,
    required this.paid,
    required this.balance,
    this.cashPaid,
    this.salesType = '',
    this.terms = '',
    this.postingStatus,
    this.incompleteFields = const [],
    this.postAllowed = false,
    this.savedAt,
    this.documentType = 'sales_invoice',
    this.createdAt,
    this.syncedAt,
    this.postedAt,
    this.madeOffline = false,
  });

  /// When it was created: on the phone for one made offline (the device's
  /// clock), else on the server. `null` when the server doesn't say.
  final DateTime? createdAt;

  /// When an invoice made offline reached the server.
  final DateTime? syncedAt;

  /// When the server posted it and gave its number.
  final DateTime? postedAt;
  final bool madeOffline;

  /// The saved invoice type, which decides its number series.
  final String documentType;

  /// When these facts were saved on the phone, if they are its kept copy
  /// because the server can't be reached; `null` when just read.
  final DateTime? savedAt;

  final int id;
  final String number;
  final String documentLabel;
  final BusinessDate? date;
  final BusinessDate? dueDate;
  final String status;
  final String paymentStatus;
  final InvoiceSource source;

  /// The buyer's name when the server says it (historical imports carry it);
  /// otherwise `null` and the screen uses what the register showed.
  final String? buyer;
  final List<InvoiceLine> lines;
  final String gross;
  final String discount;
  final String vat;
  final String net;
  final String withholding;
  final String totalDue;
  final String paid;
  final String balance;

  /// Cash collected, as the server says it. [paid] also counts withholding
  /// settled against the invoice, so on a cash sale with withholding it is
  /// higher than the cash taken. `null` from a server that does not send it.
  final String? cashPaid;

  /// What the Paid row shows: the cash collected when the server says it.
  String get paidShown => cashPaid ?? paid;

  /// INV-7: `cash` or `credit` (a charge sale), and the saved terms.
  final String salesType;
  final String terms;

  bool get isCharge => salesType == 'credit';

  /// `not_posted` or `posted` when the server sends it (INV-15: the data
  /// downloads need a posted invoice, as on the web).
  final String? postingStatus;

  bool get isDraft => status == 'draft';

  /// RON-418: the number, or "draft 123" while there is none.
  String get reference => invoiceReference(id: id, number: number);

  /// INV-16: what the web's draft review says this draft still needs
  /// (`incompleteDraftFields`); empty when nothing is missing.
  final List<String> incompleteFields;

  /// INV-16: the web's `canPost` for this saved record ([draftPostAllowed]).
  final bool postAllowed;
}

InvoiceDetail parseInvoiceDetail(Object? json, {DateTime? savedAt}) {
  if (json is! Map) throw const MalformedDocument();
  String money(String key, [Map? from]) {
    final value = (from ?? json)[key];
    if (value is String && isDecimalString(value)) return value;
    throw const MalformedDocument();
  }

  String? text(String key) {
    final value = json[key];
    return value is String && value.trim().isNotEmpty ? value : null;
  }

  final id = json['id'];
  final status = json['status'];
  if (id is! int || status is! String) throw const MalformedDocument();
  final manual = json['manualSerial'];
  final source = json['recordOrigin'] == 'historical'
      ? InvoiceSource.historical
      : manual is String && manual.trim().isNotEmpty
      ? InvoiceSource.manual
      : status == 'draft'
      ? InvoiceSource.draft
      : InvoiceSource.electronic;
  DateTime? instant(String key) {
    final value = json[key];
    final at = value is String ? DateTime.tryParse(value) : null;
    // The server writes the epoch for a time it does not have.
    return at == null || at.millisecondsSinceEpoch <= 0 ? null : at;
  }

  final capturedAt = instant('offlineCreatedAt');
  final transactionNo = json['transactionNo'];
  final madeOffline =
      capturedAt != null ||
      (transactionNo is String && transactionNo.startsWith('OFFLINE-'));
  final rawLines = json['lineItems'];
  if (rawLines is! List) throw const MalformedDocument();
  final lines = <InvoiceLine>[
    for (final line in rawLines)
      if (line is Map && line['lineNo'] is int)
        InvoiceLine(
          lineNo: line['lineNo'] as int,
          description: line['description'] is String
              ? line['description'] as String
              : '',
          quantity: money('quantity', line),
          unitPrice: money('unitPrice', line),
          netAmount: money('netAmount', line),
          id: line['id'] is int ? line['id'] as int : null,
          vatAmount:
              line['vatAmount'] is String &&
                  isDecimalString(line['vatAmount'] as String)
              ? line['vatAmount'] as String
              : null,
          vatInclusive: line['vatInclusive'] is bool
              ? line['vatInclusive'] as bool
              : null,
          unit: line['unit'] is String ? (line['unit'] as String).trim() : '',
          taxType: line['taxType'] is String ? line['taxType'] as String : null,
        )
      else
        throw const MalformedDocument(),
  ];
  return InvoiceDetail(
    id: id,
    number: shownInvoiceNumber(
      json,
      historical: source == InvoiceSource.historical,
      paper: source == InvoiceSource.manual,
    ),
    documentLabel: text('documentLabel') ?? 'Invoice',
    documentType: text('documentType') ?? 'sales_invoice',
    date: json['transactionDate'] is String
        ? BusinessDate.tryParse(json['transactionDate'] as String)
        : null,
    dueDate: json['dueDate'] is String
        ? BusinessDate.tryParse(json['dueDate'] as String)
        : null,
    status: status,
    paymentStatus: json['paymentStatus'] is String
        ? json['paymentStatus'] as String
        : 'unconfirmed',
    source: source,
    // The register's buyer name: the saved customer's name for a picked
    // customer, the historical source name, or none (RON-405).
    buyer: source == InvoiceSource.historical
        ? text('sourceCustomerName')
        : recordedBuyerName(json),
    lines: lines,
    gross: money('grossAmount'),
    discount: money('discountAmount'),
    vat: money('outputVatAmount'),
    net: money('netAmount'),
    withholding: money('withholdingTax'),
    totalDue: money('totalAmountDue'),
    paid: money('amountPaid'),
    balance: money('balanceDue'),
    cashPaid:
        json['cashPaid'] is String &&
            isDecimalString(json['cashPaid'] as String)
        ? json['cashPaid'] as String
        : null,
    salesType: text('salesType') ?? '',
    terms: text('terms') ?? '',
    postingStatus: text('postingStatus'),
    incompleteFields: incompleteDraftFields(json),
    postAllowed: draftPostAllowed(json),
    savedAt: savedAt,
    createdAt: madeOffline ? capturedAt : instant('createdAt'),
    syncedAt: madeOffline ? instant('createdAt') : null,
    postedAt: instant('postedAt'),
    madeOffline: madeOffline,
  );
}

/// A saved PDF's preparation state (P13, RF-4). Separate from the invoice's
/// own status: a pending PDF is not a failed posting.
enum DocumentStatus {
  ready('PDF ready'),
  pending('PDF being prepared'),
  failed('PDF preparation failed');

  const DocumentStatus(this.label);
  final String label;
}

/// One saved version (`transaction_documents` through `/accounting/documents`).
class SavedDocument {
  const SavedDocument({
    required this.id,
    required this.event,
    required this.status,
    required this.documentNumber,
    required this.createdAt,
  });

  final String id;
  final String event;
  final DocumentStatus status;
  final String documentNumber;
  final DateTime createdAt;
}

/// RON-420: the one saved PDF an invoice opens, by the web's rule
/// (`selected` in `stored-document-viewer.tsx`): the updated copy with QR,
/// then the issued PDF, then the first version that is not a payment event.
/// [documents] are in the server's order, newest first.
SavedDocument? selectInvoicePdf(List<SavedDocument> documents) {
  for (final event in const [
    'invoice_qr_updated',
    'invoice_posted',
    'posted',
  ]) {
    for (final document in documents) {
      if (document.event == event) return document;
    }
  }
  for (final document in documents) {
    if (document.event != 'payment_recorded' &&
        document.event != 'payment_reversed') {
      return document;
    }
  }
  return documents.firstOrNull;
}

final _uuid = RegExp(
  r'^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',
  caseSensitive: false,
);

/// The archive lists `ready` or `pending`; a pending version whose last
/// attempt failed (an error code) is shown as failed, still awaiting retry.
///
/// [kind] picks the archive's documents of one kind: `invoice` (INV-2) or a
/// collection's `payment-receipt` (COL-2). The server's order is kept, newest
/// first (RON-420).
List<SavedDocument> parseSavedDocuments(
  Object? body, {
  String kind = 'invoice',
}) {
  if (body is! Map || body['documents'] is! List) {
    throw const MalformedDocument();
  }
  final out = <SavedDocument>[];
  for (final item in body['documents'] as List) {
    if (item is! Map) throw const MalformedDocument();
    final id = item['id'];
    final createdAt = DateTime.tryParse('${item['createdAt']}');
    final status = item['status'];
    if (id is! String || !_uuid.hasMatch(id) || createdAt == null) {
      throw const MalformedDocument();
    }
    if (item['kind'] != kind) continue;
    final errored =
        item['lastErrorCode'] is String &&
        (item['lastErrorCode'] as String).isNotEmpty;
    out.add(
      SavedDocument(
        id: id,
        event: '${item['event']}',
        status: switch (status) {
          'ready' => DocumentStatus.ready,
          'pending' when errored => DocumentStatus.failed,
          'pending' => DocumentStatus.pending,
          _ => throw const MalformedDocument(),
        },
        documentNumber: '${item['documentNumber'] ?? ''}',
        createdAt: createdAt,
      ),
    );
  }
  return out;
}

/// Why a saved PDF could not be read, by the server's code (never its text).
enum DocumentReadFailure { pending, unavailable, integrity, denied, other }

DocumentReadFailure documentReadFailureOf(DioException error) {
  final status = error.response?.statusCode;
  if (status == 403 || status == 404) return DocumentReadFailure.denied;
  var body = error.response?.data;
  // A PDF request asks for bytes, so its error body arrives as bytes too.
  if (body is List<int>) {
    try {
      body = jsonDecode(utf8.decode(body));
    } catch (_) {
      body = null;
    }
  }
  Object? code;
  if (body is Map) {
    final nested = body['error'];
    final details = nested is Map ? nested['details'] : null;
    code =
        body['code'] ??
        (details is Map ? details['code'] : null) ??
        (nested is Map ? nested['code'] : null);
  }
  return switch (code) {
    'DOCUMENT_PDF_PENDING' => DocumentReadFailure.pending,
    'DOCUMENT_PDF_UNAVAILABLE' => DocumentReadFailure.unavailable,
    'DOCUMENT_PDF_INTEGRITY_FAILED' => DocumentReadFailure.integrity,
    _ => DocumentReadFailure.other,
  };
}

/// What `POST /accounting/documents/{id}/retry` answered (INV-3). `ready`
/// means the worker finished the PDF within the request; `pending` means it
/// is queued, backing off, or another worker holds it. Either way the record
/// is unchanged: the retry only re-runs the archive worker (RF-4, P13).
enum DocumentRetryResult { ready, pending }

DocumentRetryResult parseRetryResult(Object? body) {
  if (body is Map) {
    switch (body['status']) {
      case 'ready':
        return DocumentRetryResult.ready;
      case 'pending':
        return DocumentRetryResult.pending;
    }
  }
  throw const MalformedDocument();
}

/// The exact saved bytes, and where they came from.
class PdfBytes {
  const PdfBytes(this.bytes, {this.fromCache = false});

  final Uint8List bytes;

  /// Read from this workspace's PDF cache because the server could not be
  /// reached (WSP-2). Never used after the server refused access.
  final bool fromCache;
}

/// `salesInvoices.get`, the archive, and the draft preview. The server
/// checks the grant, company and branch on each.
class InvoiceDocumentsRepository {
  InvoiceDocumentsRepository(this._dio);

  final Dio _dio;

  static final _noStore = Options(headers: {'Cache-Control': 'no-store'});

  Future<InvoiceDetail> invoice(int id) async =>
      parseInvoiceDetail(await invoiceJson(id));

  /// The answer as sent, for the phone's kept copy.
  Future<Object?> invoiceJson(int id) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.salesInvoices}/$id',
      options: _noStore,
    );
    return response.data;
  }

  Future<List<SavedDocument>> documents(int invoiceId) async {
    final response = await _dio.get<Object?>(
      ApiConstants.documents,
      queryParameters: {'invoiceId': '$invoiceId'},
      options: _noStore,
    );
    return parseSavedDocuments(response.data);
  }

  /// A collection's archived receipts (COL-2): `?paymentId=`, the archive's
  /// `payment-receipt` documents, oldest first, each with its own document
  /// status.
  Future<List<SavedDocument>> receiptDocuments(int paymentId) async {
    final response = await _dio.get<Object?>(
      ApiConstants.documents,
      queryParameters: {'paymentId': '$paymentId'},
      options: _noStore,
    );
    return parseSavedDocuments(response.data, kind: 'payment-receipt')
      ..sort((a, b) => a.createdAt.compareTo(b.createdAt));
  }

  /// `GET /accounting/documents/{id}/content`: the archived bytes, as the
  /// web gets them.
  Future<Uint8List> content(String documentId) async {
    if (!_uuid.hasMatch(documentId)) throw const MalformedDocument();
    final response = await _dio.get<List<int>>(
      '${ApiConstants.documents}/$documentId/content',
      options: Options(
        responseType: ResponseType.bytes,
        headers: {'Cache-Control': 'no-store', 'Accept': 'application/pdf'},
      ),
    );
    return _pdf(response.data);
  }

  /// `POST /accounting/invoice-pdf` for a draft: rendered by the server and
  /// watermarked "DRAFT - NOT ISSUED". Reading it changes nothing.
  Future<Uint8List> draftPreview(int invoiceId) async {
    final response = await _dio.post<List<int>>(
      ApiConstants.invoicePdf,
      data: {'id': invoiceId},
      options: Options(
        responseType: ResponseType.bytes,
        headers: {'Accept': 'application/pdf'},
      ),
    );
    return _pdf(response.data);
  }

  /// `POST /accounting/documents/{id}/retry` (INV-3, `invoice.document.retry`).
  /// Sent through the write register: one [key] per intent, so a resend after
  /// a lost answer gets the stored answer and prepares the PDF once (P08,
  /// P09). The server renders inside the request (up to its 60 s deadline),
  /// so this request waits longer than the app's default.
  Future<DocumentRetryResult> retry(String documentId, {String? key}) async {
    if (!_uuid.hasMatch(documentId)) throw const MalformedDocument();
    return sendWrite(WriteOperation.documentRetry, (options) async {
      final response = await _dio.post<Object?>(
        '${ApiConstants.documents}/$documentId/retry',
        data: const <String, Object?>{},
        options: options.copyWith(receiveTimeout: _retryTimeout),
      );
      return parseRetryResult(response.data);
    }, key: key);
  }

  /// A little longer than the server's own 60 s document deadline.
  static const _retryTimeout = Duration(seconds: 70);

  static Uint8List _pdf(List<int>? data) {
    if (data == null || data.length < 5) throw const MalformedDocument();
    final bytes = Uint8List.fromList(data);
    // %PDF-
    if (bytes[0] != 0x25 ||
        bytes[1] != 0x50 ||
        bytes[2] != 0x44 ||
        bytes[3] != 0x46 ||
        bytes[4] != 0x2d) {
      throw const MalformedDocument();
    }
    return bytes;
  }
}

@riverpod
InvoiceDocumentsRepository invoiceDocumentsRepository(Ref ref) =>
    InvoiceDocumentsRepository(ref.watch(dioProvider));
