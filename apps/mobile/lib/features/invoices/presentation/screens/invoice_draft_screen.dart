import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/data/invoice_buyer.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_group_discount.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_document_type_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_draft_edit_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_sections.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_form.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_layout_preview_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_line_sheets.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_numbering_section.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_submit_section.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/setup/presentation/providers/products_services_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Shown on a forced open without `invoice.draft.write` (INV-4 AC5).
const draftDeniedMessage =
    'Your account can\u2019t create invoices in this workspace. Ask your '
    'administrator if you need it.';

const createFormHelpText =
    'This saves a draft with no invoice number. The next invoice number is '
    'given when you post it.';
const editFormHelpText =
    'Save your changes, or save and post. Posting gives this invoice the next '
    'invoice number.';

/// Asks for a charge sale's due date, from today on; `null` when dismissed.
Future<String?> pickInvoiceDueDate(BuildContext context, String chosen) async {
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final current = DateTime.tryParse(chosen);
  final picked = await showDatePicker(
    context: context,
    initialDate: current != null && !current.isBefore(today) ? current : today,
    firstDate: today,
    lastDate: DateTime(today.year + 5, 12, 31),
    helpText: 'Due date',
  );
  return picked == null ? null : previewRequestDate(picked);
}

/// RON-419: the web's Create Invoice form ([InvoiceForm]) online: for a new
/// invoice, which Save as Draft saves without a number, and for a saved
/// [draft] (INV-8), with Save Draft and Save & Post. [InvoiceEditorScreen]
/// gates it and loads [template]; opened on its own it still refuses without
/// the grant.
///
/// The company's tax treatments and catalog are read when it opens. The
/// totals are asked, debounced, once every line has its quantity, price and
/// treatment. A save keeps the operation on the phone first, then sends it
/// once.
class InvoiceDraftScreen extends ConsumerStatefulWidget {
  const InvoiceDraftScreen({
    super.key,
    this.template,
    this.draft,
    this.draftBuyer,
    this.offlineReason,
    this.onContinueOffline,
  });

  /// With no connection, why a new invoice can't be saved here.
  final String? offlineReason;

  /// With no connection and a live offline lease: goes on in the offline
  /// form with these entries. `null` otherwise.
  final void Function(InvoiceDraftController entries)? onContinueOffline;

  /// The seller's template, or `null` while none is shown (no branding).
  final InvoiceTemplate? template;

  /// INV-8: a saved draft to open in Save & Post mode, with its buyer.
  final EditableDraft? draft;
  final BuyerPick? draftBuyer;

  @override
  ConsumerState<InvoiceDraftScreen> createState() => _InvoiceDraftScreenState();
}

class _InvoiceDraftScreenState extends ConsumerState<InvoiceDraftScreen> {
  final _scroll = ScrollController();
  SubmitPhase _lastPhase = SubmitPhase.editing;
  late final UnsavedChanges _unsaved;
  late final InvoiceDraftController _draft;

  late final _resolver = BuyerResolver(
    load: () => ref.read(customersRepositoryProvider).load(),
    save: (draft, key) => ref
        .read(customersRepositoryProvider)
        .save(draft, create: true, key: key),
  );

  /// INV-20: the catalog for a saved draft's food lines could not be read.
  bool _itemsFailed = false;

  @override
  void initState() {
    super.initState();
    _unsaved = ref.read(unsavedChangesProvider.notifier);
    _draft = InvoiceDraftController(
      form: true,
      send: (body) =>
          ref.read(invoiceEditorRepositoryProvider).previewTotals(body),
      workspace: ref.read(currentWorkspaceProvider),
      // RF-2: a workspace switch asks before discarding this input.
      onDirtyChanged: (dirty) =>
          dirty ? _unsaved.mark(this) : _unsaved.clear(this),
      create: (body, key) => ref
          .read(invoiceEditorRepositoryProvider)
          .createAndPost(body, key: key),
      // Read at the first tap only: opening the form writes nothing.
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
      // RON-308: a typed buyer is found or saved as a customer first.
      resolveBuyer: (buyer) => _resolver.resolve(
        buyer,
        scope: ref.read(currentWorkspaceProvider)?.companyId ?? '',
      ),
    )..addListener(_sync);
    final draft = widget.draft;
    if (draft != null) {
      _draft.loadDraft(draft, widget.draftBuyer ?? BuyerPick.empty);
    }
    // Nothing is read without the grant.
    ref.listenManual(accessProvider, (_, access) {
      if (access.value?.can(Capability.invoiceDraftWrite) ?? false) {
        _readCompany();
      }
    }, fireImmediately: true);
  }

  bool _reading = false;

  /// Reads the company's tax treatments and catalog, once.
  void _readCompany() {
    if (_reading || !mounted) return;
    _reading = true;
    ref.listenManual(
      invoiceTaxOptionsProvider,
      (_, next) => _readTaxes(next.value),
      fireImmediately: true,
    );
    ref.listenManual(catalogProvider, (_, next) {
      if (!mounted) return;
      _readCatalog(next.value);
      final failed = next.hasError && !next.isLoading;
      if (failed != _itemsFailed) setState(() => _itemsFailed = failed);
    }, fireImmediately: true);
  }

  void _readTaxes(List<TaxOption>? options) {
    if (!mounted || options == null) return;
    final (:allowed, :nonVatDefault, :vatDefault) = sellerTaxes(
      options,
      _sellerType,
    );
    _draft.setAllowedTaxes(
      allowed,
      nonVatDefault: nonVatDefault,
      vatDefault: vatDefault,
    );
  }

  /// What the catalog says about the form: the type the company starts with
  /// (a service invoice for a services-only company), and the food flag and
  /// classification of a saved draft's items.
  void _readCatalog(Catalog? catalog) {
    if (!mounted || catalog == null) return;
    _draft.startWithDocumentType(defaultDocumentType(catalog.issuingScope));
    if (_draft.recordId == null) return;
    final items = {for (final item in catalog.items) item.id: item};
    _draft
      ..refreshItems((id) => items[id])
      ..setFoodItemIds({
        for (final item in catalog.items)
          if (isFoodItem(item)) item.id,
      });
  }

  /// What happened to a save is the first thing on the page.
  void _sync() {
    final phase = _draft.submitPhase;
    if (phase == _lastPhase) return;
    _lastPhase = phase;
    const told = {SubmitPhase.refused, SubmitPhase.denied, SubmitPhase.unknown};
    if (told.contains(phase) && _scroll.hasClients) _scroll.jumpTo(0);
  }

  /// An untouched form with no connection becomes the offline form by
  /// itself; one with entries waits for the user's tap.
  @override
  void didUpdateWidget(InvoiceDraftScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.template?.sellerVatRegistrationType !=
        widget.template?.sellerVatRegistrationType) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _reading) {
          _readTaxes(ref.read(invoiceTaxOptionsProvider).value);
        }
      });
    }
    _leaveUntouched();
  }

  void _leaveUntouched() {
    if (widget.onContinueOffline == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _draft.dirty || _draft.locked) return;
      if (_draft.recordId != null || _draft.savedDraftId != null) return;
      widget.onContinueOffline?.call(_draft);
    });
  }

  @override
  void dispose() {
    if (_draft.dirty) {
      // Provider state can't change while the tree is torn down, which is
      // when a discarded editor leaves (P7-2).
      final unsaved = _unsaved;
      final form = this;
      WidgetsBinding.instance.addPostFrameCallback((_) => unsaved.clear(form));
    }
    _draft
      ..removeListener(_sync)
      ..dispose();
    _scroll.dispose();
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

  Future<void> _pickDueDate() async {
    final picked = await pickInvoiceDueDate(context, _draft.dueDate);
    if (picked != null && mounted) _draft.setDueDate(picked);
  }

  Future<void> _pickCustomer() async {
    final picked = await pickCustomer(context, ref);
    if (picked != null && mounted) _draft.setBuyer(_draft.buyer.pick(picked));
  }

  Future<void> _pickItem(int index) async {
    final key = _draft.lineKey(index);
    final service = _draft.documentType == InvoiceDocumentType.serviceInvoice;
    final choice = await pickLineItem(
      context,
      ref,
      documentType: _draft.documentType,
      exclude: {
        for (final (i, line) in _draft.lines.indexed)
          if (i != index && !line.isFreeText) line.itemId,
      },
      // INV-11 AC3: hidden without `setup.catalog.manage`.
      createLabel: canCreateItemInline(ref.read(accessProvider).value)
          ? 'Create ${service ? 'Service' : 'Product'}'
          : null,
    );
    if (choice == null || !mounted) return;
    var item = choice.item;
    if (choice.create) {
      item = await createItemInline(
        context,
        ref,
        sellerVatRegistrationType: _sellerType,
      );
      if (item == null || !mounted) return;
    }
    // The line may have moved or gone while the sheet was open.
    final at = [
      for (var i = 0; i < _draft.lines.length; i++)
        if (_draft.lineKey(i) == key) i,
    ].firstOrNull;
    if (at == null) return;
    final created = item?.text('taxConfigId') ?? '';
    _draft.linkItem(
      at,
      item,
      taxConfigId: item == null
          ? null
          : created.isNotEmpty
          ? created
          : defaultTaxFor(
              item,
              allowedTaxOptions(
                ref.read(invoiceTaxOptionsProvider).value ?? const [],
                _sellerType,
              ),
            ),
    );
  }

  /// INV-17: Change type. The types come from the company's issuing scope
  /// (read with the catalog); lines whose item the new type doesn't take
  /// become free-text lines, as on the web.
  Future<void> _changeDocumentType() async {
    final workspace = ref.read(currentWorkspaceProvider);
    final messenger = ScaffoldMessenger.maybeOf(context);
    final Catalog catalog;
    try {
      catalog = await ref.read(catalogProvider.future);
    } on Object {
      messenger?.showSnackBar(
        const SnackBar(
          content: Text(
            'The invoice types could not be loaded. Check the connection '
            'and try again.',
          ),
        ),
      );
      return;
    }
    bool current() =>
        mounted && sameWorkspace(workspace, ref.read(currentWorkspaceProvider));
    if (!mounted || !current()) return;
    final picked = await showDocumentTypeSheet(
      context,
      allowed: catalog.issuingScope.isEmpty
          ? InvoiceDocumentType.values
          : allowedDocumentTypes(catalog.issuingScope),
      current: _draft.documentType,
    );
    if (picked == null || !current()) return;
    final items = {for (final item in catalog.items) item.id: item};
    _draft.setDocumentType(
      picked,
      keepLine: (line) {
        final item = items[line.itemId];
        return item == null || itemMatchesDocumentType(item, picked);
      },
    );
  }

  /// Cancel: as Back, which asks while there are entries to lose.
  Future<void> _cancel() async {
    final navigator = Navigator.of(context);
    if (navigator.canPop()) {
      await navigator.maybePop();
      return;
    }
    if (_draft.dirty &&
        !await confirmDiscardChanges(context, formName: 'invoice')) {
      return;
    }
    if (!mounted) return;
    _unsaved.clear(this);
    context.go('/invoices');
  }

  InvoiceFormTotals get _totals {
    final phase = _draft.phase;
    final offline =
        phase == PreviewPhase.failed &&
        viewStateForError(_draft.failure) == ViewState.offline;
    return InvoiceFormTotals(
      preview: _draft.preview,
      note: previewLabel,
      waiting: _draft.recordedBenefitKept ? null : _draft.totalsWaitFor,
      busy: phase == PreviewPhase.waiting || phase == PreviewPhase.loading,
      stale: _draft.previewStale,
      errors: [
        if (phase == PreviewPhase.refused) ...[
          previewRefusedText,
          ..._draft.invoiceErrors,
        ],
        if (phase == PreviewPhase.failed)
          offline
              ? '$previewFailedText You\u2019re offline.'
              : previewFailedText,
      ],
      allocation: _draft.withholdingAllocation,
      onRetry: phase == PreviewPhase.failed ? _draft.retry : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    // A switch drops what was entered in the other company, and any preview
    // answer still on its way (P03).
    ref.listen(currentWorkspaceProvider, (previous, next) {
      if (sameWorkspace(previous, next)) return;
      _draft.switchedTo(next);
      if (_scroll.hasClients) _scroll.jumpTo(0);
    });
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
    final brand = template != null && template.companyId == workspace.companyId
        ? template
        : null;
    final taxes = ref.watch(invoiceTaxOptionsProvider);
    return ListenableBuilder(
      listenable: _draft,
      builder: (context, _) {
        void startNew() => widget.draft != null
            ? context.go('/invoices/new')
            : _startOver(taxes.value);
        if (_draft.posted case final posted?) {
          return InvoicePostedView(
            invoice: posted,
            onOpen: () => context.go('/invoices/${posted.id}'),
            onNew: startNew,
          );
        }
        if (_draft.savedDraftId case final id?) {
          return InvoiceSavedDraftView(
            id: id,
            onOpen: () => context.go('/invoices/$id'),
            onNew: startNew,
          );
        }
        final locked = _draft.locked;
        final editing = _draft.recordId != null;
        final due = _draft.previewStale ? null : _draft.preview?.amountDue;
        // Owner, 2026-12-17: nothing new once the last number is used.
        final numbersBlocked = watchNumberLimit(
          ref,
          _draft.documentType.wire,
          except: editing ? queuedPostPath(_draft.recordId!) : null,
        ).blocked;
        Widget submit(SubmitPart part) => editing
            // INV-8: a saved record gets Save & Post, never a second create.
            ? InvoiceDraftEditSection(
                part: part,
                controller: _draft,
                canPost: access.can(Capability.invoicePostWrite),
                onOpenRegister: () => context.go('/invoices'),
                onCancel: _cancel,
                amountDue: due,
                numbersBlocked: numbersBlocked,
              )
            : InvoiceSubmitSection(
                part: part,
                controller: _draft,
                onOpenRegister: () => context.go('/invoices'),
                onCancel: _cancel,
                amountDue: due,
                numbersBlocked: numbersBlocked,
                offlineReason: widget.offlineReason,
                onContinueOffline: widget.onContinueOffline == null
                    ? null
                    : () => widget.onContinueOffline?.call(_draft),
              );
        final title = brand == null || brand.documentTitle.isEmpty
            ? _draft.documentType.label
            : brand.documentTitle;
        // P7-2: Back and ← ask before entries are thrown away. An untouched
        // form leaves silently, and a saved or posted one is not dirty.
        return UnsavedChangesGuard(
          dirty: _draft.dirty,
          formName: 'invoice',
          // UIUX-P5: one primary action, pinned, with the server's amount due
          // beside it once there is a current preview.
          child: ActionFooterLayout(
            actions: [
              if (_draft.submitPhase != SubmitPhase.unknown)
                submit(SubmitPart.footer),
            ],
            builder: (context, inline) => SingleChildScrollView(
              // Not a lazy list: scrolled away, a field would lose its focus.
              controller: _scroll,
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: AppLayout.scrollPadding(
                context,
                const EdgeInsets.fromLTRB(16, 16, 16, 32),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  InvoiceFormHeading(
                    title: editing ? 'Edit $title Draft' : 'Create $title',
                    description: editing
                        ? editFormHelpText
                        : createFormHelpText,
                  ),
                  submit(SubmitPart.body),
                  // While a request is out or its outcome is unknown, the
                  // entries stay as sent (AC1, AC4).
                  IgnorePointer(
                    ignoring: locked,
                    child: Opacity(
                      opacity: locked ? 0.6 : 1,
                      child: InvoiceForm(
                        controller: _draft,
                        companyName:
                            brand?.sellerRegisteredName.isNotEmpty ?? false
                            ? brand!.sellerRegisteredName
                            : workspace.companyName,
                        taxes: InvoiceFormTaxes(
                          sellerType: _sellerType,
                          options: taxes.value ?? const [],
                          loading: taxes.isLoading && !taxes.hasValue,
                          failed: taxes.hasError && !taxes.hasValue,
                          onRetry: () =>
                              ref.invalidate(invoiceTaxOptionsProvider),
                        ),
                        totals: _totals,
                        onPickCustomer: _pickCustomer,
                        onPickItem: _pickItem,
                        onChangeDocumentType: _changeDocumentType,
                        onPickDueDate: _pickDueDate,
                        // RON-414: a new invoice without a number range asks
                        // for it here.
                        numbering: editing
                            ? null
                            : InvoiceNumberingSection(
                                documentType: _draft.documentType.wire,
                                digits: brand?.numberDigits,
                              ),
                        documentTypeLocked: _draft.recordedBenefitKept
                            ? documentTypeRecordedText
                            : _draft.documentTypeLocked
                            ? documentTypeNumberedText
                            : null,
                        recordedBenefit:
                            _draft.loadedDraft?.recordedBenefit ?? false
                            ? InvoiceRecordedBenefitCard(
                                controller: _draft,
                                taxOptions: taxes.value,
                                onNeedTaxOptions: () =>
                                    ref.invalidate(invoiceTaxOptionsProvider),
                              )
                            : null,
                        itemsFailed: _itemsFailed,
                        onRetryItems: () => ref.invalidate(catalogProvider),
                        preview: InvoiceLayoutPreviewSection(
                          controller: _draft,
                        ),
                      ),
                    ),
                  ),
                  ...inline,
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  void _startOver(List<TaxOption>? taxes) {
    _draft.startOver();
    _readTaxes(taxes);
    _readCatalog(ref.read(catalogProvider).value);
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }
}
