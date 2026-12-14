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
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.grant(GrantRoutes.taxConfiguration)) {
      return const StateView(ViewState.denied);
    }
    final availability = actionAvailability(
      access,
      Capability.setupTaxManage,
      revalidation: ref.watch(resumeRevalidationProvider),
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

  /// UIUX-P5: the filter line stays above the list, the codes are one
  /// hairline group of flat rows with the rate at the right, and the one
  /// primary action sits in the bar under the list. A company has a handful
  /// of codes, so there is no search.
  Widget _list(List<TaxConfiguration> all, ActionAvailability availability) {
    final theme = Theme.of(context);
    final shown = all.where((t) => _showArchived || t.active).toList();
    final offered =
        availability != ActionAvailability.hidden &&
        availability != ActionAvailability.readOnly;
    final enabled = availability == ActionAvailability.enabled;
    final reason = enabled
        ? null
        : disabledReason(availability) ??
              'Your account can view tax settings but not change them.';
    // With nothing to list, the empty card carries the one Add button.
    final empty = shown.isEmpty;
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
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s16,
              0,
              AppSpacing.s16,
              AppSpacing.s4,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                SetupFilterLine(
                  chips: [
                    SetupFilterToggle(
                      label: 'Show archived',
                      value: _showArchived,
                      onChanged: (value) =>
                          setState(() => _showArchived = value),
                    ),
                  ],
                ),
                Semantics(
                  liveRegion: true,
                  container: true,
                  child: Text(
                    countNoun(shown.length, 'tax code'),
                    style: theme.textTheme.bodySmall,
                  ),
                ),
              ],
            ),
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
                  if (empty)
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
                      children: [for (final tax in shown) _row(tax)],
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _row(TaxConfiguration tax) => EntityRowTile(
    icon: Icons.percent,
    title: '${tax.code} · ${tax.name}',
    subtitle: tax.taxType,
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

const _textFields = <(String, String, TextInputType)>[
  ('code', 'Tax code', TextInputType.text),
  ('name', 'Tax name', TextInputType.text),
  ('rate', 'Rate (%)', TextInputType.numberWithOptions(decimal: true)),
  ('effectiveFrom', 'Effective from', TextInputType.datetime),
  ('effectiveTo', 'Effective to (optional)', TextInputType.datetime),
  ('discountVatRule', 'Discount VAT rule', TextInputType.text),
  ('taxNotes', 'Notes', TextInputType.multiline),
];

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

  @override
  void initState() {
    super.initState();
    final t = _saved;
    final nonVat = widget.sellerVatRegistrationType == 'non_vat';
    _text = {
      for (final (key, _, _) in _textFields)
        key: TextEditingController(
          text: t == null
              ? switch (key) {
                  'rate' => nonVat ? '0.0000' : '12.0000',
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
  }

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
      for (final label in taxTreatments)
        if (allowed.contains(label) || label == saved) label,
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
          _banner = 'Not saved. Check the highlighted field.';
        } else if (refusal != null) {
          _banner = 'Not saved: ${refusal.message}';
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
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  bool _stillHere(Object? workspace) =>
      mounted && ref.read(currentWorkspaceProvider) == workspace;

  Future<void> _save() async {
    final values = _values;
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
        : actionAvailability(
            access,
            Capability.setupTaxManage,
            revalidation: ref.watch(resumeRevalidationProvider),
          );
    final canEdit = availability == ActionAvailability.enabled && !_busy;
    final saved = _saved;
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
          FormSection(
            title: 'Code',
            children: [
              for (final key in const ['code', 'name', 'taxNotes'])
                _field(key, canEdit),
            ],
          ),
          FormSection(
            title: 'Treatment',
            children: [
              _choice(
                'Treatment',
                'taxType',
                _taxType,
                _treatmentOptions,
                canEdit,
                (v) => _taxType = v,
              ),
              _field('rate', canEdit),
              _field('discountVatRule', canEdit),
            ],
          ),
          FormSection(
            title: 'Validity',
            children: [
              _field('effectiveFrom', canEdit),
              _field('effectiveTo', canEdit),
              _choice(
                'Default tax code',
                'isDefault',
                _isDefault,
                const ['No', 'Yes'],
                canEdit,
                (v) => _isDefault = v,
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _field(String key, bool canEdit) {
    final (_, label, keyboard) = _textFields.firstWhere((f) => f.$1 == key);
    if (keyboard == TextInputType.datetime) {
      return CalendarDateField(
        label: label,
        controller: _text[key]!,
        enabled: canEdit,
        clearable: key == 'effectiveTo',
        errorText: _errors[key],
        errorMaxLines: 3,
        onChanged: (_) => _clearError(key),
      );
    }
    return TextFormField(
      controller: _text[key],
      enabled: canEdit,
      keyboardType: keyboard,
      onChanged: (_) => _clearError(key),
      maxLines: key == 'taxNotes' ? null : 1,
      decoration: InputDecoration(
        labelText: label,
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
    void Function(String) set,
  ) => DropdownButtonFormField<String>(
    initialValue: value,
    isExpanded: true,
    decoration: InputDecoration(
      labelText: label,
      errorText: _errors[key],
      errorMaxLines: 3,
      border: const OutlineInputBorder(),
    ),
    items: [
      for (final option in options)
        DropdownMenuItem(value: option, child: Text(option)),
    ],
    onChanged: enabled
        ? (v) => setState(() {
            set(v ?? value);
            _key = null;
          })
        : null,
  );
}
