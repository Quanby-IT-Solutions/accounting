import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/setup/presentation/providers/branch_registry_provider.dart';
import 'package:mobile/features/setup/presentation/providers/invoice_template_provider.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';

const _refused =
    'Not saved. The server did not accept this change for your account in '
    'this workspace.';

/// Lets a page's own button save the typed range (RON-403, the web's
/// `saveRef`). [save] is null while no number form is on the page; it
/// answers false when the user must fix something, true when the range is
/// saved or left empty for later.
class NumberingSaver {
  Future<bool> Function()? save;
}

/// SET-18: Invoice Setup's inline series creation, shown where the web's
/// `InvoiceFooterSettings` shows `InvoiceSeriesSetup`: the title on screen
/// has no series and the branch has none of its own. It offers the web's
/// branch series form (`BranchSeriesSetup`, the SET-5 write) and, for an
/// account that may change the template, the company series form.
/// [onSaved] runs once the server has a company series for the type.
class InvoiceSeriesSetup extends StatelessWidget {
  const InvoiceSeriesSetup({
    super.key,
    required this.documentType,
    required this.branchSeries,
    required this.branchSeriesFailed,
    required this.canEdit,
    required this.access,
    required this.onSaved,
    this.rangeOnly = false,
    this.digits,
    this.draft,
    this.onDraftChange,
    this.saveDigits,
    this.saver,
  });

  final String documentType;

  /// Numbers typed earlier and not saved yet, and where each change goes.
  final CompanySeriesDraft? draft;
  final ValueChanged<CompanySeriesDraft>? onDraftChange;

  /// Saves a newly chosen length first, so the server checks the range
  /// against it.
  final Future<bool> Function()? saveDigits;

  /// Given when the page's own button saves the range; the form then has no
  /// button of its own.
  final NumberingSaver? saver;

  /// The web's `rangeOnly` (RON-414): the three numbers alone. Prefix, BIR
  /// references and branch series are entered elsewhere.
  final bool rangeOnly;

  /// The invoice number length every number is typed at, when known.
  final int? digits;

  /// The saved branch series, read with the footer's series; null when that
  /// read failed ([branchSeriesFailed]).
  final BranchSeriesList? branchSeries;
  final bool branchSeriesFailed;
  final bool canEdit;
  final Access access;
  final VoidCallback onSaved;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final kind = switch (documentType) {
      'service_invoice' => 'service',
      'commercial_invoice' => 'commercial',
      _ => 'sales',
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            'Set up $kind invoice numbering',
            style: AppTypography.groupLabel(theme),
          ),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(
          rangeOnly
              ? 'You need a saved number range before you can issue this type '
                    'of invoice.'
              : 'No active numbering series is configured for this invoice '
                    'type.',
          style: AppTypography.helper(theme),
        ),
        const SizedBox(height: AppSpacing.s16),
        if (!rangeOnly) ...[
          _BranchSeriesSetup(
            documentType: documentType,
            initial: branchSeries,
            initialFailed: branchSeriesFailed,
            canEdit: canEdit,
            access: access,
          ),
          const SizedBox(height: AppSpacing.s24),
        ],
        if (canEdit)
          _CompanySeriesForm(
            documentType: documentType,
            onSaved: onSaved,
            rangeOnly: rangeOnly,
            digits: digits,
            draft: draft,
            onDraftChange: onDraftChange,
            saveDigits: saveDigits,
            saver: saver,
          )
        else
          Text(
            'Ask your company administrator to configure invoice numbering '
            'before saving an invoice.',
            style: AppTypography.helper(theme),
          ),
      ],
    );
  }
}

/// The web's `BranchSeriesSetup`: the saved branch series of this type, and
/// a branch range saved with `einvoiceFunctional.saveBranchSeries`.
class _BranchSeriesSetup extends ConsumerStatefulWidget {
  const _BranchSeriesSetup({
    required this.documentType,
    required this.initial,
    required this.initialFailed,
    required this.canEdit,
    required this.access,
  });

  final String documentType;
  final BranchSeriesList? initial;
  final bool initialFailed;
  final bool canEdit;
  final Access access;

  @override
  ConsumerState<_BranchSeriesSetup> createState() => _BranchSeriesSetupState();
}

class _BranchSeriesSetupState extends ConsumerState<_BranchSeriesSetup> {
  final _code = TextEditingController(text: '00000');
  final _start = TextEditingController(text: '1');
  final _end = TextEditingController(text: '100');
  late BranchSeriesList? _list = widget.initial;
  late bool _loadFailed = widget.initialFailed;
  bool _busy = false;
  bool _saved = false;
  String? _error;

  /// The intent's key, kept until the server answers (P08, P09).
  String? _key;

  @override
  void initState() {
    super.initState();
    for (final controller in [_code, _start, _end]) {
      controller.addListener(_changed);
    }
    // The list comes with the footer's read; it is read again after a save.
  }

  @override
  void dispose() {
    _code.dispose();
    _start.dispose();
    _end.dispose();
    super.dispose();
  }

  String _last = '';

  void _changed() {
    final now = '${_code.text}|${_start.text}|${_end.text}';
    if (now == _last) return;
    _last = now;
    _key = null;
  }

  Future<void> _load() async {
    final workspace = ref.read(currentWorkspaceProvider);
    setState(() => _loadFailed = false);
    try {
      final list = await ref
          .read(branchRegistryRepositoryProvider)
          .seriesList();
      if (!mounted || ref.read(currentWorkspaceProvider) != workspace) return;
      setState(() => _list = list);
    } on Object catch (error) {
      if (error is DioException && error.error is StaleContextResponse) return;
      if (!mounted || ref.read(currentWorkspaceProvider) != workspace) return;
      setState(() => _loadFailed = true);
    }
  }

  Future<void> _save() async {
    if (_busy || !widget.canEdit) return;
    setState(() {
      _error = null;
      _saved = false;
    });
    final invalid = inlineBranchSeriesError(
      branchCode: _code.text,
      startNo: _start.text,
      endNo: _end.text,
    );
    if (invalid != null) {
      setState(() => _error = invalid);
      return;
    }
    final workspace = ref.read(currentWorkspaceProvider);
    _last = '${_code.text}|${_start.text}|${_end.text}';
    final key = _key ??= newIdempotencyKey();
    setState(() => _busy = true);
    try {
      await ref
          .read(branchRegistryRepositoryProvider)
          .saveSeries(
            inlineBranchSeriesBody(
              branchCode: _code.text,
              documentType: widget.documentType,
              startNo: _start.text,
              endNo: _end.text,
            ),
            key: key,
          );
      if (!mounted || ref.read(currentWorkspaceProvider) != workspace) return;
      _key = null;
      setState(() => _saved = true);
      ref
        ..invalidate(branchRegistryProvider)
        ..invalidate(invoiceBranchSeriesProvider)
        // A series can complete a setup step (WSP-3).
        ..invalidate(setupReadinessProvider);
      // The web re-reads the list after a save.
      await _load();
    } on DioException catch (error) {
      if (error.error is StaleContextResponse ||
          !mounted ||
          ref.read(currentWorkspaceProvider) != workspace) {
        return;
      }
      final refusal = branchRefusalOf(error);
      const review =
          'Your entries are kept. Review the current series and next unused '
          'number before retrying.';
      setState(() {
        if (!responseLost(error)) _key = null;
        _error = refusal != null
            ? '$refusal $review'
            : error.response?.statusCode == 403
            ? _refused
            : error.error is WritesPaused
            ? 'Not saved: $checkingAccessReason'
            : responseLost(error)
            ? 'The answer was lost. $review'
            : 'Unable to save the branch series. $review';
      });
      // Shows the server's current numbers beside the kept entries.
      if (refusal != null || responseLost(error)) await _load();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final list = _list;
    final rows = [
      for (final row in list?.series ?? const <RegistrySeries>[])
        if (row.documentType == widget.documentType) row,
    ];
    final branchLink = shellDestinations
        .where((d) => d.id == 'branch-numbering' && d.visible(widget.access))
        .firstOrNull;
    final editable = widget.canEdit && !_busy;
    Widget number(TextEditingController controller, String key, String label) =>
        TextFormField(
          key: ValueKey(key),
          controller: controller,
          enabled: editable,
          keyboardType: TextInputType.number,
          inputFormatters: key == 'branch-series-code'
              ? [LengthLimitingTextInputFormatter(5)]
              : null,
          onChanged: (_) => setState(() => _error = null),
          decoration: InputDecoration(
            labelText: label,
            border: const OutlineInputBorder(),
          ),
        );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            'Branch invoice series',
            style: AppTypography.groupLabel(theme),
          ),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(
          'Head office 000 keeps the company series. Use a range that does '
          'not overlap another series with the same prefix. Manage distinct '
          'branch prefixes and last-issued numbers in Branch & Numbering.',
          style: AppTypography.helper(theme),
        ),
        if (branchLink != null)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () => context.go(branchLink.path),
              child: const Text('Open Branch & Numbering'),
            ),
          ),
        const SizedBox(height: AppSpacing.s8),
        if (_loadFailed)
          const Text('Unable to load branch series.')
        else if (list == null)
          Semantics(
            liveRegion: true,
            child: const Text('Loading branch series…'),
          )
        else if (!list.ready)
          const Text(
            'Branch series need a database update. The head-office series '
            'keeps working.',
          )
        else if (rows.isEmpty)
          const Text('No branch series is saved yet.')
        else
          for (final row in rows)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.s4),
              child: Text(
                'Branch ${row.branchCode}'
                '${row.branchName == null || row.branchName!.isEmpty ? '' : ' · ${row.branchName}'}'
                ': last issued ${row.lastIssued ?? 'none'}, next '
                '${row.nextNo} through ${row.endNo}',
              ),
            ),
        if (_error != null) ...[
          const SizedBox(height: AppSpacing.s8),
          Semantics(
            liveRegion: true,
            child: Text(
              _error!,
              style: TextStyle(color: theme.colorScheme.error),
            ),
          ),
        ],
        if (_saved) ...[
          const SizedBox(height: AppSpacing.s8),
          Semantics(
            liveRegion: true,
            child: const Text(
              'Branch series saved. The company series was not changed.',
            ),
          ),
        ],
        if (widget.canEdit) ...[
          const SizedBox(height: AppSpacing.s12),
          number(_code, 'branch-series-code', 'Branch code'),
          const SizedBox(height: AppSpacing.s12),
          number(_start, 'branch-series-start', 'Starting number'),
          const SizedBox(height: AppSpacing.s12),
          number(_end, 'branch-series-end', 'Last number'),
          const SizedBox(height: AppSpacing.s12),
          OutlinedButton(
            onPressed: editable ? _save : null,
            child: Text(_busy ? 'Saving branch series…' : 'Save branch series'),
          ),
        ],
      ],
    );
  }
}

/// The web's `InvoiceSeriesSetupForm`: the company's own range for this
/// invoice type, created with `POST /workspace-data/document-series`.
class _CompanySeriesForm extends ConsumerStatefulWidget {
  const _CompanySeriesForm({
    required this.documentType,
    required this.onSaved,
    required this.rangeOnly,
    required this.digits,
    required this.draft,
    required this.onDraftChange,
    required this.saveDigits,
    required this.saver,
  });

  final bool rangeOnly;
  final int? digits;
  final CompanySeriesDraft? draft;
  final ValueChanged<CompanySeriesDraft>? onDraftChange;
  final Future<bool> Function()? saveDigits;
  final NumberingSaver? saver;

  final String documentType;
  final VoidCallback onSaved;

  @override
  ConsumerState<_CompanySeriesForm> createState() => _CompanySeriesFormState();
}

class _CompanySeriesFormState extends ConsumerState<_CompanySeriesForm> {
  final _text = <String, TextEditingController>{
    for (final key in const [
      'startNo',
      'nextNo',
      'endNo',
      'prefix',
      'looseLeafPermitNo',
      'looseLeafPermitIssuedAt',
      'looseLeafPermitValidUntil',
      'ptuNo',
      'dateIssued',
    ])
      key: TextEditingController(),
  };
  bool _busy = false;
  bool _referencesOpen = false;
  (String?, String)? _error;

  /// The intent's key and the entries it stands for, kept until the server
  /// answers (P08, P09).
  String? _key;
  CompanySeriesDraft? _keyDraft;

  /// Where the reason is shown, to bring it into view.
  final _places = <String?, GlobalKey>{
    for (final key in [null, 'startNo', 'nextNo', 'endNo']) key: GlobalKey(),
  };

  @override
  void initState() {
    super.initState();
    final draft = widget.draft;
    if (draft != null) {
      _text['startNo']!.text = _lastStart = draft.startNo;
      _text['nextNo']!.text = draft.nextNo;
      _text['endNo']!.text = draft.endNo;
    }
    widget.saver?.save = _saveTyped;
  }

  @override
  void didUpdateWidget(_CompanySeriesForm old) {
    super.didUpdateWidget(old);
    final (previous, digits) = (old.digits, widget.digits);
    if (previous == null || digits == null || previous == digits) return;
    for (final key in const ['startNo', 'nextNo', 'endNo']) {
      final field = _text[key]!;
      field.text = resizeSerial(field.text, previous, digits);
    }
    _lastStart = _text['startNo']!.text;
    // The page is being built; it hears about the new entries after that.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.onDraftChange?.call(_draft);
    });
  }

  /// The page's own button: a blank range is set up later, as on the web.
  Future<bool> _saveTyped() async {
    if (_text.values.every((c) => c.text.trim().isEmpty)) return true;
    final saved = await _save();
    if (!saved && mounted) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final place = _places[_error?.$1]?.currentContext;
        if (place != null && place.mounted) {
          Scrollable.ensureVisible(place, alignment: 0.5);
        }
      });
    }
    return saved;
  }

  @override
  void dispose() {
    if (widget.saver?.save == _saveTyped) widget.saver?.save = null;
    for (final controller in _text.values) {
      controller.dispose();
    }
    super.dispose();
  }

  CompanySeriesDraft get _draft => CompanySeriesDraft(
    startNo: _text['startNo']!.text,
    nextNo: _text['nextNo']!.text,
    endNo: _text['endNo']!.text,
    prefix: _text['prefix']!.text,
    permitNo: _text['looseLeafPermitNo']!.text,
    permitIssuedAt: _text['looseLeafPermitIssuedAt']!.text.trim(),
    permitValidUntil: _text['looseLeafPermitValidUntil']!.text.trim(),
    ptuNo: _text['ptuNo']!.text,
    dateIssued: _text['dateIssued']!.text.trim(),
  );

  String get _title => documentTitleForType(widget.documentType);

  /// The web's `serialError` on each number, when the length is known.
  (String, String)? _lengthError() {
    final digits = widget.digits;
    if (digits == null) return null;
    for (final (key, label) in const [
      ('startNo', 'Starting number'),
      ('nextNo', 'Next unused number'),
      ('endNo', 'Last allowed number'),
    ]) {
      final message = serialError(label, _text[key]!.text, digits);
      if (message != null) return (key, message);
    }
    return null;
  }

  /// What the starting number was before this change.
  String _lastStart = '';

  /// A new range starts unused, so the next number follows the first while
  /// the two are equal.
  void _startChanged() {
    final start = _text['startNo']!.text;
    final next = _text['nextNo']!;
    if (widget.digits != null && next.text == _lastStart) next.text = start;
    _lastStart = start;
  }

  /// True once the server has a company series for the type.
  Future<bool> _save() async {
    if (_busy) return false;
    final draft = _draft;
    final invalid = _lengthError() ?? companySeriesError(draft);
    if (invalid != null) {
      setState(() {
        _error = invalid;
        if (companySeriesReferenceFields.contains(invalid.$1)) {
          _referencesOpen = true;
        }
      });
      return false;
    }
    final workspace = ref.read(currentWorkspaceProvider);
    bool stale() => !mounted || ref.read(currentWorkspaceProvider) != workspace;
    if (_keyDraft != draft) {
      _keyDraft = draft;
      _key = newIdempotencyKey();
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final repository = ref.read(invoiceTemplateRepositoryProvider);
    try {
      if (widget.saveDigits case final saveDigits? when !await saveDigits()) {
        if (!stale()) {
          setState(
            () => _error = (
              null,
              'The new invoice number length could not be saved, so the '
                  'numbers were not saved either. Please try again.',
            ),
          );
        }
        return false;
      }
      if (stale()) return false;
      var complete = false;
      try {
        complete = await repository.createSeries(
          draft,
          widget.documentType,
          key: _key!,
        );
      } on DioException catch (error) {
        // A conflict does not prove a usable series exists: verify, as the
        // web does. Anything else is shown below.
        if (error.response?.statusCode != 409) rethrow;
      }
      if (stale()) return false;
      // The server answered: this intent is settled.
      _keyDraft = null;
      if (!complete) {
        // An incomplete answer is verified once with a fresh read.
        final FooterSeries verified;
        try {
          verified = await repository.footerSeries(widget.documentType);
        } on MalformedInvoiceTemplate {
          if (stale()) return false;
          setState(
            () => _error = (
              null,
              'The saved invoice numbering could not be verified. Check the '
                  'range and try again.',
            ),
          );
          return false;
        }
        if (stale()) return false;
        if (verified is MissingFooterSeries) {
          setState(
            () => _error = (
              null,
              'Unable to verify invoice numbering. Please try again.',
            ),
          );
          return false;
        }
      }
      ref
        ..invalidate(invoiceBranchSeriesProvider)
        // A series can complete a setup step (WSP-3).
        ..invalidate(setupReadinessProvider);
      widget.onSaved();
      return true;
    } on DioException catch (error) {
      if (error.error is StaleContextResponse || stale()) return false;
      final refusal = footerRefusalOf(error);
      setState(() {
        if (!responseLost(error)) _keyDraft = null;
        _error = (
          null,
          refusal != null
              ? 'Not saved: $refusal'
              : error.response?.statusCode == 403
              ? _refused
              : error.error is WritesPaused
              ? 'Not saved: $checkingAccessReason'
              : error.response == null
              ? 'Unable to save invoice numbering. Check your connection and '
                    'try again.'
              : 'Unable to save invoice numbering. Please try again.',
        );
      });
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _field(String key, String label, String help, {bool number = false}) {
    final error = _error;
    final digits = number ? widget.digits : null;
    final field = TextFormField(
      key: ValueKey('series-$key'),
      controller: _text[key],
      enabled: !_busy,
      keyboardType: number ? TextInputType.number : null,
      inputFormatters: [
        if (digits != null)
          SerialInputFormatter(digits)
        else
          LengthLimitingTextInputFormatter(60),
      ],
      onChanged: (_) => setState(() {
        if (key == 'startNo') _startChanged();
        _error = null;
        widget.onDraftChange?.call(_draft);
      }),
      decoration: InputDecoration(
        labelText: label,
        helperText: digits == null
            ? help
            : '$help ${serialCount(_text[key]!.text, digits)}',
        helperMaxLines: 4,
        errorText: error?.$1 == key ? error!.$2 : null,
        errorMaxLines: 6,
        border: const OutlineInputBorder(),
      ),
    );
    final place = _places[key];
    return place == null ? field : KeyedSubtree(key: place, child: field);
  }

  Widget _date(String key, String label, String help) {
    final error = _error;
    return CalendarDateField(
      label: label,
      fieldKey: ValueKey('series-$key'),
      controller: _text[key],
      enabled: !_busy,
      clearable: true,
      helperText: help,
      helperMaxLines: 3,
      errorText: error?.$1 == key ? error!.$2 : null,
      errorMaxLines: 3,
      onChanged: (_) => setState(() => _error = null),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final error = _error;
    const gap = SizedBox(height: AppSpacing.s12);
    if (widget.rangeOnly) return _rangeOnly(theme, gap);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Use the actual ${_title.toLowerCase()} range registered to this '
          'client. Starting ≤ next unused ≤ last. Leading zeros are accepted: '
          '00001 means 1.',
          style: AppTypography.helper(theme),
        ),
        gap,
        _field(
          'startNo',
          'Starting number',
          'First serial number in the client\'s registered range.',
          number: true,
        ),
        gap,
        _field(
          'nextNo',
          'Next unused number',
          'Same as the starting number for a new range. Otherwise, the first '
              'number not yet issued.',
          number: true,
        ),
        gap,
        _field(
          'endNo',
          'Last allowed number',
          'Final serial number available in this range, not the last invoice '
              'already issued.',
          number: true,
        ),
        gap,
        _field(
          'prefix',
          'Prefix (optional)',
          'Use the prefix assigned to this series, if any.',
        ),
        gap,
        Semantics(
          expanded: _referencesOpen,
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton.icon(
              onPressed: () =>
                  setState(() => _referencesOpen = !_referencesOpen),
              icon: Icon(
                _referencesOpen ? Icons.expand_less : Icons.expand_more,
              ),
              label: const Text('Client BIR references (optional)'),
            ),
          ),
        ),
        if (_referencesOpen) ...[
          Text(
            'Record existing client references only when applicable. '
            'Provider references are separate source information; entering '
            'either does not verify approval for this product.',
            style: AppTypography.helper(theme),
          ),
          gap,
          _field(
            'looseLeafPermitNo',
            'Permit to Use Loose Leaf no. (optional)',
            'Record an existing loose-leaf permit reference only when it '
                'applies to this client\'s invoices.',
          ),
          gap,
          _date(
            'looseLeafPermitIssuedAt',
            'Loose-leaf permit date issued (optional)',
            'Use the issue date printed on the loose-leaf permit.',
          ),
          gap,
          _date(
            'looseLeafPermitValidUntil',
            'Loose-leaf permit valid until (optional)',
            'Kept on file, not printed on the invoice. Leave blank when the '
                'permit has no validity date.',
          ),
          gap,
          _field(
            'ptuNo',
            'Client POS PTU no. (if applicable)',
            'Record an existing client POS Permit to Use reference only when '
                'applicable.',
          ),
          gap,
          _date(
            'dateIssued',
            'Client PTU issue date (optional)',
            'Copy the issue date from the same client PTU document, if '
                'applicable.',
          ),
          gap,
          Text(
            'Leave references blank when no applicable source document is '
            'available. Do not substitute references or issue dates from a '
            'different document.',
            style: AppTypography.helper(theme),
          ),
        ],
        if (error != null && error.$1 == null) ...[
          gap,
          Semantics(
            liveRegion: true,
            child: Text(
              error.$2,
              style: TextStyle(color: theme.colorScheme.error),
            ),
          ),
        ],
        gap,
        Text(
          'Saving these settings does not register the client or grant BIR '
          'approval.',
          style: AppTypography.helper(theme),
        ),
        gap,
        OutlinedButton(
          onPressed: _busy ? null : _save,
          child: Text(_busy ? 'Saving numbering…' : 'Save invoice numbering'),
        ),
      ],
    );
  }

  /// The web's `rangeOnly` form: the three numbers, their help and the save.
  Widget _rangeOnly(ThemeData theme, Widget gap) {
    final digits = widget.digits;
    final start = _text['startNo']!.text.trim();
    final end = _text['endNo']!.text.trim();
    final ready =
        digits != null &&
        serialError('Number', start, digits) == null &&
        serialError('Number', end, digits) == null &&
        start.compareTo(end) <= 0;
    final error = _error;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Enter the ${_title.toLowerCase()} range registered to your company.'
          '${digits == null ? '' : ' ${serialGuide(digits)}'}',
          style: AppTypography.helper(theme),
        ),
        gap,
        _field(
          'startNo',
          'Starting number',
          'First number in your registered range.',
          number: true,
        ),
        gap,
        _field(
          'nextNo',
          'Next unused number',
          'For a new range, the same as the starting number.',
          number: true,
        ),
        gap,
        _field(
          'endNo',
          'Last allowed number',
          'The end of the range, not the last invoice issued.',
          number: true,
        ),
        if (ready) ...[
          gap,
          Text('Your invoices will be numbered $start to $end.'),
        ],
        if (error != null && error.$1 == null) ...[
          gap,
          Semantics(
            key: _places[null],
            liveRegion: true,
            child: Text(
              error.$2,
              style: TextStyle(color: theme.colorScheme.error),
            ),
          ),
        ],
        gap,
        Text(
          'Saving these settings does not register the client or grant BIR '
          'approval.',
          style: AppTypography.helper(theme),
        ),
        if (widget.saver == null) ...[
          gap,
          OutlinedButton(
            onPressed: _busy ? null : _save,
            child: Text(_busy ? 'Saving numbering…' : 'Save invoice numbering'),
          ),
        ],
      ],
    );
  }
}
