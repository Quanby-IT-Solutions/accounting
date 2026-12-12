import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/features/invoices/data/historical_record.dart';
import 'package:mobile/features/invoices/presentation/providers/historical_record_controller.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// INV-14: the historical mode of the invoice editor.

/// The route of the historical form (registered in `app_router.dart` before
/// `/invoices/:id`).
const historicalRecordRoute = '/invoices/historical/new';

const historicalTitle = 'Historical invoice record';
const historicalIntroText =
    'Record evidence of a past sale. Saving keeps it as a historical draft: '
    'no new official number, payment or electronic invoice is created, and '
    'nothing is shared with the buyer.';
const historicalUnconfirmedTitle = 'Unconfirmed';
const historicalUnconfirmedText =
    'Historical facts and the outstanding balance stay unconfirmed. This app '
    'has no evidence confirmation step, so the server keeps the record a '
    'draft.';
const saveHistoricalLabel = 'Save Historical Draft';
const savingHistoricalLabel = 'Saving\u2026';
const historicalRefusedText =
    'The server did not save this record. Nothing was saved. Check the '
    'reasons below.';
const historicalDeniedText =
    'The server refused this record: your account can\u2019t save invoice '
    'drafts here. Nothing was saved.';
const historicalUnknownTitle = 'Outcome unknown';
const historicalUnknownText =
    'The answer was lost, so this record may or may not have been saved. '
    'Your entries are kept. Check the invoice register before trying again; '
    'Try again sends the same request, which the server saves only once.';
const historicalSavedTitle = 'Historical draft saved';
const historicalNothingIssuedText =
    'No payment, new official number or electronic invoice was created.';
const postHistoricalLabel = 'Post';
const historicalPostRefusedTitle = 'The server did not post this record';
const historicalPostFailedText =
    'The post could not be confirmed. Open the record to see its status; '
    'posting again uses the same record, so it can\u2019t post twice.';
const recordHistoricalLinkLabel = 'Record a historical invoice instead';

/// `/invoices/historical/new`. Gated like the editor: the
/// `invoice.draft.write` grant, the resume check (WSP-4) and a concrete
/// branch (P04). Setup readiness is not asked: a historical record issues
/// nothing.
class HistoricalRecordScreen extends ConsumerWidget {
  const HistoricalRecordScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    final availability = actionAvailability(
      access,
      Capability.invoiceDraftWrite,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    switch (availability) {
      case ActionAvailability.enabled:
        break;
      case ActionAvailability.hidden:
        return const StateView(ViewState.denied, message: draftDeniedMessage);
      case ActionAvailability.checking:
        return StateView(
          ViewState.loading,
          message: disabledReason(availability),
        );
      default:
        return StateView(
          ViewState.empty,
          title: 'You can\u2019t record a historical invoice here yet',
          message: disabledReason(availability),
        );
    }
    return HistoricalRecordForm(
      key: ValueKey(
        'historical-${workspace.companyId}-${workspace.branchId}-'
        '${workspace.generation}',
      ),
    );
  }
}

class HistoricalRecordForm extends ConsumerStatefulWidget {
  const HistoricalRecordForm({super.key});

  @override
  ConsumerState<HistoricalRecordForm> createState() =>
      _HistoricalRecordFormState();
}

class _HistoricalRecordFormState extends ConsumerState<HistoricalRecordForm> {
  late final UnsavedChanges _unsaved;
  late final HistoricalRecordController _record;
  final _date = TextEditingController();
  int _generation = 0;

  @override
  void initState() {
    super.initState();
    _unsaved = ref.read(unsavedChangesProvider.notifier);
    _record = HistoricalRecordController(
      workspace: ref.read(currentWorkspaceProvider),
      save: (body, key) =>
          ref.read(historicalRecordRepositoryProvider).save(body, key: key),
      // Read at the first tap only: opening the form touches nothing.
      records: () => ref.read(operationRecordStoreProvider),
      post: (id) => ref.read(historicalRecordRepositoryProvider).post(id),
      onDirtyChanged: (dirty) =>
          dirty ? _unsaved.mark(this) : _unsaved.clear(this),
      onRegisterStale: () {
        if (mounted) ref.invalidate(invoiceRegisterProvider);
      },
    );
  }

  @override
  void dispose() {
    if (_record.dirty) _unsaved.clear(this);
    _record.dispose();
    _date.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final initial = DateTime.tryParse(_date.text.trim()) ?? now;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial.isAfter(now) ? now : initial,
      firstDate: DateTime(2000),
      lastDate: now,
    );
    if (picked == null || !mounted) return;
    final text =
        '${picked.year.toString().padLeft(4, '0')}-'
        '${picked.month.toString().padLeft(2, '0')}-'
        '${picked.day.toString().padLeft(2, '0')}';
    _date.text = text;
    _record.setOriginalDate(text);
  }

  void _startOver() {
    _date.clear();
    _record.startOver();
    // Fresh fields for the next record.
    setState(() => _generation++);
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(currentWorkspaceProvider, (_, next) => _record.switchedTo(next));
    return ListenableBuilder(
      listenable: _record,
      builder: (context, _) {
        final saved = _record.saved;
        if (saved != null) {
          return HistoricalSavedView(
            controller: _record,
            record: saved,
            onOpen: () => context.go('/invoices/${saved.id}'),
            onNew: _startOver,
          );
        }
        final locked = _record.locked;
        final unknown = _record.phase == HistoricalSavePhase.unknown;
        Widget save({required bool footer}) => _HistoricalSaveSection(
          footer: footer,
          controller: _record,
          onOpenRegister: () => context.go('/invoices'),
        );
        return ActionFooterLayout(
          actions: [if (!unknown) save(footer: true)],
          builder: (context, inline) => ListView(
            key: ValueKey('historical-form-$_generation'),
            padding: AppLayout.scrollPadding(
              context,
              const EdgeInsets.fromLTRB(16, 16, 16, 32),
            ),
            children: [
              Semantics(
                header: true,
                child: Text(
                  historicalTitle,
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              const SizedBox(height: 8),
              const Text(historicalIntroText),
              const SizedBox(height: 16),
              IgnorePointer(
                ignoring: locked,
                child: Opacity(
                  opacity: locked ? 0.6 : 1,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _EvidenceSection(
                        controller: _record,
                        date: _date,
                        onPickDate: _pickDate,
                      ),
                      const SizedBox(height: 16),
                      _SourceCustomerSection(controller: _record),
                      const SizedBox(height: 16),
                      const _UnconfirmedCard(),
                      const SizedBox(height: 16),
                      _HistoricalLinesSection(controller: _record),
                      const SizedBox(height: 16),
                      TextFormField(
                        key: const ValueKey('historical-notes'),
                        initialValue: _record.draft.notes,
                        decoration: const InputDecoration(labelText: 'Notes'),
                        maxLines: 3,
                        onChanged: _record.setNotes,
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              save(footer: false),
              ...inline,
            ],
          ),
        );
      },
    );
  }
}

class _SourceCustomerSection extends StatelessWidget {
  const _SourceCustomerSection({required this.controller});

  final HistoricalRecordController controller;

  @override
  Widget build(BuildContext context) {
    final draft = controller.draft;
    return FormSection(
      title: 'Source customer',
      children: [
        TextFormField(
          key: const ValueKey('historical-customer-name'),
          initialValue: draft.customerName,
          decoration: const InputDecoration(
            labelText: 'Source customer name *',
            helperText: 'As written on the source.',
          ),
          onChanged: controller.setCustomerName,
        ),
        TextFormField(
          key: const ValueKey('historical-customer-tin'),
          initialValue: draft.customerTin,
          decoration: const InputDecoration(labelText: 'Source customer TIN'),
          onChanged: controller.setCustomerTin,
        ),
        TextFormField(
          key: const ValueKey('historical-customer-address'),
          initialValue: draft.customerAddress,
          decoration: const InputDecoration(
            labelText: 'Source customer address',
          ),
          onChanged: controller.setCustomerAddress,
        ),
      ],
    );
  }
}

class _EvidenceSection extends StatelessWidget {
  const _EvidenceSection({
    required this.controller,
    required this.date,
    required this.onPickDate,
  });

  final HistoricalRecordController controller;
  final TextEditingController date;
  final VoidCallback onPickDate;

  @override
  Widget build(BuildContext context) {
    final draft = controller.draft;
    return FormSection(
      title: 'Evidence',
      children: [
        DropdownButtonFormField<HistoricalEvidenceType>(
          key: const ValueKey('historical-evidence-type'),
          initialValue: draft.evidenceType,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Evidence type *'),
          items: [
            for (final type in HistoricalEvidenceType.values)
              DropdownMenuItem(value: type, child: Text(type.label)),
          ],
          onChanged: controller.setEvidenceType,
        ),
        TextFormField(
          key: const ValueKey('historical-source-reference'),
          initialValue: draft.sourceReference,
          decoration: const InputDecoration(
            labelText: 'Source reference *',
            helperText:
                'Workbook, sheet and cell, or where the original invoice is '
                'kept.',
          ),
          onChanged: controller.setSourceReference,
        ),
        TextFormField(
          key: const ValueKey('historical-original-number'),
          initialValue: draft.originalInvoiceNo,
          decoration: const InputDecoration(
            labelText: 'Original invoice number',
            helperText: 'Leave empty if the source does not show it.',
          ),
          onChanged: controller.setOriginalInvoiceNo,
        ),
        TextField(
          key: const ValueKey('historical-original-date'),
          controller: date,
          keyboardType: TextInputType.datetime,
          decoration: InputDecoration(
            labelText: 'Original invoice date *',
            hintText: 'YYYY-MM-DD',
            suffixIcon: IconButton(
              tooltip: 'Pick the date',
              icon: const Icon(Icons.calendar_today_outlined),
              onPressed: onPickDate,
            ),
          ),
          onChanged: controller.setOriginalDate,
        ),
        DropdownButtonFormField<HistoricalSellerVat>(
          key: const ValueKey('historical-seller-vat'),
          initialValue: draft.sellerVat,
          isExpanded: true,
          decoration: const InputDecoration(
            labelText: 'Seller registration on the original',
          ),
          items: [
            for (final vat in HistoricalSellerVat.values)
              DropdownMenuItem(value: vat, child: Text(vat.label)),
          ],
          onChanged: controller.setSellerVat,
        ),
      ],
    );
  }
}

class _UnconfirmedCard extends StatelessWidget {
  const _UnconfirmedCard();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      key: const ValueKey('historical-unconfirmed'),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(historicalUnconfirmedTitle, style: theme.textTheme.titleSmall),
            const SizedBox(height: 4),
            const Text('Historical facts: Unconfirmed'),
            const Text('Outstanding balance: Unconfirmed'),
            const SizedBox(height: 4),
            Text(historicalUnconfirmedText, style: theme.textTheme.bodySmall),
          ],
        ),
      ),
    );
  }
}

class _HistoricalLinesSection extends StatelessWidget {
  const _HistoricalLinesSection({required this.controller});

  final HistoricalRecordController controller;

  @override
  Widget build(BuildContext context) {
    final lines = controller.draft.lines;
    return FormSection(
      title: 'Source lines',
      description:
          'Enter the amounts exactly as the source shows them. The server '
          'keeps them as recorded and never applies today\u2019s rates.',
      children: [
        for (final (index, line) in lines.indexed)
          _HistoricalLineCard(
            key: ValueKey('historical-line-${controller.lineKey(index)}'),
            index: index,
            line: line,
            onChanged: (next) => controller.updateLine(index, next),
            onRemove: () => controller.removeLine(index),
          ),
        OutlinedButton.icon(
          key: const ValueKey('historical-add-line'),
          onPressed: controller.addLine,
          icon: const Icon(Icons.add),
          label: const Text('Add source line'),
        ),
      ],
    );
  }
}

class _HistoricalLineCard extends StatelessWidget {
  const _HistoricalLineCard({
    super.key,
    required this.index,
    required this.line,
    required this.onChanged,
    required this.onRemove,
  });

  final int index;
  final HistoricalLine line;
  final ValueChanged<HistoricalLine> onChanged;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final n = index + 1;
    return Card(
      margin: EdgeInsets.zero,
      color: Theme.of(context).colorScheme.surface,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 4, 4, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(child: Text('Line $n')),
                IconButton(
                  tooltip: 'Remove line $n',
                  icon: const Icon(Icons.delete_outline),
                  onPressed: onRemove,
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextFormField(
                    key: ValueKey('historical-line-$index-description'),
                    initialValue: line.description,
                    decoration: const InputDecoration(
                      labelText: 'Description *',
                    ),
                    onChanged: (v) => onChanged(line.copyWith(description: v)),
                  ),
                  TextFormField(
                    key: ValueKey('historical-line-$index-quantity'),
                    initialValue: line.quantity,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(labelText: 'Quantity *'),
                    onChanged: (v) => onChanged(line.copyWith(quantity: v)),
                  ),
                  TextFormField(
                    key: ValueKey('historical-line-$index-unit-price'),
                    initialValue: line.unitPrice,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(
                      labelText: 'Unit price *',
                    ),
                    onChanged: (v) => onChanged(line.copyWith(unitPrice: v)),
                  ),
                  TextFormField(
                    key: ValueKey('historical-line-$index-discount'),
                    initialValue: line.discount,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(labelText: 'Discount'),
                    onChanged: (v) => onChanged(line.copyWith(discount: v)),
                  ),
                  DropdownButtonFormField<HistoricalTaxTreatment>(
                    key: ValueKey('historical-line-$index-tax'),
                    initialValue: line.taxTreatment,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Recorded tax treatment',
                    ),
                    items: [
                      for (final treatment in HistoricalTaxTreatment.values)
                        DropdownMenuItem(
                          value: treatment,
                          child: Text(treatment.label),
                        ),
                    ],
                    onChanged: (v) =>
                        onChanged(line.copyWith(taxTreatment: () => v)),
                  ),
                  TextFormField(
                    key: ValueKey('historical-line-$index-vat'),
                    initialValue: line.recordedVat,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(
                      labelText: 'Recorded VAT',
                    ),
                    onChanged: (v) => onChanged(line.copyWith(recordedVat: v)),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Price includes VAT'),
                    value: line.vatInclusive,
                    onChanged: (v) => onChanged(line.copyWith(vatInclusive: v)),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _HistoricalSaveSection extends StatelessWidget {
  const _HistoricalSaveSection({
    required this.footer,
    required this.controller,
    required this.onOpenRegister,
  });

  /// The pinned button, or the messages that stay in the form.
  final bool footer;
  final HistoricalRecordController controller;
  final VoidCallback onOpenRegister;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final phase = controller.phase;
    final missing = controller.missing;
    final errorStyle = theme.textTheme.bodyMedium?.copyWith(
      color: theme.colorScheme.error,
    );
    // Nothing to say: no empty live region (it breaks the semantics pass).
    if (!footer &&
        !(phase == HistoricalSavePhase.editing && missing.isNotEmpty) &&
        phase != HistoricalSavePhase.unknown &&
        phase != HistoricalSavePhase.refused &&
        phase != HistoricalSavePhase.denied) {
      return const SizedBox.shrink();
    }
    return Semantics(
      container: true,
      liveRegion: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (phase == HistoricalSavePhase.unknown && !footer)
            Card(
              key: const ValueKey('historical-outcome-unknown'),
              color: theme.colorScheme.errorContainer,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      historicalUnknownTitle,
                      style: theme.textTheme.titleMedium,
                    ),
                    const SizedBox(height: 4),
                    const Text(historicalUnknownText),
                    if (controller.operationId case final id?) ...[
                      const SizedBox(height: 4),
                      Text('Record ID: $id', style: theme.textTheme.bodySmall),
                    ],
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      children: [
                        FilledButton(
                          onPressed: controller.retrySave,
                          child: const Text('Try again'),
                        ),
                        OutlinedButton(
                          onPressed: onOpenRegister,
                          child: const Text('Open invoice register'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            )
          else if (phase != HistoricalSavePhase.unknown && footer)
            FilledButton(
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
              ),
              key: const ValueKey('historical-save'),
              onPressed: controller.canSave ? controller.save : null,
              child: phase == HistoricalSavePhase.saving
                  ? const Text(savingHistoricalLabel)
                  : const Text(saveHistoricalLabel),
            ),
          if (!footer &&
              phase == HistoricalSavePhase.editing &&
              missing.isNotEmpty)
            Text(
              'Still needed: ${missing.join(', ')}.',
              style: theme.textTheme.bodySmall,
            ),
          if (!footer && phase == HistoricalSavePhase.refused) ...[
            Text(
              controller.reasons.contains(historicalRecordSaveFailedText)
                  ? historicalRecordSaveFailedText
                  : historicalRefusedText,
            ),
            for (final reason in controller.reasons)
              if (reason != historicalRecordSaveFailedText)
                Text(reason, style: errorStyle),
          ],
          if (!footer && phase == HistoricalSavePhase.denied)
            const Text(historicalDeniedText),
        ],
      ),
    );
  }
}

/// After Save Historical Draft: what the server stored, the unconfirmed
/// labels, and the post attempt (AC2).
class HistoricalSavedView extends StatelessWidget {
  const HistoricalSavedView({
    super.key,
    required this.controller,
    required this.record,
    required this.onOpen,
    required this.onNew,
  });

  final HistoricalRecordController controller;
  final HistoricalRecord record;
  final VoidCallback onOpen;
  final VoidCallback onNew;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final postPhase = controller.postPhase;
    String confirmed(bool value) => value ? 'Confirmed' : 'Unconfirmed';
    return ListView(
      key: const ValueKey('historical-saved'),
      padding: AppLayout.scrollPadding(
        context,
        const EdgeInsets.fromLTRB(16, 24, 16, 32),
      ),
      children: [
        Icon(
          Icons.inventory_2_outlined,
          size: 48,
          color: BrandColors.accentInk(theme.colorScheme),
        ),
        const SizedBox(height: 12),
        Semantics(
          header: true,
          liveRegion: true,
          child: Text(
            record.isDraft ? historicalSavedTitle : 'Historical record posted',
            textAlign: TextAlign.center,
            style: theme.textTheme.headlineSmall,
          ),
        ),
        const SizedBox(height: 8),
        if (record.isDraft)
          const Text(historicalNothingIssuedText, textAlign: TextAlign.center),
        const SizedBox(height: 16),
        ListTile(
          title: const Text('Source'),
          subtitle: Text('Historical import \u00b7 ${record.status}'),
        ),
        if (record.evidenceType case final type?)
          ListTile(title: const Text('Evidence'), subtitle: Text(type.label)),
        if (record.sourceReference.isNotEmpty)
          ListTile(
            title: const Text('Source reference'),
            subtitle: Text(record.sourceReference),
          ),
        ListTile(
          title: const Text('Original invoice number'),
          subtitle: Text(record.originalInvoiceNo ?? 'Not recorded'),
        ),
        if (record.transactionDate.isNotEmpty)
          ListTile(
            title: const Text('Original invoice date'),
            subtitle: Text(record.transactionDate),
          ),
        ListTile(
          title: const Text('Historical facts'),
          subtitle: Text(confirmed(record.factsConfirmed)),
        ),
        ListTile(
          title: const Text('Outstanding balance'),
          subtitle: Text(confirmed(record.receivableConfirmed)),
        ),
        if (record.amountPaid.isNotEmpty)
          ListTile(
            title: const Text('Payments recorded'),
            subtitle: Text(record.amountPaid),
          ),
        if (record.netAmount.isNotEmpty)
          ListTile(
            title: const Text('Recorded net amount'),
            subtitle: Text(record.netAmount),
          ),
        const SizedBox(height: 16),
        if (record.isDraft)
          FilledButton(
            key: const ValueKey('historical-post'),
            onPressed: postPhase == HistoricalPostPhase.posting
                ? null
                : controller.post,
            child: Text(
              postPhase == HistoricalPostPhase.posting
                  ? 'Posting\u2026'
                  : postHistoricalLabel,
            ),
          ),
        if (postPhase == HistoricalPostPhase.refused) ...[
          const SizedBox(height: 8),
          Card(
            key: const ValueKey('historical-post-refused'),
            color: theme.colorScheme.errorContainer,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    historicalPostRefusedTitle,
                    style: theme.textTheme.titleSmall,
                  ),
                  const SizedBox(height: 4),
                  Text(controller.postReason ?? historicalPostRefusedFallback),
                ],
              ),
            ),
          ),
        ],
        if (postPhase == HistoricalPostPhase.failed) ...[
          const SizedBox(height: 8),
          Text(controller.postReason ?? historicalPostFailedText),
        ],
        const SizedBox(height: 8),
        OutlinedButton(onPressed: onOpen, child: const Text('Open record')),
        const SizedBox(height: 8),
        TextButton(
          onPressed: onNew,
          child: const Text('Record another historical invoice'),
        ),
      ],
    );
  }
}
