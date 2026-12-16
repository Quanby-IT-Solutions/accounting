import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/invoices/data/invoice_withholding.dart';

/// INV-16: the web's draft review (`incomplete-invoice-draft.ts`) and its
/// Post rule (`canPost` on the sales-invoice register), read from a saved
/// invoice as `salesInvoices.get` or the register returns it.

const _zeroTaxTreatments = {
  'vat_exempt',
  'zero_rated',
  'non_vat',
  'out_of_scope',
};

bool _isInvoiceDate(Object? value) {
  if (value is! String) return false;
  final match = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(value);
  if (match == null || match.group(1) == '0000') return false;
  final year = int.parse(match.group(1)!);
  final month = int.parse(match.group(2)!);
  final day = int.parse(match.group(3)!);
  final date = DateTime.utc(year, month, day);
  return date.year == year && date.month == month && date.day == day;
}

String _text(Object? value) => value is String ? value.trim() : '';

bool _blank(Object? value) => _text(value).isEmpty;

bool _mayRestoreLegacyExemptTax(Map json) {
  final seller = json['sellerVatRegistrationType'];
  final net = invoiceMoneyCents(_text(json['netAmount']));
  return (seller == 'vat' || seller == 'non_vat') &&
      net != null &&
      net > BigInt.zero &&
      invoiceMoneyCents(_text(json['vatExemptAmount'])) == net &&
      invoiceMoneyCents(_text(json['vatableAmount'])) == BigInt.zero &&
      invoiceMoneyCents(_text(json['zeroRatedAmount'])) == BigInt.zero &&
      invoiceMoneyCents(_text(json['outputVatAmount'])) == BigInt.zero;
}

/// Whether the saved [json] carries a statutory benefit as recorded by the
/// server (`usesRecordedBenefit` in the web's review).
bool usesRecordedBenefit(Map json) {
  final breakdown = json['statutoryDiscountBreakdown'];
  final discount = invoiceMoneyCents(_text(json['scPwdDiscount']));
  return json['statutoryBenefitVerification'] != null ||
      !_blank(json['oscaPwdIdNo']) ||
      (breakdown is List && breakdown.isNotEmpty) ||
      (discount != null && discount > BigInt.zero);
}

/// What a saved draft still needs before it can be posted, named as the
/// web names them; empty when nothing is missing, and for anything that is
/// not a system-issued electronic draft (the web's `incompleteDraftFields`).
List<String> incompleteDraftFields(Map json) {
  final id = json['id'];
  if (json['status'] != 'draft' ||
      id is! int ||
      id <= 0 ||
      json['recordOrigin'] == 'historical' ||
      json['postingStatus'] == 'posted' ||
      json['postedAt'] != null ||
      json['canonicalJournalEntryId'] != null ||
      !_blank(json['manualSerial']) ||
      !_blank(json['offlineProvisionalNumber']) ||
      !_blank(json['finalNumber']) ||
      json['pendingSync'] == true) {
    return const [];
  }
  final fields = <String>[];
  if (_blank(json['companyId'])) fields.add('Seller');
  if (json['branchId'] == null) fields.add('Issuing branch');
  // RON-405: only a charge sale needs a customer.
  if (json['customerId'] == null && json['salesType'] != 'cash') {
    fields.add('Customer');
  }
  if (!_isInvoiceDate(json['transactionDate'])) fields.add('Invoice date');
  final raw = json['lineItems'];
  final lines = [
    if (raw is List)
      for (final line in raw)
        if (line is Map) line,
  ];
  if (lines.isEmpty) return [...fields, 'Line items'];
  if (lines.any(
    (line) => line['productServiceId'] == null && _blank(line['description']),
  )) {
    fields.add('Item description');
  }
  if (lines.any((line) {
    final quantity = _text(line['quantity']);
    if (!RegExp(r'^\d{1,10}(?:\.\d{1,4})?$').hasMatch(quantity)) return true;
    final scaled = scaledDecimal(quantity, quantityPlaces);
    return scaled == null || scaled <= BigInt.zero;
  })) {
    fields.add('Positive quantity');
  }
  if (lines.any(
    (line) => invoiceMoneyCents(_text(line['unitPrice'])) == null,
  )) {
    fields.add('Unit price');
  }
  final legacyTax = _mayRestoreLegacyExemptTax(json);
  if (!usesRecordedBenefit(json) &&
      lines.any((line) {
        if (line['taxConfigId'] != null || line['productServiceId'] != null) {
          return false;
        }
        final zeroVat =
            invoiceMoneyCents(_text(line['vatAmount'])) == BigInt.zero;
        final taxType = line['taxType'];
        final zeroTreatment = taxType is String && taxType.isNotEmpty
            ? _zeroTaxTreatments.contains(taxType)
            : legacyTax;
        return !(zeroVat && zeroTreatment);
      })) {
    fields.add('Tax treatment');
  }
  return fields;
}

/// Whether a historical draft's evidence is confirmed for posting, as the
/// web requires before its Post: facts and receivable confirmed, from an
/// original invoice with its number.
bool historicalPostReady(Map json) =>
    json['historicalFactsConfirmed'] == true &&
    json['historicalReceivableConfirmed'] == true &&
    json['evidenceType'] == 'original_invoice' &&
    !_blank(json['originalInvoiceNo']);

/// The web's `canPost` for a saved draft: a draft, nothing missing from the
/// review, and, for a historical record, its evidence confirmed. A paper
/// (manual) draft is finished by the paper recovery flow, which the phone
/// does not offer.
bool draftPostAllowed(Map json) {
  if (json['status'] != 'draft') return false;
  if (!_blank(json['manualSerial'])) return false;
  if (json['recordOrigin'] == 'historical') return historicalPostReady(json);
  return incompleteDraftFields(json).isEmpty;
}
