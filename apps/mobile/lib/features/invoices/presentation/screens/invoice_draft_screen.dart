import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/historical_record_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_draft_edit_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_sections.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_submit_section.dart';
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
  const InvoiceDraftScreen({
    super.key,
    this.template,
    this.draft,
    this.draftBuyer,
  });

  /// The seller's template, or `null` while none is shown (no branding).
  final InvoiceTemplate? template;

  /// INV-8: a saved draft to open in Save & Post mode, with its buyer.
  final EditableDraft? draft;
  final BuyerPick? draftBuyer;

  @override
  ConsumerState<InvoiceDraftScreen> createState() => _InvoiceDraftScreenState();
}

class _InvoiceDraftScreenState extends ConsumerState<InvoiceDraftScreen> {
  final _buyerName = TextEditingController();
  final _notes = TextEditingController();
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
        if (!mounted) return;
        ref.invalidate(invoiceRegisterProvider);
        final id = _draft.recordId;
        if (id != null) ref.invalidate(invoiceDetailProvider(id));
      },
      // INV-8: Save keeps the record ID; Post posts that same record.
      update: (id, body, key) => ref
          .read(invoiceDraftEditRepositoryProvider)
          .update(id, body, key: key),
      post: (id, key) =>
          ref.read(invoiceDraftEditRepositoryProvider).post(id, key: key),
    )..addListener(_sync);
    final draft = widget.draft;
    if (draft != null) {
      _notes.text = draft.notes;
      _draft.loadDraft(draft, widget.draftBuyer ?? BuyerPick.empty);
    }
  }

  /// Keeps the text fields in step with the controller (a pick fills the
  /// buyer name; a switch or Clear empties it).
  void _sync() {
    final name = _draft.buyer.name;
    if (_buyerName.text != name) _buyerName.text = name;
    if (_draft.notes.isEmpty && _notes.text.isNotEmpty) _notes.clear();
  }

  @override
  void dispose() {
    if (_draft.dirty) _unsaved.clear(this);
    _draft
      ..removeListener(_sync)
      ..dispose();
    _buyerName.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _pickCustomer() async {
    final picked = await pickCustomer(context, ref);
    if (picked != null && mounted) _draft.setBuyer(_draft.buyer.pick(picked));
  }

  Future<void> _pickItem() async {
    final picked = await pickItem(context, ref);
    if (picked != null && mounted) _draft.addItem(picked);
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
    return ListenableBuilder(
      listenable: _draft,
      builder: (context, _) {
        final posted = _draft.posted;
        if (posted != null) {
          return InvoicePostedView(
            invoice: posted,
            onOpen: () => context.go('/invoices/${posted.id}'),
            onNew: widget.draft != null
                ? () => context.go('/invoices/new')
                : _draft.startOver,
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
            // INV-8: a saved record (opened for edit, or a create the
            // server saved without posting) gets Save & Post, never Create.
            if (_draft.recordId != null)
              InvoiceDraftEditSection(
                controller: _draft,
                canPost: canPost,
                onOpenRegister: () => context.go('/invoices'),
              )
            else
              InvoiceSubmitSection(
                controller: _draft,
                canPost: canPost,
                onOpenRegister: () => context.go('/invoices'),
              ),
            // INV-14: the editor's historical mode, for evidence of a past
            // sale. Pushed, so this form stays as it is underneath.
            if (!locked && _draft.recordId == null) ...[
              const SizedBox(height: 16),
              TextButton.icon(
                key: const ValueKey('invoice-record-historical'),
                onPressed: () => context.push(historicalRecordRoute),
                icon: const Icon(Icons.history),
                label: const Text(recordHistoricalLinkLabel),
              ),
            ],
          ],
        );
      },
    );
  }
}
