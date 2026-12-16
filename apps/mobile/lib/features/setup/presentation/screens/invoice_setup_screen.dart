import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart'
    show PdfPages;
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/setup/presentation/providers/invoice_template_provider.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/features/setup/presentation/widgets/invoice_series_setup.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_footer.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_step_scope.dart';
import 'package:mobile/features/setup/presentation/widgets/template_live_preview.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The page grant the server checks on a template save.
const _templateRoute = '/accounting/receipt-template';

/// Invoice Setup (SET-3, M17): the current company, branch and saved series
/// (read only), the invoice template editor and its server-rendered preview.
class InvoiceSetupScreen extends ConsumerStatefulWidget {
  const InvoiceSetupScreen({super.key});

  @override
  ConsumerState<InvoiceSetupScreen> createState() => _InvoiceSetupScreenState();
}

class _InvoiceSetupScreenState extends ConsumerState<InvoiceSetupScreen> {
  /// `null` until the user picks: the company's default layout.
  InvoiceFormat? _format;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    // Loading is never a denial (P11).
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!shellDestinations
        .firstWhere((d) => d.id == 'invoice-setup')
        .visible(access)) {
      return const StateView(ViewState.denied);
    }
    ref.listen(currentWorkspaceProvider, (previous, next) {
      if (previous?.companyId != next?.companyId) _format = null;
    });
    final data = ref.watch(invoiceTemplateProvider(_format));
    final header = <Widget>[
      ShellHeading(
        child: Semantics(
          header: true,
          child: Text('Invoice Setup', style: theme.textTheme.headlineSmall),
        ),
      ),
      const SizedBox(height: AppSpacing.s16),
      _Overview(
        workspace: workspace,
        numberDigits: data.value?.template.numberDigits,
      ),
      const SizedBox(height: AppSpacing.s24),
    ];
    // RON-333: the wizard has its own step navigation.
    final links = SetupStepScope.maybeOf(context) == null
        ? _SetupLinks(access: access)
        : const SizedBox.shrink();

    Widget scroll(Widget state) => ListView(
      padding: AppLayout.scrollPadding(
        context,
        const EdgeInsets.all(AppSpacing.s16),
      ),
      children: [
        ...header,
        FormSection(title: 'Invoice template', children: [state]),
        const SizedBox(height: AppSpacing.s24),
        links,
      ],
    );

    return switch (data) {
      AsyncData(:final value) => _TemplateForm(
        // A new workspace or layout is a new form: nothing typed for
        // another one survives (RF-2, P03).
        key: ValueKey((workspace, value.format)),
        data: value,
        header: header,
        links: links,
        onFormat: (format) => setState(() => _format = format),
        onSaved: () => ref.invalidate(invoiceTemplateProvider(_format)),
      ),
      AsyncError(:final error) => scroll(
        SizedBox(
          height: 320,
          child: StateView(
            viewStateForError(error),
            onRetry: () => ref.invalidate(invoiceTemplateProvider(_format)),
          ),
        ),
      ),
      _ => scroll(
        const Column(
          children: [
            CircularProgressIndicator(),
            SizedBox(height: 12),
            Text('Checking the seller and loading the template…'),
          ],
        ),
      ),
    };
  }
}

/// Company, branch and the saved number series. Read only; saving the
/// template never issues or resets a number.
class _Overview extends ConsumerWidget {
  const _Overview({required this.workspace, required this.numberDigits});

  final Workspace workspace;
  final int? numberDigits;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final series = ref.watch(invoiceBranchSeriesProvider);
    String serial(int value) => '$value'.padLeft(numberDigits ?? 6, '0');

    List<Widget> rows(BranchSeries value) {
      if (!value.ready) {
        return [const Text('Branch numbering setup is not available yet.')];
      }
      final code = value.branchCodes[workspace.branchId];
      final shown = workspace.branchId == null
          ? value.series
          : value.series.where((s) => s.branchCode == code).toList();
      if (shown.isEmpty) {
        return [const Text('No saved invoice series yet.')];
      }
      return [
        for (final (index, row) in shown.indexed) ...[
          if (index > 0)
            Divider(height: 1, color: theme.colorScheme.outlineVariant),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: AppSpacing.s8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  workspace.branchId == null
                      ? '${row.documentLabel} · ${row.branchName}'
                      : row.documentLabel,
                  style: AppTypography.rowTitle(theme),
                ),
                const SizedBox(height: AppSpacing.s4),
                // UIUX-P5: label and value rows; each still reads
                // "label: value". The figure this card is opened for
                // leads.
                FactRow(
                  'Next unused number',
                  row.nextNo > row.endNo
                      ? 'Range exhausted'
                      : serial(row.nextNo),
                  joined: true,
                  labelStyle: theme.textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                  valueStyle: theme.textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: AppSpacing.s4),
                FactRow(
                  'Range',
                  '${serial(row.startNo)}–${serial(row.endNo)}',
                  joined: true,
                ),
                if (row.prefix.isNotEmpty) ...[
                  const SizedBox(height: AppSpacing.s4),
                  FactRow('Prefix', row.prefix, joined: true),
                ],
                const SizedBox(height: AppSpacing.s4),
                FactRow(
                  'Last issued',
                  row.lastIssued == null
                      ? 'Not issued'
                      : serial(row.lastIssued!),
                  joined: true,
                ),
              ],
            ),
          ),
        ],
        Text(
          'The final invoice number is assigned when the invoice is issued.',
          style: AppTypography.helper(theme),
        ),
      ];
    }

    // UIUX-P5: where you are as label and value rows, then each saved
    // series as a row that opens on its next number.
    return FormSection(
      title: 'Current numbering',
      children: [
        FactRow('Company', workspace.companyName),
        FactRow('Branch', workspace.branchBannerLabel),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Semantics(
              header: true,
              child: Text(
                'Invoice numbering',
                style: AppTypography.groupLabel(theme),
              ),
            ),
            const SizedBox(height: AppSpacing.s4),
            ...switch (series) {
              AsyncData(:final value) => rows(value),
              AsyncError(:final error)
                  when viewStateForError(error) == ViewState.denied =>
                [const Text('Your account can’t view invoice numbering.')],
              AsyncError() => [
                const Text('Invoice numbering couldn’t be loaded.'),
                TextButton(
                  onPressed: () => ref.invalidate(invoiceBranchSeriesProvider),
                  child: const Text('Retry'),
                ),
              ],
              _ => [const Text('Loading numbering…')],
            },
          ],
        ),
      ],
    );
  }
}

/// Company, tax and branch setup, when this account may open them.
class _SetupLinks extends StatelessWidget {
  const _SetupLinks({required this.access});

  final Access access;

  @override
  Widget build(BuildContext context) {
    final links = [
      for (final destination in shellDestinations)
        if (const {
              'company-profile',
              'tax-settings',
              'branch-numbering',
            }.contains(destination.id) &&
            destination.visible(access))
          destination,
    ];
    if (links.isEmpty) return const SizedBox.shrink();
    return GroupedListCard(
      title: 'Numbering and company setup',
      dividerIndent: setupRowIndent(context),
      children: [
        for (final destination in links)
          EntityRowTile(
            title: destination.label,
            icon: destination.icon,
            showChevron: true,
            onTap: () => context.go(destination.path),
          ),
      ],
    );
  }
}

class _TemplateForm extends ConsumerStatefulWidget {
  const _TemplateForm({
    super.key,
    required this.data,
    required this.header,
    required this.links,
    required this.onFormat,
    required this.onSaved,
  });

  final InvoiceTemplateData data;

  /// What the screen shows above and below the template sections.
  final List<Widget> header;
  final Widget links;
  final ValueChanged<InvoiceFormat> onFormat;
  final VoidCallback onSaved;

  @override
  ConsumerState<_TemplateForm> createState() => _TemplateFormState();
}

class _TemplateFormState extends ConsumerState<_TemplateForm> {
  late InvoiceTemplate _loaded;
  late TemplateDraft _saved;
  late final UnsavedChanges _unsaved;
  final _brandName = TextEditingController();
  final _registeredName = TextEditingController();
  final _tin = TextEditingController();
  final _address = TextEditingController();
  late String _title;
  late int _digits;
  late String _logoUrl;
  late String _logoAlt;
  String? _brandError;
  String? _banner;
  String? _logoError;
  bool _justSaved = false;
  bool _busy = false;
  bool _uploading = false;
  bool _marked = false;

  /// The intent's key, kept until the server answers (P08, P09).
  String? _key;
  late TemplateDraft _lastEdit;

  /// Rebuilds the layout dropdown after a switch is cancelled.
  int _formatResets = 0;

  final _scroll = ScrollController();

  InvoiceSeller get _seller => widget.data.seller;

  @override
  void initState() {
    super.initState();
    _unsaved = ref.read(unsavedChangesProvider.notifier);
    _loaded = widget.data.template;
    _saved = TemplateDraft.of(_loaded, _seller);
    _apply(_saved);
    _lastEdit = _current;
    for (final controller in _controllers) {
      controller.addListener(_changed);
    }
  }

  List<TextEditingController> get _controllers => [
    _brandName,
    _registeredName,
    _tin,
    _address,
  ];

  void _apply(TemplateDraft draft) {
    _title = draft.documentTitle;
    _digits = draft.numberDigits;
    _logoUrl = draft.logoUrl;
    _logoAlt = draft.logoAlt;
    _brandName.text = draft.brandName;
    _registeredName.text = draft.sellerRegisteredName;
    _tin.text = draft.sellerTin;
    _address.text = draft.sellerAddress;
  }

  TemplateDraft get _current => TemplateDraft(
    documentTitle: _title,
    numberDigits: _digits,
    brandName: _brandName.text,
    logoUrl: _logoUrl,
    logoAlt: _logoAlt,
    sellerRegisteredName: _registeredName.text,
    sellerTin: _tin.text,
    sellerAddress: _address.text,
  );

  bool get _dirty => _current != _saved;

  void _changed() {
    // The controllers also report cursor moves; only a changed value is a new
    // intent.
    final current = _current;
    if (current != _lastEdit) {
      _lastEdit = current;
      _key = null;
      _justSaved = false;
    }
    _sync();
    if (mounted) setState(() {});
  }

  void _sync() {
    final dirty = _dirty;
    if (dirty == _marked) return;
    _marked = dirty;
    dirty ? _unsaved.mark(this) : _unsaved.clear(this);
  }

  void _edit(VoidCallback change) {
    change();
    _changed();
  }

  @override
  void dispose() {
    if (_marked) {
      final unsaved = _unsaved;
      Future.microtask(() => unsaved.clear(this));
    }
    for (final controller in _controllers) {
      controller.dispose();
    }
    _scroll.dispose();
    super.dispose();
  }

  bool _stillHere(Object? workspace) =>
      mounted && ref.read(currentWorkspaceProvider) == workspace;

  void _discard() {
    setState(() {
      _apply(_saved);
      _brandError = null;
      _logoError = null;
      _banner = null;
    });
    _changed();
  }

  Future<bool> _confirm(String title, String message, String action) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(message),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(action),
          ),
        ],
      ),
    );
    return ok == true;
  }

  /// True once the server has taken the template.
  Future<bool> _save() async {
    if (_busy) return false;
    final workspace = ref.read(currentWorkspaceProvider);
    if (_brandName.text.trim().isEmpty) {
      setState(() {
        _brandError = 'Enter the company or brand name.';
        _banner = 'Not saved. Check the highlighted field.';
      });
      _showBanner();
      return false;
    }
    final ok = await _confirm(
      'Save template?',
      'New invoices will print these details. Issued invoices keep their '
          'saved copies, and no invoice number is changed.',
      'Save',
    );
    if (!ok || !_stillHere(workspace)) return false;
    final draft = _current;
    setState(() {
      _busy = true;
      _banner = null;
      _brandError = null;
    });
    final key = _key ??= newIdempotencyKey();
    try {
      final saved = await ref
          .read(invoiceTemplateRepositoryProvider)
          .save(_loaded, draft, key: key);
      if (!_stillHere(workspace)) return false;
      setState(() {
        _loaded = saved;
        _saved = TemplateDraft.of(saved, _seller);
        _apply(_saved);
      });
      _changed();
      setState(() => _justSaved = true);
      // The template step may now be done (WSP-3).
      ref.invalidate(setupReadinessProvider);
      widget.onSaved();
      return true;
    } on DioException catch (error) {
      // An answer for another workspace is discarded; that form is gone.
      if (error.error is StaleContextResponse || !_stillHere(workspace)) {
        return false;
      }
      if (error.error is QueuedOffline) {
        _key = null;
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(const SnackBar(content: Text(queuedMessage)));
        }
        return false;
      }
      final refusal = templateRefusalOf(error);
      setState(() {
        if (!responseLost(error)) _key = null;
        if (refusal != null) {
          _banner = 'Not saved: $refusal';
        } else if (error.response?.statusCode == 403) {
          _banner =
              'Not saved. The server did not accept this change for your '
              'account in this workspace.';
        } else if (error.error is WritesPaused) {
          _banner = 'Not saved: $checkingAccessReason';
        } else {
          _banner = responseLost(error)
              ? 'The answer was lost. Your entries are kept; save again to '
                    'send the same change.'
              : 'Not saved. Your entries are kept. Try again.';
        }
      });
      _showBanner();
      return false;
    } on MalformedInvoiceTemplate {
      if (_stillHere(workspace)) {
        setState(
          () => _banner =
              'The server’s answer couldn’t be read. Reopen this screen to '
              'check what was saved.',
        );
      }
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// The error banner is at the top of the form.
  void _showBanner() {
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  Future<void> _pickLogo() async {
    final workspace = ref.read(currentWorkspaceProvider);
    setState(() => _logoError = null);
    try {
      final picked = await ref.read(logoPickerProvider).pick();
      if (picked == null || !_stillHere(workspace)) return;
      final subtype = LogoFile.subtypeOf(picked.bytes);
      if (subtype == null || picked.bytes.length > LogoFile.maxBytes) {
        setState(
          () => _logoError = 'Use a PNG, JPEG or WebP picture up to 5 MB.',
        );
        return;
      }
      setState(() => _uploading = true);
      final url = await ref
          .read(invoiceTemplateRepositoryProvider)
          .uploadLogo(
            LogoFile(name: picked.name, bytes: picked.bytes, subtype: subtype),
          );
      if (!_stillHere(workspace)) return;
      final dot = picked.name.lastIndexOf('.');
      _edit(() {
        _logoUrl = url;
        if (_logoAlt.isEmpty) {
          _logoAlt = dot > 0 ? picked.name.substring(0, dot) : picked.name;
        }
      });
    } on PlatformException {
      if (_stillHere(workspace)) {
        setState(
          () => _logoError =
              'Photo access is off for this app. Allow it in your phone’s '
              'settings.',
        );
      }
    } on Object catch (error) {
      if (error is DioException && error.error is StaleContextResponse) return;
      if (_stillHere(workspace)) {
        setState(() => _logoError = 'The logo wasn’t uploaded. Try again.');
      }
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  void _preview() {
    final workspace = ref.read(currentWorkspaceProvider)!;
    Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => _TemplatePreviewScreen(
          workspace: workspace,
          format: widget.data.format,
          documentTitle: _title,
          numberDigits: _digits,
        ),
      ),
    );
  }

  Future<void> _pickFormat(InvoiceFormat? format) async {
    if (format == null || format == widget.data.format) return;
    if (_dirty) {
      final ok = await _confirm(
        'Discard changes?',
        'Your unsaved changes to this layout will be lost.',
        'Discard',
      );
      if (!ok || !mounted) {
        // The dropdown goes back to the layout on screen.
        if (mounted) setState(() => _formatResets++);
        return;
      }
    }
    widget.onFormat(format);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final access = ref.watch(accessProvider).value!;
    final workspace = ref.watch(currentWorkspaceProvider);
    final availability = queueableAvailability(
      access,
      Capability.setupInvoiceManage,
      ref.watch(resumeRevalidationProvider),
    );
    final templateGrant = access.grant(_templateRoute);
    final canEdit =
        availability == ActionAvailability.enabled && templateGrant && !_busy;
    final dirty = _dirty;
    final registration = _loaded.vatRegistration;
    final formats = formatsFor(registration);
    final previewBlocked = access.readOnly
        ? 'The preview isn’t available in a read-only workspace.'
        : workspace?.branchId == null
        ? 'Choose a branch to preview the invoice.'
        : availability == ActionAvailability.checking ||
              availability == ActionAvailability.offline
        ? disabledReason(availability)
        : null;

    InputDecoration decoration(String label, {String? error, String? helper}) =>
        InputDecoration(
          labelText: label,
          errorText: error,
          errorMaxLines: 3,
          helperText: helper,
          helperMaxLines: 3,
          border: const OutlineInputBorder(),
        );

    Widget text(
      TextEditingController controller,
      String label, {
      required int max,
      int? lines = 1,
      String? error,
    }) => TextFormField(
      controller: controller,
      enabled: canEdit,
      maxLines: lines,
      inputFormatters: [LengthLimitingTextInputFormatter(max)],
      decoration: decoration(label, error: error),
    );

    final status = dirty
        ? 'Unsaved changes'
        : _justSaved
        ? 'Saved'
        : _loaded.id == null
        ? 'Not saved yet'
        : 'All changes saved';
    final canChange =
        availability != ActionAvailability.hidden &&
        availability != ActionAvailability.readOnly &&
        templateGrant;
    // RON-333: in the first-run wizard its "Save and Open Invoices" saves. A
    // template that was never saved counts as unsaved, as on the web.
    final wizard = SetupStepScope.maybeOf(context);
    wizard
      ?..save = _save
      ..canSave = canEdit && !_uploading
      ..dirty = dirty || _loaded.id == null;
    return ActionFooterLayout(
      actions: [
        if (canChange && wizard == null)
          SetupFooter(
            status: status,
            dirty: dirty,
            neverSaved: _loaded.id == null,
            primaryLabel: _busy ? 'Saving…' : 'Save Template',
            // A template that was never saved can be saved as shown.
            onPrimary: canEdit && !_uploading && (dirty || _loaded.id == null)
                ? _save
                : null,
            secondaryLabel: 'Discard',
            onSecondary: canEdit && dirty ? _discard : null,
          ),
      ],
      builder: (context, inline) => ListView(
        controller: _scroll,
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.all(AppSpacing.s16),
        ),
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        children: [
          ...widget.header,
          if (!canChange) ...[
            SetupStatusLine(
              status: status,
              dirty: dirty,
              neverSaved: _loaded.id == null,
            ),
            const SizedBox(height: AppSpacing.s8),
          ],
          if (availability != ActionAvailability.enabled || !templateGrant) ...[
            SetupNote(
              disabledReason(availability) ??
                  'Your account can view this template but not change it.',
            ),
            const SizedBox(height: AppSpacing.s16),
          ],
          if (_banner case final banner?) ...[
            FormErrorBanner(message: banner),
            const SizedBox(height: AppSpacing.s16),
          ],
          FormSection(
            title: 'Invoice template',
            children: [
              if (formats.length > 1)
                DropdownButtonFormField<InvoiceFormat>(
                  key: ValueKey('layout $_formatResets'),
                  initialValue: widget.data.format,
                  isExpanded: true,
                  decoration: decoration('Layout'),
                  items: [
                    for (final format in formats)
                      DropdownMenuItem(
                        value: format,
                        child: Text(format.label),
                      ),
                  ],
                  onChanged: _busy ? null : _pickFormat,
                ),
              DropdownButtonFormField<String>(
                key: ValueKey('title $_title'),
                initialValue: _title,
                isExpanded: true,
                decoration: decoration('Document title'),
                items: [
                  for (final title in documentTitles)
                    DropdownMenuItem(value: title, child: Text(title)),
                ],
                onChanged: canEdit
                    ? (value) => _edit(() => _title = value ?? _title)
                    : null,
              ),
              DropdownButtonFormField<int>(
                key: ValueKey('digits $_digits'),
                initialValue: _digits,
                isExpanded: true,
                decoration: decoration(
                  'Invoice number digits',
                  helper:
                      'For new invoice numbers. Existing numbers stay the same.',
                ),
                items: [
                  for (
                    var digits = minInvoiceNumberDigits;
                    digits <= maxInvoiceNumberDigits;
                    digits++
                  )
                    DropdownMenuItem(
                      value: digits,
                      child: Text('$digits digits'),
                    ),
                ],
                onChanged: canEdit
                    ? (value) => _edit(() => _digits = value ?? _digits)
                    : null,
              ),
              text(_brandName, 'Brand name', max: 80, error: _brandError),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Semantics(
                    header: true,
                    child: Text('Logo', style: AppTypography.groupLabel(theme)),
                  ),
                  const SizedBox(height: AppSpacing.s4),
                  // A check and the words, or the words alone.
                  Row(
                    children: [
                      if (_logoUrl.isNotEmpty) ...[
                        ExcludeSemantics(
                          child: Icon(
                            Icons.check_circle_outline,
                            size: 18,
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                        const SizedBox(width: AppSpacing.s8),
                      ],
                      Expanded(
                        child: Text(
                          _logoUrl.isEmpty ? 'No logo' : 'A logo is set',
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  Wrap(
                    spacing: AppSpacing.s8,
                    runSpacing: AppSpacing.s8,
                    children: [
                      OutlinedButton.icon(
                        onPressed: canEdit && !_uploading ? _pickLogo : null,
                        icon: const Icon(Icons.image_outlined),
                        label: Text(_uploading ? 'Uploading…' : 'Choose logo'),
                      ),
                      if (_logoUrl.isNotEmpty)
                        TextButton.icon(
                          style: TextButton.styleFrom(
                            minimumSize: const Size(48, 48),
                          ),
                          onPressed: canEdit && !_uploading
                              ? () => _edit(() {
                                  _logoUrl = '';
                                  _logoAlt = '';
                                })
                              : null,
                          icon: const Icon(Icons.delete_outline, size: 18),
                          label: const Text('Remove logo'),
                        ),
                    ],
                  ),
                  if (_logoError case final error?) ...[
                    const SizedBox(height: AppSpacing.s4),
                    Text(
                      error,
                      style: TextStyle(color: theme.colorScheme.error),
                    ),
                  ],
                ],
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s24),
          FormSection(
            title: 'Printed seller details',
            children: [
              text(_registeredName, 'Registered name', max: 120),
              text(_tin, switch (registration) {
                'non_vat' => 'NON-VAT REG TIN',
                'vat' => 'VAT REG TIN',
                _ => 'REG TIN',
              }, max: 60),
              text(_address, 'Registered address', max: 300, lines: null),
              // RON-334: the web's live preview, from the entries as typed.
              TemplateLivePreview(
                draft: _current,
                format: widget.data.format,
                vatRegistration: registration,
                footer: _loaded.text('footerHtml'),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  OutlinedButton.icon(
                    onPressed: previewBlocked == null ? _preview : null,
                    icon: const Icon(Icons.picture_as_pdf_outlined),
                    label: const Text('Preview PDF'),
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  Text(
                    previewBlocked ??
                        'The preview is an example invoice with the saved '
                            'seller details and logo. Save first to see changes '
                            'to them.',
                    style: AppTypography.helper(theme),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s24),
          widget.links,
          ...inline,
          // SET-13: the web prints the loose-leaf permit of the series the
          // title on screen issues under, on the Invoice Template page. Last, so
          // the numbering links keep their place.
          if (templateGrant) ...[
            const SizedBox(height: AppSpacing.s24),
            _FooterSettings(
              key: ValueKey((
                'footer',
                _loaded.companyId,
                documentTypeForTitle(_title),
              )),
              documentType: documentTypeForTitle(_title),
              canEdit: availability == ActionAvailability.enabled,
              access: access,
            ),
          ],
        ],
      ),
    );
  }
}

/// Invoice footer details (SET-13, the web's `InvoiceFooterSettings`): the
/// loose-leaf permit printed on invoices of one document type. Only a
/// company series is edited here, and only its permit: its numbers never
/// change. A branch series supplies its own permit (Branch & Numbering).
class _FooterSettings extends ConsumerStatefulWidget {
  const _FooterSettings({
    super.key,
    required this.documentType,
    required this.canEdit,
    required this.access,
  });

  final String documentType;
  final bool canEdit;
  final Access access;

  @override
  ConsumerState<_FooterSettings> createState() => _FooterSettingsState();
}

class _FooterSettingsState extends ConsumerState<_FooterSettings> {
  final _permitNo = TextEditingController();
  final _issuedAt = TextEditingController();
  final _validUntil = TextEditingController();
  late final UnsavedChanges _unsaved;
  FooterSeries? _series;
  bool _loadFailed = false;

  /// SET-18: the branch series shown beside the inline set-up, read in the
  /// same load as the footer's series (null with [_branchSeriesFailed]).
  BranchSeriesList? _branchSeries;
  bool _branchSeriesFailed = false;
  bool _busy = false;
  bool _saved = false;
  bool _marked = false;
  (String?, String)? _error;

  /// The intent's key and the fields it stands for, kept until the server
  /// answers (P08, P09).
  String? _key;
  FooterFields? _keyFields;

  FooterFields get _current => FooterFields(
    permitNo: _permitNo.text,
    issuedAt: _issuedAt.text.trim(),
    validUntil: _validUntil.text.trim(),
  );

  FooterFields? get _loaded => switch (_series) {
    CompanyFooterSeries(:final fields) => fields,
    _ => null,
  };

  bool get _dirty => _loaded != null && _current != _loaded;

  @override
  void initState() {
    super.initState();
    _unsaved = ref.read(unsavedChangesProvider.notifier);
    for (final controller in [_permitNo, _issuedAt, _validUntil]) {
      controller.addListener(_changed);
    }
    _load();
  }

  @override
  void dispose() {
    if (_marked) {
      final unsaved = _unsaved;
      Future.microtask(() => unsaved.clear(this));
    }
    _permitNo.dispose();
    _issuedAt.dispose();
    _validUntil.dispose();
    super.dispose();
  }

  void _changed() {
    final dirty = _dirty;
    if (dirty != _marked) {
      _marked = dirty;
      dirty ? _unsaved.mark(this) : _unsaved.clear(this);
    }
    if (mounted) {
      setState(() {
        if (dirty) _saved = false;
      });
    }
  }

  void _show(FooterFields fields) {
    _permitNo.text = fields.permitNo;
    _issuedAt.text = fields.issuedAt;
    _validUntil.text = fields.validUntil;
  }

  Future<void> _load() async {
    final workspace = ref.read(currentWorkspaceProvider);
    setState(() {
      _series = null;
      _loadFailed = false;
      _error = null;
    });
    try {
      final series = await ref
          .read(invoiceTemplateRepositoryProvider)
          .footerSeries(widget.documentType);
      BranchSeriesList? branchSeries;
      var branchSeriesFailed = false;
      if (series is MissingFooterSeries && !series.branch) {
        // SET-18: the inline set-up lists the saved branch series, as the
        // web's `BranchSeriesSetup` does.
        try {
          branchSeries = await ref
              .read(branchRegistryRepositoryProvider)
              .seriesList();
        } on Object catch (error) {
          if (error is DioException && error.error is StaleContextResponse) {
            return;
          }
          branchSeriesFailed = true;
        }
      }
      if (!mounted || ref.read(currentWorkspaceProvider) != workspace) return;
      setState(() {
        _series = series;
        _branchSeries = branchSeries;
        _branchSeriesFailed = branchSeriesFailed;
      });
      if (series is CompanyFooterSeries) _show(series.fields);
    } on Object catch (error) {
      if (error is DioException && error.error is StaleContextResponse) return;
      if (!mounted || ref.read(currentWorkspaceProvider) != workspace) return;
      setState(() => _loadFailed = true);
    }
  }

  Future<void> _save() async {
    final series = _series;
    if (_busy || series is! CompanyFooterSeries || !widget.canEdit) return;
    final fields = _current;
    final invalid = footerReferenceError(fields);
    if (invalid != null) {
      setState(() => _error = invalid);
      return;
    }
    final workspace = ref.read(currentWorkspaceProvider);
    if (_keyFields != fields) {
      _keyFields = fields;
      _key = newIdempotencyKey();
    }
    setState(() {
      _busy = true;
      _error = null;
      _saved = false;
    });
    try {
      final saved = await ref
          .read(invoiceTemplateRepositoryProvider)
          .saveFooter(series.id, fields, key: _key!);
      if (!mounted || ref.read(currentWorkspaceProvider) != workspace) return;
      _keyFields = null;
      setState(() {
        _series = saved;
        _saved = true;
      });
      _show(saved.fields);
      _changed();
    } on DioException catch (error) {
      if (error.error is StaleContextResponse ||
          !mounted ||
          ref.read(currentWorkspaceProvider) != workspace) {
        return;
      }
      final refusal = footerRefusalOf(error);
      setState(() {
        if (!responseLost(error)) _keyFields = null;
        _error = (
          null,
          refusal != null
              ? 'Not saved: $refusal'
              : error.response?.statusCode == 403
              ? 'Not saved. The server did not accept this change for your '
                    'account in this workspace.'
              : error.error is WritesPaused
              ? 'Not saved: $checkingAccessReason'
              : responseLost(error)
              ? 'The answer was lost. Your entries are kept; save again to '
                    'send the same change.'
              : 'Not saved. Your entries are kept. Try again.',
        );
      });
    } on MalformedInvoiceTemplate {
      if (!mounted) return;
      setState(() {
        _keyFields = null;
        _error = (
          null,
          'The saved invoice footer details could not be verified. Please '
              'retry.',
        );
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final series = _series;
    final branchLink = shellDestinations
        .where((d) => d.id == 'branch-numbering' && d.visible(widget.access))
        .firstOrNull;
    final branch =
        series is BranchFooterSeries ||
        (series is MissingFooterSeries && series.branch);
    final error = _error;
    final editable = widget.canEdit && !_busy;
    Widget date(TextEditingController controller, String key, String label) =>
        CalendarDateField(
          label: label,
          controller: controller,
          enabled: editable,
          clearable: true,
          helperText: key == 'looseLeafPermitIssuedAt'
              ? 'Use the issue date printed on the loose-leaf permit.'
              : 'Printed with the date issued. Leave blank when the permit '
                    'has no validity date.',
          helperMaxLines: 3,
          errorText: error?.$1 == key ? error!.$2 : null,
          errorMaxLines: 3,
          onChanged: (_) => setState(() => _error = null),
        );
    return FormSection(
      title: 'Invoice footer details',
      children: [
        Text(
          branch
              ? 'The branch’s saved invoice series supplies its permit and '
                    'numbering range.'
              : 'Enter the loose-leaf permit for this invoice series, if '
                    'applicable. The approved series comes from the saved '
                    'numbering range.',
          style: AppTypography.helper(theme),
        ),
        if (series == null && !_loadFailed)
          Semantics(
            liveRegion: true,
            child: const Text('Loading footer details…'),
          ),
        if (_loadFailed) ...[
          const Text('Invoice footer details couldn’t be loaded.'),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: _load,
              child: const Text('Retry footer details'),
            ),
          ),
        ],
        if (branch && branchLink != null)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () => context.go(branchLink.path),
              child: const Text(
                'Manage this branch’s invoice series and permit',
              ),
            ),
          ),
        // SET-18: the web's inline `InvoiceSeriesSetup`; once the server has
        // the series, the footer reads it again.
        if (series is MissingFooterSeries && !series.branch)
          InvoiceSeriesSetup(
            documentType: widget.documentType,
            branchSeries: _branchSeries,
            branchSeriesFailed: _branchSeriesFailed,
            canEdit: widget.canEdit,
            access: widget.access,
            onSaved: _load,
          ),
        if (series is CompanyFooterSeries) ...[
          TextFormField(
            key: const ValueKey('footer-permit-no'),
            controller: _permitNo,
            enabled: editable,
            inputFormatters: [LengthLimitingTextInputFormatter(120)],
            onChanged: (_) => setState(() => _error = null),
            decoration: InputDecoration(
              labelText: 'Permit to Use Loose Leaf no. (optional)',
              helperText:
                  'Record an existing loose-leaf permit reference only when '
                  'it applies to this client’s invoices.',
              helperMaxLines: 3,
              errorText: error?.$1 == 'looseLeafPermitNo' ? error!.$2 : null,
              errorMaxLines: 3,
              border: const OutlineInputBorder(),
            ),
          ),
          date(
            _issuedAt,
            'looseLeafPermitIssuedAt',
            'Loose-leaf permit date issued (optional)',
          ),
          date(
            _validUntil,
            'looseLeafPermitValidUntil',
            'Loose-leaf permit valid until (optional)',
          ),
          if (widget.canEdit)
            OutlinedButton(
              onPressed: editable && _dirty ? _save : null,
              child: Text(
                _busy ? 'Saving footer details…' : 'Save footer details',
              ),
            )
          else
            Text(
              'Ask your company administrator to update these references.',
              style: AppTypography.helper(theme),
            ),
          if (_saved && !_dirty)
            Semantics(
              liveRegion: true,
              child: const Text('Invoice footer details saved.'),
            ),
        ],
        if (error != null && error.$1 == null)
          Semantics(
            liveRegion: true,
            child: Text(
              error.$2,
              style: TextStyle(color: theme.colorScheme.error),
            ),
          ),
      ],
    );
  }
}

/// The server-rendered example invoice, full-screen.
class _TemplatePreviewScreen extends ConsumerStatefulWidget {
  const _TemplatePreviewScreen({
    required this.workspace,
    required this.format,
    required this.documentTitle,
    required this.numberDigits,
  });

  final Workspace workspace;
  final InvoiceFormat format;
  final String documentTitle;
  final int numberDigits;

  @override
  ConsumerState<_TemplatePreviewScreen> createState() =>
      _TemplatePreviewScreenState();
}

class _TemplatePreviewScreenState
    extends ConsumerState<_TemplatePreviewScreen> {
  late Future<List<int>> _pdf = _load();

  Future<List<int>> _load() => ref
      .read(invoiceTemplateRepositoryProvider)
      .preview(
        companyId: widget.workspace.companyId,
        branchId: widget.workspace.branchId!,
        format: widget.format,
        documentTitle: widget.documentTitle,
        numberDigits: widget.numberDigits,
        today: BusinessDate.todayInManila().toIso(),
      );

  @override
  Widget build(BuildContext context) {
    // A switch closes the preview: it belongs to the other company (P03).
    ref.listen(currentWorkspaceProvider, (_, next) {
      if (next != widget.workspace && mounted) Navigator.of(context).maybePop();
    });
    return Scaffold(
      appBar: const AppCompactHeader.sub(title: 'Template preview'),
      body: SafeArea(
        child: FutureBuilder<List<int>>(
          future: _pdf,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done) {
              return const StateView(ViewState.loading);
            }
            final error = snapshot.error;
            if (error != null) {
              return StateView(
                viewStateForError(error),
                message:
                    error is DioException && error.response?.statusCode == 400
                    ? 'The server refused this preview. Check that your '
                          'company issues this document title.'
                    : null,
                onRetry: () => setState(() => _pdf = _load()),
              );
            }
            return PdfPages(bytes: Uint8List.fromList(snapshot.data!));
          },
        ),
      ),
    );
  }
}
