import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_withholding.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_draft_events.dart';
import 'package:mobile/features/offline/data/offline_estimate.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

/// RON-339: a printable provisional slip for one offline draft, made on the
/// phone with no network. It is never an invoice: it carries the OFF
/// reference (a draft reference, never a serial), the seller name saved on
/// the phone, the capture date, the buyer, the lines and an estimate of the
/// totals (RON-341; gross less line discounts when they can't be worked out),
/// all marked "Not an official invoice".

/// The slip's banner, on every page.
const notAnOfficialInvoice = 'NOT AN OFFICIAL INVOICE';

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

const slipFooter =
    'Provisional slip of an offline draft. It is not an official invoice or '
    'receipt and has no invoice number. The official invoice is issued online '
    'after the draft syncs.';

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
  });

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
  );
}

String _money(String? value) =>
    value == null || value.isEmpty ? '-' : formatMoney(value, symbol: 'PHP ');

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

/// The slip as a PDF, built on the phone (no network).
Future<Uint8List> offlineDraftSlipPdf(OfflineDraftSlip slip) {
  final doc = pw.Document(title: 'Provisional slip - $notAnOfficialInvoice');
  final banner = pw.Container(
    width: double.infinity,
    padding: const pw.EdgeInsets.all(6),
    decoration: pw.BoxDecoration(border: pw.Border.all(width: 2)),
    child: pw.Text(
      '$notAnOfficialInvoice - PROVISIONAL SLIP',
      textAlign: pw.TextAlign.center,
      style: pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold),
    ),
  );
  doc.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a5,
      header: (context) => pw.Padding(
        padding: const pw.EdgeInsets.only(bottom: 8),
        child: banner,
      ),
      footer: (context) => pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Text(slipFooter, style: const pw.TextStyle(fontSize: 7)),
          pw.Text(
            '$notAnOfficialInvoice. Page ${context.pageNumber} of '
            '${context.pagesCount}',
            style: pw.TextStyle(fontSize: 7, fontWeight: pw.FontWeight.bold),
          ),
        ],
      ),
      build: (context) => [
        pw.Text(
          slip.sellerName,
          style: pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold),
        ),
        pw.SizedBox(height: 4),
        pw.Text(
          'Draft reference (not an invoice number): ${slip.offReference}',
        ),
        pw.Text(
          'Date: ${BusinessDate.todayInManila(slip.capturedAt).toIso()} '
          '(captured ${formatManilaInstant(slip.capturedAt)}, phone time, '
          'Philippines)',
        ),
        pw.Text('Buyer: ${slip.buyer}'),
        pw.SizedBox(height: 8),
        if (slip.lines.isEmpty)
          pw.Text('No lines.')
        else
          pw.TableHelper.fromTextArray(
            headers: ['Description', 'Qty', 'Unit price', 'Discount', 'Est.'],
            data: [
              for (final line in slip.lines)
                [
                  line.description,
                  line.quantity,
                  _money(line.unitPrice),
                  line.discount.isEmpty ? '-' : _money(line.discount),
                  _money(line.estimate),
                ],
            ],
            cellAlignments: {
              1: pw.Alignment.centerRight,
              2: pw.Alignment.centerRight,
              3: pw.Alignment.centerRight,
              4: pw.Alignment.centerRight,
            },
            cellStyle: const pw.TextStyle(fontSize: 8),
            headerStyle: pw.TextStyle(
              fontSize: 8,
              fontWeight: pw.FontWeight.bold,
            ),
          ),
        pw.SizedBox(height: 8),
        if (slip.totals case final OfflineTotals totals) ...[
          for (final (label, value) in estimateRows(totals))
            pw.Row(
              mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
              children: [
                pw.Text(label, style: const pw.TextStyle(fontSize: 8)),
                pw.Text(_money(value), style: const pw.TextStyle(fontSize: 8)),
              ],
            ),
          pw.Text(
            'ESTIMATED AMOUNT DUE: ${_money(totals.amountDue)}',
            style: pw.TextStyle(fontWeight: pw.FontWeight.bold),
          ),
          pw.Text(slipTotalsNote, style: const pw.TextStyle(fontSize: 7)),
        ] else ...[
          pw.Text(
            'ESTIMATE (gross less line discounts): ${_money(slip.estimate)}',
            style: pw.TextStyle(fontWeight: pw.FontWeight.bold),
          ),
          if (slip.totals case OfflineTotalsRefused(:final message))
            pw.Text(
              'No estimate of the totals: $message',
              style: const pw.TextStyle(fontSize: 7),
            ),
          pw.Text(slipEstimateNote, style: const pw.TextStyle(fontSize: 7)),
        ],
      ],
    ),
  );
  return doc.save();
}

/// The file name of [draft]'s slip (its OFF reference; no buyer).
String offlineDraftSlipName(OfflineDraft draft) =>
    'provisional-slip-${draft.offReference}';

/// Builds [draft]'s slip and prints or shares it through the PDF platform,
/// with no network. The `printed` event is recorded once the slip is handed
/// to the platform; it is delivered with the next sync.
Future<void> printOfflineDraftSlip(
  BuildContext context,
  WidgetRef ref,
  OfflineDraft draft, {
  required bool share,
}) async {
  final workspace = ref.read(currentWorkspaceProvider);
  if (workspace == null) return;
  final messenger = ScaffoldMessenger.maybeOf(context);
  final customers = ref.read(offlineCustomersProvider).value ?? const [];
  final decoded = jsonDecode(draft.payloadJson);
  final customerId = decoded is Map ? decoded['customerId'] : null;
  final slip = offlineDraftSlip(
    draft,
    sellerName: workspace.companyName,
    customerName: customers.where((c) => c.id == customerId).firstOrNull?.name,
    // Watched by the draft's row, so they are loaded by now.
    taxes: ref.read(offlineTaxesProvider).value,
    items: ref.read(offlineItemsProvider).value ?? const [],
  );
  try {
    final bytes = await offlineDraftSlipPdf(slip);
    final platform = ref.read(pdfPlatformProvider);
    final events = ref.read(offlineDraftEventStoreProvider);
    final name = offlineDraftSlipName(draft);
    final handedOff = share
        ? platform.share(bytes, '$name.pdf')
        : platform.print(bytes, name);
    try {
      await events.record(
        CacheContext.of(workspace),
        draft,
        OfflineDraftEventKind.printed,
      );
    } catch (_) {
      // The slip still prints; the trail is best effort on the phone.
    }
    await handedOff;
  } catch (_) {
    messenger?.showSnackBar(
      const SnackBar(
        behavior: SnackBarBehavior.floating,
        content: Text('The provisional slip couldn’t be made.'),
      ),
    );
  }
}
