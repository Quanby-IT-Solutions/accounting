import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/ocr_review.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// INV-5: the new-invoice editor's sections. Each one reads the
/// [InvoiceDraftController] and calls it; none of them holds invoice state.
/// Later tickets add their own section next to these.
///
/// UIUX-P5: each section is a muted label over one hairline card
/// ([EditorGroup]); rows inside are flat, split by hairlines.

/// The top of the editor (UIUX-P5): the document's name with a quiet
/// action beside it, then one compact context block: the seller's template
/// (when loaded) and the branch, which the workspace sets and the editor
/// never changes (AC1).
class InvoiceHeaderSection extends StatelessWidget {
  const InvoiceHeaderSection({
    super.key,
    required this.workspace,
    this.template,
    this.trailing,
  });

  final Workspace workspace;
  final InvoiceTemplate? template;

  /// A quiet secondary action beside the heading (Scan document).
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = template;
    final helper = AppTypography.helper(theme);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // The action sits at the heading's right, or under it when the two
        // don't share a line (a narrow phone, large text).
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: AppSpacing.s12,
          children: [
            Semantics(
              header: true,
              child: Text(
                t == null || t.documentTitle.isEmpty
                    ? 'New invoice'
                    : 'New ${t.documentTitle.toLowerCase()}',
                style: AppTypography.subScreenTitle(
                  theme,
                ).copyWith(fontSize: 22),
              ),
            ),
            ?trailing,
          ],
        ),
        if (t != null) ...[
          const SizedBox(height: AppSpacing.s4),
          Wrap(
            spacing: AppSpacing.s8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              if (t.brandName.isNotEmpty)
                Text(t.brandName, style: theme.textTheme.titleSmall),
              if (t.sellerRegisteredName.isNotEmpty &&
                  t.sellerRegisteredName != t.brandName)
                Text(t.sellerRegisteredName, style: helper),
              if (t.sellerTin.isNotEmpty)
                Text('TIN ${t.sellerTin}', style: helper),
            ],
          ),
        ],
        const SizedBox(height: AppSpacing.s4),
        // A quiet, locked line rather than a field: the branch is context.
        InputDecorator(
          key: const ValueKey('invoice-branch'),
          decoration: const InputDecoration(
            labelText: 'Branch',
            helperText: 'Set by the workspace. Switch workspace to change it.',
            helperMaxLines: 2,
            prefixIcon: Icon(Icons.lock_outline, size: 18),
            prefixIconConstraints: BoxConstraints(minWidth: 28, minHeight: 24),
            border: InputBorder.none,
            enabledBorder: InputBorder.none,
            disabledBorder: InputBorder.none,
            isDense: true,
            contentPadding: EdgeInsets.symmetric(vertical: AppSpacing.s4),
            enabled: false,
          ),
          child: Text(workspace.branchName, style: theme.textTheme.bodyMedium),
        ),
      ],
    );
  }
}

/// The buyer (UIUX-P5): a row that says who was picked (avatar, the
/// record, TIN and address) with Change, or "Pick customer" while nobody
/// is; under it the typed name (INV-4 rules for the name and walk-in).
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
    final helper = AppTypography.helper(theme);
    String orNone(String value) =>
        value.trim().isEmpty ? 'None on file' : value;
    final selection = Semantics(
      liveRegion: true,
      child: Text(
        buyer.label,
        key: const ValueKey('buyer-selection'),
        style: customer == null ? helper : AppTypography.rowTitle(theme),
      ),
    );
    return EditorGroup(
      title: 'Buyer',
      flush: true,
      children: [
        if (customer == null)
          InkWell(
            onTap: onPickCustomer,
            // One target; a screen reader hears it as a button.
            child: Semantics(
              button: true,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 64),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.s16,
                    vertical: AppSpacing.s12,
                  ),
                  child: Row(
                    children: [
                      const AppAvatar(icon: Icons.person_search),
                      const SizedBox(width: AppSpacing.s12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'Pick customer',
                              style: AppTypography.rowTitle(theme),
                            ),
                            selection,
                          ],
                        ),
                      ),
                      ExcludeSemantics(
                        child: Icon(
                          Icons.chevron_right,
                          size: 20,
                          color: theme.colorScheme.outline,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          )
        else
          Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(
              AppSpacing.s16,
              AppSpacing.s12,
              AppSpacing.s4,
              AppSpacing.s12,
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                buyer.locked
                    ? const AppAvatar(icon: Icons.lock_outline)
                    : AppAvatar(name: customer.name),
                const SizedBox(width: AppSpacing.s12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      selection,
                      Text(
                        'TIN: ${orNone(customer.text('tin'))}',
                        key: const ValueKey('buyer-tin'),
                        style: helper,
                      ),
                      Text(
                        'Address: ${orNone(customer.text('address'))}',
                        key: const ValueKey('buyer-address'),
                        style: helper,
                      ),
                    ],
                  ),
                ),
                TextButton(
                  key: const ValueKey('buyer-change'),
                  onPressed: onPickCustomer,
                  child: const Text(
                    'Change',
                    semanticsLabel: 'Change customer',
                  ),
                ),
              ],
            ),
          ),
        const EditorDivider(),
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.s16,
            AppSpacing.s16,
            AppSpacing.s16,
            AppSpacing.s8,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: nameController,
                readOnly: buyer.locked,
                onChanged: (text) => controller.setBuyer(buyer.typed(text)),
                decoration: InputDecoration(
                  labelText: 'Buyer name',
                  helperText: buyer.locked
                      ? 'The walk-in customer is protected. Clear it to type '
                            'another buyer.'
                      : (controller.buyerFromOcr ? fromOcrText : null),
                ),
              ),
              EditorReasons(controller.buyerErrors),
              if (customer != null || buyer.name.isNotEmpty)
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton(
                    onPressed: () => controller.setBuyer(BuyerPick.empty),
                    child: const Text('Clear buyer'),
                  ),
                )
              else
                const SizedBox(height: AppSpacing.s8),
            ],
          ),
        ),
      ],
    );
  }
}

/// The lines (UIUX-P5): flat rows in one hairline card, each with its
/// description, the item's price line, the server's figure at the right,
/// and its quantity and unit price. The description is the item's name, as
/// plain text. The ways to add a line are the card's last rows. INV-11: a
/// free-text line is marked as such; [onAddFreeText] and [onCreateItem]
/// show their rows only when set (the inline item needs
/// `setup.catalog.manage`).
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

  /// The server's line for the row at [index], only while the preview
  /// answers the current entries.
  PreviewLine? _server(int index) {
    final preview = controller.preview;
    if (preview == null || controller.previewStale) return null;
    for (final line in preview.lines) {
      if (line.lineNo == index + 1) return line;
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final lines = controller.lines;
    return EditorGroup(
      title: 'Lines',
      flush: true,
      children: [
        if (lines.isEmpty)
          Padding(
            padding: const EdgeInsets.all(AppSpacing.s16),
            child: Text(
              'No items yet.',
              style: AppTypography.helper(Theme.of(context)),
            ),
          )
        else
          for (final (index, line) in lines.indexed) ...[
            if (index > 0) const EditorDivider(),
            _LineRow(
              key: ValueKey('invoice-line-${controller.lineKey(index)}'),
              controller: controller,
              index: index,
              line: line,
              server: _server(index),
            ),
          ],
        const EditorDivider(indent: 0),
        EditorActionRow(icon: Icons.add, label: 'Add item', onTap: onAddItem),
        if (onAddFreeText != null) ...[
          const EditorDivider(indent: 60),
          EditorActionRow(
            icon: Icons.edit_note,
            label: 'Free-text line',
            onTap: onAddFreeText,
          ),
        ],
        if (onCreateItem != null) ...[
          const EditorDivider(indent: 60),
          EditorActionRow(
            icon: Icons.add_box_outlined,
            label: 'New catalog item',
            onTap: onCreateItem,
          ),
        ],
      ],
    );
  }
}

/// The characters a quantity or price field accepts. The server decides
/// whether the value is valid (AC3); the phone does not round it.
final _decimalInput = FilteringTextInputFormatter.allow(RegExp(r'[0-9.\-]'));

class _LineRow extends StatefulWidget {
  const _LineRow({
    super.key,
    required this.controller,
    required this.index,
    required this.line,
    required this.server,
  });

  final InvoiceDraftController controller;
  final int index;
  final LinePick line;

  /// The server's pricing of this line, when the preview is current.
  final PreviewLine? server;

  @override
  State<_LineRow> createState() => _LineRowState();
}

class _LineRowState extends State<_LineRow> {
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
    final theme = Theme.of(context);
    final line = widget.line;
    final index = widget.index;
    final server = widget.server;
    final helper = AppTypography.helper(theme);
    const keyboard = TextInputType.numberWithOptions(decimal: true);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(
              AppSpacing.s16,
              AppSpacing.s4,
              AppSpacing.s4,
              AppSpacing.s4,
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(top: AppSpacing.s8),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(line.label, style: AppTypography.rowTitle(theme)),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (line.isFreeText) ...[
                              Icon(
                                Icons.edit_note,
                                size: 18,
                                color: theme.colorScheme.onSurfaceVariant,
                                semanticLabel: 'Free text',
                              ),
                              const SizedBox(width: AppSpacing.s4),
                            ],
                            Expanded(child: Text(line.detail, style: helper)),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                if (server != null && server.grossAmount.isNotEmpty) ...[
                  const SizedBox(width: AppSpacing.s12),
                  // The server's figure for this line (P05); nothing is
                  // worked out on the phone.
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 120),
                    child: Padding(
                      padding: const EdgeInsets.only(top: AppSpacing.s8),
                      child: Semantics(
                        container: true,
                        label: 'Gross amount',
                        child: Column(
                          key: ValueKey('line-$index-server-gross'),
                          crossAxisAlignment: CrossAxisAlignment.end,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            AmountText(
                              server.grossAmount,
                              alignment: AlignmentDirectional.centerEnd,
                            ),
                            ExcludeSemantics(
                              child: Text('gross', style: helper),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
                IconButton(
                  tooltip: 'Remove ${line.label}',
                  icon: const Icon(Icons.close, size: 20),
                  onPressed: () => widget.controller.removeLine(index),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s16,
              AppSpacing.s8,
              AppSpacing.s16,
              0,
            ),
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
                      errorText: _error('quantity'),
                      errorMaxLines: 3,
                    ),
                  ),
                ),
                const SizedBox(
                  width: AppSpacing.s24,
                  height: AppSizes.control,
                  child: ExcludeSemantics(child: Center(child: Text('\u00d7'))),
                ),
                Expanded(
                  child: TextField(
                    key: ValueKey('line-$index-unit-price'),
                    controller: _unitPrice,
                    keyboardType: keyboard,
                    inputFormatters: [_decimalInput],
                    onChanged: (v) => widget.controller.setUnitPrice(index, v),
                    decoration: InputDecoration(
                      labelText: 'Unit price',
                      errorText: _error('unitPrice'),
                      errorMaxLines: 3,
                    ),
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s16),
            child: EditorReasons(widget.controller.lineErrors(index)),
          ),
        ],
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
  Widget build(BuildContext context) => EditorGroup(
    title: 'Notes',
    children: [
      TextField(
        controller: notesController,
        minLines: 1,
        maxLines: 4,
        onChanged: controller.setNotes,
        decoration: InputDecoration(
          labelText: 'Notes (optional)',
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

/// The server's totals, labelled as a preview (AC2): label and value rows,
/// the amount due the largest. Amounts are shown exactly as the server sent
/// them.
class InvoicePreviewSection extends StatelessWidget {
  const InvoicePreviewSection({super.key, required this.controller});

  final InvoiceDraftController controller;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final preview = controller.preview;
    final busy =
        controller.phase == PreviewPhase.waiting ||
        controller.phase == PreviewPhase.loading;
    return Semantics(
      container: true,
      liveRegion: true,
      child: EditorGroup(
        title: 'Totals',
        children: [
          Text(previewLabel, style: helper),
          const SizedBox(height: AppSpacing.s12),
          if (busy) ...[
            const LinearProgressIndicator(semanticsLabel: 'Updating preview'),
            const SizedBox(height: AppSpacing.s12),
          ],
          if (controller.previewStale) ...[
            Text(
              previewStaleText,
              key: const ValueKey('invoice-preview-estimate'),
              style: helper,
            ),
            const SizedBox(height: AppSpacing.s12),
          ],
          switch (controller.phase) {
            PreviewPhase.idle => Text(previewIdleText),
            PreviewPhase.refused => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(previewRefusedText),
                EditorReasons(controller.invoiceErrors),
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
                const SizedBox(height: AppSpacing.s8),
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
    final muted = theme.textTheme.bodyMedium?.copyWith(
      color: theme.colorScheme.onSurfaceVariant,
    );
    return Opacity(
      opacity: stale ? 0.5 : 1,
      child: Column(
        key: const ValueKey('invoice-preview-totals'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (label, value) in preview.totals)
            if (label == 'Amount due') ...[
              Padding(
                padding: const EdgeInsets.symmetric(vertical: AppSpacing.s8),
                child: Divider(
                  height: 1,
                  color: theme.colorScheme.outlineVariant,
                ),
              ),
              FactRow(
                label,
                value,
                labelStyle: AppTypography.rowTitle(theme),
                valueStyle: AppTypography.moneyKpi(theme),
              ),
            ] else
              Padding(
                padding: const EdgeInsets.symmetric(vertical: AppSpacing.s4),
                child: FactRow(label, value, labelStyle: muted),
              ),
          if (preview.transactionDate.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.s8),
            Text(
              'Priced for ${preview.transactionDate}',
              style: AppTypography.helper(theme),
            ),
          ],
        ],
      ),
    );
  }
}
