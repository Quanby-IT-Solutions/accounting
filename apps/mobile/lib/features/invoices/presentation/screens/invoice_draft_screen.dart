import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/features/invoices/data/invoice_buyer.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_group_discount.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/data/ocr_review.dart';
import 'package:mobile/features/invoices/data/ocr_upload.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/historical_record_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_draft_edit_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_charge_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_document_type_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_benefit_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_sections.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_numbering_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_group_discount_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_layout_preview_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_line_sheets.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_ocr_review_sheet.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_scan_sheet.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_steps.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_submit_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_tax_section.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/setup/presentation/providers/products_services_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';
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
///
/// Scan document (INV-12) opens the capture and upload sheet. Its OCR
/// result is kept here. A strong result in an empty editor is applied and
/// marked "from OCR"; any other opens the review (INV-13), where the user
/// confirms each entry.
class InvoiceDraftScreen extends ConsumerStatefulWidget {
  const InvoiceDraftScreen({
    super.key,
    this.template,
    this.draft,
    this.draftBuyer,
    this.steps = false,
  });

  /// RON-378: shows Buyer, Items and Review one at a time. The same
  /// sections, controller and writes as the one page.
  final bool steps;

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
  final _withholding = TextEditingController();
  bool _taxesWanted = false;

  // RON-378: the open step and each step's own scroll place.
  InvoiceStep _step = InvoiceStep.buyer;
  final _scrolls = [for (final _ in InvoiceStep.values) ScrollController()];
  SubmitPhase _lastPhase = SubmitPhase.editing;

  void _goTo(InvoiceStep step) {
    if (step == _step) return;
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() => _step = step);
  }

  final _terms = TextEditingController();
  late final UnsavedChanges _unsaved;
  late final InvoiceDraftController _draft;

  late final _resolver = BuyerResolver(
    load: () => ref.read(customersRepositoryProvider).load(),
    save: (draft, key) => ref
        .read(customersRepositoryProvider)
        .save(draft, create: true, key: key),
  );

  /// The last OCR result for this workspace (INV-12), for INV-13's review.
  OcrResult? _lastScan;

  /// Whether [_lastScan] was applied without review (INV-13 AC1).
  bool _autoApplied = false;

  /// P7-1: entries applied from [_lastScan], for the summary under Scan.
  int _appliedFields = 0;

  /// INV-17: the company's issuing scope, once the item picker read it.
  String? _issuingScope;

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
      // RON-308: a typed buyer is found or saved as a customer first.
      resolveBuyer: (buyer) => _resolver.resolve(
        buyer,
        scope: ref.read(currentWorkspaceProvider)?.companyId ?? '',
      ),
    )..addListener(_sync);
    final draft = widget.draft;
    if (draft != null) {
      _notes.text = draft.notes;
      // INV-16: the saved CWT and terms show in their fields.
      _withholding.text = draft.withholdingTax;
      _terms.text = draft.terms;
      // The saved treatments show by name once the options are loaded.
      _taxesWanted =
          draft.recordedBenefit ||
          draft.lines.any((line) => line.taxConfigId != null);
      _draft.loadDraft(draft, widget.draftBuyer ?? BuyerPick.empty);
      // INV-20: a saved line carries no food flag; the catalog says which
      // lines are food, as the web reads its item list.
      ref.listenManual(catalogProvider, (_, next) {
        if (!mounted) return;
        if (next.hasValue) {
          _draft.setFoodItemIds({
            for (final item in next.requireValue.items)
              if (isFoodItem(item)) item.id,
          });
        }
        final failed = next.hasError && !next.isLoading;
        if (failed != _itemsFailed) setState(() => _itemsFailed = failed);
      }, fireImmediately: true);
    }
  }

  /// INV-20: the catalog for a saved draft's food lines could not be read.
  bool _itemsFailed = false;

  /// Keeps the text fields in step with the controller (a pick fills the
  /// buyer name; a switch or Clear empties it).
  void _sync() {
    final name = _draft.buyer.name;
    if (_buyerName.text != name) _buyerName.text = name;
    // A switch or Clear empties it; an applied scan fills it (INV-13).
    if (_notes.text != _draft.notes) _notes.text = _draft.notes;
    if (_draft.withholdingTax.isEmpty && _withholding.text.isNotEmpty) {
      _withholding.clear();
    }
    if (_draft.terms.isEmpty && _terms.text.isNotEmpty) _terms.clear();
    // RON-378: what happened to the send is the first thing on Review.
    final phase = _draft.submitPhase;
    if (phase != _lastPhase) {
      _lastPhase = phase;
      final review = _scrolls[InvoiceStep.review.index];
      if (phase != SubmitPhase.editing && review.hasClients) review.jumpTo(0);
    }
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
    for (final scroll in _scrolls) {
      scroll.dispose();
    }
    _buyerName.dispose();
    _notes.dispose();
    _withholding.dispose();
    _terms.dispose();
    super.dispose();
  }

  /// INV-7: the charge sale's due date, from today on.
  Future<void> _pickDueDate() async {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final current = DateTime.tryParse(_draft.dueDate);
    final picked = await showDatePicker(
      context: context,
      initialDate: current != null && !current.isBefore(today)
          ? current
          : today,
      firstDate: today,
      lastDate: DateTime(today.year + 5, 12, 31),
      helpText: 'Due date',
    );
    if (picked != null && mounted) {
      _draft.setDueDate(previewRequestDate(picked));
    }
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
    final picked = await pickItem(
      context,
      ref,
      documentType: _draft.documentType,
      documentTypeChosen: _draft.documentTypeChosen,
      // Kept, not applied: the picker is still being built.
      onIssuingScope: (scope) => _issuingScope = scope,
    );
    if (picked == null || !mounted) return;
    // INV-17: a new invoice starts as the company's default type (a
    // service invoice for a services-only company), as the web's does.
    final scope = _issuingScope;
    if (scope != null) {
      _draft.startWithDocumentType(defaultDocumentType(scope));
    }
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
    if (!mounted ||
        !sameWorkspace(workspace, ref.read(currentWorkspaceProvider))) {
      return;
    }
    _issuingScope = catalog.issuingScope;
    final allowed = catalog.issuingScope.isEmpty
        ? InvoiceDocumentType.values
        : allowedDocumentTypes(catalog.issuingScope);
    final picked = await showDocumentTypeSheet(
      context,
      allowed: allowed,
      current: _draft.documentType,
    );
    if (picked == null ||
        !mounted ||
        !sameWorkspace(workspace, ref.read(currentWorkspaceProvider))) {
      return;
    }
    final items = {for (final item in catalog.items) item.id: item};
    _draft.setDocumentType(
      picked,
      keepLine: (line) {
        final item = items[line.itemId];
        return item == null || itemMatchesDocumentType(item, picked);
      },
    );
  }

  /// INV-11 AC1: a typed line; no catalog record is made.
  Future<void> _addFreeText() async {
    final line = await addFreeTextLine(context, ref);
    if (line != null && mounted) _draft.addLine(line);
  }

  /// INV-11 AC2: the saved item, by the ID the server answered, used once.
  Future<void> _createItem() async {
    // R2-F5: the treatments load before the line shows the one picked.
    if (!_taxesWanted) setState(() => _taxesWanted = true);
    final item = await createItemInline(
      context,
      ref,
      sellerVatRegistrationType: _sellerType,
    );
    if (item == null || !mounted) return;
    final tax = item.text('taxConfigId');
    _draft.addItem(item, taxConfigId: tax.isEmpty ? null : tax);
  }

  /// Opens the scan sheet. A result that comes back after a workspace
  /// switch, or after the editor closed, is dropped (RF-2).
  Future<void> _scan() async {
    final workspace = ref.read(currentWorkspaceProvider);
    final result = await showInvoiceScanSheet(context);
    if (result == null || !mounted) return;
    if (!sameWorkspace(workspace, ref.read(currentWorkspaceProvider))) return;
    final proposal = proposeInvoice(result);
    // INV-13 AC1: a strong result fills an empty editor on its own.
    final auto = proposal.strong && !_draft.hasInput && !_draft.locked;
    final autoChoice = OcrApplyChoice.auto(proposal);
    if (auto) _draft.applyOcr(autoChoice);
    setState(() {
      _lastScan = result;
      _autoApplied = auto;
      _appliedFields = auto ? autoChoice.fieldCount : 0;
    });
    if (!auto) await _review();
  }

  /// INV-13: the review of the last scan. What the user confirms is applied
  /// only if the editor is still open, in the same workspace (RF-2).
  Future<void> _review() async {
    final scan = _lastScan;
    if (scan == null) return;
    final workspace = ref.read(currentWorkspaceProvider);
    final choice = await showOcrReviewSheet(
      context,
      proposal: proposeInvoice(scan),
      currentBuyer: _draft.buyer,
      currentNotes: _draft.notes,
    );
    if (choice == null || !mounted || !identical(scan, _lastScan)) return;
    if (!sameWorkspace(workspace, ref.read(currentWorkspaceProvider))) return;
    if (_draft.applyOcr(choice)) {
      // P7-1: the summary now says what was applied.
      setState(() {
        _autoApplied = false;
        _appliedFields += choice.fieldCount;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    // A switch drops what was entered in the other company, and any preview
    // answer still on its way (P03).
    ref.listen(currentWorkspaceProvider, (previous, next) {
      _draft.switchedTo(next);
      if (!sameWorkspace(previous, next)) _goTo(InvoiceStep.buyer);
      if (_lastScan != null && !sameWorkspace(previous, next)) {
        setState(() {
          _lastScan = null;
          _autoApplied = false;
          _appliedFields = 0;
        });
      }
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
    final canPost = access.can(Capability.invoicePostWrite);
    final AsyncValue<List<TaxOption>> taxes = _taxesWanted
        ? ref.watch(invoiceTaxOptionsProvider)
        : const AsyncData(<TaxOption>[]);
    return ListenableBuilder(
      listenable: _draft,
      builder: (context, _) {
        final posted = _draft.posted;
        if (posted != null) {
          final view = InvoicePostedView(
            invoice: posted,
            onOpen: () => context.go('/invoices/${posted.id}'),
            onNew: widget.draft != null
                ? () => context.go('/invoices/new')
                : () {
                    _goTo(InvoiceStep.buyer);
                    _draft.startOver();
                  },
          );
          return widget.steps ? ContentWidth(child: view) : view;
        }
        final locked = _draft.locked;
        final unknown = _draft.submitPhase == SubmitPhase.unknown;
        final editing = _draft.recordId != null;
        final due = _draft.preview == null || _draft.previewStale
            ? null
            : [
                for (final (label, value) in _draft.preview!.totals)
                  if (label == 'Amount due') value,
              ].firstOrNull;
        Widget submit(SubmitPart part, {String? amount}) => editing
            // INV-8: a saved record (opened for edit, or a create the server
            // saved without posting) gets Save & Post, never Create.
            ? InvoiceDraftEditSection(
                part: part,
                controller: _draft,
                canPost: canPost,
                onOpenRegister: () => context.go('/invoices'),
                amountDue: amount,
              )
            : InvoiceSubmitSection(
                part: part,
                controller: _draft,
                canPost: canPost,
                onOpenRegister: () => context.go('/invoices'),
                amountDue: amount,
              );
        // UIUX-P5: 16 here plus the group label's own 8 puts 24 between
        // groups.
        const gap = SizedBox(height: AppSpacing.s16);
        // INV-16: a kept recorded benefit fixes the lines, buyer, taxes and
        // benefit until it is reviewed.
        final kept = _draft.recordedBenefitKept;
        Widget keep(Widget child) => kept
            ? IgnorePointer(child: Opacity(opacity: 0.6, child: child))
            : child;
        final recorded = _draft.loadedDraft?.recordedBenefit ?? false;
        // While a request is out or its outcome is unknown, the entries stay
        // as sent (AC1, AC4).
        Widget entries(List<Widget> children) => IgnorePointer(
          ignoring: locked,
          child: Opacity(
            opacity: locked ? 0.6 : 1,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: children,
            ),
          ),
        );
        final brand =
            template != null && template.companyId == workspace.companyId
            ? template
            : null;
        // RON-414: a new invoice without a number range asks for it here.
        final numbering = editing
            ? null
            : InvoiceNumberingSection(
                documentType: _draft.documentType.wire,
                digits: brand?.numberDigits,
              );
        final scanResult = InvoiceScanSection(
          showButton: false,
          onScan: _scan,
          lastScan: _lastScan,
          autoApplied: _autoApplied,
          appliedFields: _appliedFields,
          onReview: _review,
        );
        final buyer = keep(
          InvoiceBuyerSection(
            controller: _draft,
            nameController: _buyerName,
            onPickCustomer: _pickCustomer,
          ),
        );
        final sale = InvoiceSaleSection(
          controller: _draft,
          termsController: _terms,
          onPickDueDate: _pickDueDate,
          documentType: InvoiceDocumentTypeTile(
            type: _draft.documentType,
            onChange: _changeDocumentType,
            lockedReason: _draft.recordedBenefitKept
                ? documentTypeRecordedText
                : (_draft.documentTypeLocked ? documentTypeNumberedText : null),
          ),
        );
        // AC3: hidden without `setup.catalog.manage`.
        final createItem = canCreateItemInline(access) ? _createItem : null;
        // Tax, discounts, benefits, the reference and the notes.
        final extras = <Widget>[
          keep(
            InvoiceTaxReviewSection(
              controller: _draft,
              withholdingController: _withholding,
              taxOptions: taxes.value,
              sellerVatRegistrationType: _sellerType,
              loading: taxes.isLoading && !taxes.hasValue,
              failed: taxes.hasError && !taxes.hasValue,
              onRetry: () => ref.invalidate(invoiceTaxOptionsProvider),
            ),
          ),
          if (recorded) ...[
            gap,
            InvoiceRecordedBenefitCard(
              controller: _draft,
              taxOptions: taxes.value,
              onNeedTaxOptions: () {
                if (!_taxesWanted) {
                  setState(() => _taxesWanted = true);
                } else {
                  ref.invalidate(invoiceTaxOptionsProvider);
                }
              },
            ),
          ],
          gap,
          keep(InvoiceBenefitSection(controller: _draft)),
          // INV-20: after the benefit, as on the web.
          if (_draft.showsGroupDiscount) ...[
            gap,
            InvoiceGroupDiscountSection(
              controller: _draft,
              itemsFailed: _itemsFailed,
              onRetryItems: () => ref.invalidate(catalogProvider),
            ),
          ],
          gap,
          InvoiceReferenceSection(controller: _draft),
          gap,
          InvoiceNotesSection(controller: _draft, notesController: _notes),
        ];
        // INV-14: the editor's historical mode, for evidence of a past sale.
        // Pushed, so this form stays as it is underneath.
        final historical = !locked && _draft.recordId == null
            ? Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton.icon(
                  key: const ValueKey('invoice-record-historical'),
                  onPressed: () => context.push(historicalRecordRoute),
                  icon: const Icon(Icons.history),
                  label: const Text(recordHistoricalLinkLabel),
                ),
              )
            : null;
        // P7-2: Back and ← ask before entries (typed, picked or applied from
        // a scan) are thrown away. An untouched editor leaves silently, and
        // a saved or posted one is no longer dirty.
        return UnsavedChangesGuard(
          dirty: _draft.dirty,
          formName: 'invoice',
          child: widget.steps
              ? _stepped(
                  context,
                  due: due,
                  submit: submit,
                  entries: entries,
                  first: [
                    ?numbering,
                    InvoiceHeaderSection(workspace: workspace, template: brand),
                    scanResult,
                    const SizedBox(height: AppSpacing.s8),
                    buyer,
                    gap,
                    sale,
                  ],
                  items: [
                    scanResult,
                    keep(
                      InvoiceStepLinesSection(
                        controller: _draft,
                        onAddItem: _pickItem,
                        onAddFreeText: _addFreeText,
                        onCreateItem: createItem,
                      ),
                    ),
                    const SizedBox(height: AppSpacing.s12),
                    InvoiceExtras(controller: _draft, children: extras),
                  ],
                  historical: historical,
                )
              // UIUX-P5: one primary action, pinned, with the server's amount
              // due at its left once there is a current preview.
              : ActionFooterLayout(
                  actions: [
                    if (!unknown) submit(SubmitPart.footer, amount: due),
                  ],
                  builder: (context, inline) => ListView(
                    padding: AppLayout.scrollPadding(
                      context,
                      const EdgeInsets.fromLTRB(16, 16, 16, 32),
                    ),
                    children: [
                      entries([
                        ?numbering,
                        // The seller and branch are one compact context
                        // block; Scan is a quiet action beside the heading,
                        // so the form opens on the customer.
                        InvoiceHeaderSection(
                          workspace: workspace,
                          template: brand,
                          trailing: InvoiceScanButton(onScan: _scan),
                        ),
                        scanResult,
                        const SizedBox(height: AppSpacing.s8),
                        buyer,
                        gap,
                        sale,
                        gap,
                        keep(
                          InvoiceLinesSection(
                            controller: _draft,
                            onAddItem: _pickItem,
                            onAddFreeText: _addFreeText,
                            onCreateItem: createItem,
                          ),
                        ),
                        gap,
                        ...extras,
                        gap,
                        InvoicePreviewSection(controller: _draft),
                        gap,
                        InvoiceLayoutPreviewSection(controller: _draft),
                      ]),
                      const SizedBox(height: AppSpacing.s16),
                      submit(SubmitPart.body, amount: due),
                      if (historical != null) ...[
                        const SizedBox(height: AppSpacing.s8),
                        historical,
                      ],
                      ...inline,
                    ],
                  ),
                ),
        );
      },
    );
  }

  /// RON-378: the steps over the same sections. All three stay built, so a
  /// step keeps its typed text, open rows and scroll place; on an expanded
  /// window the buyer and the totals stand beside the open step.
  Widget _stepped(
    BuildContext context, {
    required String? due,
    required Widget Function(SubmitPart part, {String? amount}) submit,
    required Widget Function(List<Widget> children) entries,
    required List<Widget> first,
    required List<Widget> items,
    required Widget? historical,
  }) {
    final beside = AppWidthClass.of(context) == AppWidthClass.expanded;
    final locked = _draft.locked;
    final summary = InvoiceBuyerSummary(
      controller: _draft,
      onChange: locked ? null : () => _goTo(InvoiceStep.buyer),
    );
    // An empty place, not a missing one: the column finds its children by
    // their index, so what follows keeps its state and focus when the window turns.
    Widget besideOr(Widget child) => beside ? const SizedBox.shrink() : child;
    Widget page(InvoiceStep step, List<Widget> children, List<Widget> inline) =>
        // Not a lazy list: scrolled away at large text, the open rows would
        // be built anew and closed.
        SingleChildScrollView(
          key: ValueKey('invoice-step-page-${step.name}'),
          controller: _scrolls[step.index],
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.fromLTRB(16, 8, 16, 24),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [...children, if (step == _step) ...inline],
          ),
        );
    final flow = ActionFooterLayout(
      actions: [
        if (_draft.submitPhase != SubmitPhase.unknown)
          InvoiceStepActions(
            step: _step,
            amountDue: due,
            onStep: _goTo,
            submit: submit(SubmitPart.footer),
          ),
      ],
      builder: (context, inline) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // A phone on its side with the keyboard up has room for the field
          // only (REL-2); the step's own actions still go on and back.
          ViewHeightBuilder(
            builder: (context, height, child) =>
                height < SectionedFormLayout.compactHeight &&
                    MediaQuery.sizeOf(context).height > height
                ? const SizedBox.shrink()
                : child,
            child: InvoiceStepHeader(
              current: _step,
              needsAttention: (step) => stepNeedsAttention(_draft, step),
              onStep: _goTo,
              onScan: locked ? null : _scan,
              // Review has the record's own Save draft under Save & Post.
              showSaveDraft:
                  _draft.recordId != null && _step != InvoiceStep.review,
              onSaveDraft: _draft.canSaveDraft ? _draft.saveDraft : null,
            ),
          ),
          Expanded(
            child: IndexedStack(
              index: _step.index,
              sizing: StackFit.expand,
              children: [
                page(InvoiceStep.buyer, [
                  entries(first),
                  if (historical != null) ...[
                    const SizedBox(height: AppSpacing.s8),
                    historical,
                  ],
                ], inline),
                page(InvoiceStep.items, [
                  besideOr(summary),
                  entries(items),
                ], inline),
                page(InvoiceStep.review, [
                  submit(SubmitPart.body),
                  besideOr(summary),
                  InvoiceStepLinesSection(controller: _draft, readOnly: true),
                  besideOr(
                    Padding(
                      padding: const EdgeInsets.only(top: AppSpacing.s16),
                      child: InvoicePreviewSection(controller: _draft),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s16),
                  InvoiceLayoutPreviewSection(controller: _draft),
                ], inline),
              ],
            ),
          ),
        ],
      ),
    );
    return Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Always the first child, so the step keeps its state and focus when
        // the panel comes or goes.
        Expanded(child: flow),
        if (beside)
          SizedBox(
            width: AppLayout.listPaneWidth,
            child: DecoratedBox(
              decoration: BoxDecoration(
                border: BorderDirectional(
                  start: AppSurfaces.hairline(Theme.of(context).colorScheme),
                ),
              ),
              child: ListView(
                key: const ValueKey('invoice-side-panel'),
                primary: false,
                padding: const EdgeInsets.all(AppSpacing.s16),
                children: [
                  summary,
                  const SizedBox(height: AppSpacing.s16),
                  InvoicePreviewSection(controller: _draft),
                ],
              ),
            ),
          ),
      ],
    );
  }
}
