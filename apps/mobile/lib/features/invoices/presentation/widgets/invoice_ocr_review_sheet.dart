import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/ocr_review.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

/// INV-13: review what a scan read and choose what goes into the invoice
/// (AC2, AC3, AC5). Nothing is applied until the user confirms each entry;
/// a current entry is replaced only after a second confirmation. A buyer
/// record or a catalog item is never chosen for the user: they pick it.

const reviewTitle = 'Review the scan';
const applySelectedLabel = 'Apply selected';
const closeReviewLabel = 'Close';
const findCustomerLabel = 'Find customer';
const pickLineItemLabel = 'Pick item';
const replaceTitle = 'Replace current entries?';
const replaceConfirmLabel = 'Replace';
const keepCurrentLabel = 'Keep current';
const keptEntriesText =
    'Entries the scan did not find stay as they are. Lines are added; '
    'current lines are kept.';
const tinDiffersText =
    'This customer\u2019s saved TIN differs from the TIN on the scan. Check '
    'that it is the right customer.';

/// Opens the review. Returns what the user confirmed, or `null` when they
/// closed it or the workspace changed (RF-2).
Future<OcrApplyChoice?> showOcrReviewSheet(
  BuildContext context, {
  required OcrInvoiceProposal proposal,
  required BuyerPick currentBuyer,
  required String currentNotes,
}) => showModalBottomSheet<OcrApplyChoice>(
  useRootNavigator: true,
  useSafeArea: true,

  context: context,
  isScrollControlled: true,
  showDragHandle: true,
  builder: (_) => OcrReviewSheet(
    proposal: proposal,
    currentBuyer: currentBuyer,
    currentNotes: currentNotes,
  ),
);

String confidenceLabel(double? confidence) => confidence == null
    ? 'no confidence score'
    : '${confidence.clamp(0, 100).round()}% confidence';

class OcrReviewSheet extends ConsumerStatefulWidget {
  const OcrReviewSheet({
    super.key,
    required this.proposal,
    required this.currentBuyer,
    required this.currentNotes,
  });

  final OcrInvoiceProposal proposal;
  final BuyerPick currentBuyer;
  final String currentNotes;

  @override
  ConsumerState<OcrReviewSheet> createState() => _OcrReviewSheetState();
}

class _OcrReviewSheetState extends ConsumerState<OcrReviewSheet> {
  bool _useBuyerName = false;
  Customer? _customer;
  bool _useNote = false;
  late final List<CatalogItem?> _items = List.filled(
    widget.proposal.lines.length,
    null,
  );
  late final List<bool> _useLine = List.filled(
    widget.proposal.lines.length,
    false,
  );
  late final Workspace? _workspace;
  bool _closing = false;

  @override
  void initState() {
    super.initState();
    _workspace = ref.read(currentWorkspaceProvider);
  }

  OcrApplyChoice get _choice {
    final p = widget.proposal;
    final customer = _customer;
    return OcrApplyChoice(
      buyer: customer != null
          ? BuyerPick.empty.pick(customer)
          : (_useBuyerName && p.buyerName.found
                ? BuyerPick(name: p.buyerName.value!)
                : null),
      notes: _useNote ? p.sourceNote : null,
      lines: [
        for (final (i, line) in p.lines.indexed)
          if (_useLine[i] && _items[i] != null)
            LinePick(
              _items[i]!,
              quantity: line.quantity ?? '1',
              unitPrice: line.unitPrice,
            ),
      ],
    );
  }

  Future<void> _findCustomer() async {
    // The user confirms the match in the picker (M08).
    final picked = await pickCustomer(context, ref);
    if (picked == null || !mounted) return;
    setState(() {
      _customer = picked;
      _useBuyerName = false;
    });
  }

  Future<void> _pickItem(int index) async {
    final picked = await pickItem(context, ref);
    if (picked == null || !mounted) return;
    setState(() {
      _items[index] = picked;
      _useLine[index] = true;
    });
  }

  Future<void> _apply() async {
    final choice = _choice;
    if (choice.isEmpty) return;
    final replaced = ocrReplacements(
      choice,
      buyer: widget.currentBuyer,
      notes: widget.currentNotes,
    );
    if (replaced.isNotEmpty) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text(replaceTitle),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final r in replaced)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                    '${r.label}: \u201c${r.current}\u201d becomes '
                    '\u201c${r.next}\u201d',
                  ),
                ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text(keepCurrentLabel),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text(replaceConfirmLabel),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
    }
    if (!sameWorkspace(_workspace, ref.read(currentWorkspaceProvider))) return;
    Navigator.of(context).pop(choice);
  }

  @override
  Widget build(BuildContext context) {
    // A switch closes the review: the scan belongs to the other company.
    ref.listen(currentWorkspaceProvider, (_, next) {
      if (_closing || !mounted || sameWorkspace(_workspace, next)) return;
      _closing = true;
      Navigator.of(context).popUntil((route) => route is! PopupRoute);
    });
    final theme = Theme.of(context);
    final p = widget.proposal;
    final error = theme.textTheme.bodyMedium?.copyWith(
      color: theme.colorScheme.error,
    );
    final customer = _customer;
    final canApply = !_choice.isEmpty;
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.9,
        child: ActionFooterLayout(
          actions: [
            FilledButton(
              key: const ValueKey('ocr-apply'),
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
              ),
              onPressed: canApply ? _apply : null,
              child: const Text(applySelectedLabel),
            ),
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text(closeReviewLabel),
            ),
          ],
          builder: (context, inline) => ListView(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            children: [
              Semantics(
                header: true,
                child: Text(reviewTitle, style: theme.textTheme.titleLarge),
              ),
              const SizedBox(height: 4),
              Text(
                'Overall ${confidenceLabel(p.overallConfidence)}. Tick what to '
                'use; nothing is applied until you confirm.',
                style: theme.textTheme.bodySmall,
              ),
              if (p.missing.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    'Not found on the scan: ${p.missing.join(', ')}.',
                    key: const ValueKey('ocr-review-missing'),
                    style: error,
                  ),
                ),
              if (p.hasHandwriting)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    'Handwriting was found. Check every value.',
                    style: error,
                  ),
                ),
              for (final warning in p.blockingWarnings)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(warning, style: error),
                ),
              const Divider(height: 24),
              // Read-only: the server numbers the invoice; these identify the
              // paper source.
              for (final f in [p.invoiceNumber, p.documentDate, p.total])
                _ReadOnlyField(field: f),
              const SizedBox(height: 16),
              FormSection(
                title: 'Buyer',
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (p.buyerName.found)
                        CheckboxListTile(
                          key: const ValueKey('ocr-use-buyer'),
                          contentPadding: EdgeInsets.zero,
                          value: _useBuyerName && customer == null,
                          onChanged: customer != null
                              ? null
                              : (v) =>
                                    setState(() => _useBuyerName = v ?? false),
                          title: Text(
                            widget.currentBuyer.name.trim().isEmpty ||
                                    widget.currentBuyer.name ==
                                        p.buyerName.value
                                ? 'Use \u201c${p.buyerName.value}\u201d as the buyer name'
                                : 'Replace \u201c${widget.currentBuyer.name}\u201d with '
                                      '\u201c${p.buyerName.value}\u201d',
                          ),
                          subtitle: Text(
                            '${confidenceLabel(p.buyerName.confidence)}. Typed name '
                            'only; no customer record is chosen.',
                          ),
                        )
                      else
                        Text('Buyer name: not found', style: error),
                      if (p.buyerTin.found)
                        Text(
                          'Scanned TIN: ${p.buyerTin.value} '
                          '(${confidenceLabel(p.buyerTin.confidence)})',
                          style: theme.textTheme.bodySmall,
                        ),
                      const SizedBox(height: 8),
                      Align(
                        alignment: Alignment.centerLeft,
                        child: OutlinedButton.icon(
                          key: const ValueKey('ocr-find-customer'),
                          onPressed: _findCustomer,
                          icon: const Icon(Icons.person_search_outlined),
                          label: const Text(findCustomerLabel),
                        ),
                      ),
                      if (customer != null) ...[
                        const SizedBox(height: 4),
                        Text(
                          'Customer chosen: ${customer.name} (${customer.customerNo})',
                          key: const ValueKey('ocr-chosen-customer'),
                        ),
                        if (ocrTinDiffers(
                          p.buyerTin.value,
                          customer.text('tin'),
                        ))
                          Text(
                            tinDiffersText,
                            key: const ValueKey('ocr-tin-differs'),
                            style: error,
                          ),
                      ],
                    ],
                  ),
                ],
              ),
              if (p.sourceNote != null) ...[
                const SizedBox(height: 16),
                Material(
                  color: theme.colorScheme.surfaceContainer,
                  borderRadius: AppRadii.cardRadius,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: CheckboxListTile(
                      key: const ValueKey('ocr-use-note'),
                      contentPadding: EdgeInsets.zero,
                      value: _useNote,
                      onChanged: (v) => setState(() => _useNote = v ?? false),
                      title: Text(
                        widget.currentNotes.trim().isEmpty
                            ? 'Add to notes'
                            : 'Replace the current notes',
                      ),
                      subtitle: Text(p.sourceNote!),
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 16),
              FormSection(
                title: 'Lines',
                children: [
                  if (p.lines.isEmpty)
                    Text('No lines were read.', style: error),
                  for (final (i, line) in p.lines.indexed)
                    _LineChoice(
                      key: ValueKey('ocr-line-$i'),
                      line: line,
                      item: _items[i],
                      selected: _useLine[i],
                      onPick: () => _pickItem(i),
                      onSelected: (v) => setState(() => _useLine[i] = v),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              Text(keptEntriesText, style: theme.textTheme.bodySmall),
              ...inline,
            ],
          ),
        ),
      ),
    );
  }
}

class _ReadOnlyField extends StatelessWidget {
  const _ReadOnlyField({required this.field});

  final OcrProposedField field;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Text(
        field.found
            ? '${field.label}: ${field.value} '
                  '(${confidenceLabel(field.confidence)})'
            : '${field.label}: not found',
        style: field.found
            ? theme.textTheme.bodyMedium
            : theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.error,
              ),
      ),
    );
  }
}

class _LineChoice extends StatelessWidget {
  const _LineChoice({
    super.key,
    required this.line,
    required this.item,
    required this.selected,
    required this.onPick,
    required this.onSelected,
  });

  final OcrProposedLine line;
  final CatalogItem? item;
  final bool selected;
  final VoidCallback onPick;
  final ValueChanged<bool> onSelected;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final figures = [
      'Qty ${line.quantity ?? 'not read'}',
      'Unit price ${line.unitPrice ?? 'not read'}',
      'Amount ${line.amount ?? 'not read'}',
    ].join(' · ');
    final picked = item;
    return Card(
      margin: EdgeInsets.zero,
      color: theme.colorScheme.surface,
      child: Padding(
        padding: const EdgeInsets.all(8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Checkbox(
                  value: selected && picked != null,
                  onChanged: picked == null
                      ? null
                      : (v) => onSelected(v ?? false),
                ),
                Expanded(
                  child: Text(
                    line.description,
                    style: theme.textTheme.titleSmall,
                  ),
                ),
              ],
            ),
            Text(figures, style: theme.textTheme.bodySmall),
            if (!line.usable)
              Text(
                'Amounts not read. Enter them on the line after adding it.',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.error,
                ),
              ),
            if (line.unitPrice == null)
              Text(
                'No unit price was read: the item\u2019s saved price is used.',
                style: theme.textTheme.bodySmall,
              ),
            const SizedBox(height: 4),
            Row(
              children: [
                OutlinedButton(
                  onPressed: onPick,
                  child: Text(
                    picked == null ? pickLineItemLabel : 'Change item',
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    picked == null
                        ? 'Pick the catalog item for this line.'
                        : 'Item: ${picked.name}',
                    style: theme.textTheme.bodySmall,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
