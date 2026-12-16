import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/ocr_review.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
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

/// UIUX-P5: the tag on an entry the scan did not read with confidence.
const checkTagLabel = 'Check';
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
                ? BuyerPick(
                    name: p.buyerName.value!,
                    tin: p.buyerTin.value ?? '',
                    address: p.buyerAddress.value ?? '',
                  )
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
    final helper = AppTypography.helper(theme);
    final error = theme.textTheme.bodyMedium?.copyWith(
      color: theme.colorScheme.error,
    );
    final customer = _customer;
    final canApply = !_choice.isEmpty;
    // Read-only: the server numbers the invoice; these identify the paper
    // source. UIUX-P5: what needs checking comes first.
    final source = [p.invoiceNumber, p.documentDate, p.total];
    final sourceFields = [
      ...source.where(_needsCheck),
      ...source.where((f) => !_needsCheck(f)),
    ];
    final problems = [
      if (p.missing.isNotEmpty)
        Text(
          'Not found on the scan: ${p.missing.join(', ')}.',
          key: const ValueKey('ocr-review-missing'),
        ),
      if (p.hasHandwriting)
        const Text('Handwriting was found. Check every value.'),
      for (final warning in p.blockingWarnings) Text(warning),
    ];
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.9,
        child: ActionFooterLayout(
          actions: [
            FilledButton(
              key: const ValueKey('ocr-apply'),
              style: primaryActionStyle,
              onPressed: canApply ? _apply : null,
              child: const Text(applySelectedLabel),
            ),
          ],
          builder: (context, inline) => ListView(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s16,
              0,
              AppSpacing.s16,
              AppSpacing.s16,
            ),
            children: [
              SheetHeader(
                title: reviewTitle,
                subtitle:
                    'Overall ${confidenceLabel(p.overallConfidence)}. Tick what '
                    'to use; nothing is applied until you confirm.',
              ),
              if (problems.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.s12),
                EditorCallout(
                  children: [
                    for (final (index, problem) in problems.indexed)
                      Padding(
                        padding: EdgeInsets.only(
                          top: index == 0 ? 0 : AppSpacing.s4,
                        ),
                        child: problem,
                      ),
                  ],
                ),
              ],
              const SizedBox(height: AppSpacing.s8),
              EditorGroup(
                title: 'On the paper invoice',
                flush: true,
                children: [
                  for (final (index, f) in sourceFields.indexed) ...[
                    if (index > 0) const EditorDivider(),
                    _ReadOnlyField(field: f),
                  ],
                ],
              ),
              const SizedBox(height: AppSpacing.s16),
              FormSection(
                title: 'Buyer',
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (p.buyerName.found) ...[
                        if (!p.buyerName.confident)
                          const Align(
                            alignment: AlignmentDirectional.centerStart,
                            child: _CheckTag(),
                          ),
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
                        ),
                      ] else
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                'Buyer name: not found',
                                style: error,
                              ),
                            ),
                            const _CheckTag(),
                          ],
                        ),
                      if (p.buyerTin.found)
                        Text(
                          'Scanned TIN: ${p.buyerTin.value} '
                          '(${confidenceLabel(p.buyerTin.confidence)})',
                          style: helper,
                        ),
                      const SizedBox(height: AppSpacing.s8),
                      Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: FilledButton.tonalIcon(
                          key: const ValueKey('ocr-find-customer'),
                          onPressed: _findCustomer,
                          icon: const Icon(Icons.person_search_outlined),
                          label: const Text(findCustomerLabel),
                        ),
                      ),
                      if (customer != null) ...[
                        const SizedBox(height: AppSpacing.s8),
                        Text(
                          'Customer chosen: ${customer.name} (${customer.customerNo})',
                          key: const ValueKey('ocr-chosen-customer'),
                        ),
                        if (ocrTinDiffers(
                          p.buyerTin.value,
                          customer.text('tin'),
                        ))
                          Padding(
                            padding: const EdgeInsets.only(top: AppSpacing.s8),
                            child: EditorCallout(
                              hue: StatusHue.caution,
                              icon: Icons.flag_outlined,
                              children: const [
                                Text(
                                  tinDiffersText,
                                  key: ValueKey('ocr-tin-differs'),
                                ),
                              ],
                            ),
                          ),
                      ],
                    ],
                  ),
                ],
              ),
              if (p.sourceNote != null) ...[
                const SizedBox(height: AppSpacing.s16),
                Material(
                  color: AppSurfaces.cardFill(theme.colorScheme),
                  shape: AppSurfaces.cardShape(theme.colorScheme),
                  clipBehavior: Clip.antiAlias,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.s16,
                    ),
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
              const SizedBox(height: AppSpacing.s16),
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
              const SizedBox(height: AppSpacing.s12),
              Text(keptEntriesText, style: helper),
              ...inline,
            ],
          ),
        ),
      ),
    );
  }
}

/// Whether the user should check [field] against the paper: not read, or
/// read below the confidence the app applies on its own.
bool _needsCheck(OcrProposedField field) => !field.found || !field.confident;

/// "Check": an icon and the word, on the caution wash.
class _CheckTag extends StatelessWidget {
  const _CheckTag();

  @override
  Widget build(BuildContext context) =>
      const EditorTag(checkTagLabel, icon: Icons.flag_outlined);
}

class _ReadOnlyField extends StatelessWidget {
  const _ReadOnlyField({required this.field});

  final OcrProposedField field;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Row(
        children: [
          Expanded(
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
          ),
          if (_needsCheck(field)) ...[
            const SizedBox(width: AppSpacing.s8),
            const _CheckTag(),
          ],
        ],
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
    final helper = AppTypography.helper(theme);
    final figures = [
      'Qty ${line.quantity ?? 'not read'}',
      'Unit price ${line.unitPrice ?? 'not read'}',
      'Amount ${line.amount ?? 'not read'}',
    ].join(' · ');
    final picked = item;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          children: [
            Checkbox(
              value: selected && picked != null,
              onChanged: picked == null ? null : (v) => onSelected(v ?? false),
            ),
            Expanded(
              child: Text(
                line.description,
                style: AppTypography.rowTitle(theme),
              ),
            ),
            if (!line.usable) ...[
              const SizedBox(width: AppSpacing.s8),
              const _CheckTag(),
            ],
          ],
        ),
        Text(figures, style: helper),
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
            style: helper,
          ),
        const SizedBox(height: AppSpacing.s8),
        Wrap(
          spacing: AppSpacing.s8,
          runSpacing: AppSpacing.s4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            FilledButton.tonal(
              onPressed: onPick,
              child: Text(picked == null ? pickLineItemLabel : 'Change item'),
            ),
            Text(
              picked == null
                  ? 'Pick the catalog item for this line.'
                  : 'Item: ${picked.name}',
              style: helper,
            ),
          ],
        ),
      ],
    );
  }
}
