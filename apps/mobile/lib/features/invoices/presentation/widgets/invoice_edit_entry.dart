import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';

/// The edit route for a saved draft (INV-8).
String editInvoiceRoute(int id) => '/invoices/$id/edit';

const editDraftLabel = 'Edit draft';

/// Whether [access] may open the edit screen for [invoice]: a system-issued
/// draft, with both draft and post authority.
bool canEditDraft(InvoiceDetail invoice, Access? access) =>
    invoice.isDraft &&
    invoice.source == InvoiceSource.draft &&
    access != null &&
    access.can(Capability.invoiceDraftWrite) &&
    access.can(Capability.invoicePostWrite);

/// INV-8 on the invoice detail: Edit draft for a system-issued draft (the
/// edit screen checks the rest), and for a posted invoice the reason it
/// can't be edited, pointing to credit memos (AC4, P10).
class InvoiceEditEntry extends ConsumerWidget {
  const InvoiceEditEntry({super.key, required this.invoice});

  final InvoiceDetail invoice;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    if (const {'posted', 'paid', 'partially_paid'}.contains(invoice.status)) {
      return Padding(
        key: const ValueKey('invoice-credit-memo-note'),
        padding: const EdgeInsets.only(top: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              DraftEditBlock.posted.title,
              style: theme.textTheme.titleSmall,
            ),
            const SizedBox(height: 4),
            Text(
              DraftEditBlock.posted.message,
              style: theme.textTheme.bodyMedium,
            ),
          ],
        ),
      );
    }
    if (!canEditDraft(invoice, ref.watch(accessProvider).value)) {
      return const SizedBox.shrink();
    }
    return OutlinedButton.icon(
      key: const ValueKey('invoice-edit-draft'),
      style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
      onPressed: () => context.push(editInvoiceRoute(invoice.id)),
      icon: const Icon(Icons.edit_outlined),
      label: const Text(editDraftLabel),
    );
  }
}
