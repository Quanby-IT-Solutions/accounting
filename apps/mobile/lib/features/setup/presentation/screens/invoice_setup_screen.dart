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
import 'package:mobile/features/setup/data/company_logo.dart'
    show logoStorageKey;
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/setup/presentation/providers/company_logo_provider.dart';
import 'package:mobile/features/setup/presentation/providers/invoice_template_provider.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/widgets/invoice_paper.dart';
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
import 'package:mobile/shared/widgets/lists/status_pill.dart';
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

  /// RON-403: numbers typed and not saved yet, by document type. They
  /// survive another title or layout, as the web keeps them.
  final _numbers = <String, CompanySeriesDraft>{};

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
      if (previous?.companyId != next?.companyId) {
        _format = null;
        _numbers.clear();
      }
    });
    final data = ref.watch(invoiceTemplateProvider(_format));
    // RON-333: the wizard has its own step navigation; RON-403: the web's
    // setup step has no numbering overview.
    final wizard = SetupStepScope.maybeOf(context) != null;
    final header = <Widget>[
      ShellHeading(
        child: Semantics(
          header: true,
          child: Text('Invoice Setup', style: theme.textTheme.headlineSmall),
        ),
      ),
      const SizedBox(height: AppSpacing.s16),
      if (!wizard) ...[
        _Overview(
          workspace: workspace,
          numberDigits: data.value?.template.numberDigits,
        ),
        const SizedBox(height: AppSpacing.s24),
      ],
    ];
    final links = wizard
        ? const SizedBox.shrink()
        : _SetupLinks(access: access);

    Widget scroll(Widget state) => ListView(
      padding: AppLayout.scrollPadding(
        context,
        const EdgeInsets.all(AppSpacing.s16),
      ),
      children: [
        ...header,
        FormSection(title: 'Invoice design', children: [state]),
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
        numbers: _numbers,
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
    required this.numbers,
    required this.onFormat,
    required this.onSaved,
  });

  final InvoiceTemplateData data;

  /// What the screen shows above and below the template sections.
  final List<Widget> header;
  final Widget links;

  /// Numbers typed and not saved yet, by document type.
  final Map<String, CompanySeriesDraft> numbers;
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

  /// RON-403: how the wizard's button saves the typed number range.
  final _numbering = NumberingSaver();

  /// The template went with a new number length, before the range.
  bool _savedWithNumbers = false;

  final _scroll = ScrollController();

  /// The saved series of one document type, printed in the preview.
  (String, CompanyFooterSeries)? _footerSeries;

  PaperSeries? get _paperSeries {
    final found = _footerSeries;
    if (found == null || found.$1 != documentTypeForTitle(_title)) return null;
    final range = found.$2.range;
    final permit = found.$2.fields.permitNo;
    return (
      permitNo: permit,
      permitIssuedAt: permit.isEmpty ? '' : found.$2.fields.issuedAt,
      range: range == null
          ? ''
          : '${'${range.start}'.padLeft(_digits, '0')} to '
                '${'${range.end}'.padLeft(_digits, '0')}',
    );
  }

  InvoiceSeller get _seller => widget.data.seller;

  /// The length is company-wide, so it must fit every saved invoice range:
  /// the branches' ([directory]), else the one of the title on screen.
  (String?, String?) _lengthProblem(BranchSeries? directory) {
    final rows = [
      for (final row in directory?.series ?? const <SeriesOverview>[])
        if (row.documentType.endsWith('_invoice'))
          (next: row.nextNo, end: row.endNo),
    ];
    final range = _footerSeries?.$2.range;
    return numberLengthProblem([
      ...rows,
      if (range != null) (next: range.next, end: range.end),
    ], _digits);
  }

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
    if (_numbersTyped) {
      Future.microtask(() {
        if (mounted) _sync();
      });
    }
  }

  bool get _numbersTyped => widget.numbers.values.any((d) => !d.numbersBlank);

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
    final dirty = _dirty || _numbersTyped;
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

  /// The numbers of [type] as typed; null once they are saved.
  void _typedNumbers(String type, CompanySeriesDraft? draft) {
    if (!mounted) return;
    setState(() {
      draft == null
          ? widget.numbers.remove(type)
          : widget.numbers[type] = draft;
    });
    _sync();
  }

  /// The server checks a range against the saved length, so a new length is
  /// saved before it (the web's `saveChosenDigits`).
  Future<bool> _saveChosenDigits() async {
    if (_digits == _saved.numberDigits) return true;
    return _savedWithNumbers = await _save();
  }

  /// RON-403, the wizard's button (the web's `handleOnboardingContinue`):
  /// the numbers first, then the template.
  Future<bool> _saveStep() async {
    _savedWithNumbers = false;
    final typed = widget.numbers[documentTypeForTitle(_title)];
    final saveNumbers = _numbering.save;
    if (saveNumbers != null) {
      if (!await saveNumbers() || !mounted) return false;
    } else if (typed != null && !typed.numbersBlank) {
      setState(
        () => _banner =
            'Invoice numbering is still loading. Please try again in a '
            'moment.',
      );
      _showBanner();
      return false;
    }
    final status = ref
        .read(setupReadinessProvider)
        .value
        ?.steps[OnboardingStep.template];
    if (_savedWithNumbers ||
        (!_dirty && _loaded.id != null && status == StepStatus.saved)) {
      return true;
    }
    return _save();
  }

  static const _saveConsequence =
      'New invoices will print these details. Issued invoices keep their '
      'saved copies, and no invoice number is changed.';

  /// True once the server has taken the template. [confirmed] when the user
  /// already agreed to it in another dialog.
  Future<bool> _save({bool confirmed = false}) async {
    if (_busy) return false;
    final workspace = ref.read(currentWorkspaceProvider);
    final tooShort = _digits == _saved.numberDigits
        ? null
        : _lengthProblem(
            SetupStepScope.maybeOf(context) == null
                ? ref.read(invoiceBranchSeriesProvider).value
                : null,
          ).$1;
    if (tooShort != null) {
      setState(() => _banner = 'Not saved. $tooShort');
      _showBanner();
      return false;
    }
    if (_brandName.text.trim().isEmpty) {
      setState(() {
        _brandError = 'Enter the company or brand name.';
        _banner = 'Not saved. Check the highlighted field.';
      });
      _showBanner();
      return false;
    }
    final ok =
        confirmed || await _confirm('Save template?', _saveConsequence, 'Save');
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

  /// The server prints the saved template, so unsaved changes are never
  /// left out silently (RON-402).
  Future<void> _preview() async {
    final workspace = ref.read(currentWorkspaceProvider)!;
    if (_dirty) {
      final save = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Save before you preview?'),
          content: const Text(
            'The PDF prints the saved template. Your unsaved changes, such as '
            'a new logo, are not on it yet. $_saveConsequence',
          ),
          scrollable: true,
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Preview saved version'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Save and preview'),
            ),
          ],
        ),
      );
      if (save == null || !_stillHere(workspace)) return;
      if (save && !await _save(confirmed: true)) return;
      if (!mounted || !_stillHere(workspace)) return;
    }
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

  Widget _logoField(ThemeData theme, bool canEdit) {
    final words = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Logo', style: AppTypography.rowTitle(theme)),
        const SizedBox(height: AppSpacing.s4),
        Text(
          'PNG, JPG, or WebP, up to 5 MB.',
          style: AppTypography.helper(theme),
        ),
      ],
    );
    final picture = _LogoPicture(url: _logoUrl, alt: _logoAlt);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            picture,
            const SizedBox(width: AppSpacing.s16),
            Expanded(child: words),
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
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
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
          Semantics(
            liveRegion: true,
            child: Text(
              error,
              style: TextStyle(color: theme.colorScheme.error),
            ),
          ),
        ],
      ],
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
    final (lengthProblem, lengthNote) = _lengthProblem(
      // Setup has no numbering overview, so it reads no directory.
      SetupStepScope.maybeOf(context) == null
          ? ref.watch(invoiceBranchSeriesProvider).value
          : null,
    );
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
          helperMaxLines: 12,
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
      ?..save = _saveStep
      ..canSave = canEdit && !_uploading
      ..dirty = dirty || _numbersTyped || _loaded.id == null;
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
          if (_loaded.id == null) ...[
            Text(
              'This is an unsaved template preview, filled in from your '
              'company details. Check it, or skip this step and return later.',
              style: AppTypography.helper(theme),
            ),
            const SizedBox(height: AppSpacing.s16),
          ],
          // RON-404: one card with the web editor's three sections.
          FormSection(
            title: 'Invoice design',
            description: 'Changes appear in the preview as you type.',
            children: [
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: dirty || _loaded.id == null
                    ? const StatusPill('Draft', tone: StatusTone.outlined)
                    : const StatusPill('Saved', tone: StatusTone.strong),
              ),
              _DesignPart(
                title: 'Document',
                description: 'The type of invoice and how it is numbered.',
                children: [
                  DropdownButtonFormField<InvoiceFormat>(
                    key: ValueKey('layout $_formatResets'),
                    initialValue: widget.data.format,
                    isExpanded: true,
                    decoration: decoration(
                      'Invoice Format',
                      helper: switch (registration) {
                        'non_vat' =>
                          'Your company is Non-VAT, so use Non-VAT Invoice or '
                              'Mixed Sales. The VAT formats are for preview.',
                        'vat' =>
                          'Your company is VAT registered, so use VAT Invoice, '
                              'VAT-exempt, or Zero-rated. The Non-VAT formats '
                              'are for preview.',
                        _ =>
                          'VAT registration is not confirmed. All five invoice '
                              'formats stay available to preview.',
                      },
                    ),
                    items: [
                      for (final format in formatsFor(registration))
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
                    decoration: decoration(
                      'Document Title',
                      helper: switch (_seller.issuingScope) {
                        'services_only' =>
                          'Your company issues services, so Service Invoice '
                              'fits.',
                        'goods_only' =>
                          'Your company issues goods, so Sales Invoice fits.',
                        _ =>
                          'Use Sales Invoice for goods and Service Invoice for '
                              'services.',
                      },
                    ),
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
                      'Invoice Number Digits',
                      helper:
                          'New invoices print like ${formatSerial(1, _digits)}. '
                          'Type your starting, next unused and last allowed '
                          'numbers with all $_digits digits too. Issued '
                          'invoices keep their numbers.',
                    ),
                    items: [
                      for (
                        var digits = minInvoiceNumberDigits;
                        digits <= maxInvoiceNumberDigits;
                        digits++
                      )
                        DropdownMenuItem(
                          value: digits,
                          child: Text(
                            '$digits digits (${formatSerial(1, digits)})',
                          ),
                        ),
                    ],
                    onChanged: canEdit
                        ? (value) => _edit(() => _digits = value ?? _digits)
                        : null,
                  ),
                  if (lengthProblem ?? lengthNote case final note?)
                    Semantics(
                      liveRegion: true,
                      child: Text(note, style: theme.textTheme.bodyMedium),
                    ),
                ],
              ),
              _DesignPart(
                title: 'Branding',
                description: 'Your logo and the name customers know.',
                children: [
                  _logoField(theme, canEdit),
                  text(_brandName, 'Brand Name', max: 80, error: _brandError),
                ],
              ),
              _DesignPart(
                title: 'Seller details',
                description:
                    'The BIR requires these on every invoice. Match your '
                    'Certificate of Registration.',
                children: [
                  TextFormField(
                    key: ValueKey('company ${_seller.companyName}'),
                    initialValue: _seller.companyName,
                    enabled: false,
                    maxLines: null,
                    decoration:
                        decoration(
                          'Company',
                          helper: 'From your Company Profile.',
                        ).copyWith(
                          hintText: 'Company Profile not saved yet',
                          floatingLabelBehavior: FloatingLabelBehavior.always,
                        ),
                  ),
                  // The label follows the chosen format, as on the web.
                  text(_tin, switch (widget.data.format) {
                    InvoiceFormat.nonVat ||
                    InvoiceFormat.nonVatMixed => 'NON-VAT REG TIN',
                    _ => 'VAT REG TIN',
                  }, max: 60),
                  text(_registeredName, 'Registered Name', max: 120),
                  text(_address, 'Registered Address', max: 300, lines: null),
                ],
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s24),
          // RON-402: the web's preview, always open, from the entries as
          // typed. Preview PDF stays (owner's decision).
          FormSection(
            title: 'Preview',
            description:
                'A sample ${_title.toLowerCase()}, as it will print and '
                'download.',
            children: [
              TemplateLivePreview(
                draft: _current,
                format: widget.data.format,
                vatRegistration: registration,
                footer: _loaded.text('footerHtml'),
                showVatBreakdown: _loaded.record['showVatBreakdown'] != false,
                series: _paperSeries,
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  OutlinedButton.icon(
                    onPressed: previewBlocked == null && !_busy && !_uploading
                        ? _preview
                        : null,
                    icon: const Icon(Icons.picture_as_pdf_outlined),
                    label: const Text('Preview PDF'),
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  Text(
                    previewBlocked ?? 'The PDF prints the saved template.',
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
              digits: _digits,
              numbers: widget.numbers[documentTypeForTitle(_title)],
              onNumbers: _typedNumbers,
              onSeries: (series) => setState(() => _footerSeries = series),
              saveDigits: _saveChosenDigits,
              saver: wizard == null ? null : _numbering,
            ),
          ],
        ],
      ),
    );
  }
}

/// One section of the Invoice design card (RON-404): a hairline, its title
/// and one line, then its fields.
class _DesignPart extends StatelessWidget {
  const _DesignPart({
    required this.title,
    required this.description,
    required this.children,
  });

  final String title;
  final String description;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Divider(height: 1, color: theme.colorScheme.outlineVariant),
        const SizedBox(height: AppSpacing.s16),
        Semantics(
          header: true,
          child: Text(title, style: AppTypography.rowTitle(theme)),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(description, style: AppTypography.helper(theme)),
        for (final child in children) ...[
          const SizedBox(height: AppSpacing.s16),
          child,
        ],
      ],
    );
  }
}

/// The logo on screen as a small picture (RON-404). The Preview section says
/// in words when it can't be loaded.
class _LogoPicture extends ConsumerWidget {
  const _LogoPicture({required this.url, required this.alt});

  final String url;
  final String alt;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final broken = Icon(
      Icons.broken_image_outlined,
      color: colors.onSurfaceVariant,
      semanticLabel: 'The logo couldn’t be loaded',
    );
    final key = logoStorageKey(url);
    return Container(
      key: const ValueKey('template-logo'),
      width: 64,
      height: 64,
      padding: const EdgeInsets.all(AppSpacing.s8),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        borderRadius: AppRadii.smallRadius,
        border: Border.fromBorderSide(AppSurfaces.hairline(colors)),
      ),
      child: url.isEmpty
          ? ExcludeSemantics(
              child: FittedBox(
                child: Text('Logo', style: AppTypography.helper(theme)),
              ),
            )
          : key == null
          ? broken
          : ref
                .watch(companyLogoBytesProvider(key))
                .when(
                  loading: () => const CircularProgressIndicator(
                    strokeWidth: 2,
                    semanticsLabel: 'Loading the logo',
                  ),
                  error: (_, _) => broken,
                  data: (bytes) => Image.memory(
                    bytes,
                    fit: BoxFit.contain,
                    semanticLabel: alt.isEmpty ? 'Receipt logo' : alt,
                    errorBuilder: (_, _, _) => broken,
                  ),
                ),
    );
  }
}

/// Invoice footer details (SET-13, the web's `InvoiceFooterSettings`): the
/// loose-leaf permit printed on invoices of one document type. Only a
/// company series is edited here, and only its permit: its numbers never
/// change. A branch series supplies its own permit (Branch & Numbering).
/// RON-403: without a series the section is the web's three number fields;
/// in setup ([saver]) a saved range is confirmed instead of its permit.
class _FooterSettings extends ConsumerStatefulWidget {
  const _FooterSettings({
    super.key,
    required this.documentType,
    required this.canEdit,
    required this.access,
    required this.digits,
    required this.numbers,
    required this.onNumbers,
    required this.onSeries,
    required this.saveDigits,
    required this.saver,
  });

  final String documentType;
  final bool canEdit;
  final Access access;

  /// The number length on screen.
  final int digits;

  /// Numbers typed for this type and not saved yet.
  final CompanySeriesDraft? numbers;
  final void Function(String type, CompanySeriesDraft? draft) onNumbers;

  /// The saved series of this type, as read or saved.
  final ValueChanged<(String, CompanyFooterSeries)> onSeries;
  final Future<bool> Function() saveDigits;

  /// Only in setup, where the wizard's button saves the range.
  final NumberingSaver? saver;

  @override
  ConsumerState<_FooterSettings> createState() => _FooterSettingsState();
}

class _FooterSettingsState extends ConsumerState<_FooterSettings>
    with AutomaticKeepAliveClientMixin {
  // Typed numbers and a kept key outlive a scroll out of view.
  @override
  bool get wantKeepAlive => true;
  final _permitNo = TextEditingController();
  final _issuedAt = TextEditingController();
  final _validUntil = TextEditingController();
  late final UnsavedChanges _unsaved;
  FooterSeries? _series;
  bool _loadFailed = false;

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
      if (!mounted || ref.read(currentWorkspaceProvider) != workspace) return;
      setState(() => _series = series);
      if (series is CompanyFooterSeries) {
        _show(series.fields);
        widget.onSeries((widget.documentType, series));
        widget.onNumbers(widget.documentType, null);
      }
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
      widget.onSeries((widget.documentType, saved));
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
    super.build(context);
    final theme = Theme.of(context);
    final series = _series;
    final setup = widget.saver != null;
    Widget card(List<Widget> children) => Container(
      decoration: AppSurfaces.card(theme.colorScheme),
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: children,
      ),
    );
    // The web's inline `InvoiceSeriesSetup`; once the server has the series,
    // this section reads it again.
    if (series is MissingFooterSeries && !series.branch) {
      return card([
        InvoiceSeriesSetup(
          documentType: widget.documentType,
          branchSeries: null,
          branchSeriesFailed: false,
          canEdit: widget.canEdit,
          access: widget.access,
          rangeOnly: true,
          digits: widget.digits,
          draft: widget.numbers,
          onDraftChange: (draft) =>
              widget.onNumbers(widget.documentType, draft),
          saveDigits: widget.saveDigits,
          saver: widget.saver,
          onSaved: () {
            widget.onNumbers(widget.documentType, null);
            _load();
          },
        ),
      ]);
    }
    if (setup && series is CompanyFooterSeries) {
      final range = series.range;
      String serial(int value) => formatSerial(value, widget.digits);
      return Semantics(
        liveRegion: true,
        container: true,
        child: card([
          Text(
            'Invoice numbering is saved',
            style: AppTypography.rowTitle(theme),
          ),
          if (range != null) ...[
            const SizedBox(height: AppSpacing.s4),
            Text(
              'Numbers ${serial(range.start)} to ${serial(range.end)}. Next '
              'unused number: ${serial(range.next)}.',
              style: AppTypography.helper(theme),
            ),
          ],
        ]),
      );
    }
    if (setup && series == null) {
      return card([
        Semantics(
          liveRegion: true,
          child: Text(
            _loadFailed
                ? 'Invoice numbering couldn’t be loaded.'
                : 'Loading invoice numbering…',
          ),
        ),
        if (_loadFailed)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(onPressed: _load, child: const Text('Retry')),
          ),
      ]);
    }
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
              : 'Kept on file, not printed on the invoice. Leave blank when '
                    'the permit has no validity date.',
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
        if (branch && branchLink != null && !setup)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () => context.go(branchLink.path),
              child: const Text(
                'Manage this branch’s invoice series and permit',
              ),
            ),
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
