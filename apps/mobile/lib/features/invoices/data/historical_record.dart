import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'historical_record.g.dart';

/// INV-14 (M29): evidence of a past sale, saved as a historical draft.
///
/// A historical record is `salesInvoices.create` with
/// `recordOrigin: "historical"`. The server keeps it a draft: it allocates no
/// official number, takes no payment, writes no journal and makes no
/// electronic issue (`sales-invoice-official-receipt.service.ts`, `create`).
/// Its post guard refuses it until the original-invoice evidence, the VAT
/// facts and the outstanding balance are confirmed, and mobile has no
/// confirmation step (out of scope), so both confirmation flags are always
/// sent as `false`, as the web editor does today.

/// What the source evidence is (`HistoricalEvidenceTypeSchema`).
enum HistoricalEvidenceType {
  clientLedgerExtract('client_ledger_extract', 'Client ledger extract'),
  originalInvoice('original_invoice', 'Original invoice');

  const HistoricalEvidenceType(this.wire, this.label);
  final String wire;
  final String label;

  static HistoricalEvidenceType? fromWire(Object? value) {
    for (final type in values) {
      if (type.wire == value) return type;
    }
    return null;
  }
}

/// The seller's VAT registration on the original invoice.
enum HistoricalSellerVat {
  vat('vat', 'VAT-registered'),
  nonVat('non_vat', 'Non-VAT');

  const HistoricalSellerVat(this.wire, this.label);
  final String wire;
  final String label;
}

/// The tax treatment a source line was recorded with
/// (`ReceiptTaxTreatmentSchema` without `mixed`).
enum HistoricalTaxTreatment {
  vatable('vatable', 'VATable'),
  vatExempt('vat_exempt', 'VAT-exempt'),
  zeroRated('zero_rated', 'Zero-rated'),
  nonVat('non_vat', 'Non-VAT'),
  outOfScope('out_of_scope', 'Out of scope');

  const HistoricalTaxTreatment(this.wire, this.label);
  final String wire;
  final String label;
}

/// One line as it appears on the source. Amounts are sent as typed: the
/// server keeps the source precision or refuses it, never rounds it.
class HistoricalLine {
  const HistoricalLine({
    this.description = '',
    this.quantity = '',
    this.unitPrice = '',
    this.discount = '',
    this.taxTreatment,
    this.recordedVat = '',
    this.vatInclusive = true,
  });

  final String description;
  final String quantity;
  final String unitPrice;
  final String discount;
  final HistoricalTaxTreatment? taxTreatment;
  final String recordedVat;
  final bool vatInclusive;

  HistoricalLine copyWith({
    String? description,
    String? quantity,
    String? unitPrice,
    String? discount,
    HistoricalTaxTreatment? Function()? taxTreatment,
    String? recordedVat,
    bool? vatInclusive,
  }) => HistoricalLine(
    description: description ?? this.description,
    quantity: quantity ?? this.quantity,
    unitPrice: unitPrice ?? this.unitPrice,
    discount: discount ?? this.discount,
    taxTreatment: taxTreatment != null ? taxTreatment() : this.taxTreatment,
    recordedVat: recordedVat ?? this.recordedVat,
    vatInclusive: vatInclusive ?? this.vatInclusive,
  );

  bool get isEmpty =>
      description.trim().isEmpty &&
      quantity.trim().isEmpty &&
      unitPrice.trim().isEmpty &&
      discount.trim().isEmpty &&
      recordedVat.trim().isEmpty &&
      taxTreatment == null;
}

/// What the historical form holds.
class HistoricalDraft {
  const HistoricalDraft({
    this.customerName = '',
    this.customerTin = '',
    this.customerAddress = '',
    this.evidenceType,
    this.sourceReference = '',
    this.originalInvoiceNo = '',
    this.originalDate = '',
    this.sellerVat,
    this.notes = '',
    this.lines = const [],
  });

  final String customerName;
  final String customerTin;
  final String customerAddress;
  final HistoricalEvidenceType? evidenceType;
  final String sourceReference;
  final String originalInvoiceNo;

  /// The original invoice date, `YYYY-MM-DD`.
  final String originalDate;
  final HistoricalSellerVat? sellerVat;
  final String notes;
  final List<HistoricalLine> lines;
}

/// The fields the server requires before it looks at anything else, named
/// as the form labels them. Empty when the draft can be sent. This is only
/// a presence check: the server decides whether the values are valid.
List<String> historicalMissing(HistoricalDraft draft) => [
  if (draft.customerName.trim().isEmpty) 'Source customer name',
  if (draft.evidenceType == null) 'Evidence type',
  if (draft.sourceReference.trim().isEmpty) 'Source reference',
  if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(draft.originalDate.trim()))
    'Original invoice date',
  if (draft.lines.isEmpty) 'At least one source line',
  for (final (index, line) in draft.lines.indexed) ...[
    if (line.description.trim().isEmpty) 'Line ${index + 1} description',
    if (line.quantity.trim().isEmpty) 'Line ${index + 1} quantity',
    if (line.unitPrice.trim().isEmpty) 'Line ${index + 1} unit price',
  ],
];

/// The draft-save body (`CreateSalesInvoiceSchema`) for a historical record.
/// Both confirmation flags are `false` (AC1): mobile has no evidence
/// confirmation step. No current adjustments (withholding, SC/PWD, extra VAT)
/// are sent; the server refuses them for historical capture.
Map<String, Object?> historicalSaveBody({
  required String companyId,
  required int branchId,
  required HistoricalDraft draft,
}) {
  String? text(String value) {
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
  }

  return {
    'companyId': companyId,
    'branchId': branchId,
    'recordOrigin': 'historical',
    'sourceCustomerName': draft.customerName.trim(),
    if (text(draft.customerTin) case final tin?) 'sourceCustomerTin': tin,
    if (text(draft.customerAddress) case final address?)
      'sourceCustomerAddress': address,
    if (draft.evidenceType case final type?) 'evidenceType': type.wire,
    'sourceReference': draft.sourceReference.trim(),
    if (text(draft.originalInvoiceNo) case final number?)
      'originalInvoiceNo': number,
    if (draft.sellerVat case final vat?)
      'historicalSellerVatRegistrationType': vat.wire,
    'historicalFactsConfirmed': false,
    'historicalReceivableConfirmed': false,
    'transactionDate': draft.originalDate.trim(),
    'documentType': 'sales_invoice',
    'salesType': 'cash',
    if (text(draft.notes) case final notes?) 'notes': notes,
    'lineItems': [
      for (final line in draft.lines)
        {
          'description': line.description.trim(),
          'quantity': line.quantity.trim(),
          'unitPrice': line.unitPrice.trim(),
          if (text(line.discount) case final discount?)
            'discountAmount': discount,
          if (line.taxTreatment case final treatment?)
            'historicalTaxType': treatment.wire,
          if (text(line.recordedVat) case final vat?) 'recordedVatAmount': vat,
          'vatInclusive': line.vatInclusive,
        },
    ],
  };
}

/// A saved historical record, as `salesInvoices.create` (or `get`) answers.
class HistoricalRecord {
  const HistoricalRecord({
    required this.id,
    required this.status,
    required this.historical,
    required this.sourceReference,
    required this.evidenceType,
    required this.originalInvoiceNo,
    required this.factsConfirmed,
    required this.receivableConfirmed,
    required this.paymentStatus,
    required this.amountPaid,
    required this.netAmount,
    required this.transactionDate,
  });

  final int id;
  final String status;

  /// `recordOrigin == "historical"`.
  final bool historical;
  final String sourceReference;
  final HistoricalEvidenceType? evidenceType;
  final String? originalInvoiceNo;
  final bool factsConfirmed;
  final bool receivableConfirmed;
  final String paymentStatus;
  final String amountPaid;
  final String netAmount;
  final String transactionDate;

  bool get isDraft => status == 'draft';
}

HistoricalRecord parseHistoricalRecord(Object? json) {
  if (json is! Map || json['id'] is! int || json['status'] is! String) {
    throw const MalformedInvoiceEditorAnswer();
  }
  String text(String key) {
    final value = json[key];
    return value is String ? value : '';
  }

  final original = text('originalInvoiceNo').trim();
  return HistoricalRecord(
    id: json['id'] as int,
    status: json['status'] as String,
    historical: json['recordOrigin'] == 'historical',
    sourceReference: text('sourceReference'),
    evidenceType: HistoricalEvidenceType.fromWire(json['evidenceType']),
    originalInvoiceNo: original.isEmpty ? null : original,
    factsConfirmed: json['historicalFactsConfirmed'] == true,
    receivableConfirmed: json['historicalReceivableConfirmed'] == true,
    paymentStatus: text('paymentStatus'),
    amountPaid: text('amountPaid'),
    netAmount: text('netAmount'),
    transactionDate: text('transactionDate'),
  );
}

/// The server would not post the record; [message] is its reason.
class HistoricalPostRefused implements Exception {
  const HistoricalPostRefused(this.message);
  final String message;
}

class HistoricalRecordRepository {
  HistoricalRecordRepository(this._dio);

  final Dio _dio;

  /// `POST /sales-invoice-official-receipt/invoices` with
  /// `recordOrigin: "historical"`: Save Historical Draft. Sent as
  /// [WriteOperation.invoiceCreate] (the same route and register row as
  /// INV-6), with the `operation_record` UUID as its `Idempotency-Key`, and
  /// never resent automatically. A refusal with reasons is an
  /// [InvoicePreviewRefused].
  Future<HistoricalRecord> save(
    Map<String, Object?> body, {
    required String key,
  }) async {
    try {
      return await sendWrite(WriteOperation.invoiceCreate, (options) async {
        final response = await _dio.post<Object?>(
          '${ApiConstants.versionedUrl}/sales-invoice-official-receipt/'
          'invoices',
          data: body,
          options: options,
        );
        return parseHistoricalRecord(response.data);
      }, key: key);
    } on DioException catch (error) {
      final refused = previewRefusalOf(error);
      if (refused != null) throw refused;
      rethrow;
    }
  }

  /// `POST /sales-invoice-official-receipt/invoices/{id}/post`, once, on the
  /// user's tap (AC2). The server's guard refuses an unconfirmed historical
  /// draft with a 400 and its reason, which is a [HistoricalPostRefused].
  ///
  /// Sent without an `Idempotency-Key` and not resent: posting is keyed by
  /// the record ID, and the server returns an already posted invoice
  /// unchanged, so a repeated tap can't issue twice. It is not a
  /// `WriteOperation` (see `docs/historical-records.md`).
  Future<HistoricalRecord> post(int id) async {
    try {
      final response = await _dio.post<Object?>(
        '${ApiConstants.versionedUrl}/sales-invoice-official-receipt/'
        'invoices/$id/post',
        data: const <String, Object?>{},
      );
      return parseHistoricalRecord(response.data);
    } on DioException catch (error) {
      if (error.response?.statusCode == 400) {
        final body = error.response?.data;
        final message = body is Map ? body['message'] : null;
        throw HistoricalPostRefused(
          message is String && message.trim().isNotEmpty
              ? message.trim()
              : historicalPostRefusedFallback,
        );
      }
      rethrow;
    }
  }
}

/// Shown when the server refused a post without saying why.
const historicalPostRefusedFallback =
    'The server keeps this historical record as an unconfirmed draft.';

@riverpod
HistoricalRecordRepository historicalRecordRepository(Ref ref) =>
    HistoricalRecordRepository(ref.watch(dioProvider));
