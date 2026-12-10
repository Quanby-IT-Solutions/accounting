import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_benefit_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_sections.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_submit_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_tax_section.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Shown on a forced open without `invoice.draft.write` (INV-4 AC5).
const draftDeniedMessage =
    'Your account can\u2019t create invoices in this workspace. Ask your '
    'administrator if you need it.';

/// The new-invoice editor's form (INV-4, INV-5): header, buyer, lines,
/// notes and the server preview, each a section widget over one
/// [InvoiceDraftController]. [InvoiceEditorScreen] gates it and loads
/// [template]; opened on its own it still refuses without the grant.
///
/// Opening it sends nothing. The preview is asked, debounced, once there is
/// a buyer name and at least one line. Create & Post (INV-6) saves the
/// operation on the phone first, then sends it once; the posted invoice
/// replaces the form with its official number and a link to it.
class InvoiceDraftScreen extends ConsumerStatefulWidget {
  const InvoiceDraftScreen({super.key, this.template});

  /// The seller's template, or `null` while none is shown (no branding).
  final InvoiceTemplate? template;

  @override
  ConsumerState<InvoiceDraftScreen> createState() => _InvoiceDraftScreenState();
}

class _InvoiceDraftScreenState extends ConsumerState<InvoiceDraftScreen> {
  final _buyerName = TextEditingController();
  final _notes = TextEditingController();
  final _withholding = TextEditingController();
  bool _taxesWanted = false;
  late final UnsavedChanges _unsaved;
  late final InvoiceDraftController _draft;

  @override
  void initState() {
    super.initState();
    _unsaved = ref.read(unsavedChangesProvider.notifier);
    _draft = InvoiceDraftController(
      send: (body) =>
          ref.read(invoiceEditorRepositoryProvider).previewTotals(body),
      workspace: ref.read(currentWorkspaceProvider),
      // RF-2: a workspace switch asks before discarding this input.
      onDirtyChanged: (dirty) =>
          dirty ? _unsaved.mark(this) : _unsaved.clear(this),
      create: (body, key) => ref
          .read(invoiceEditorRepositoryProvider)
          .createAndPost(body, key: key),
      // Read at the first tap only: opening the editor touches nothing.
      records: () => ref.read(operationRecordStoreProvider),
      onRegisterStale: () {
        if (mounted) ref.invalidate(invoiceRegisterProvider);
      },
    )..addListener(_sync);
  }

  /// Keeps the text fields in step with the controller (a pick fills the
  /// buyer name; a switch or Clear empties it).
  void _sync() {
    final name = _draft.buyer.name;
    if (_buyerName.text != name) _buyerName.text = name;
    if (_draft.notes.isEmpty && _notes.text.isNotEmpty) _notes.clear();
    if (_draft.withholdingTax.isEmpty && _withholding.text.isNotEmpty) {
      _withholding.clear();
    }
  }

  @override
  void dispose() {
    if (_draft.dirty) _unsaved.clear(this);
    _draft
      ..removeListener(_sync)
      ..dispose();
    _buyerName.dispose();
    _notes.dispose();
    _withholding.dispose();
    super.dispose();
  }

  /// INV-9: the seller's registration, from the template, else the preview.
  String get _sellerType {
    final template = widget.template;
    if (template != null && template.sellerVatRegistrationType.isNotEmpty) {
      return template.sellerVatRegistrationType;
    }
    return _draft.preview?.sellerVatRegistrationType ?? '';
  }

  Future<void> _pickCustomer() async {
    final picked = await pickCustomer(context, ref);
    if (picked != null && mounted) _draft.setBuyer(_draft.buyer.pick(picked));
  }

  Future<void> _pickItem() async {
    final picked = await pickItem(context, ref);
    if (picked == null || !mounted) return;
    // INV-9: start from the treatment the item's tax code names, when the
    // seller may use it.
    // The treatments load on the first item, not on open: opening the editor
    // sends nothing, and the picker's own read stays the only one until then.
    if (!_taxesWanted) setState(() => _taxesWanted = true);
    final loaded = ref.read(invoiceTaxOptionsProvider).value;
    _draft.addItem(
      picked,
      taxConfigId: loaded == null
          ? null
          : defaultTaxFor(picked, allowedTaxOptions(loaded, _sellerType)),
    );
    if (loaded != null) return;
    // Not loaded yet: give the new line its item's treatment once they are,
    // unless the user has picked one by then.
    final index = _draft.lines.length - 1;
    final List<TaxOption> taxes;
    try {
      taxes = await ref.read(invoiceTaxOptionsProvider.future);
    } on Object {
      return;
    }
    if (!mounted) return;
    final lines = _draft.lines;
    if (index >= lines.length ||
        !identical(lines[index].item, picked) ||
        lines[index].taxConfigId != null) {
      return;
    }
    final tax = defaultTaxFor(picked, allowedTaxOptions(taxes, _sellerType));
    if (tax != null) _draft.setLineTax(index, tax);
  }

  @override
  Widget build(BuildContext context) {
    // A switch drops what was entered in the other company, and any preview
    // answer still on its way (P03).
    ref.listen(currentWorkspaceProvider, (_, next) => _draft.switchedTo(next));
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.invoiceDraftWrite)) {
      final reason = disabledReason(
        actionAvailability(access, Capability.invoiceDraftWrite),
      );
      return StateView(ViewState.denied, message: reason ?? draftDeniedMessage);
    }
    final template = widget.template;
    final canPost = access.can(Capability.invoicePostWrite);
    final AsyncValue<List<TaxOption>> taxes = _taxesWanted
        ? ref.watch(invoiceTaxOptionsProvider)
        : const AsyncData(<TaxOption>[]);
    return ListenableBuilder(
      listenable: _draft,
      builder: (context, _) {
        final posted = _draft.posted;
        if (posted != null) {
          return InvoicePostedView(
            invoice: posted,
            onOpen: () => context.go('/invoices/${posted.id}'),
            onNew: _draft.startOver,
          );
        }
        final locked = _draft.locked;
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
          children: [
            // While a request is out or its outcome is unknown, the entries
            // stay as sent (AC1, AC4).
            IgnorePointer(
              ignoring: locked,
              child: Opacity(
                opacity: locked ? 0.6 : 1,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    InvoiceHeaderSection(
                      workspace: workspace,
                      template:
                          template != null &&
                              template.companyId == workspace.companyId
                          ? template
                          : null,
                    ),
                    const Divider(height: 32),
                    InvoiceBuyerSection(
                      controller: _draft,
                      nameController: _buyerName,
                      onPickCustomer: _pickCustomer,
                    ),
                    const Divider(height: 32),
                    InvoiceLinesSection(
                      controller: _draft,
                      onAddItem: _pickItem,
                    ),
                    const Divider(height: 32),
                    InvoiceTaxReviewSection(
                      controller: _draft,
                      withholdingController: _withholding,
                      taxOptions: taxes.value,
                      sellerVatRegistrationType: _sellerType,
                      loading: taxes.isLoading && !taxes.hasValue,
                      failed: taxes.hasError && !taxes.hasValue,
                      onRetry: () => ref.invalidate(invoiceTaxOptionsProvider),
                    ),
                    const Divider(height: 32),
                    InvoiceBenefitSection(controller: _draft),
                    const Divider(height: 32),
                    InvoiceNotesSection(
                      controller: _draft,
                      notesController: _notes,
                    ),
                    const Divider(height: 32),
                    InvoicePreviewSection(controller: _draft),
                  ],
                ),
              ),
            ),
            const Divider(height: 32),
            InvoiceSubmitSection(
              controller: _draft,
              canPost: canPost,
              onOpenRegister: () => context.go('/invoices'),
            ),
          ],
        );
      },
    );
  }
}
