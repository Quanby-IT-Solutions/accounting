import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/format/trim_number.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart' as editor;
import 'package:mobile/features/invoices/data/invoice_withholding.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_editor_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';
import 'package:mobile/features/offline/presentation/offline_draft_slip.dart';
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/setup/presentation/widgets/invoice_paper.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/local_database.dart';

/// Owner, 2026-12-17: an offline draft as the invoice looks when printed,
/// with the data on this phone, instead of the provisional slip. It is a
/// picture on screen only: marked "DRAFT - NOT ISSUED", with no invoice
/// number, and nothing is printed, saved or shared from it.

const viewInvoiceLabel = 'View invoice';
const noNumberYet = 'No number yet';

/// [slip] as the paper prints it. The figures are the phone's estimate,
/// under the web's labels.
PaperSale offlinePaperSale(
  OfflineDraftSlip slip, {
  required bool nonVat,
  String customerTin = '',
  String customerAddress = '',
}) {
  final payload = slip.payload;
  final typed = payload[offlineBuyerKey];
  String buyer(String key, String saved) {
    final value = typed is Map ? '${typed[key] ?? ''}'.trim() : '';
    return value.isEmpty ? saved : value;
  }

  String money(String? value) =>
      value == null || value.isEmpty ? '' : formatMoney(value, symbol: '');
  final rows = payload['lineItems'];
  String unit(int index) {
    final row = rows is List && index < rows.length ? rows[index] : null;
    return row is Map ? '${row['unit'] ?? ''}' : '';
  }

  final date = '${payload['transactionDate'] ?? ''}';
  final totals = slip.totals;
  final sales = totals is OfflineTotals ? totals.salesSummary : null;
  return PaperSale(
    number: noNumberYet,
    date: date.isEmpty
        ? BusinessDate.todayInManila(slip.capturedAt).toIso()
        : date,
    charge: payload['salesType'] == editor.SaleType.charge.wire,
    buyerName: slip.buyer,
    buyerTin: buyer('tin', customerTin),
    buyerAddress: buyer('address', customerAddress),
    lines: [
      for (final (index, line) in slip.lines.indexed)
        (
          description: line.description,
          unit: unit(index),
          quantity: formatTrimmed(line.quantity),
          unitPrice: money(line.unitPrice),
          // Before its discount, which the totals take off.
          amount: switch (slipLineCents(line.quantity, line.unitPrice, '')) {
            final cents? => money(invoiceMoney(cents)),
            null => '',
          },
        ),
    ],
    summary: totals is! OfflineTotals
        ? const []
        : nonVat
        ? [
            (
              'Sales Subject to\nPercentage Tax (SSPT)',
              money(sales?.nonVatSales),
            ),
            ('Exempt Sales', money(sales?.exemptSales)),
          ]
        : [
            ('VATable Sales', money(totals.vatableAmount)),
            ('VAT Amount', money(totals.outputVatAmount)),
            ('VAT Exempt Sales', money(totals.vatExemptAmount)),
            ('Zero-Rated Sales', money(totals.zeroRatedAmount)),
          ],
    totals: totals is! OfflineTotals
        ? [('TOTAL AMOUNT DUE', money(slip.estimate))]
        : [
            (
              nonVat ? 'Total Sales' : 'Total Sales\n(VAT Inclusive)',
              money(sales?.totalSalesVatInclusive),
            ),
            if (!nonVat) ...[
              ('Less: VAT', money(sales?.lessVat)),
              ('Amount : Net of VAT', money(sales?.amountNetOfVat)),
            ],
            (
              'Less: Discount\n[SC/PWD/NAAC/MOV/SP]',
              money(sales?.discountBase),
            ),
            if (!nonVat) ('Add: VAT', money(totals.outputVatAmount)),
            (
              'Less: Creditable Withholding Tax (CWT)',
              money(totals.withholdingTax),
            ),
            ('TOTAL AMOUNT DUE', money(totals.amountDue)),
          ],
  );
}

/// [draft] read back from the phone, with everything saved beside it.
OfflineDraftSlip watchOfflineSlip(WidgetRef ref, OfflineDraft draft) {
  final customerId = (jsonDecode(draft.payloadJson) as Map?)?['customerId'];
  return offlineDraftSlip(
    draft,
    sellerName: ref.watch(currentWorkspaceProvider)?.companyName ?? '',
    customerName: ref
        .watch(offlineCustomersProvider)
        .value
        ?.where((c) => c.id == customerId)
        .firstOrNull
        ?.name,
    taxes: ref.watch(offlineTaxesProvider).value,
    items: ref.watch(offlineItemsProvider).value ?? const [],
  );
}

/// [draft] as [OfflineInvoicePaper].
class OfflineDraftPaper extends ConsumerWidget {
  const OfflineDraftPaper({super.key, required this.draft});

  final OfflineDraft draft;

  @override
  Widget build(BuildContext context, WidgetRef ref) =>
      OfflineInvoicePaper(slip: watchOfflineSlip(ref, draft));
}

/// [slip] on the company's own invoice layout. The template is the copy kept
/// on the phone; without one, only the company's name is known.
class OfflineInvoicePaper extends ConsumerWidget {
  const OfflineInvoicePaper({super.key, required this.slip});

  final OfflineDraftSlip slip;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final workspace = ref.watch(currentWorkspaceProvider);
    final loaded = ref.watch(invoiceTemplateProvider).value;
    final template = loaded != null && loaded.companyId == workspace?.companyId
        ? loaded
        : null;
    final saved = ref.watch(offlineTaxesProvider).value?.sellerType ?? '';
    final registration = saved.isNotEmpty
        ? saved
        : template?.sellerVatRegistrationType ?? 'unconfigured';
    final customer = ref
        .watch(offlineCustomersProvider)
        .value
        ?.where((c) => c.id == slip.payload['customerId'])
        .firstOrNull
        ?.record;
    return InvoicePaper(
      key: const ValueKey('offline-invoice-paper'),
      draft: TemplateDraft(
        documentTitle: InvoiceDocumentType.fromWire(
          slip.payload['documentType'],
        ).label,
        numberDigits: template?.numberDigits ?? 8,
        brandName: template?.brandName ?? slip.sellerName,
        logoUrl: template?.logoUrl ?? '',
        logoAlt: '',
        sellerRegisteredName: template?.sellerRegisteredName ?? slip.sellerName,
        sellerTin: template?.sellerTin ?? '',
        sellerAddress: template?.sellerAddress ?? '',
      ),
      format: defaultFormat(registration),
      vatRegistration: registration,
      footer: '',
      sale: offlinePaperSale(
        slip,
        nonVat: registration == 'non_vat',
        customerTin: customer?.text('tin') ?? '',
        customerAddress: customer?.text('address') ?? '',
      ),
    );
  }
}
