import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
import 'package:mobile/core/format/trim_number.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/tax_settings.dart';
import 'package:mobile/features/setup/presentation/providers/company_profile_provider.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/providers/tax_settings_provider.dart';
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
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_step_scope.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';

final _isoDate = RegExp(r'^\d{4}-\d{2}-\d{2}$');

bool _realDate(String text) {
  if (!_isoDate.hasMatch(text)) return false;
  final parsed = DateTime.tryParse('${text}T00:00:00Z');
  return parsed != null && parsed.toIso8601String().substring(0, 10) == text;
}

/// The checks made before sending (required fields and real dates). The
/// server checks everything again, including treatment/rate against the
/// seller's registration and code/default uniqueness (SET-4 AC1); its
/// answer wins.
Map<String, String> validateTaxDraft(Map<String, String> draft) {
  final errors = <String, String>{};
  String v(String key) => (draft[key] ?? '').trim();
  if (v('code').isEmpty) errors['code'] = 'Tax code is required.';
  if (v('name').isEmpty) errors['name'] = 'Tax name is required.';
  final rate = v('rate');
  if (!RegExp(r'^\d{1,6}(\.\d{1,4})?$').hasMatch(rate)) {
    errors['rate'] = 'Rate must be a valid non-negative percentage.';
  } else if (draft['taxType'] case final treatment?) {
    // The treatment decides the rate (RON-409), as the server checks.
    final zero = !rate.contains(RegExp('[1-9]'));
    if (treatment == 'VATable' && zero) {
      errors['rate'] = 'Enter the VAT rate. A VATable sale cannot use 0%.';
    } else if (isZeroTaxTreatment(treatment) && !zero) {
      errors['rate'] = '$treatment sales must use a 0% rate.';
    }
  }
  if (!_realDate(v('effectiveFrom'))) {
    errors['effectiveFrom'] = 'Pick the effective-from date.';
  }
  final to = v('effectiveTo');
  if (to.isNotEmpty && !_realDate(to)) {
    errors['effectiveTo'] = 'Pick the effective-to date.';
  } else if (to.isNotEmpty &&
      errors['effectiveFrom'] == null &&
      to.compareTo(v('effectiveFrom')) <= 0) {
    errors['effectiveTo'] =
        'Effective-to date must be after effective-from date.';
  }
  return errors;
}

/// Tax Settings (SET-4, M18): the company's tax configurations, with
/// archived codes behind a filter.
class TaxSettingsScreen extends ConsumerStatefulWidget {
  const TaxSettingsScreen({super.key});

  @override
  ConsumerState<TaxSettingsScreen> createState() => _TaxSettingsScreenState();
}

class _TaxSettingsScreenState extends ConsumerState<TaxSettingsScreen> {
  bool _showArchived = false;

  /// What the last applied preset did, kept in the preset card (RON-400).
  String? _presetMessage;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _open(TaxConfiguration? tax) async {
    final list = ref.read(taxSettingsProvider).value;
    final seller = list is TaxSettingsList
        ? list.sellerVatRegistrationType
        : '';
    final saved = await Navigator.of(context).push<String>(
      MaterialPageRoute(
        builder: (_) =>
            TaxFormScreen(tax: tax, sellerVatRegistrationType: seller),
      ),
    );
    if (saved != null && mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(saved)));
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(currentWorkspaceProvider, (previous, next) {
      if (previous != next) setState(() => _presetMessage = null);
    });
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.grant(GrantRoutes.taxConfiguration)) {
      return const StateView(ViewState.denied);
    }
    final availability = queueableAvailability(
      access,
      Capability.setupTaxManage,
      ref.watch(resumeRevalidationProvider),
    );
    final taxes = ref.watch(taxSettingsProvider);
    return switch (taxes) {
      AsyncData(:final value) => _list(value, availability),
      AsyncError(:final error) => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(taxSettingsProvider),
      ),
      _ => const StateView(ViewState.loading),
    };
  }

  /// RON-318: the search text and one status (`null` for the usual view).
  String _query = '';
  String? _status;
  final _search = TextEditingController();

  /// More codes than this and the list is searchable, as on the web.
  static const _searchFrom = 8;

  /// UIUX-P5: the filter line stays above the list, the codes are one
  /// hairline group of flat rows with the rate at the right, and the one
  /// primary action sits in the bar under the list.
  Widget _list(List<TaxConfiguration> all, ActionAvailability availability) {
    final theme = Theme.of(context);
    final query = _query.trim().toLowerCase();
    final shown = all.where((t) {
      if (_status == null ? !_showArchived && !t.active : t.status != _status) {
        return false;
      }
      return '${t.code} ${t.name} ${t.taxType} ${t.rate}'
          .toLowerCase()
          .contains(query);
    }).toList();
    final filtered = query.isNotEmpty || _status != null;
    final nonVat =
        all is TaxSettingsList && all.sellerVatRegistrationType == 'non_vat';
    final offered =
        availability != ActionAvailability.hidden &&
        availability != ActionAvailability.readOnly;
    final enabled = availability == ActionAvailability.enabled;
    final reason = enabled
        ? null
        : disabledReason(availability) ??
              'Your account can view tax settings but not change them.';
    // SET-14: the web's optional preset, above the codes.
    final preset = _PresetPanel(
      saved: all,
      enabled: enabled,
      message: _presetMessage,
      onApplied: (message) => setState(() => _presetMessage = message),
    );
    if (SetupStepScope.maybeOf(context) != null) {
      return _setupStep(
        all,
        nonVat: nonVat,
        preset: offered ? preset : null,
        onAdd: enabled ? () => _open(null) : null,
        offered: offered,
        reason: reason,
      );
    }
    // With nothing to list, the empty card carries the one Add button.
    final empty = shown.isEmpty && !filtered;
    return ActionFooterLayout(
      actions: [
        if (offered && !(empty && enabled))
          SetupAddBar(
            label: 'Add tax code',
            onPressed: enabled ? () => _open(null) : null,
            reason: reason,
          ),
      ],
      builder: (context, inline) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ListFilterBar(
            // A handful of codes needs no search.
            search: all.length <= _searchFrom
                ? const SizedBox.shrink()
                : ListSearchField(
                    controller: _search,
                    labelText: 'Search tax codes',
                    onChanged: (value) => setState(() => _query = value),
                  ),
            below: [
              SetupFilterLine(
                chips: [
                  SetupStatusFilter(
                    value: _status,
                    onChanged: (value) => setState(() => _status = value),
                  ),
                  SetupFilterToggle(
                    label: 'Show archived',
                    value: _showArchived,
                    onChanged: (value) => setState(() => _showArchived = value),
                  ),
                ],
              ),
            ],
            countText: countNoun(shown.length, 'tax code'),
          ),
          Expanded(
            child: RefreshIndicator(
              color: BrandColors.accentInk(theme.colorScheme),
              onRefresh: () => ref.refresh(taxSettingsProvider.future),
              child: ListView(
                padding: AppLayout.scrollPadding(
                  context,
                  const EdgeInsets.fromLTRB(
                    AppSpacing.s16,
                    AppSpacing.s8,
                    AppSpacing.s16,
                    AppSpacing.s16,
                  ),
                ),
                children: [
                  // Large text or a short screen: the action leads the list.
                  ...inline.reversed,
                  if (reason != null && !offered) ...[
                    SetupNote(reason),
                    const SizedBox(height: AppSpacing.s12),
                  ],
                  if (offered) preset,
                  if (shown.isEmpty && filtered)
                    AppEmptyState(
                      kind: EmptyKind.noMatch,
                      message: 'No tax codes match.',
                      onClearFilters: () => setState(() {
                        _search.clear();
                        _query = '';
                        _status = null;
                      }),
                    )
                  else if (empty)
                    AppEmptyState(
                      kind: EmptyKind.noData,
                      icon: Icons.percent,
                      message: 'No tax codes yet.',
                      actionLabel: offered && enabled ? 'Add tax code' : null,
                      onAction: offered && enabled ? () => _open(null) : null,
                    )
                  else
                    GroupedListCard(
                      dividerIndent: setupRowIndent(context),
                      // Under the group, beside the rows it explains.
                      footer:
                          'Changes apply to new invoices only. Issued '
                          'invoices keep their amounts.',
                      children: [
                        for (final tax in shown) _row(tax, nonVat: nonVat),
                      ],
                    ),
                  if (all.isNotEmpty)
                    SetupCounts([
                      (
                        'Tax codes',
                        all.where((t) => t.status != 'Archived').length,
                      ),
                      ('Active', all.where((t) => t.active).length),
                      (
                        nonVat ? 'NON-VAT' : 'VATable',
                        all
                            .where(
                              (t) =>
                                  t.active &&
                                  (t.taxType != 'VATable') == nonVat,
                            )
                            .length,
                      ),
                    ]),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// The Tax step of the first-run setup (RON-400), as the web's: the preset,
  /// then every saved code under a heading with its own "Add Tax Code". The
  /// wizard's bar is the only one, so nothing here is pinned.
  Widget _setupStep(
    List<TaxConfiguration> all, {
    required bool nonVat,
    required Widget? preset,
    required VoidCallback? onAdd,
    required bool offered,
    required String? reason,
  }) {
    final theme = Theme.of(context);
    Widget heading(String text, TextStyle? style) =>
        Semantics(header: true, child: Text(text, style: style));
    return RefreshIndicator(
      color: BrandColors.accentInk(theme.colorScheme),
      onRefresh: () => ref.refresh(taxSettingsProvider.future),
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.all(AppSpacing.s16),
        ),
        children: [
          heading('Tax Configuration', theme.textTheme.headlineSmall),
          const SizedBox(height: AppSpacing.s8),
          Text(
            nonVat
                ? 'Classify NON-VAT, exempt and out-of-scope invoice sales '
                      'without charging VAT.'
                : 'Configure tax treatments, rates and effective dates used '
                      'by invoice items.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: AppSpacing.s16),
          ?preset,
          OverflowBar(
            alignment: MainAxisAlignment.spaceBetween,
            spacing: AppSpacing.s8,
            overflowSpacing: AppSpacing.s8,
            children: [
              heading(
                'Current Tax Code Records',
                AppTypography.sectionTitle(theme).copyWith(fontSize: 17),
              ),
              if (offered)
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: onAdd,
                  child: const Text('Add Tax Code'),
                ),
            ],
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(
            'Review the records that will be used for this setup step.',
            style: AppTypography.helper(theme),
          ),
          if (reason != null) ...[
            const SizedBox(height: AppSpacing.s8),
            SetupNote(reason),
          ],
          const SizedBox(height: AppSpacing.s12),
          GroupedListCard(
            dividerIndent: setupRowIndent(context),
            children: [
              if (all.isEmpty)
                Padding(
                  padding: const EdgeInsets.all(AppSpacing.s24),
                  child: Text(
                    'No records yet.',
                    textAlign: TextAlign.center,
                    style: AppTypography.helper(theme),
                  ),
                )
              else
                for (final tax in all) _row(tax, nonVat: nonVat),
            ],
          ),
        ],
      ),
    );
  }

  Widget _row(TaxConfiguration tax, {required bool nonVat}) => EntityRowTile(
    icon: Icons.percent,
    title: '${tax.code} · ${tax.name}',
    subtitle: taxTreatmentLabel(tax.taxType, nonVat: nonVat),
    figure: '${formatTrimmed(tax.rate)}%',
    status: tax.active ? 'Active' : tax.status,
    statusTone: tax.active ? StatusTone.info : StatusTone.neutral,
    footer: [
      if (tax.isDefault)
        const Padding(
          // Clear of the status pill above it (UX-019).
          padding: EdgeInsets.only(top: 8),
          child: Align(
            alignment: AlignmentDirectional.centerEnd,
            child: StatusPill('Default', tone: StatusTone.tag),
          ),
        ),
    ],
    onTap: () => _open(tax),
  );
}

/// The web's labels (RON-409).
const _textFields = <(String, String, TextInputType)>[
  ('code', 'Tax Code', TextInputType.text),
  ('name', 'Tax Name', TextInputType.text),
  ('rate', 'Rate (%)', TextInputType.numberWithOptions(decimal: true)),
  ('effectiveFrom', 'Effective From', TextInputType.datetime),
  ('effectiveTo', 'Effective To (expiry)', TextInputType.datetime),
  ('discountVatRule', 'Discount VAT Rule', TextInputType.multiline),
  ('taxNotes', 'Notes', TextInputType.multiline),
];
const _requiredFields = {'code', 'rate', 'effectiveFrom'};
const _vatableRate = '12';

String _today() => DateTime.now().toIso8601String().substring(0, 10);

/// Add or edit one tax configuration, and archive or restore it (SET-4).
class TaxFormScreen extends ConsumerStatefulWidget {
  const TaxFormScreen({
    super.key,
    this.tax,
    this.sellerVatRegistrationType = '',
  });

  /// `null` adds a new code.
  final TaxConfiguration? tax;

  /// The seller's registration; a Non-VAT seller gets fewer treatments.
  final String sellerVatRegistrationType;

  @override
  ConsumerState<TaxFormScreen> createState() => _TaxFormScreenState();
}

class _TaxFormScreenState extends ConsumerState<TaxFormScreen> {
  late final Map<String, TextEditingController> _text;
  late String _taxType;
  late String _isDefault;
  final _errors = <String, String>{};
  String? _banner;
  bool _busy = false;
  Object? _workspace;
  final _formScroll = ScrollController();

  /// The banner sits at the top of the form; Save is pinned at the bottom.
  void _showBanner() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (_formScroll.hasClients) _formScroll.jumpTo(0);
  });

  /// The intent's key, kept until the server answers (P08, P09).
  String? _key;

  TaxConfiguration? get _saved => widget.tax;
  bool get _nonVat => widget.sellerVatRegistrationType == 'non_vat';

  @override
  void initState() {
    super.initState();
    final t = _saved;
    final nonVat = _nonVat;
    _text = {
      for (final (key, _, _) in _textFields)
        key: TextEditingController(
          text: t == null
              ? switch (key) {
                  'rate' => nonVat ? '0' : _vatableRate,
                  'effectiveFrom' => _today(),
                  _ => '',
                }
              : t.text(key),
        )..addListener(_changed),
    };
    _taxType = t != null && taxTreatments.contains(t.taxType)
        ? t.taxType
        : nonVat
        ? 'Non-VAT'
        : 'VATable';
    _isDefault = t?.isDefault == true ? 'Yes' : 'No';
    _workspace = ref.read(currentWorkspaceProvider);
    // An old saved rate that can't go with its treatment is corrected here,
    // and counts as a change to save.
    if (t != null) _guardBaseline = _guardSnapshot;
    _fitRate();
  }

  /// The rate a treatment without VAT takes: always 0 (RON-409).
  void _fitRate() {
    final rate = _text['rate']!;
    if (isZeroTaxTreatment(_taxType) && num.tryParse(rate.text.trim()) != 0) {
      rate.text = '0';
    }
  }

  void _setTreatment(String treatment) {
    _taxType = treatment;
    final rate = _text['rate']!;
    if (treatment == 'VATable' && (num.tryParse(rate.text.trim()) ?? 0) == 0) {
      rate.text = _vatableRate;
    }
    _fitRate();
    // Its error was about the old treatment.
    _errors
      ..remove('taxType')
      ..remove('rate');
    _followName();
  }

  /// A standard name follows the treatment and the rate; a name someone
  /// wrote never changes by itself.
  void _followName() {
    final name = _text['name']!;
    if (!isStandardTaxName(name.text)) return;
    final standard = _standardName;
    if (name.text != standard) name.text = standard;
  }

  String get _standardName =>
      standardTaxName(_taxType, _text['rate']!.text, nonVat: _nonVat);

  /// Asked only where someone wrote their own name.
  bool get _nameShown =>
      !isStandardTaxName(_saved?.name ?? '') || _errors.containsKey('name');

  /// A note that changes no calculation: shown only where one is saved.
  bool get _ruleShown =>
      (!_nonVat && (_saved?.text('discountVatRule').trim() ?? '').isNotEmpty) ||
      _errors.containsKey('discountVatRule');

  void _changed() => setState(() => _key = null);

  /// Editing a field drops that field's server error (a duplicate code stays
  /// refused only until the code changes).
  void _clearError(String key) {
    if (_errors.containsKey(key)) setState(() => _errors.remove(key));
  }

  @override
  void dispose() {
    _formScroll.dispose();
    for (final c in _text.values) {
      c.dispose();
    }
    super.dispose();
  }

  /// Only what the seller may use; a saved treatment stays listed, so it is
  /// never changed without the user seeing it.
  List<String> get _treatmentOptions {
    final allowed = allowedTaxTreatments(widget.sellerVatRegistrationType);
    final saved = _saved?.taxType;
    return [
      // The usual choice of a Non-VAT company comes first.
      if (_nonVat) 'Non-VAT',
      for (final label in taxTreatments)
        if (!(_nonVat && label == 'Non-VAT') &&
            (allowed.contains(label) || label == saved))
          label,
    ];
  }

  Map<String, String> get _values => {
    for (final entry in _text.entries) entry.key: entry.value.text.trim(),
    'taxType': _taxType,
    'isDefault': _isDefault,
  };

  Future<void> _send(
    Future<void> Function(String key) write, {
    required String done,
    String failed = 'Not saved',
  }) async {
    if (_busy) return;
    final workspace = ref.read(currentWorkspaceProvider);
    setState(() {
      _busy = true;
      _banner = null;
      _errors.clear();
    });
    final key = _key ??= newIdempotencyKey();
    try {
      await write(key);
      if (!_stillHere(workspace)) return;
      _key = null;
      ref
        ..invalidate(taxSettingsProvider)
        // A tax code can complete or undo the tax setup step (WSP-3).
        ..invalidate(setupReadinessProvider);
      if (mounted) Navigator.of(context).pop(done);
    } on DioException catch (error) {
      if (error.error is StaleContextResponse || !_stillHere(workspace)) return;
      if (error.error is QueuedOffline) {
        _key = null;
        if (mounted) Navigator.of(context).pop(queuedMessage);
        return;
      }
      final refusal = taxSettingRefusalOf(error);
      setState(() {
        if (!responseLost(error)) _key = null;
        final field = refusal?.field;
        if (refusal != null &&
            field != null &&
            (_text.containsKey(field) ||
                field == 'taxType' ||
                field == 'isDefault')) {
          _errors[field] = refusal.message;
          _banner = '$failed. Check the highlighted field.';
        } else if (refusal != null) {
          _banner = '$failed: ${refusal.message}';
        } else if (error.response?.statusCode == 403) {
          _banner =
              '$failed. The server did not accept this change for your '
              'account in this workspace.';
        } else if (error.error is WritesPaused) {
          _banner = '$failed: $checkingAccessReason';
        } else {
          _banner = responseLost(error)
              ? 'The answer was lost. Your entries are kept; save again to '
                    'send the same change.'
              : '$failed. Your entries are kept. Try again.';
        }
      });
      _showBanner();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  bool _stillHere(Object? workspace) =>
      mounted && ref.read(currentWorkspaceProvider) == workspace;

  Future<void> _save() async {
    final values = _values;
    // A new code needs no typed name, and a cleared one gets its standard
    // name back.
    if (values['name']!.isEmpty ||
        (_saved == null && isStandardTaxName(values['name']!))) {
      values['name'] = _standardName;
    }
    final errors = validateTaxDraft(values);
    if (errors.isNotEmpty) {
      setState(() {
        _errors
          ..clear()
          ..addAll(errors);
        _banner = 'Not saved. Check the highlighted fields.';
      });
      _showBanner();
      return;
    }
    final repository = ref.read(taxSettingsRepositoryProvider);
    final saved = _saved;
    await _send(
      (key) => saved == null
          ? repository.create({'status': 'Active', ...values}, key: key)
          : repository.update(saved.id, saved.draft(values), key: key),
      done: saved == null ? 'Tax code added' : 'Tax code saved',
    );
  }

  Future<void> _setStatus(String status) async {
    final saved = _saved!;
    if (status == 'Archived') {
      final ok = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Archive this tax code?'),
          content: const Text(
            'It stops being offered for new invoices. Issued invoices keep '
            'their amounts. You can restore it later.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Archive'),
            ),
          ],
        ),
      );
      if (ok != true) return;
    }
    _key = null;
    final repository = ref.read(taxSettingsRepositoryProvider);
    await _send(
      (key) => repository.setStatus(saved.id, status, key: key),
      done: status == 'Archived' ? 'Tax code archived' : 'Tax code restored',
    );
  }

  /// SET-16: the web's onboarding Delete. Confirmed first; the server
  /// refuses a code that is in use.
  Future<void> _delete() async {
    final saved = _saved!;
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete this tax code?'),
        content: const Text(
          'It is removed from your company. A code used by products, '
          'invoices or other setup records can’t be deleted.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    _key = null;
    final repository = ref.read(taxSettingsRepositoryProvider);
    await _send(
      (key) => repository.delete(saved.id, key: key),
      done: 'Tax code deleted',
      failed: 'Not deleted',
    );
  }

  /// What the form held when it opened, to tell real edits apart (U2).
  String? _guardBaseline;
  String get _guardSnapshot => [
    for (final entry in _text.entries) '${entry.key}=${entry.value.text}',
    // Choices count too: a dropdown-only edit is an edit (U2).
    _taxType, _isDefault,
  ].join('\u0001');
  bool get _guardDirty => (_guardBaseline ??= _guardSnapshot) != _guardSnapshot;

  @override
  Widget build(BuildContext context) {
    // A switch closes the form: nothing typed for another company is kept
    // or sent (P03).
    ref.listen(currentWorkspaceProvider, (_, next) {
      if (next != _workspace && mounted) Navigator.of(context).maybePop();
    });
    final access = ref.watch(accessProvider).value;
    final availability = access == null
        ? ActionAvailability.hidden
        : queueableAvailability(
            access,
            Capability.setupTaxManage,
            ref.watch(resumeRevalidationProvider),
          );
    final canEdit = availability == ActionAvailability.enabled && !_busy;
    final saved = _saved;
    // SET-16: the web offers Delete only in onboarding (a company
    // administrator whose onboarding is not finished). Loading or a failed
    // check offers nothing.
    final onboarding =
        saved != null &&
        availability == ActionAvailability.enabled &&
        access?.facts.administrator == true &&
        ref.watch(setupReadinessProvider).value?.onboardingFinished == false;
    return Scaffold(
      appBar: AppCompactHeader.sub(
        leading: UnsavedChangesGuard(
          dirty: _guardDirty,
          formName: 'tax code',
          child: const BackButton(),
        ),
        title: saved == null ? 'Add tax code' : 'Tax code',
      ),
      body: SectionedFormLayout(
        controller: _formScroll,
        banner: _banner == null ? null : FormErrorBanner(message: _banner!),
        footer:
            availability == ActionAvailability.hidden ||
                availability == ActionAvailability.readOnly
            ? null
            : StickyFormFooter(
                status: saved == null
                    ? null
                    : _guardDirty
                    ? 'Unsaved changes'
                    : 'All changes saved',
                primaryLabel: _busy
                    ? 'Saving…'
                    : saved == null
                    ? 'Add tax code'
                    : 'Save tax code',
                onPrimary: canEdit && (saved == null || _guardDirty)
                    ? _save
                    : null,
                secondaryLabel: saved == null
                    ? null
                    : saved.active
                    ? 'Archive tax code'
                    : 'Restore tax code',
                onSecondary: canEdit && saved != null
                    ? () => _setStatus(saved.active ? 'Archived' : 'Active')
                    : null,
              ),
        sections: [
          if (availability != ActionAvailability.enabled)
            SetupNote(
              disabledReason(availability) ??
                  'Your account can view this tax code but not change it.',
            ),
          // RON-409: the web's order. The treatment decides the rate and the
          // name.
          FormSection(
            title: 'Tax Rule',
            description:
                'Choose the treatment first. The rate is filled in for you.',
            children: [
              _choice(
                'Treatment',
                'taxType',
                _taxType,
                _treatmentOptions,
                canEdit,
                _setTreatment,
                hint: taxTreatmentHint(_taxType, nonVat: _nonVat),
                labelOf: (v) => taxTreatmentLabel(v, nonVat: _nonVat),
              ),
              _field('code', canEdit),
              if (_nameShown) _field('name', canEdit),
              _field('rate', canEdit),
            ],
          ),
          FormSection(
            title: 'Effective Dates',
            children: [
              _field('effectiveFrom', canEdit),
              _field('effectiveTo', canEdit),
            ],
          ),
          FormSection(
            title: 'Default and notes',
            children: [
              _choice(
                'Default Tax Code',
                'isDefault',
                _isDefault,
                const ['No', 'Yes'],
                canEdit,
                (v) => _isDefault = v,
              ),
              if (_ruleShown) _field('discountVatRule', canEdit),
              _field('taxNotes', canEdit),
            ],
          ),
          if (onboarding)
            FormSection(
              title: 'Onboarding',
              children: [
                Text(
                  'While onboarding, a tax code added by mistake can be '
                  'deleted.',
                  style: AppTypography.helper(Theme.of(context)),
                ),
                OutlinedButton(
                  key: const ValueKey('delete-tax-code'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Theme.of(context).colorScheme.error,
                  ),
                  onPressed: canEdit ? _delete : null,
                  child: const Text('Delete tax code'),
                ),
              ],
            ),
        ],
      ),
    );
  }

  Widget _field(String key, bool canEdit) {
    final (_, name, keyboard) = _textFields.firstWhere((f) => f.$1 == key);
    final label = key == 'rate' && _nonVat ? 'Invoice tax rate (%)' : name;
    final required = _requiredFields.contains(key);
    final locked = key == 'rate' && isZeroTaxTreatment(_taxType);
    if (keyboard == TextInputType.datetime) {
      return CalendarDateField(
        label: label,
        controller: _text[key]!,
        enabled: canEdit,
        clearable: key == 'effectiveTo',
        required: required,
        errorText: _errors[key],
        errorMaxLines: 3,
        onChanged: (_) => _clearError(key),
      );
    }
    return TextFormField(
      controller: _text[key],
      enabled: canEdit && !locked,
      keyboardType: keyboard,
      onChanged: (_) {
        _clearError(key);
        if (key == 'rate') _followName();
      },
      maxLines: keyboard == TextInputType.multiline ? null : 1,
      decoration: InputDecoration(
        labelText: required ? null : label,
        label: required ? RequiredLabel(label) : null,
        hintText: key == 'code'
            ? 'Example: ${_nonVat ? 'NONVAT' : 'VAT12'}'
            : null,
        helperText: switch (key) {
          'code' => 'A short code to find this tax in your list.',
          'name' =>
            'Your own name for this code. Leave it blank to use the standard '
                'name.',
          'rate' =>
            locked
                ? 'Always 0 for this treatment.'
                : 'The standard VAT rate is 12%.',
          _ => null,
        },
        helperMaxLines: 8,
        errorText: _errors[key],
        errorMaxLines: 3,
        border: const OutlineInputBorder(),
      ),
    );
  }

  Widget _choice(
    String label,
    String key,
    String value,
    List<String> options,
    bool enabled,
    void Function(String) set, {
    String? hint,
    String Function(String)? labelOf,
  }) => DropdownButtonFormField<String>(
    initialValue: value,
    isExpanded: true,
    // Long names wrap at large text instead of being cut.
    isDense: false,
    itemHeight: null,
    decoration: InputDecoration(
      label: RequiredLabel(label),
      helperText: hint,
      helperMaxLines: 12,
      errorText: _errors[key],
      errorMaxLines: 3,
      border: const OutlineInputBorder(),
    ),
    items: [
      for (final option in options)
        DropdownMenuItem(
          value: option,
          child: Text(labelOf?.call(option) ?? option),
        ),
    ],
    onChanged: enabled
        ? (v) => setState(() {
            set(v ?? value);
            _key = null;
          })
        : null,
  );
}

/// SET-14: the web's optional tax preset (`SetupPresetPanel`, module
/// `tax`): VAT or Non-VAT by the company's Business Tax Registration. Its
/// button opens the preview, where it is applied; what that did stays in the
/// card (RON-400).
class _PresetPanel extends ConsumerWidget {
  const _PresetPanel({
    required this.saved,
    required this.enabled,
    required this.message,
    required this.onApplied,
  });

  final List<TaxConfiguration> saved;
  final bool enabled;
  final String? message;
  final ValueChanged<String> onApplied;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(companyProfileProvider);
    final theme = Theme.of(context);
    Widget spaced(Widget child) => Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s16),
      child: child,
    );
    final regime = switch (profile) {
      AsyncData(:final value) => taxRegimeOf(value.record['businessTaxRegime']),
      AsyncError() => 'failed',
      _ => null,
    };
    if (regime == null) return const SizedBox.shrink();
    if (regime == 'failed' || regime == 'unconfigured') {
      return spaced(
        SetupNote(
          regime == 'failed'
              ? 'The Business Tax Registration couldn’t be loaded, so no '
                    'preset is shown.'
              : 'Choose Business Tax Registration in Company Profile to '
                    'preview the applicable preset.',
        ),
      );
    }
    final nonVat = regime == 'non_vat';
    final rows = nonVat ? nonVatTaxPreset : vatTaxPreset;
    final title = nonVat
        ? 'NON-VAT sales classifications'
        : 'Standard tax configurations';
    final description = nonVat
        ? 'Add three zero-tax invoice sales classifications. Choose '
              'treatments that match your registered business.'
        : 'Add five common invoice tax treatments. Review which treatments '
              'apply to your registered business.';
    // The web's warning: a Non-VAT seller with VAT settings still saved.
    final incompatible = nonVat
        ? [
            for (final tax in saved)
              if ((tax.active || tax.isDefault) &&
                  (!const [
                        'Non-VAT',
                        'VAT Exempt',
                        'Out of Scope',
                      ].contains(tax.taxType) ||
                      (num.tryParse(tax.rate) ?? 1) != 0))
                tax,
          ]
        : const <TaxConfiguration>[];
    return spaced(
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (incompatible.isNotEmpty) ...[
            SetupNote(
              'Existing VAT settings are still saved: '
              '${incompatible.map((t) => '${t.code} (${t.name}${t.isDefault ? ', default' : ''})').join(', ')}'
              '. Applying adds missing codes; it does not rename existing '
              'records or change their settings. Review these codes, choose '
              'a compatible zero-tax default, and archive incompatible rules '
              'when appropriate.',
              icon: Icons.warning_amber_outlined,
            ),
            const SizedBox(height: AppSpacing.s12),
          ],
          Material(
            color: AppSurfaces.cardFill(theme.colorScheme),
            shape: AppSurfaces.cardShape(theme.colorScheme),
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Optional preset',
                    style: AppTypography.groupLabel(theme),
                  ),
                  const SizedBox(height: AppSpacing.s4),
                  Semantics(
                    header: true,
                    child: Text(title, style: AppTypography.rowTitle(theme)),
                  ),
                  const SizedBox(height: AppSpacing.s4),
                  Text(
                    '${rows.length} preset tax codes to review for your '
                    'company.',
                    style: AppTypography.helper(theme),
                  ),
                  const SizedBox(height: AppSpacing.s12),
                  OutlinedButton(
                    key: const ValueKey('tax-preset'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size.fromHeight(48),
                    ),
                    onPressed: () async {
                      final message = await Navigator.of(context).push<String>(
                        MaterialPageRoute(
                          builder: (_) => TaxPresetScreen(
                            rows: rows,
                            title: title,
                            description: description,
                            enabled: enabled,
                          ),
                        ),
                      );
                      if (message != null && context.mounted) {
                        onApplied(message);
                      }
                    },
                    child: const Text('Preview preset'),
                  ),
                  if (message case final message?) ...[
                    const SizedBox(height: AppSpacing.s12),
                    _PresetResult(message),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// What applying the preset did. A preset kept for later (no connection) is
/// not done yet, so it has no tick.
class _PresetResult extends StatelessWidget {
  const _PresetResult(this.message);

  final String message;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final queued = message == queuedMessage;
    final (wash, ink) = BrandColors.status(
      theme.colorScheme,
      queued ? StatusHue.neutral : StatusHue.positive,
    );
    return Semantics(
      liveRegion: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: wash,
          borderRadius: AppRadii.tileRadius,
        ),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.s12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                queued ? Icons.schedule : Icons.check_circle_outline,
                size: 20,
                color: ink,
              ),
              const SizedBox(width: AppSpacing.s8),
              Expanded(
                child: Text(
                  message,
                  style: theme.textTheme.bodyMedium?.copyWith(color: ink),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// SET-14: the preset preview (the web's dialog): each code, whether it is
/// already saved, and "Apply preset to my company". A completed apply is
/// never sent again because the reload after it failed; Retry only re-reads
/// the saved codes.
class TaxPresetScreen extends ConsumerStatefulWidget {
  const TaxPresetScreen({
    super.key,
    required this.rows,
    required this.title,
    required this.description,
    required this.enabled,
  });

  final List<TaxPresetRow> rows;
  final String title;
  final String description;
  final bool enabled;

  @override
  ConsumerState<TaxPresetScreen> createState() => _TaxPresetScreenState();
}

class _TaxPresetScreenState extends ConsumerState<TaxPresetScreen> {
  bool _busy = false;
  String? _error;
  Object? _workspace;

  /// The intent's key, kept until the server answers (P08, P09).
  String? _key;

  /// Set once the server answered the apply: only verification remains.
  ({int? added})? _applied;

  @override
  void initState() {
    super.initState();
    _workspace = ref.read(currentWorkspaceProvider);
  }

  bool _stillHere(Object? workspace) =>
      mounted && ref.read(currentWorkspaceProvider) == workspace;

  Future<void> _apply() async {
    if (_busy) return;
    if (_applied != null) return _verify();
    final workspace = ref.read(currentWorkspaceProvider);
    setState(() {
      _busy = true;
      _error = null;
    });
    final key = _key ??= newIdempotencyKey();
    try {
      final added = await ref
          .read(taxSettingsRepositoryProvider)
          .applyPreset(key: key);
      if (!_stillHere(workspace)) return;
      _key = null;
      _applied = (added: added);
    } on DioException catch (error) {
      if (error.error is StaleContextResponse || !_stillHere(workspace)) return;
      if (error.error is QueuedOffline) {
        _key = null;
        if (mounted) Navigator.of(context).pop(queuedMessage);
        return;
      }
      final refusal = taxSettingRefusalOf(error);
      setState(() {
        if (!responseLost(error)) _key = null;
        _error = refusal != null
            ? 'Not applied: ${refusal.message}'
            : error.response?.statusCode == 403
            ? 'Not applied. The server did not accept this change for your '
                  'account in this workspace.'
            : error.error is WritesPaused
            ? 'Not applied: $checkingAccessReason'
            : responseLost(error)
            ? 'The answer was lost. Apply again to send the same request; '
                  'it only adds codes that are missing.'
            : 'Not applied. Try again.';
        _busy = false;
      });
      return;
    }
    setState(() => _busy = false);
    await _verify();
  }

  /// Re-reads the saved codes and checks every preset code is there (the
  /// web's verification).
  Future<void> _verify() async {
    final applied = _applied;
    if (applied == null || _busy) return;
    final workspace = ref.read(currentWorkspaceProvider);
    setState(() {
      _busy = true;
      _error = null;
    });
    ref
      ..invalidate(taxSettingsProvider)
      // The tax step may now be done (WSP-3).
      ..invalidate(setupReadinessProvider);
    try {
      final saved = await ref.read(taxSettingsProvider.future);
      if (!_stillHere(workspace)) return;
      final missing = missingPresetCodes(widget.rows, saved);
      if (missing.isNotEmpty) {
        throw _PresetMismatch(missing.map((row) => row.code).join(', '));
      }
      final byCode = {for (final tax in saved) tax.code.trim(): tax};
      final archived = widget.rows
          .where((row) => byCode[row.code]?.status == 'Archived')
          .length;
      final n = widget.rows.length;
      final added = applied.added;
      final lead = added == 0
          ? 'All $n preset ${n == 1 ? 'tax code is' : 'tax codes are'} '
                'already saved.'
          : added != null
          ? '$added new ${added == 1 ? 'tax code' : 'tax codes'} saved.'
          : 'Preset save verified.';
      final message =
          '$lead Verified $n saved ${n == 1 ? 'code' : 'codes'}.'
          '${archived > 0 ? ' $archived ${archived == 1 ? 'remains' : 'remain'} archived.' : ''}'
          ' Existing statuses and mappings are preserved.';
      if (mounted) Navigator.of(context).pop(message);
    } on Object catch (error) {
      if (!_stillHere(workspace)) return;
      setState(() {
        _error =
            'The preset was applied, but reloading or checking the saved '
            'codes failed.'
            '${error is _PresetMismatch ? ' Missing codes: ${error.codes}.' : ''}'
            ' Retry saved records to check again; this will not apply the '
            'preset again.';
        _busy = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    // A switch closes the preview: nothing is applied to another company
    // (P03).
    ref.listen(currentWorkspaceProvider, (_, next) {
      if (next != _workspace && mounted) Navigator.of(context).maybePop();
    });
    final saved = ref.watch(taxSettingsProvider).value ?? const [];
    final byCode = {for (final tax in saved) tax.code.trim(): tax};
    final error = _error;
    return PopScope(
      canPop: !_busy,
      child: Scaffold(
        appBar: AppCompactHeader.sub(title: 'Tax code preset'),
        body: SectionedFormLayout(
          banner: error == null ? null : FormErrorBanner(message: error),
          footer: widget.enabled
              ? StickyFormFooter(
                  primaryLabel: _applied != null
                      ? 'Retry saved records'
                      : 'Apply preset to my company',
                  busy: _busy,
                  onPrimary: _apply,
                )
              : null,
          sections: [
            if (!widget.enabled)
              const SetupNote(
                'Your account can view tax settings but not change them.',
              ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _PresetIntro(
                  count: widget.rows.length,
                  title: widget.title,
                  description: widget.description,
                ),
                const SizedBox(height: AppSpacing.s16),
                _PresetTable([
                  for (final row in widget.rows)
                    (row, byCode[row.code]?.status),
                ]),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// The head of the preset preview, as the web's dialog (RON-401): how many
/// codes, what they are, and what applying changes.
class _PresetIntro extends StatelessWidget {
  const _PresetIntro({
    required this.count,
    required this.title,
    required this.description,
  });

  final int count;
  final String title;
  final String description;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Company preset · $count tax codes',
          style: AppTypography.groupLabel(theme),
        ),
        const SizedBox(height: AppSpacing.s4),
        Semantics(
          header: true,
          child: Text(title, style: AppTypography.sectionTitle(theme)),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(
          description,
          style: theme.textTheme.bodyMedium?.copyWith(
            color: colors.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: AppSpacing.s12),
        DecoratedBox(
          decoration: BoxDecoration(
            color: colors.surfaceContainer,
            borderRadius: AppRadii.tileRadius,
          ),
          child: const Padding(
            padding: EdgeInsets.all(AppSpacing.s12),
            child: SetupNote(
              'Adds missing codes only to your company. Existing names, '
              'statuses, mappings and custom records stay unchanged.',
            ),
          ),
        ),
      ],
    );
  }
}

/// The web's preset table (RON-401): code, name over details, and saved
/// status, one compact row per code. Without room for the names (large text)
/// the cells stack instead.
class _PresetTable extends StatelessWidget {
  const _PresetTable(this.rows);

  /// Each code with its saved status; `null` when it is not saved yet.
  final List<(TaxPresetRow, String?)> rows;

  /// Fits the longest code, NONVAT.
  static const _codeWidth = 64.0;
  static const _statusWidth = 100.0;
  static const _leastNameWidth = 110.0;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final theme = Theme.of(context);
      final scale = MediaQuery.textScalerOf(context).scale(1);
      final stacked =
          box.maxWidth -
              2 * AppSpacing.s16 -
              (_codeWidth + _statusWidth) * scale -
              AppSpacing.s8 <
          _leastNameWidth;
      final head = theme.textTheme.labelMedium?.copyWith(
        fontWeight: FontWeight.w600,
        color: theme.colorScheme.onSurfaceVariant,
      );
      const padding = EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s8,
      );
      return GroupedListCard(
        dividerIndent: 0,
        children: [
          if (!stacked)
            // Each row is read as a whole, so the header is for the eye.
            ExcludeSemantics(
              child: ColoredBox(
                color: theme.colorScheme.surfaceContainer,
                child: Padding(
                  padding: padding,
                  child: Row(
                    children: [
                      SizedBox(
                        width: _codeWidth * scale,
                        child: Text('Code', style: head),
                      ),
                      Expanded(child: Text('Name and details', style: head)),
                      const SizedBox(width: AppSpacing.s8),
                      Text('Saved status', style: head),
                    ],
                  ),
                ),
              ),
            ),
          for (final (row, status) in rows)
            MergeSemantics(
              child: Padding(
                padding: padding,
                child: _cells(theme, row, status, scale, stacked: stacked),
              ),
            ),
        ],
      );
    },
  );

  Widget _cells(
    ThemeData theme,
    TaxPresetRow row,
    String? status,
    double scale, {
    required bool stacked,
  }) {
    final code = Text(
      row.code,
      style: theme.textTheme.labelMedium?.copyWith(
        fontWeight: FontWeight.w600,
        color: theme.colorScheme.onSurfaceVariant,
      ),
    );
    final name = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(row.name, style: AppTypography.rowTitle(theme)),
        Text(row.detail, style: AppTypography.helper(theme)),
      ],
    );
    final pill = StatusPill(
      status == null ? 'Will add' : 'Already saved · $status',
      tone: StatusTone.tag,
    );
    if (stacked) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          code,
          const SizedBox(height: AppSpacing.s4),
          name,
          const SizedBox(height: AppSpacing.s8),
          pill,
        ],
      );
    }
    return Row(
      children: [
        SizedBox(width: _codeWidth * scale, child: code),
        Expanded(child: name),
        const SizedBox(width: AppSpacing.s8),
        ConstrainedBox(
          constraints: BoxConstraints(maxWidth: _statusWidth * scale),
          child: pill,
        ),
      ],
    );
  }
}

class _PresetMismatch implements Exception {
  const _PresetMismatch(this.codes);

  final String codes;
}
