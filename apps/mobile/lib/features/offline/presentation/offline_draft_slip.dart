import 'dart:convert';

import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_withholding.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_estimate.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';
import 'package:mobile/services/local_db/local_database.dart';

/// What one offline draft holds, read back from the phone with no network:
/// its buyer, lines and an estimate of the totals (RON-341; gross less line
/// discounts when they can't be worked out). The invoice view and the details
/// page show it. The provisional slip is gone (owner, 2026-12-17).

/// Under the full estimate of the totals.
const slipTotalsNote =
    'Estimates made on this phone. The server confirms the VAT, discounts, '
    'withholding and final total when the draft syncs.';

/// What the gross estimate is, under it, when there is no full estimate.
const slipEstimateNote =
    'Estimate only: quantity times unit price less line discounts, as entered '
    'on this phone. VAT, statutory and group discounts, withholding and the '
    'final total are calculated by the server when the draft is synced and '
    'issued online.';

/// One line as the slip shows it: the stored strings, and its estimate.
class SlipLine {
  const SlipLine({
    required this.description,
    required this.quantity,
    required this.unitPrice,
    required this.discount,
    required this.estimate,
  });

  final String description;
  final String quantity;
  final String unitPrice;

  /// The line discount as typed; empty for none.
  final String discount;

  /// Quantity × unit price − discount, a decimal string to 2 places, or
  /// `null` when a stored value is not a plain decimal.
  final String? estimate;
}

/// What a slip shows of one draft.
class OfflineDraftSlip {
  const OfflineDraftSlip({
    required this.offReference,
    required this.sellerName,
    required this.capturedAt,
    required this.buyer,
    required this.lines,
    required this.estimate,
    this.totals,
    this.payload = const {},
  });

  /// The entries as stored.
  final Map<Object?, Object?> payload;

  /// The full estimate, why there is none, or `null` when the saved tax
  /// treatments weren't given.
  final OfflineTotalsResult? totals;

  final String offReference;
  final String sellerName;
  final DateTime capturedAt;
  final String buyer;
  final List<SlipLine> lines;

  /// The sum of the line estimates, or `null` when any line has none.
  final String? estimate;
}

final _ten = BigInt.from(10);

/// [quantity] × [unitPrice] − [discount] in exact cents (P05): the product
/// is taken at 6 places and rounded half up to 2.
BigInt? slipLineCents(String quantity, String unitPrice, String discount) {
  final qty = scaledDecimal(quantity, quantityPlaces);
  final price = scaledDecimal(unitPrice, moneyPlaces);
  if (qty == null || price == null) return null;
  final product = qty * price; // 10^6
  final half = _ten.pow(quantityPlaces) ~/ BigInt.two;
  final gross = (product + half) ~/ _ten.pow(quantityPlaces);
  final off = discount.trim().isEmpty
      ? BigInt.zero
      : invoiceMoneyCents(discount);
  if (off == null) return null;
  return gross - off;
}

/// The slip of [draft]: its stored payload read back, the buyer named as the
/// phone knows it ([customerName] for a picked customer), never a TIN, ID or
/// address. With the saved [taxes] and [items], it carries the full estimate.
OfflineDraftSlip offlineDraftSlip(
  OfflineDraft draft, {
  required String sellerName,
  String? customerName,
  OfflineTaxes? taxes,
  List<OfflineItem> items = const [],
}) {
  final decoded = jsonDecode(draft.payloadJson);
  return offlineSlipOf(
    decoded is Map ? decoded : const {},
    offReference: draft.offReference,
    capturedAt: draft.capturedAt,
    sellerName: sellerName,
    customerName: customerName,
    taxes: taxes,
    items: items,
  );
}

/// [offlineDraftSlip] of a payload, also one not saved yet.
OfflineDraftSlip offlineSlipOf(
  Map<Object?, Object?> payload, {
  required String offReference,
  required DateTime capturedAt,
  required String sellerName,
  String? customerName,
  OfflineTaxes? taxes,
  List<OfflineItem> items = const [],
}) {
  final typed = payload[offlineBuyerKey];
  final customerId = payload['customerId'];
  final buyer = typed is Map && '${typed['name'] ?? ''}'.trim().isNotEmpty
      ? '${typed['name']}'.trim()
      : customerName ??
            (customerId == null ? noBuyerName : 'Customer #$customerId');
  final lines = <SlipLine>[];
  BigInt? total = BigInt.zero;
  for (final line in payload['lineItems'] as List? ?? const []) {
    if (line is! Map) continue;
    String text(String key) => '${line[key] ?? ''}';
    final discount = text('discountAmount') == '0'
        ? ''
        : text('discountAmount');
    final cents = slipLineCents(text('quantity'), text('unitPrice'), discount);
    total = cents == null || total == null ? null : total + cents;
    lines.add(
      SlipLine(
        description: text('description'),
        quantity: text('quantity'),
        unitPrice: text('unitPrice'),
        discount: discount,
        estimate: cents == null ? null : invoiceMoney(cents),
      ),
    );
  }
  return OfflineDraftSlip(
    offReference: offReference,
    sellerName: sellerName,
    capturedAt: capturedAt,
    buyer: buyer,
    lines: lines,
    estimate: lines.isEmpty || total == null ? null : invoiceMoney(total),
    totals: taxes == null ? null : estimateOfflineTotals(payload, taxes, items),
    payload: payload,
  );
}

/// The estimated totals as label and decimal string, leaving out what is
/// zero apart from the total.
List<(String, String)> estimateRows(OfflineTotals totals) => [
  for (final (label, value) in [
    ('Gross amount', totals.grossAmount),
    ('Line discounts', totals.discountAmount),
    ('VATable sales', totals.vatableAmount),
    ('VAT-exempt sales', totals.vatExemptAmount),
    ('Zero-rated sales', totals.zeroRatedAmount),
    ('VAT', totals.outputVatAmount),
    ('Statutory discount', totals.statutoryDiscountAmount),
  ])
    if (value != '0.00') (label, value),
  ('Total', totals.netAmount),
  if (totals.withholdingTax != '0.00') ...[
    ('Less withholding tax', totals.withholdingTax),
    for (final (type, label) in const [
      ('vatable', 'Withheld on VATable sales'),
      ('vat_exempt', 'Withheld on VAT-exempt sales'),
      ('zero_rated', 'Withheld on zero-rated sales'),
      ('non_vat', 'Withheld on Non-VAT sales'),
    ])
      if (totals.withholdingTaxAllocation?[type] case final amount?)
        (label, amount),
  ],
];
