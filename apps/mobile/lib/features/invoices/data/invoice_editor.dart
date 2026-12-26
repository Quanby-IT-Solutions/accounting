import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/invoices/data/invoice_number.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_editor.g.dart';

/// INV-5: what the invoice editor reads from the server. The template is
/// `salesInvoices.getTemplate`; the totals are `salesInvoices.previewTotals`
/// (`POST /sales-invoice-official-receipt/totals-preview`), which prices an
/// unsaved invoice and writes nothing. Every amount is the server's decimal
/// string (P05): the phone never adds, rounds or recomputes money.

/// The server answered something that is not a template or a preview.
class MalformedInvoiceEditorAnswer implements Exception {
  const MalformedInvoiceEditorAnswer();
}

/// The template for a VAT seller, and for a non-VAT seller.
const vatInvoiceTemplate = 'vat_invoice';
const nonVatInvoiceTemplate = 'non_vat_invoice';

/// The template type the editor uses for a seller's VAT registration
/// (`sellerVatRegistrationType`): `non_vat_invoice` for a non-VAT seller,
/// otherwise `vat_invoice`.
String templateTypeFor(String sellerVatRegistrationType) =>
    sellerVatRegistrationType == 'non_vat'
    ? nonVatInvoiceTemplate
    : vatInvoiceTemplate;

/// The parts of the company's receipt template the editor's header shows.
class InvoiceTemplate {
  const InvoiceTemplate({
    required this.companyId,
    required this.templateType,
    required this.sellerVatRegistrationType,
    required this.brandName,
    required this.documentTitle,
    required this.sellerRegisteredName,
    required this.sellerTin,
    required this.sellerAddress,
    this.numberDigits,
    this.logoUrl = '',
  });

  final String companyId;
  final String templateType;

  /// `invoiceNumberDigits`: the length every invoice number prints at.
  final int? numberDigits;

  /// RON-406: the saved logo's address, empty when there is none.
  final String logoUrl;

  /// `vat`, `non_vat` or `unconfigured`.
  final String sellerVatRegistrationType;
  final String brandName;
  final String documentTitle;
  final String sellerRegisteredName;
  final String sellerTin;
  final String sellerAddress;
}

InvoiceTemplate parseInvoiceTemplate(Object? json) {
  if (json is! Map) throw const MalformedInvoiceEditorAnswer();
  String text(String key) {
    final value = json[key];
    return value is String ? value : '';
  }

  final companyId = text('companyId');
  final templateType = text('templateType');
  if (companyId.isEmpty || templateType.isEmpty) {
    throw const MalformedInvoiceEditorAnswer();
  }
  return InvoiceTemplate(
    companyId: companyId,
    templateType: templateType,
    sellerVatRegistrationType: text('sellerVatRegistrationType'),
    brandName: text('brandName'),
    documentTitle: text('documentTitle'),
    sellerRegisteredName: text('sellerRegisteredName'),
    sellerTin: text('sellerTin'),
    sellerAddress: text('sellerAddress'),
    numberDigits: normalizeInvoiceNumberDigits(json['invoiceNumberDigits']),
    logoUrl: text('logoUrl'),
  );
}

/// One priced line of a preview, as the server sent it.
class PreviewLine {
  const PreviewLine({
    required this.lineNo,
    required this.description,
    required this.quantity,
    required this.unitPrice,
    required this.vatAmount,
    required this.netAmount,
    required this.grossAmount,
    this.taxType = '',
    this.discountAmount = '',
    this.vatInclusive,
    this.benefit,
  });

  final int lineNo;

  /// INV-9: the treatment the server applied, the line's discount and its
  /// price basis, as the server sent them (empty or `null` if not sent).
  final String taxType;
  final String discountAmount;
  final bool? vatInclusive;
  final String description;
  final String quantity;
  final String unitPrice;
  final String vatAmount;
  final String netAmount;
  final String grossAmount;

  /// RON-419: the verified benefit applied to the line, or `null`.
  final LineBenefit? benefit;
}

/// RON-419: what a verified benefit took off one line.
typedef LineBenefit = ({
  String vatExemptionAmount,
  String discountAmount,

  /// The ordinary promotion was better, so it was used instead.
  bool regularPromotion,
});

/// RON-419: the rows of the web's "Sales and amount due" that are not among
/// the invoice's saved totals. Decimal strings (P05).
class SalesSummary {
  const SalesSummary({
    required this.totalSalesVatInclusive,
    required this.lessVat,
    required this.amountNetOfVat,
    required this.discountBase,
    required this.nonVatSales,
    required this.exemptSales,
    required this.amountDueBeforeVat,
    required this.statutoryBenefit,
  });

  final String totalSalesVatInclusive;
  final String lessVat;
  final String amountNetOfVat;
  final String discountBase;
  final String nonVatSales;
  final String exemptSales;

  /// The web's "Amount Due": the total less its VAT and the withholding.
  final String amountDueBeforeVat;

  /// A line has a statutory benefit, not only an ordinary promotion.
  final bool statutoryBenefit;
}

SalesSummary? _parseSalesSummary(Object? json) {
  if (json is! Map) return null;
  final values = [
    for (final key in const [
      'totalSalesVatInclusive',
      'lessVat',
      'amountNetOfVat',
      'discountBase',
      'nonVatSales',
      'exemptSales',
      'amountDueBeforeVat',
    ])
      if (json[key] case final String value) value,
  ];
  if (values.length != 7) return null;
  return SalesSummary(
    totalSalesVatInclusive: values[0],
    lessVat: values[1],
    amountNetOfVat: values[2],
    discountBase: values[3],
    nonVatSales: values[4],
    exemptSales: values[5],
    amountDueBeforeVat: values[6],
    statutoryBenefit: json['statutoryBenefit'] == true,
  );
}

LineBenefit? _parseLineBenefit(Object? json) {
  if (json is! Map) return null;
  final exemption = json['vatExemptionAmount'];
  final discount = json['discountAmount'];
  if (exemption is! String || discount is! String) return null;
  return (
    vatExemptionAmount: exemption,
    discountAmount: discount,
    regularPromotion: json['regularPromotion'] == true,
  );
}

/// The server's totals for an unsaved invoice. [preview] is always true on
/// the wire; the editor labels everything here as a preview.
class InvoicePreview {
  const InvoicePreview({
    required this.transactionDate,
    required this.sellerVatRegistrationType,
    required this.totals,
    required this.lines,
    this.salesSummary,
  });

  /// RON-419: the web's other summary rows; `null` from an older server.
  final SalesSummary? salesSummary;

  /// The Philippine business date the server priced it for (P06).
  final String transactionDate;
  final String sellerVatRegistrationType;

  /// The totals in the order they are shown: label and decimal string.
  final List<(String, String)> totals;
  final List<PreviewLine> lines;

  /// The amount due, as the server sent it.
  String get amountDue => totals.last.$2;

  /// The amount of one [previewTotalLabels] row, or `null`.
  String? total(String label) => [
    for (final (name, value) in totals)
      if (name == label) value,
  ].firstOrNull;
}

/// The totals a preview shows, by the server's key, in order.
const previewTotalLabels = [
  ('grossAmount', 'Gross amount'),
  ('discountAmount', 'Discount'),
  ('vatableAmount', 'VATable sales'),
  ('vatExemptAmount', 'VAT-exempt sales'),
  ('zeroRatedAmount', 'Zero-rated sales'),
  ('outputVatAmount', 'VAT'),
  ('netAmount', 'Net amount'),
  ('statutoryDiscountAmount', 'SC/PWD discount'),
  ('withholdingTax', 'Withholding tax'),
  ('amountDue', 'Amount due'),
];

InvoicePreview parseInvoicePreview(Object? json) {
  if (json is! Map || json['preview'] != true || json['lines'] is! List) {
    throw const MalformedInvoiceEditorAnswer();
  }
  String money(Map row, String key) {
    final value = row[key];
    if (value is! String) throw const MalformedInvoiceEditorAnswer();
    return value;
  }

  return InvoicePreview(
    transactionDate: json['transactionDate'] is String
        ? json['transactionDate'] as String
        : '',
    sellerVatRegistrationType: json['sellerVatRegistrationType'] is String
        ? json['sellerVatRegistrationType'] as String
        : '',
    salesSummary: _parseSalesSummary(json['salesSummary']),
    totals: [
      for (final (key, label) in previewTotalLabels) (label, money(json, key)),
    ],
    lines: [
      for (final row in json['lines'] as List)
        if (row is Map)
          PreviewLine(
            lineNo: row['lineNo'] is int ? row['lineNo'] as int : 0,
            description: row['description'] is String
                ? row['description'] as String
                : '',
            quantity: money(row, 'quantity'),
            unitPrice: money(row, 'unitPrice'),
            vatAmount: money(row, 'vatAmount'),
            netAmount: money(row, 'netAmount'),
            grossAmount: money(row, 'grossAmount'),
            taxType: row['taxType'] is String ? row['taxType'] as String : '',
            discountAmount: row['discountAmount'] is String
                ? row['discountAmount'] as String
                : '',
            vatInclusive: row['vatInclusive'] is bool
                ? row['vatInclusive'] as bool
                : null,
            benefit: _parseLineBenefit(row['benefit']),
          )
        else
          throw const MalformedInvoiceEditorAnswer(),
    ],
  );
}

/// One reason a preview was refused: the 1-based [line] it is about (`null`
/// for the whole invoice), the [field] it names, and the server's message.
class PreviewFieldError {
  const PreviewFieldError({this.line, this.field, required this.message});

  final int? line;
  final String? field;
  final String message;
}

/// A preview the server refused with reasons (400).
class InvoicePreviewRefused implements Exception {
  const InvoicePreviewRefused(this.errors);

  final List<PreviewFieldError> errors;
}

String _clip(String text) {
  final trimmed = text.trim();
  return trimmed.length > 300 ? trimmed.substring(0, 300) : trimmed;
}

/// The reasons in a refused preview. The endpoint's own refusals arrive as
/// `data.fieldErrors` (`[{line, field, message}]`); a body the contract
/// rejects arrives as `data.issues` (`[{path, message}]`, where a path
/// `["lineItems", 0, "quantity"]` is line 1's quantity). Both are read.
/// `null` when [error] is not a 400 with reasons.
InvoicePreviewRefused? previewRefusalOf(DioException error) {
  if (error.response?.statusCode != 400) return null;
  final body = error.response?.data;
  final data = body is Map ? body['data'] : null;
  final errors = <PreviewFieldError>[];
  final fieldErrors = data is Map ? data['fieldErrors'] : null;
  if (fieldErrors is List) {
    for (final row in fieldErrors) {
      if (row is! Map || row['message'] is! String) continue;
      final line = row['line'];
      final field = row['field'];
      errors.add(
        PreviewFieldError(
          line: line is int && line > 0 ? line : null,
          field: field is String ? field : null,
          message: _clip(row['message'] as String),
        ),
      );
    }
  }
  final issues = data is Map ? data['issues'] : null;
  if (issues is List) {
    for (final issue in issues) {
      if (issue is! Map || issue['message'] is! String) continue;
      final path = issue['path'] is List ? issue['path'] as List : const [];
      int? line;
      String? field;
      if (path.length >= 2 && path[0] == 'lineItems' && path[1] is int) {
        line = (path[1] as int) + 1;
        field = path.length >= 3 && path[2] is String
            ? path[2] as String
            : null;
      } else if (path.isNotEmpty && path.first is String) {
        field = path.first as String;
      }
      errors.add(
        PreviewFieldError(
          line: line,
          field: field,
          message: _clip(issue['message'] as String),
        ),
      );
    }
  }
  if (errors.isEmpty) {
    final message = body is Map ? body['message'] : null;
    if (message is! String || message.trim().isEmpty) return null;
    errors.add(PreviewFieldError(message: _clip(message)));
  }
  return InvoicePreviewRefused(errors);
}

/// The date a preview body carries. The server replaces it with its own
/// Philippine business date (P06); it is only there because the draft-save
/// body requires one.
String previewRequestDate(DateTime now) =>
    '${now.year.toString().padLeft(4, '0')}-'
    '${now.month.toString().padLeft(2, '0')}-'
    '${now.day.toString().padLeft(2, '0')}';

/// INV-7: the two sale types the server takes (`SalesTypeSchema`). A
/// charge sale is `credit` on the wire.
enum SaleType {
  cash('cash', 'Cash sale'),
  charge('credit', 'Charge sale');

  const SaleType(this.wire, this.label);

  /// The `salesType` value sent.
  final String wire;
  final String label;
}

enum InvoiceSalesChannel {
  unclassified(null, 'Unclassified'),
  online('online', 'Online store'),
  physical('physical', 'Physical store');

  const InvoiceSalesChannel(this.wire, this.label);

  final String? wire;
  final String label;

  static InvoiceSalesChannel fromWire(Object? value) => switch (value) {
    'online' => online,
    'physical' => physical,
    _ => unclassified,
  };
}

/// The longest terms the server accepts (`terms`, max 120).
const invoiceTermsMaxLength = 120;

/// The preview request: the draft-save body (`CreateSalesInvoiceSchema`)
/// built from what the editor holds. The buyer's record is sent when one
/// was picked; quantities and prices are sent as typed, so the server is
/// the one that accepts or refuses them (AC3).
///
/// INV-9: each line also sends its picked tax treatment (`taxConfigId`),
/// its discount when entered and its price basis; the invoice sends the
/// recorded CWT (`withholdingTax`) when entered. A line with none of these
/// sends the INV-6 body unchanged.
///
/// INV-10: [benefit] is the beneficiary and verification part
/// (`benefitPayload`); empty when no benefit is entered.
///
/// INV-7: a charge sale sends `salesType: credit` with its due date
/// (`YYYY-MM-DD`) and terms when entered. A cash sale's body is unchanged:
/// no due date or terms are sent with it.
///
/// INV-17: [documentType] is the invoice type picked (`sales_invoice` when
/// none was). INV-18: [withholdingTaxAllocation] is the CWT split by tax
/// class, sent when one was entered and is valid. INV-16: each line's
/// [LinePick.carry] (saved facts the phone does not show) is sent as saved.
Map<String, Object?> previewBody({
  required String companyId,
  required int branchId,
  required BuyerPick buyer,
  required List<LinePick> lines,
  required String notes,
  required DateTime now,
  String withholdingTax = '',
  Map<String, Object?> benefit = const {},
  SaleType saleType = SaleType.cash,
  String dueDate = '',
  String terms = '',
  String documentType = 'sales_invoice',
  Map<String, String>? withholdingTaxAllocation,
}) {
  final customerId = int.tryParse(buyer.customerId ?? '');
  final charge = saleType == SaleType.charge;
  return {
    'companyId': companyId,
    'branchId': branchId,
    if (customerId != null) 'customerId': customerId,
    'transactionDate': previewRequestDate(now),
    'documentType': documentType,
    'salesType': saleType.wire,
    if (charge && dueDate.trim().isNotEmpty) 'dueDate': dueDate.trim(),
    if (charge && terms.trim().isNotEmpty) 'terms': terms.trim(),
    if (notes.trim().isNotEmpty) 'notes': notes.trim(),
    if (withholdingTax.trim().isNotEmpty)
      'withholdingTax': withholdingTax.trim(),
    if (withholdingTaxAllocation != null)
      'withholdingTaxAllocation': withholdingTaxAllocation,
    ...benefit,
    'lineItems': [
      for (final line in lines)
        {
          ...line.carry,
          if (int.tryParse(line.itemId) case final id?) 'productServiceId': id,
          'description': line.label,
          if (line.unit.isNotEmpty) 'unit': line.unit,
          'quantity': line.quantity.trim(),
          'unitPrice': line.unitPrice.trim(),
          if (line.discountAmount.trim().isNotEmpty)
            'discountAmount': line.discountAmount.trim(),
          if (int.tryParse(line.taxConfigId ?? '') case final tax?)
            'taxConfigId': tax,
          'vatInclusive': line.vatInclusive,
        },
    ],
  };
}

/// INV-6: what `salesInvoices.create` answers for a posted invoice: its
/// official number and date (decimal strings, P05). INV-7 adds what a
/// charge invoice shows: its sale type, due date, terms and balance.
class PostedInvoice {
  const PostedInvoice({
    required this.id,
    required this.number,
    required this.status,
    required this.transactionDate,
    required this.totalAmountDue,
    this.salesType = '',
    this.dueDate = '',
    this.terms = '',
    this.balanceDue = '',
    this.amountPaid = '',
    this.paymentStatus = '',
  });

  final int id;

  /// The official number (`invoiceNo`, else the primary document number).
  final String number;
  final String status;
  final String transactionDate;
  final String totalAmountDue;

  /// `cash` or `credit`, as the server saved it.
  final String salesType;
  final String dueDate;
  final String terms;
  final String balanceDue;
  final String amountPaid;
  final String paymentStatus;

  /// A charge sale: the server saved it as `credit`.
  bool get isCharge => salesType == SaleType.charge.wire;
}

PostedInvoice parsePostedInvoice(Object? json) {
  if (json is! Map || json['id'] is! int) {
    throw const MalformedInvoiceEditorAnswer();
  }
  String text(String key) {
    final value = json[key];
    return value is String ? value : '';
  }

  final number =
      usableInvoiceNumber(json['invoiceNo']) ??
      usableInvoiceNumber(json['primaryDocumentNo']) ??
      usableInvoiceNumber(json['receiptNo']);
  if (number == null) throw const MalformedInvoiceEditorAnswer();
  return PostedInvoice(
    id: json['id'] as int,
    number: number,
    status: text('status'),
    transactionDate: text('transactionDate'),
    totalAmountDue: text('totalAmountDue'),
    salesType: text('salesType'),
    dueDate: text('dueDate'),
    terms: text('terms'),
    balanceDue: text('balanceDue'),
    amountPaid: text('amountPaid'),
    paymentStatus: text('paymentStatus'),
  );
}

/// INV-8: the server answered a create with a saved draft instead of a
/// posted invoice (AC1). The app keeps [id] and offers Save & Post for that
/// record, never a second create.
class SavedUnpostedDraft implements Exception {
  const SavedUnpostedDraft(this.id);

  final int id;
}

/// The saved draft [json] carries, or `null` when it is not one: a create
/// answer with `status: "draft"` and a positive integer `id`.
SavedUnpostedDraft? savedUnpostedDraftOf(Object? json) {
  if (json is! Map || json['status'] != 'draft') return null;
  final id = json['id'];
  return id is int && id > 0 ? SavedUnpostedDraft(id) : null;
}

class InvoiceEditorRepository {
  InvoiceEditorRepository(this._dio);

  final Dio _dio;

  /// `GET /sales-invoice-official-receipt/receipt-template/{companyId}`.
  Future<InvoiceTemplate> template(
    String companyId,
    String templateType,
  ) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}/sales-invoice-official-receipt/'
      'receipt-template/${Uri.encodeComponent(companyId)}',
      queryParameters: {'templateType': templateType},
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseInvoiceTemplate(response.data);
  }

  /// The seller's template: `vat_invoice` first, which carries the seller's
  /// VAT registration; a non-VAT seller then gets `non_vat_invoice`.
  Future<InvoiceTemplate> sellerTemplate(String companyId) async {
    final vat = await template(companyId, vatInvoiceTemplate);
    final type = templateTypeFor(vat.sellerVatRegistrationType);
    return type == vat.templateType ? vat : template(companyId, type);
  }

  /// `POST /sales-invoice-official-receipt/totals-preview`. Not a write:
  /// nothing is saved and no number is allocated, so it carries no
  /// idempotency key and is not in the write register. A refusal with
  /// reasons is an [InvoicePreviewRefused].
  Future<InvoicePreview> previewTotals(Map<String, Object?> body) async {
    try {
      final response = await _dio.post<Object?>(
        '${ApiConstants.versionedUrl}/sales-invoice-official-receipt/'
        'totals-preview',
        data: body,
      );
      return parseInvoicePreview(response.data);
    } on DioException catch (error) {
      final refused = previewRefusalOf(error);
      if (refused != null) throw refused;
      rethrow;
    }
  }

  /// INV-6: `POST /sales-invoice-official-receipt/invoices`, which saves and
  /// posts a cash invoice in one transaction; INV-7 sends a charge invoice
  /// the same way (same route, same register row). Sent with
  /// `Idempotency-Key: [key]` (the `operation_record` UUID) as
  /// [WriteOperation.invoiceCreate], which is never resent automatically. A
  /// refusal with reasons is an [InvoicePreviewRefused]. A saved but
  /// unposted answer (`status: "draft"`) is a [SavedUnpostedDraft] (INV-8).
  Future<PostedInvoice> createAndPost(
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
        // INV-8 (AC1): saved but not posted. The caller keeps this record.
        final draft = savedUnpostedDraftOf(response.data);
        if (draft != null) throw draft;
        return parsePostedInvoice(response.data);
      }, key: key);
    } on DioException catch (error) {
      final refused = previewRefusalOf(error);
      if (refused != null) throw refused;
      rethrow;
    }
  }
}

@riverpod
InvoiceEditorRepository invoiceEditorRepository(Ref ref) =>
    InvoiceEditorRepository(ref.watch(dioProvider));
