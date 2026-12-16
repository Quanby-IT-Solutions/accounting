// RON-419: the invoice form on its own, around a controller a test holds.
import 'package:flutter/material.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_form.dart';

/// The shared form with [draft]'s own preview as its totals.
Widget invoiceFormHost(
  InvoiceDraftController draft, {
  String seller = 'vat',
  List<TaxOption> taxOptions = const [],
  VoidCallback? onPickDueDate,
}) => MaterialApp(
  home: Scaffold(
    body: ListenableBuilder(
      listenable: draft,
      builder: (context, _) => SingleChildScrollView(
        child: InvoiceForm(
          controller: draft,
          companyName: 'North',
          taxes: InvoiceFormTaxes(sellerType: seller, options: taxOptions),
          totals: InvoiceFormTotals(
            preview: draft.preview,
            stale: draft.previewStale,
            errors: draft.invoiceErrors,
            allocation: draft.withholdingAllocation,
          ),
          onPickCustomer: () {},
          onPickItem: (_) {},
          onChangeDocumentType: () {},
          onPickDueDate: onPickDueDate ?? () {},
          preview: const SizedBox.shrink(),
        ),
      ),
    ),
  ),
);

/// A window tall enough for every section at once.
const invoiceFormSize = Size(800, 4200);
