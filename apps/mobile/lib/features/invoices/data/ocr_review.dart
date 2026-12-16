import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/ocr_upload.dart';

/// INV-13: what an OCR result proposes for the new-invoice editor, and
/// whether it is strong enough to apply without review (M10).
///
/// OCR only proposes draft data. It never picks a customer or a catalog
/// item (M08), never issues anything, and never checks tax eligibility.
/// Amounts stay the strings OCR read, with separators and the currency
/// removed; the phone never adds or rounds them (P05).

/// The mark on an entry applied from a scan (AC1).
const fromOcrText = 'From OCR. Check it against the paper invoice.';

/// The least confidence (0-100) a result needs to be applied without
/// review.
const ocrAutoApplyConfidence = 85.0;

/// The advisory the OCR worker adds to every result. It is a reminder, not
/// an ambiguity or handwriting warning, so it does not block auto-apply.
/// Any other warning does.
const ocrStandingAdvisoryPrefix =
    'Review recognized names, dates, TINs, quantities, and amounts against '
    'the original before applying the scan.';

/// The OCR field keys the invoice extractor returns
/// (`apps/backend/src/modules/ocr/paddleocr-extractor.ts`).
const _invoiceNumberKeys = ['invoice_number'];
const _dateKeys = ['document_date'];
const _buyerNameKeys = ['customer_name'];
const _buyerTinKeys = ['customer_tin'];
const _buyerAddressKeys = ['customer_address'];

/// The invoice total, most specific first.
const _totalKeys = [
  'total_amount_due',
  'amount_due',
  'total_amount',
  'total_sales_vat_inclusive',
];

/// One proposed value, with the confidence OCR gave it.
class OcrProposedField {
  const OcrProposedField(this.label, {this.value, this.confidence});

  final String label;
  final String? value;
  final double? confidence;

  bool get found => value != null && value!.trim().isNotEmpty;

  /// Read with at least [ocrAutoApplyConfidence], or with no score.
  bool get confident =>
      confidence == null || confidence! >= ocrAutoApplyConfidence;
}

/// One table row OCR read as an invoice line.
class OcrProposedLine {
  const OcrProposedLine({
    required this.description,
    this.quantity,
    this.unitPrice,
    this.amount,
  });

  final String description;

  /// Normalised decimal strings, or `null` when not read as a number.
  final String? quantity;
  final String? unitPrice;
  final String? amount;

  /// A description and amounts the editor can use: a line amount, or a
  /// quantity and a unit price.
  bool get usable =>
      description.trim().isNotEmpty &&
      (amount != null || (quantity != null && unitPrice != null));
}

/// A decimal string from an OCR amount: separators, spaces and the peso
/// sign or code removed. `null` when it is not a plain number.
String? normalizeOcrAmount(String? raw) {
  if (raw == null) return null;
  var text = raw.trim();
  text = text.replaceAll(RegExp(r'^(?:PHP|Php|php|P|₱)\s*'), '');
  text = text.replaceAll(RegExp(r'[,\s₱]'), '');
  if (!RegExp(r'^-?\d+(?:\.\d+)?$').hasMatch(text)) return null;
  return text;
}

class OcrInvoiceProposal {
  const OcrInvoiceProposal({
    required this.invoiceNumber,
    required this.documentDate,
    required this.buyerName,
    required this.buyerTin,
    required this.buyerAddress,
    required this.total,
    required this.lines,
    required this.overallConfidence,
    required this.hasHandwriting,
    required this.warnings,
  });

  final OcrProposedField invoiceNumber;
  final OcrProposedField documentDate;
  final OcrProposedField buyerName;
  final OcrProposedField buyerTin;
  final OcrProposedField buyerAddress;
  final OcrProposedField total;
  final List<OcrProposedLine> lines;
  final double overallConfidence;
  final bool hasHandwriting;
  final List<String> warnings;

  /// Warnings about ambiguity, low confidence or handwriting: every one but
  /// the standing advisory.
  List<String> get blockingWarnings => [
    for (final warning in warnings)
      if (!warning.startsWith(ocrStandingAdvisoryPrefix)) warning,
  ];

  /// The total as a decimal string, or `null`.
  String? get totalAmount => normalizeOcrAmount(total.value);

  /// What a strong result needs and this one lacks, for the review's cues.
  List<String> get missing => [
    if (!invoiceNumber.found) 'Invoice number',
    if (!buyerName.found) 'Buyer name',
    if (totalAmount == null) 'Total',
    if (lines.isEmpty)
      'Lines'
    else if (!lines.every((l) => l.usable))
      'Line amounts',
  ];

  /// Strong enough to apply into an empty editor without review (AC1):
  /// confidence at least 85 overall and on each required field; invoice
  /// number, buyer, total and usable lines present; no ambiguity warning and
  /// no handwriting.
  bool get strong =>
      overallConfidence >= ocrAutoApplyConfidence &&
      missing.isEmpty &&
      invoiceNumber.confident &&
      buyerName.confident &&
      total.confident &&
      blockingWarnings.isEmpty &&
      !hasHandwriting;

  /// The source reference the notes get: the paper invoice's number and
  /// date. `null` when OCR read neither.
  String? get sourceNote {
    final parts = [
      if (invoiceNumber.found) 'invoice no. ${invoiceNumber.value!.trim()}',
      if (documentDate.found) 'dated ${documentDate.value!.trim()}',
    ];
    if (parts.isEmpty) return null;
    return 'Scanned source document: ${parts.join(', ')}.';
  }
}

OcrProposedField _field(OcrResult result, String label, List<String> keys) {
  for (final key in keys) {
    final field = result.fields[key];
    if (field != null &&
        field.value != null &&
        field.value!.trim().isNotEmpty) {
      return OcrProposedField(
        label,
        value: field.value!.trim(),
        confidence: field.confidence,
      );
    }
  }
  return OcrProposedField(label);
}

String _header(String text) => text.trim().toLowerCase();

/// The invoice lines from the first table with a description column and an
/// amount or unit price column.
List<OcrProposedLine> _lines(OcrResult result) {
  for (final table in result.tables) {
    if (table.isEmpty) continue;
    final headers = table.first.map(_header).toList();
    final description = headers.indexOf('description');
    final quantity = headers.indexOf('quantity');
    final unitPrice = headers.indexOf('unit price');
    final amount = headers.indexOf('amount');
    if (description < 0 || (amount < 0 && unitPrice < 0)) continue;
    String? cell(List<String> row, int index) =>
        index >= 0 && index < row.length ? row[index] : null;
    return [
      for (final row in table.skip(1))
        if ((cell(row, description) ?? '').trim().isNotEmpty)
          OcrProposedLine(
            description: cell(row, description)!.trim(),
            quantity: normalizeOcrAmount(cell(row, quantity)),
            unitPrice: normalizeOcrAmount(cell(row, unitPrice)),
            amount: normalizeOcrAmount(cell(row, amount)),
          ),
    ];
  }
  return const [];
}

OcrInvoiceProposal proposeInvoice(OcrResult result) => OcrInvoiceProposal(
  invoiceNumber: _field(result, 'Invoice number', _invoiceNumberKeys),
  documentDate: _field(result, 'Invoice date', _dateKeys),
  buyerName: _field(result, 'Buyer name', _buyerNameKeys),
  buyerTin: _field(result, 'Buyer TIN', _buyerTinKeys),
  buyerAddress: _field(result, 'Buyer address', _buyerAddressKeys),
  total: _field(result, 'Total', _totalKeys),
  lines: _lines(result),
  overallConfidence: result.overallConfidence,
  hasHandwriting: result.hasHandwriting,
  warnings: result.warnings,
);

/// What the user chose to apply. A `null` buyer or notes leaves that entry
/// as it is; lines are always added, never replace the current ones.
class OcrApplyChoice {
  const OcrApplyChoice({this.buyer, this.notes, this.lines = const []});

  final BuyerPick? buyer;
  final String? notes;
  final List<LinePick> lines;

  bool get isEmpty => buyer == null && notes == null && lines.isEmpty;

  /// How many entries this choice fills: the buyer, the notes and each line.
  int get fieldCount =>
      (buyer == null ? 0 : 1) + (notes == null ? 0 : 1) + lines.length;

  /// The entries a strong result fills on its own (AC1). The buyer is the
  /// typed name only, never a customer record (M08). Lines need an item
  /// the user picks, so they wait in the review.
  static OcrApplyChoice auto(OcrInvoiceProposal proposal) => OcrApplyChoice(
    buyer: proposal.buyerName.found
        ? BuyerPick(
            name: proposal.buyerName.value!,
            tin: proposal.buyerTin.value ?? '',
            address: proposal.buyerAddress.value ?? '',
          )
        : null,
    notes: proposal.sourceNote,
  );
}

/// One current entry that [OcrApplyChoice] would overwrite.
class OcrReplacement {
  const OcrReplacement(this.label, this.current, this.next);

  final String label;
  final String current;
  final String next;
}

/// The entries the editor already holds that [choice] would overwrite
/// (AC3). Empty when nothing would be lost.
List<OcrReplacement> ocrReplacements(
  OcrApplyChoice choice, {
  required BuyerPick buyer,
  required String notes,
}) => [
  if (choice.buyer != null &&
      buyer.name.trim().isNotEmpty &&
      (choice.buyer!.name != buyer.name ||
          choice.buyer!.customerId != buyer.customerId))
    OcrReplacement('Buyer', buyer.name, choice.buyer!.name),
  if (choice.notes != null && notes.trim().isNotEmpty && choice.notes != notes)
    OcrReplacement('Notes', notes, choice.notes!),
];

/// Whether a customer's saved TIN differs from the TIN OCR read. Only the
/// 9-digit TIN is compared (the branch code is often left off). `false`
/// when either is missing.
bool ocrTinDiffers(String? scanned, String saved) {
  String digits(String value) {
    final d = value.replaceAll(RegExp(r'\D'), '');
    return d.length > 9 ? d.substring(0, 9) : d;
  }

  if (scanned == null || digits(scanned).isEmpty || digits(saved).isEmpty) {
    return false;
  }
  return digits(scanned) != digits(saved);
}
