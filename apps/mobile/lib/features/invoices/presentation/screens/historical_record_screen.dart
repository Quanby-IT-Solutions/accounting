import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/features/invoices/data/historical_record.dart';
import 'package:mobile/features/invoices/data/invoice_benefit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_document_type_section.dart';
import 'package:mobile/features/invoices/presentation/providers/historical_record_controller.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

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

/// INV-19: the edit form's heading.
const editHistoricalTitle = 'Edit historical record';
const saveHistoricalChangesLabel = 'Save changes';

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

/// INV-19: `/invoices/historical/:id/edit`, a saved historical draft in
/// the historical form. Gated like [HistoricalRecordScreen]; the record is
/// read fresh and only a historical draft of this company opens. Saving
/// updates the same record (`salesInvoices.update`, the web's edit).
class HistoricalRecordEditScreen extends ConsumerWidget {
  const HistoricalRecordEditScreen({super.key, required this.id});

  final int id;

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
          title: 'You can\u2019t edit a historical record here yet',
          message: disabledReason(availability),
        );
    }
    return _HistoricalRecordLoader(
      key: ValueKey(
        'historical-edit-$id-${workspace.companyId}-${workspace.branchId}-'
        '${workspace.generation}',
      ),
      id: id,
      companyId: workspace.companyId,
    );
  }
}

/// Reads the saved record fresh, once per workspace context, and opens it
/// in the form.
class _HistoricalRecordLoader extends ConsumerStatefulWidget {
  const _HistoricalRecordLoader({
    super.key,
    required this.id,
    required this.companyId,
  });

  final int id;
  final String companyId;

  @override
  ConsumerState<_HistoricalRecordLoader> createState() =>
      _HistoricalRecordLoaderState();
}

class _HistoricalRecordLoaderState
    extends ConsumerState<_HistoricalRecordLoader> {
  late Future<Map<Object?, Object?>> _load = _read();

  Future<Map<Object?, Object?>> _read() =>
      ref.read(historicalRecordRepositoryProvider).load(widget.id);

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: _load,
    builder: (context, snapshot) {
      if (snapshot.connectionState != ConnectionState.done) {
        return const StateView(ViewState.loading);
      }
      final error = snapshot.error;
      if (error != null) {
        return isRefusal(error)
            ? const StateView(ViewState.denied, message: draftDeniedMessage)
            : StateView(
                viewStateForError(error),
                onRetry: () => setState(() => _load = _read()),
              );
      }
      final json = snapshot.data!;
      final block = historicalEditBlock(json, companyId: widget.companyId);
      if (block != null) {
        return StateView(
          ViewState.empty,
          title: 'This record can\u2019t be edited here',
          message: block,
        );
      }
      try {
        parseHistoricalDraft(json);
      } on Object {
        return const StateView(ViewState.failed);
      }
      return HistoricalRecordForm(recordId: widget.id, record: json);
    },
  );
}

class HistoricalRecordForm extends ConsumerStatefulWidget {
  const HistoricalRecordForm({super.key, this.recordId, this.record});

  /// INV-19: the saved record to edit, as the server sent it, or `null`
  /// for a new record.
  final int? recordId;
  final Map<Object?, Object?>? record;

  @override
  ConsumerState<HistoricalRecordForm> createState() =>
      _HistoricalRecordFormState();
}

class _HistoricalRecordFormState extends ConsumerState<HistoricalRecordForm> {
  late final UnsavedChanges _unsaved;
  late final HistoricalRecordController _record;
  final _date = TextEditingController();
  final _due = TextEditingController();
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
        if (!mounted) return;
        ref.invalidate(invoiceRegisterProvider);
        final id = widget.recordId;
        if (id != null) ref.invalidate(invoiceDetailProvider(id));
      },
      // INV-19: Save updates the record being edited.
      update: (id, body, key) => ref
          .read(historicalRecordRepositoryProvider)
          .update(id, body, key: key),
    );
    final id = widget.recordId;
    final record = widget.record;
    if (id != null && record != null) {
      _record.loadRecord(id, record);
      _date.text = _record.draft.originalDate;
      _due.text = _record.draft.dueDate;
    }
  }

  @override
  void dispose() {
    if (_record.dirty) _unsaved.clear(this);
    _record.dispose();
    _date.dispose();
    _due.dispose();
    super.dispose();
  }

  void _startOver() {
    _date.clear();
    _due.clear();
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
            onNew: widget.recordId == null
                ? _startOver
                : () => context.go(historicalRecordRoute),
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
              // UIUX-P5: the job of the screen, then one quiet sentence.
              // Inside the shell the bar already names the screen.
              ShellHeading(
                child: Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.s4),
                  child: Semantics(
                    header: true,
                    child: Text(
                      widget.recordId == null
                          ? historicalTitle
                          : editHistoricalTitle,
                      style: AppTypography.sectionTitle(Theme.of(context)),
                    ),
                  ),
                ),
              ),
              Text(
                historicalIntroText,
                style: AppTypography.helper(Theme.of(context)),
              ),
              const SizedBox(height: AppSpacing.s16),
              IgnorePointer(
                ignoring: locked,
                child: Opacity(
                  opacity: locked ? 0.6 : 1,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _EvidenceSection(controller: _record, date: _date),
                      const SizedBox(height: 16),
                      _SaleSection(controller: _record, due: _due),
                      const SizedBox(height: 16),
                      _SourceCustomerSection(controller: _record),
                      const SizedBox(height: 16),
                      // RON-315: not on a ledger extract, as on the web.
                      if (_record.draft.evidenceType !=
                          HistoricalEvidenceType.clientLedgerExtract) ...[
                        _BeneficiarySection(controller: _record),
                        const SizedBox(height: 16),
                      ],
                      const _UnconfirmedCard(),
                      const SizedBox(height: 16),
                      _HistoricalLinesSection(controller: _record),
                      const SizedBox(height: 16),
                      FormSection(
                        title: 'Notes',
                        children: [
                          TextFormField(
                            key: const ValueKey('historical-reference'),
                            initialValue: _record.draft.referenceInvoiceNo,
                            maxLength: 40,
                            decoration: const InputDecoration(
                              labelText: 'Reference invoice',
                              helperText:
                                  'Original invoice number, if this sale '
                                  'replaces one.',
                              helperMaxLines: 3,
                              counterText: '',
                            ),
                            onChanged: _record.setReferenceInvoiceNo,
                          ),
                          TextFormField(
                            key: const ValueKey('historical-notes'),
                            initialValue: _record.draft.notes,
                            decoration: const InputDecoration(
                              labelText: 'Notes',
                            ),
                            maxLines: 3,
                            onChanged: _record.setNotes,
                          ),
                        ],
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

/// RON-315: the sale type and a charge sale's due date; a ledger extract
/// leaves the sale type unconfirmed.
class _SaleSection extends StatelessWidget {
  const _SaleSection({required this.controller, required this.due});

  final HistoricalRecordController controller;
  final TextEditingController due;

  @override
  Widget build(BuildContext context) {
    final draft = controller.draft;
    final ledger =
        draft.evidenceType == HistoricalEvidenceType.clientLedgerExtract;
    return FormSection(
      title: 'Sale',
      children: [
        if (ledger)
          const FactRow('Sales type', historicalUnconfirmedTitle, status: true)
        else
          DropdownButtonFormField<SaleType>(
            key: const ValueKey('historical-sale-type'),
            initialValue: draft.saleType,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Sales type'),
            items: [
              for (final type in SaleType.values)
                DropdownMenuItem(value: type, child: Text(type.label)),
            ],
            onChanged: (value) {
              if (value != null) controller.setSaleType(value);
            },
          ),
        if (!ledger && draft.saleType == SaleType.charge)
          CalendarDateField(
            label: 'Due date',
            fieldKey: const ValueKey('historical-due-date'),
            controller: due,
            firstDate: DateTime(2000),
            lastDate: DateTime(DateTime.now().year + 5, 12, 31),
            clearable: true,
            onChanged: controller.setDueDate,
          ),
      ],
    );
  }
}

/// RON-315: the beneficiary's identification and the buyer email.
class _BeneficiarySection extends StatelessWidget {
  const _BeneficiarySection({required this.controller});

  final HistoricalRecordController controller;

  @override
  Widget build(BuildContext context) {
    final draft = controller.draft;
    final type = draft.beneficiaryType;
    return FormSection(
      title: 'Beneficiary and buyer email',
      description:
          'Identification alone does not apply a discount or change VAT.',
      children: [
        DropdownButtonFormField<String>(
          key: const ValueKey('historical-beneficiary-type'),
          initialValue: beneficiaryTypes.any((entry) => entry.$1 == type)
              ? type
              : '',
          isExpanded: true,
          decoration: const InputDecoration(
            labelText: 'Beneficiary identification type',
          ),
          items: [
            const DropdownMenuItem(value: '', child: Text('None')),
            for (final (code, label) in beneficiaryTypes)
              DropdownMenuItem(value: code, child: Text(label)),
          ],
          onChanged: (value) => controller.setBeneficiaryType(value ?? ''),
        ),
        if (type.isNotEmpty)
          TextFormField(
            key: const ValueKey('historical-beneficiary-id'),
            initialValue: draft.beneficiaryIdNo,
            maxLength: 120,
            decoration: InputDecoration(
              labelText: beneficiaryIdLabel(type),
              counterText: '',
            ),
            onChanged: controller.setBeneficiaryIdNo,
          ),
        TextFormField(
          key: const ValueKey('historical-buyer-email'),
          initialValue: draft.buyerEmail,
          keyboardType: TextInputType.emailAddress,
          decoration: const InputDecoration(labelText: 'Buyer email'),
          onChanged: controller.setBuyerEmail,
        ),
      ],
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
  const _EvidenceSection({required this.controller, required this.date});

  final HistoricalRecordController controller;
  final TextEditingController date;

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
        CalendarDateField(
          label: 'Original invoice date *',
          fieldKey: const ValueKey('historical-original-date'),
          controller: date,
          firstDate: DateTime(2000),
          lastDate: DateTime.now(),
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
        // INV-17: the original's type; a ledger extract doesn't establish
        // it.
        if (draft.evidenceType == HistoricalEvidenceType.clientLedgerExtract)
          const LedgerDocumentTypeTile()
        else
          InvoiceDocumentTypeTile(
            type: draft.documentType,
            onChange: () async {
              final picked = await showDocumentTypeSheet(
                context,
                allowed: allowedDocumentTypes('', historical: true),
                current: draft.documentType,
              );
              if (picked != null) controller.setDocumentType(picked);
            },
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
    // UIUX-P5: two facts with their status as a pill (a word and an icon),
    // and the reason as helper text under them.
    return Container(
      key: const ValueKey('historical-unconfirmed'),
      padding: const EdgeInsets.all(AppSpacing.s16),
      decoration: AppSurfaces.card(theme.colorScheme),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          const FactRow(
            'Historical facts',
            historicalUnconfirmedTitle,
            status: true,
          ),
          const SizedBox(height: AppSpacing.s12),
          const FactRow(
            'Outstanding balance',
            historicalUnconfirmedTitle,
            status: true,
          ),
          const SizedBox(height: AppSpacing.s12),
          Text(historicalUnconfirmedText, style: AppTypography.helper(theme)),
        ],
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
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(AppSizes.controlSmall),
            shape: const StadiumBorder(),
          ),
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
    final theme = Theme.of(context);
    // UIUX-P5: a line is a softly filled block inside its section's
    // hairline card (never a card in a card).
    return Material(
      color: theme.colorScheme.surfaceContainerLow,
      borderRadius: AppRadii.mediumRadius,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 4, 4, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Line $n',
                    style: AppTypography.groupLabel(theme),
                  ),
                ),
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
                  const SizedBox(height: AppSpacing.s12),
                  TextFormField(
                    key: ValueKey('historical-line-$index-quantity'),
                    initialValue: line.quantity,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(labelText: 'Quantity *'),
                    onChanged: (v) => onChanged(line.copyWith(quantity: v)),
                  ),
                  const SizedBox(height: AppSpacing.s12),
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
                  const SizedBox(height: AppSpacing.s12),
                  TextFormField(
                    key: ValueKey('historical-line-$index-discount'),
                    initialValue: line.discount,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(labelText: 'Discount'),
                    onChanged: (v) => onChanged(line.copyWith(discount: v)),
                  ),
                  const SizedBox(height: AppSpacing.s12),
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
                  const SizedBox(height: AppSpacing.s12),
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
            // UIUX-P5: an unknown outcome is its own neutral state, never
            // red: nothing is known to have failed.
            Container(
              key: const ValueKey('historical-outcome-unknown'),
              padding: const EdgeInsets.all(AppSpacing.s16),
              decoration: BoxDecoration(
                color: theme.colorScheme.surfaceContainer,
                borderRadius: AppRadii.cardRadius,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      ExcludeSemantics(
                        child: Icon(
                          Icons.help_outline,
                          size: 20,
                          color: theme.colorScheme.onSurface,
                        ),
                      ),
                      const SizedBox(width: AppSpacing.s8),
                      Expanded(
                        child: Text(
                          historicalUnknownTitle,
                          style: AppTypography.rowTitle(theme),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  Text(
                    historicalUnknownText,
                    style: theme.textTheme.bodyMedium,
                  ),
                  if (controller.operationId case final id?) ...[
                    const SizedBox(height: AppSpacing.s4),
                    Text('Record ID: $id', style: AppTypography.helper(theme)),
                  ],
                  const SizedBox(height: AppSpacing.s12),
                  Wrap(
                    spacing: AppSpacing.s8,
                    runSpacing: AppSpacing.s8,
                    children: [
                      FilledButton(
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(48, AppSizes.controlSmall),
                          shape: const StadiumBorder(),
                        ),
                        onPressed: controller.retrySave,
                        child: const Text('Try again'),
                      ),
                      OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(48, AppSizes.controlSmall),
                          shape: const StadiumBorder(),
                        ),
                        onPressed: onOpenRegister,
                        child: const Text('Open invoice register'),
                      ),
                    ],
                  ),
                ],
              ),
            )
          else if (phase != HistoricalSavePhase.unknown && footer)
            FilledButton(
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(AppSizes.control),
                shape: const StadiumBorder(),
              ),
              key: const ValueKey('historical-save'),
              onPressed: controller.canSave ? controller.save : null,
              child: phase == HistoricalSavePhase.saving
                  ? const Text(savingHistoricalLabel)
                  : Text(
                      controller.recordId == null
                          ? saveHistoricalLabel
                          : saveHistoricalChangesLabel,
                    ),
            ),
          if (!footer &&
              phase == HistoricalSavePhase.editing &&
              missing.isNotEmpty)
            ActionNote('Still needed: ${missing.join(', ')}.'),
          if (!footer && phase == HistoricalSavePhase.refused) ...[
            ActionNote(
              controller.reasons.contains(historicalRecordSaveFailedText)
                  ? historicalRecordSaveFailedText
                  : historicalRefusedText,
              tone: ActionNoteTone.danger,
            ),
            for (final reason in controller.reasons)
              if (reason != historicalRecordSaveFailedText)
                Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.s8),
                  child: ActionNote(reason, tone: ActionNoteTone.danger),
                ),
          ],
          if (!footer && phase == HistoricalSavePhase.denied)
            const ActionNote(historicalDeniedText, tone: ActionNoteTone.danger),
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
    Widget fact(String label, String value, {bool status = false}) => Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: FactRow(
        label,
        value,
        status: status,
        labelStyle: theme.textTheme.bodyMedium?.copyWith(
          color: theme.colorScheme.onSurfaceVariant,
        ),
      ),
    );
    // UIUX-P5: a result screen. What happened, centred; what the server
    // stored, as one hairline group; then the one next step.
    return ListView(
      key: const ValueKey('historical-saved'),
      padding: AppLayout.scrollPadding(
        context,
        const EdgeInsets.fromLTRB(16, 24, 16, 32),
      ),
      children: [
        const Center(
          child: AppAvatar(icon: Icons.inventory_2_outlined, size: 64),
        ),
        const SizedBox(height: AppSpacing.s16),
        Semantics(
          header: true,
          liveRegion: true,
          child: Text(
            record.isDraft ? historicalSavedTitle : 'Historical record posted',
            textAlign: TextAlign.center,
            style: AppTypography.sectionTitle(theme).copyWith(fontSize: 22),
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        if (record.isDraft)
          Text(
            historicalNothingIssuedText,
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        const SizedBox(height: AppSpacing.s24),
        const AppGroupLabel('What was saved'),
        GroupedListCard(
          children: [
            fact('Source', 'Historical import · ${record.status}'),
            if (record.evidenceType case final type?)
              fact('Evidence', type.label),
            if (record.sourceReference.isNotEmpty)
              fact('Source reference', record.sourceReference),
            fact(
              'Original invoice number',
              record.originalInvoiceNo ?? 'Not recorded',
            ),
            if (record.transactionDate.isNotEmpty)
              fact('Original invoice date', record.transactionDate),
            fact(
              'Historical facts',
              confirmed(record.factsConfirmed),
              status: true,
            ),
            fact(
              'Outstanding balance',
              confirmed(record.receivableConfirmed),
              status: true,
            ),
            if (record.amountPaid.isNotEmpty)
              fact('Payments recorded', record.amountPaid),
            if (record.netAmount.isNotEmpty)
              fact('Recorded net amount', record.netAmount),
          ],
        ),
        const SizedBox(height: AppSpacing.s24),
        if (record.isDraft)
          FilledButton(
            key: const ValueKey('historical-post'),
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(AppSizes.control),
              shape: const StadiumBorder(),
            ),
            onPressed: postPhase == HistoricalPostPhase.posting
                ? null
                : controller.post,
            child: Text(
              postPhase == HistoricalPostPhase.posting
                  ? 'Posting…'
                  : postHistoricalLabel,
            ),
          ),
        if (postPhase == HistoricalPostPhase.refused) ...[
          const SizedBox(height: AppSpacing.s12),
          Builder(
            key: const ValueKey('historical-post-refused'),
            builder: (context) {
              final (wash, ink) = BrandColors.status(
                theme.colorScheme,
                StatusHue.danger,
              );
              return Container(
                padding: const EdgeInsets.all(AppSpacing.s16),
                decoration: BoxDecoration(
                  color: wash,
                  borderRadius: AppRadii.cardRadius,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        ExcludeSemantics(
                          child: Icon(
                            Icons.error_outline,
                            size: 20,
                            color: ink,
                          ),
                        ),
                        const SizedBox(width: AppSpacing.s8),
                        Expanded(
                          child: Text(
                            historicalPostRefusedTitle,
                            style: AppTypography.rowTitle(
                              theme,
                            ).copyWith(color: ink),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.s4),
                    Text(
                      controller.postReason ?? historicalPostRefusedFallback,
                      style: theme.textTheme.bodyMedium?.copyWith(color: ink),
                    ),
                  ],
                ),
              );
            },
          ),
        ],
        if (postPhase == HistoricalPostPhase.failed) ...[
          const SizedBox(height: AppSpacing.s12),
          ActionNote(
            controller.postReason ?? historicalPostFailedText,
            tone: ActionNoteTone.unknown,
          ),
        ],
        const SizedBox(height: AppSpacing.s12),
        OutlinedButton(
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(AppSizes.controlSmall),
            shape: const StadiumBorder(),
          ),
          onPressed: onOpen,
          child: const Text('Open record'),
        ),
        const SizedBox(height: AppSpacing.s4),
        TextButton(
          style: TextButton.styleFrom(
            minimumSize: const Size.fromHeight(AppSizes.controlSmall),
            shape: const StadiumBorder(),
          ),
          onPressed: onNew,
          child: const Text('Record another historical invoice'),
        ),
      ],
    );
  }
}
