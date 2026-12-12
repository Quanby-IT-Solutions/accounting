import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/ocr_review.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// INV-5: the new-invoice editor's sections. Each one reads the
/// [InvoiceDraftController] and calls it; none of them holds invoice state.
/// Later tickets add their own section next to these.

/// The title a section starts with.
class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Semantics(
      header: true,
      child: Text(text, style: Theme.of(context).textTheme.titleMedium),
    ),
  );
}

/// Reasons from the server, in the error colour.
class _Reasons extends StatelessWidget {
  const _Reasons(this.reasons);

  final List<String> reasons;

  @override
  Widget build(BuildContext context) {
    if (reasons.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Semantics(
      liveRegion: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final reason in reasons)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                reason,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.error,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// The header: the seller's template (when loaded) and the branch, which
/// the workspace sets and the editor never changes (AC1).
class InvoiceHeaderSection extends StatelessWidget {
  const InvoiceHeaderSection({
    super.key,
    required this.workspace,
    this.template,
  });

  final Workspace workspace;
  final InvoiceTemplate? template;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = template;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            t == null || t.documentTitle.isEmpty
                ? 'New invoice'
                : 'New ${t.documentTitle.toLowerCase()}',
            style: theme.textTheme.headlineSmall,
          ),
        ),
        if (t != null) ...[
          const SizedBox(height: 4),
          if (t.brandName.isNotEmpty)
            Text(t.brandName, style: theme.textTheme.titleSmall),
          if (t.sellerRegisteredName.isNotEmpty &&
              t.sellerRegisteredName != t.brandName)
            Text(t.sellerRegisteredName, style: theme.textTheme.bodySmall),
          if (t.sellerTin.isNotEmpty)
            Text('TIN ${t.sellerTin}', style: theme.textTheme.bodySmall),
        ],
        const SizedBox(height: 12),
        InputDecorator(
          key: const ValueKey('invoice-branch'),
          decoration: const InputDecoration(
            labelText: 'Branch',
            helperText: 'Set by the workspace. Switch workspace to change it.',
            helperMaxLines: 2,
            suffixIcon: Icon(Icons.lock_outline),
            border: OutlineInputBorder(),
            enabled: false,
          ),
          child: Text(workspace.branchName),
        ),
      ],
    );
  }
}

/// The buyer: a typed name or a picked customer, with the customer's TIN and
/// address when one was picked (INV-4 rules for the name and walk-in).
class InvoiceBuyerSection extends StatelessWidget {
  const InvoiceBuyerSection({
    super.key,
    required this.controller,
    required this.nameController,
    required this.onPickCustomer,
  });

  final InvoiceDraftController controller;
  final TextEditingController nameController;
  final VoidCallback onPickCustomer;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final buyer = controller.buyer;
    final customer = buyer.customer;
    String orNone(String value) =>
        value.trim().isEmpty ? 'None on file' : value;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const _SectionTitle('Buyer'),
        TextField(
          controller: nameController,
          readOnly: buyer.locked,
          onChanged: (text) => controller.setBuyer(buyer.typed(text)),
          decoration: InputDecoration(
            labelText: 'Buyer name',
            border: const OutlineInputBorder(),
            helperText: buyer.locked
                ? 'The walk-in customer is protected. Clear it to type '
                      'another buyer.'
                : (controller.buyerFromOcr ? fromOcrText : null),
          ),
        ),
        const SizedBox(height: 8),
        Semantics(
          liveRegion: true,
          child: Text(
            buyer.label,
            key: const ValueKey('buyer-selection'),
            style: theme.textTheme.bodyMedium,
          ),
        ),
        if (customer != null) ...[
          const SizedBox(height: 4),
          Text(
            'TIN: ${orNone(customer.text('tin'))}',
            key: const ValueKey('buyer-tin'),
            style: theme.textTheme.bodySmall,
          ),
          Text(
            'Address: ${orNone(customer.text('address'))}',
            key: const ValueKey('buyer-address'),
            style: theme.textTheme.bodySmall,
          ),
        ],
        _Reasons(controller.buyerErrors),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            FilledButton.tonalIcon(
              onPressed: onPickCustomer,
              icon: const Icon(Icons.person_search),
              label: const Text('Pick customer'),
            ),
            if (customer != null || buyer.name.isNotEmpty)
              OutlinedButton(
                onPressed: () => controller.setBuyer(BuyerPick.empty),
                child: const Text('Clear buyer'),
              ),
          ],
        ),
      ],
    );
  }
}

/// The lines: each picked item with its quantity and unit price. The
/// description is the item's name, as plain text. INV-11: a free-text line
/// is marked as such; [onAddFreeText] and [onCreateItem] show their buttons
/// only when set (the inline item needs `setup.catalog.manage`).
class InvoiceLinesSection extends StatelessWidget {
  const InvoiceLinesSection({
    super.key,
    required this.controller,
    required this.onAddItem,
    this.onAddFreeText,
    this.onCreateItem,
  });

  final InvoiceDraftController controller;
  final VoidCallback onAddItem;
  final VoidCallback? onAddFreeText;
  final VoidCallback? onCreateItem;

  @override
  Widget build(BuildContext context) {
    final lines = controller.lines;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const _SectionTitle('Lines'),
        if (lines.isEmpty)
          Text('No items yet.', style: Theme.of(context).textTheme.bodyMedium)
        else
          for (final (index, line) in lines.indexed)
            _LineCard(
              key: ValueKey('invoice-line-${controller.lineKey(index)}'),
              controller: controller,
              index: index,
              line: line,
            ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            FilledButton.tonalIcon(
              onPressed: onAddItem,
              icon: const Icon(Icons.add),
              label: const Text('Add item'),
            ),
            if (onAddFreeText != null)
              OutlinedButton.icon(
                onPressed: onAddFreeText,
                icon: const Icon(Icons.edit_note),
                label: const Text('Free-text line'),
              ),
            if (onCreateItem != null)
              OutlinedButton.icon(
                onPressed: onCreateItem,
                icon: const Icon(Icons.add_box_outlined),
                label: const Text('New catalog item'),
              ),
          ],
        ),
      ],
    );
  }
}

/// The characters a quantity or price field accepts. The server decides
/// whether the value is valid (AC3); the phone does not round it.
final _decimalInput = FilteringTextInputFormatter.allow(RegExp(r'[0-9.\-]'));

class _LineCard extends StatefulWidget {
  const _LineCard({
    super.key,
    required this.controller,
    required this.index,
    required this.line,
  });

  final InvoiceDraftController controller;
  final int index;
  final LinePick line;

  @override
  State<_LineCard> createState() => _LineCardState();
}

class _LineCardState extends State<_LineCard> {
  late final _quantity = TextEditingController(text: widget.line.quantity);
  late final _unitPrice = TextEditingController(text: widget.line.unitPrice);

  @override
  void dispose() {
    _quantity.dispose();
    _unitPrice.dispose();
    super.dispose();
  }

  String? _error(String field) {
    final reasons = widget.controller.lineFieldErrors(widget.index, field);
    return reasons.isEmpty ? null : reasons.join(' ');
  }

  @override
  Widget build(BuildContext context) {
    final line = widget.line;
    final index = widget.index;
    const keyboard = TextInputType.numberWithOptions(decimal: true);
    return Card(
      color: Theme.of(context).colorScheme.surface,
      child: Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ListTile(
              leading: line.isFreeText
                  ? const Icon(Icons.edit_note, semanticLabel: 'Free text')
                  : null,
              title: Text(line.label),
              subtitle: Text(line.detail),
              trailing: IconButton(
                tooltip: 'Remove ${line.label}',
                icon: const Icon(Icons.close),
                onPressed: () => widget.controller.removeLine(index),
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: TextField(
                      key: ValueKey('line-$index-quantity'),
                      controller: _quantity,
                      keyboardType: keyboard,
                      inputFormatters: [_decimalInput],
                      onChanged: (v) => widget.controller.setQuantity(index, v),
                      decoration: InputDecoration(
                        labelText: 'Quantity',
                        border: const OutlineInputBorder(),
                        errorText: _error('quantity'),
                        errorMaxLines: 3,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: TextField(
                      key: ValueKey('line-$index-unit-price'),
                      controller: _unitPrice,
                      keyboardType: keyboard,
                      inputFormatters: [_decimalInput],
                      onChanged: (v) =>
                          widget.controller.setUnitPrice(index, v),
                      decoration: InputDecoration(
                        labelText: 'Unit price',
                        border: const OutlineInputBorder(),
                        errorText: _error('unitPrice'),
                        errorMaxLines: 3,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: _Reasons(widget.controller.lineErrors(index)),
            ),
          ],
        ),
      ),
    );
  }
}

/// Notes printed on the invoice.
class InvoiceNotesSection extends StatelessWidget {
  const InvoiceNotesSection({
    super.key,
    required this.controller,
    required this.notesController,
  });

  final InvoiceDraftController controller;
  final TextEditingController notesController;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const _SectionTitle('Notes'),
      TextField(
        controller: notesController,
        minLines: 1,
        maxLines: 4,
        onChanged: controller.setNotes,
        decoration: InputDecoration(
          labelText: 'Notes (optional)',
          border: const OutlineInputBorder(),
          helperText: controller.notesFromOcr ? fromOcrText : null,
        ),
      ),
    ],
  );
}

/// The copy above the preview's totals.
const previewLabel =
    'Preview only. Nothing is saved. The server works out these totals.';
const previewIdleText =
    'Add a buyer name and at least one line to see the totals.';
const previewRefusedText =
    'The server could not price this invoice. Check the marked entries.';
const previewFailedText = 'The preview could not be loaded.';

/// INV-9 AC4: shown over totals that answer earlier entries while the
/// server prices the current ones. Only the server's figures are posted.
const previewStaleText =
    'Estimate: these totals are for your earlier entries. The server is '
    'updating them, and only its figures are posted.';

/// The server's totals, labelled as a preview (AC2). Amounts are shown
/// exactly as the server sent them.
class InvoicePreviewSection extends StatelessWidget {
  const InvoicePreviewSection({super.key, required this.controller});

  final InvoiceDraftController controller;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final preview = controller.preview;
    final busy =
        controller.phase == PreviewPhase.waiting ||
        controller.phase == PreviewPhase.loading;
    return Semantics(
      container: true,
      liveRegion: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const _SectionTitle('Preview'),
          Text(previewLabel, style: theme.textTheme.bodySmall),
          const SizedBox(height: 8),
          if (busy) ...[
            const LinearProgressIndicator(semanticsLabel: 'Updating preview'),
            const SizedBox(height: 8),
          ],
          if (controller.previewStale) ...[
            Text(
              previewStaleText,
              key: const ValueKey('invoice-preview-estimate'),
              style: theme.textTheme.bodySmall,
            ),
            const SizedBox(height: 8),
          ],
          switch (controller.phase) {
            PreviewPhase.idle => Text(previewIdleText),
            PreviewPhase.refused => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(previewRefusedText),
                _Reasons(controller.invoiceErrors),
              ],
            ),
            PreviewPhase.failed => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(switch (viewStateForError(controller.failure)) {
                  ViewState.offline =>
                    '$previewFailedText You\u2019re offline.',
                  _ => previewFailedText,
                }),
                const SizedBox(height: 8),
                OutlinedButton(
                  onPressed: controller.retry,
                  child: const Text('Retry preview'),
                ),
              ],
            ),
            _ when preview != null => _Totals(preview, stale: busy),
            _ => const SizedBox.shrink(),
          },
        ],
      ),
    );
  }
}

class _Totals extends StatelessWidget {
  const _Totals(this.preview, {required this.stale});

  final InvoicePreview preview;
  final bool stale;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Opacity(
      opacity: stale ? 0.5 : 1,
      child: Column(
        key: const ValueKey('invoice-preview-totals'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (preview.transactionDate.isNotEmpty)
            Text(
              'Priced for ${preview.transactionDate}',
              style: theme.textTheme.bodySmall,
            ),
          for (final line in preview.lines)
            Text(
              'Line ${line.lineNo}: ${line.quantity} \u00d7 ${line.unitPrice}'
              ' \u00b7 gross ${line.grossAmount} \u00b7 VAT ${line.vatAmount}',
              style: theme.textTheme.bodySmall,
            ),
          const SizedBox(height: 8),
          for (final (label, value) in preview.totals)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      label,
                      style: label == 'Amount due'
                          ? theme.textTheme.titleSmall
                          : theme.textTheme.bodyMedium,
                    ),
                  ),
                  Text(
                    value,
                    style: label == 'Amount due'
                        ? theme.textTheme.titleSmall
                        : theme.textTheme.bodyMedium,
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
