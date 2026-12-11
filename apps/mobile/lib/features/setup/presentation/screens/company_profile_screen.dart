import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/features/setup/data/company_logo.dart';
import 'package:mobile/features/setup/data/company_profile.dart';
import 'package:mobile/features/setup/data/registered_tax.dart';
import 'package:mobile/features/setup/presentation/providers/company_profile_provider.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/widgets/company_logo_section.dart';
import 'package:mobile/features/setup/presentation/widgets/registered_taxes_section.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// A field the screen edits: its server key and label, and its kind.
class CompanyField {
  const CompanyField(
    this.key,
    this.label, {
    this.hint,
    this.choices,
    this.keyboard = TextInputType.text,
  });

  final String key;
  final String label;
  final String? hint;

  /// A `YYYY-MM-DD` date, picked from a calendar or typed.
  bool get isDate => keyboard == TextInputType.datetime;

  /// (value sent, label shown); `null` for free text.
  final List<(String, String)>? choices;
  final TextInputType keyboard;
}

/// The single-value fields: identity and registration (SET-1, M16 part 1),
/// permits and tax relief (SET-2, M16 part 2). Registered taxes and the logo
/// have their own sections.
const companySections = <(String, List<CompanyField>)>[
  (
    'Identity',
    [
      CompanyField('legalName', 'Name of taxpayer (legal name)'),
      CompanyField('tradeName', 'Trade name'),
      CompanyField(
        'tin',
        'TIN',
        hint: '9 digits, for example 123-456-701.',
        keyboard: TextInputType.number,
      ),
      CompanyField(
        'branchCode',
        'Branch code',
        hint: '5 digits (TIN suffix). Use 00000 for the head office.',
        keyboard: TextInputType.number,
      ),
    ],
  ),
  (
    'Registration',
    [
      CompanyField(
        'tinIssuanceDate',
        'TIN issuance date',
        hint: 'YYYY-MM-DD',
        keyboard: TextInputType.datetime,
      ),
      CompanyField(
        'registeringOffice',
        'Registering office',
        choices: [('Head office', 'Head office'), ('Branch', 'Branch')],
      ),
      CompanyField('rdoCode', 'Revenue district office (RDO) code'),
      CompanyField(
        'birCertificateOfRegistrationNo',
        'Certificate of registration (COR) number',
      ),
      CompanyField('taxpayerType', 'Taxpayer type'),
      CompanyField(
        'vatTaxpayerClassification',
        'Taxpayer size',
        choices: [
          ('micro', 'Micro'),
          ('small', 'Small'),
          ('medium', 'Medium'),
          ('large', 'Large'),
        ],
      ),
      CompanyField(
        'businessRegistrationDate',
        'Business registration date',
        hint: 'YYYY-MM-DD, not after today',
        keyboard: TextInputType.datetime,
      ),
      CompanyField('psicCode', 'PSIC code'),
      CompanyField('businessRegistrationCategory', 'Business category'),
      CompanyField('dtiPsicDescriptor', 'Line of business'),
    ],
  ),
  (
    'Address and contact',
    [
      CompanyField('businessAddress', 'Registered address'),
      CompanyField('zipCode', 'ZIP code', keyboard: TextInputType.number),
      CompanyField(
        'registeredEmail',
        'Registered email',
        keyboard: TextInputType.emailAddress,
      ),
      CompanyField(
        'registeredPhone',
        'Registered phone',
        keyboard: TextInputType.phone,
      ),
    ],
  ),
  (
    'Tax status and issuing scope',
    [
      CompanyField(
        'businessTaxRegime',
        'VAT status',
        choices: [('vat', 'VAT registered'), ('non_vat', 'Non-VAT')],
      ),
      CompanyField(
        'issuingScope',
        'Issuing scope',
        choices: [
          ('Goods', 'Goods'),
          ('Service', 'Service'),
          ('Goods and Services', 'Goods and Services'),
        ],
      ),
    ],
  ),
  (
    'Permits',
    [
      CompanyField('eInvoicePermitNo', 'E-invoice permit number'),
      CompanyField(
        'eInvoicePermitIssuedAt',
        'Permit date issued',
        hint: 'YYYY-MM-DD, needs the permit number',
        keyboard: TextInputType.datetime,
      ),
      CompanyField(
        'eInvoicePermitValidUntil',
        'Permit valid until',
        hint: 'YYYY-MM-DD, not before the date issued',
        keyboard: TextInputType.datetime,
      ),
      CompanyField('ptuAccreditationNo', 'Permit to use (PTU) number'),
    ],
  ),
  (
    'Tax relief',
    [
      CompanyField(
        'taxRelief',
        'Availing of tax relief',
        choices: [('yes', 'Yes'), ('no', 'No')],
      ),
      CompanyField(
        'taxReliefDetails',
        'Tax relief details or legal basis',
        hint: 'Required when availing of tax relief',
      ),
    ],
  ),
];

/// The fields the server cannot store until its database is updated.
const _permitColumns = {
  'eInvoicePermitNo',
  'eInvoicePermitIssuedAt',
  'eInvoicePermitValidUntil',
};

final _allFields = [for (final (_, fields) in companySections) ...fields];

/// The saved value of a choice field, matched to one of its choices the way
/// the server reads it (case, `_` and `-` ignored); empty when none matches.
String choiceValue(CompanyField field, String saved) {
  String norm(String v) =>
      v.toLowerCase().replaceAll(RegExp(r'[_-]+'), ' ').trim();
  final target = norm(saved);
  if (field.key == 'businessTaxRegime') {
    if (target.startsWith('non')) return 'non_vat';
    if (target.startsWith('vat')) return 'vat';
  }
  if (field.key == 'issuingScope') {
    if (target.contains('goods') && target.contains('service')) {
      return 'Goods and Services';
    }
    if (target.startsWith('goods')) return 'Goods';
    if (target.startsWith('service')) return 'Service';
  }
  for (final (value, label) in field.choices!) {
    if (norm(value) == target || norm(label) == target) return value;
  }
  return '';
}

/// Company Profile (M16): identity and registration (SET-1), permits, tax
/// relief, registered taxes and logo (SET-2).
class CompanyProfileScreen extends ConsumerWidget {
  const CompanyProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.grant(GrantRoutes.companyProfile)) {
      return const StateView(ViewState.denied);
    }
    final profile = ref.watch(companyProfileProvider);
    return switch (profile) {
      AsyncData(:final value) => _CompanyProfileForm(
        // A new workspace is a new form: nothing typed for another company
        // survives a switch (RF-2, P03).
        key: ValueKey(workspace),
        profile: value,
      ),
      AsyncError(:final error) => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(companyProfileProvider),
      ),
      _ => const StateView(ViewState.loading),
    };
  }
}

class _CompanyProfileForm extends ConsumerStatefulWidget {
  const _CompanyProfileForm({super.key, required this.profile});

  final CompanyProfile profile;

  @override
  ConsumerState<_CompanyProfileForm> createState() =>
      _CompanyProfileFormState();
}

class _CompanyProfileFormState extends ConsumerState<_CompanyProfileForm> {
  late final Map<String, TextEditingController> _text;
  late final Map<String, String> _choice;
  late Map<String, String> _saved;
  final _errors = <String, String>{};
  String? _banner;

  /// The banner speaks of field errors, so it goes when they are fixed.
  bool _fieldBanner = false;

  /// Each field's text as last seen, so a focus or selection change is not
  /// read as an edit.
  final _lastText = <String, String>{};
  final _fieldKeys = <String, GlobalKey>{
    for (final field in _allFields) field.key: GlobalKey(),
  };
  final _focus = <String, FocusNode>{
    for (final field in _allFields) field.key: FocusNode(),
  };
  final _scroll = ScrollController();
  bool _justSaved = false;
  bool _busy = false;

  /// The intent's key, kept until the server answers (P08, P09).
  String? _key;

  late List<RegisteredTax> _taxes;
  late String _savedTaxes;
  late String _logo;
  late String _savedLogo;
  Uint8List? _pickedLogo;
  String? _logoMessage;
  bool _uploading = false;

  @override
  void initState() {
    super.initState();
    _saved = _valuesOf(widget.profile);
    _taxes = parseRegisteredTaxes(widget.profile.text('registeredTaxTypes'));
    _savedTaxes = encodeRegisteredTaxes(_taxes);
    _logo = _savedLogo = widget.profile.text('logoUrl');
    _text = {
      for (final field in _allFields)
        if (field.choices == null)
          field.key: TextEditingController(text: _saved[field.key])
            ..addListener(() => _edited(field.key)),
    };
    for (final entry in _text.entries) {
      _lastText[entry.key] = entry.value.text;
    }
    _choice = {
      for (final field in _allFields)
        if (field.choices != null) field.key: _saved[field.key]!,
    };
  }

  Map<String, String> _valuesOf(CompanyProfile profile) => {
    for (final field in _allFields)
      field.key: field.choices == null
          ? profile.text(field.key)
          : choiceValue(field, profile.text(field.key)),
  };

  void _changed() => setState(() {
    _justSaved = false;
    // A new edit is a new intent.
    _key = null;
  });

  /// The TIN and its suffix are one number: an edit to either clears both
  /// fields' errors (R2-F1, U4).
  static const _paired = {'tin': 'branchCode', 'branchCode': 'tin'};

  void _edited(String key) {
    final text = _text[key]!.text;
    if (_lastText[key] == text) return;
    _lastText[key] = text;
    _clearFieldError(key);
    _changed();
  }

  void _clearFieldError(String key) {
    final removed = _errors.remove(key) != null;
    final pairedRemoved =
        _paired[key] != null && _errors.remove(_paired[key]) != null;
    if ((removed || pairedRemoved) && _errors.isEmpty && _fieldBanner) {
      _banner = null;
      _fieldBanner = false;
    }
  }

  /// Brings the first field in error into view and focuses it (U3).
  Future<void> _showFirstError() async {
    final first = _allFields
        .map((f) => f.key)
        .where(_errors.containsKey)
        .firstOrNull;
    if (first == null || !_scroll.hasClients) return;
    var target = _fieldKeys[first]!.currentContext;
    if (target == null) {
      // Not built yet: walk down the list until it is.
      _scroll.jumpTo(0);
      for (var i = 0; i < 40 && target == null && mounted; i++) {
        await WidgetsBinding.instance.endOfFrame;
        target = _fieldKeys[first]!.currentContext;
        if (target != null) break;
        final position = _scroll.position;
        if (position.pixels >= position.maxScrollExtent) break;
        _scroll.jumpTo(
          (position.pixels + position.viewportDimension * 0.8).clamp(
            0,
            position.maxScrollExtent,
          ),
        );
      }
    }
    if (target == null || !target.mounted || !mounted) return;
    await Scrollable.ensureVisible(target, alignment: 0.1);
    if (mounted) _focus[first]?.requestFocus();
  }

  @override
  void dispose() {
    for (final controller in _text.values) {
      controller.dispose();
    }
    for (final node in _focus.values) {
      node.dispose();
    }
    _scroll.dispose();
    super.dispose();
  }

  Map<String, String> get _current => {
    for (final field in _allFields)
      field.key: field.choices == null
          ? _text[field.key]!.text.trim()
          : _choice[field.key]!,
  };

  bool get _dirty {
    final current = _current;
    return _allFields.any((f) => current[f.key] != (_saved[f.key] ?? '')) ||
        encodeRegisteredTaxes(_taxes) != _savedTaxes ||
        _logo != _savedLogo;
  }

  void _setTaxes(List<RegisteredTax> rows) {
    // A refusal names a row by position, which no longer holds after a
    // removal.
    if (rows.length != _taxes.length) {
      _errors.removeWhere((key, _) => key.startsWith('registeredTaxTypes'));
    }
    _taxes = rows;
    _changed();
  }

  Future<void> _uploadLogo(
    Future<Uint8List?> Function(LogoPicker picker) pick,
  ) async {
    if (_uploading) return;
    final workspace = ref.read(currentWorkspaceProvider);
    final picker = ref.read(logoPickerProvider);
    final repository = ref.read(companyLogoRepositoryProvider);
    setState(() {
      _uploading = true;
      _logoMessage = null;
    });
    try {
      final bytes = await pick(picker);
      if (bytes == null || !_stillHere(workspace)) return;
      // Checked here, so a refused file sends nothing.
      final file = checkLogo(bytes);
      final url = await repository.upload(
        file,
        stillHere: () => _stillHere(workspace),
      );
      if (url == null || !_stillHere(workspace)) return;
      _logo = url;
      _pickedLogo = file.bytes;
      _changed();
    } on LogoProblem catch (problem) {
      if (mounted) setState(() => _logoMessage = problem.message);
    } on DioException catch (error) {
      if (error.error is StaleContextResponse || !_stillHere(workspace)) return;
      setState(() => _logoMessage = _logoFailure(error));
    } on MalformedLogoAnswer {
      if (mounted) {
        setState(() => _logoMessage = 'The logo was not uploaded. Try again.');
      }
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  String _logoFailure(DioException error) {
    if (error.error is WritesPaused) {
      return 'Not uploaded: $checkingAccessReason';
    }
    return switch (error.response?.statusCode) {
      403 =>
        'Not uploaded. The server did not accept this upload for your account '
            'in this workspace.',
      413 =>
        'Not uploaded. The server\u2019s upload limit was reached. Use a '
            'smaller image or try again in a minute.',
      429 => 'Too many uploads are running. Wait a moment, then try again.',
      _ => 'The logo was not uploaded. Check your connection and try again.',
    };
  }

  Future<void> _save() async {
    if (_busy) return;
    final workspace = ref.read(currentWorkspaceProvider);
    final fields = _current;
    // Taxes and logo are always sent: the loaded record still holds what was
    // there before an earlier save on this screen.
    final taxes = _taxes;
    final logo = _logo;
    final edits = {
      ...fields,
      // A nine-digit TIN is sent with its branch code as the full TIN
      // (R2-F3). The screen keeps showing what was loaded.
      'tin': composedTin(fields['tin'] ?? '', fields['branchCode'] ?? ''),
      'registeredTaxTypes': encodeRegisteredTaxes(taxes),
      'logoUrl': logo,
    };
    final problems = companyFieldProblems(fields);
    if (problems.isNotEmpty) {
      // Caught here, so nothing is sent (R2-F2).
      setState(() {
        _errors
          ..clear()
          ..addAll(problems);
        _banner = companySaveBanner(problems.length);
        _fieldBanner = true;
      });
      WidgetsBinding.instance.addPostFrameCallback((_) => _showFirstError());
      return;
    }
    setState(() {
      _busy = true;
      _banner = null;
      _fieldBanner = false;
      _errors.clear();
    });
    final key = _key ??= newIdempotencyKey();
    try {
      await ref
          .read(companyProfileRepositoryProvider)
          .save(widget.profile.draft(edits), key: key);
      if (!_stillHere(workspace)) return;
      _key = null;
      setState(() {
        _saved = fields;
        // The server drops rows nothing was typed in.
        _taxes = [
          for (final row in taxes)
            if (!row.blank) row,
        ];
        _savedTaxes = encodeRegisteredTaxes(_taxes);
        _savedLogo = logo;
        _justSaved = true;
      });
      // What the server now says about readiness (WSP-3).
      ref.invalidate(setupReadinessProvider);
    } on DioException catch (error) {
      // An answer for another workspace is discarded; that form is gone
      // (RF-2).
      if (error.error is StaleContextResponse || !_stillHere(workspace)) return;
      final refused = companyProfileRefusalOf(error);
      final (field, message) = refused == null
          ? (null, '')
          : companyRefusalTarget(
              refused,
              tin: fields['tin'] ?? '',
              branchCode: fields['branchCode'],
            );
      final refusal = refused == null
          ? null
          : CompanyProfileRefused(message, field: field);
      setState(() {
        if (!responseLost(error)) _key = null;
        if (refusal != null &&
            (_allFields.any((f) => f.key == refusal.field) ||
                (refusal.field?.startsWith('registeredTaxTypes') ?? false))) {
          _errors[refusal.field!] = refusal.message;
          _banner = companySaveBanner(1);
          _fieldBanner = true;
          WidgetsBinding.instance.addPostFrameCallback(
            (_) => _showFirstError(),
          );
        } else if (refusal != null) {
          // Not matched to a field: never say "highlighted" (U3).
          _banner = companySaveBanner(0, unmapped: refusal.message);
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
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  bool _stillHere(Object? workspace) =>
      mounted && ref.read(currentWorkspaceProvider) == workspace;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final access = ref.watch(accessProvider).value!;
    final availability = actionAvailability(
      access,
      Capability.setupCompanyManage,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    final canEdit = availability == ActionAvailability.enabled && !_busy;
    final managed = widget.profile.managed;
    final canChange =
        availability != ActionAvailability.hidden &&
        availability != ActionAvailability.readOnly;
    final databaseNotice = widget.profile.text('databaseUpdateNotice');
    final dirty = _dirty;
    return UnsavedChangesGuard(
      dirty: canChange && dirty,
      formName: 'company profile',
      child: ListView(
        controller: _scroll,
        padding: const EdgeInsets.all(16),
        children: [
          Semantics(
            header: true,
            child: Text(
              'Company Profile',
              style: theme.textTheme.headlineSmall,
            ),
          ),
          const SizedBox(height: 4),
          Semantics(
            liveRegion: true,
            child: Text(
              dirty
                  ? 'Unsaved changes'
                  : _justSaved
                  ? 'Saved'
                  : 'All changes saved',
              style: theme.textTheme.labelLarge?.copyWith(
                color: dirty ? theme.colorScheme.tertiary : null,
              ),
            ),
          ),
          if (availability != ActionAvailability.enabled) ...[
            const SizedBox(height: 8),
            Text(
              disabledReason(availability) ??
                  'Your account can view this profile but not change it.',
              style: theme.textTheme.bodySmall,
            ),
          ],
          if (widget.profile.empty) ...[
            const SizedBox(height: 8),
            const Text(
              'No company profile is saved for this workspace yet. Saving '
              'creates it.',
            ),
          ],
          for (final (title, fields) in companySections) ...[
            const SizedBox(height: 24),
            Semantics(
              header: true,
              child: Text(title, style: theme.textTheme.titleMedium),
            ),
            if (title == 'Permits' && databaseNotice.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(databaseNotice, style: theme.textTheme.bodySmall),
            ],
            for (final field in fields) ...[
              const SizedBox(height: 12),
              field.isDate
                  ? CalendarDateField(
                      label: field.label,
                      fieldKey: _fieldKeys[field.key],
                      focusNode: _focus[field.key],
                      controller: _text[field.key],
                      enabled:
                          canEdit &&
                          (databaseNotice.isEmpty ||
                              !_permitColumns.contains(field.key)),
                      helperText: field.hint,
                      helperMaxLines: 2,
                      errorText: _errors[field.key],
                      errorMaxLines: 3,
                      clearable: true,
                    )
                  : field.choices == null
                  ? TextFormField(
                      key: _fieldKeys[field.key],
                      focusNode: _focus[field.key],
                      controller: _text[field.key],
                      enabled:
                          canEdit &&
                          (databaseNotice.isEmpty ||
                              !_permitColumns.contains(field.key)),
                      keyboardType: field.keyboard,
                      decoration: InputDecoration(
                        labelText: field.label,
                        helperText: field.hint,
                        helperMaxLines: 2,
                        errorText: _errors[field.key],
                        errorMaxLines: 3,
                        border: const OutlineInputBorder(),
                      ),
                    )
                  : DropdownButtonFormField<String>(
                      key: _fieldKeys[field.key],
                      focusNode: _focus[field.key],
                      initialValue: _choice[field.key]!.isEmpty
                          ? null
                          : _choice[field.key],
                      isExpanded: true,
                      decoration: InputDecoration(
                        labelText: field.label,
                        errorText: _errors[field.key],
                        errorMaxLines: 3,
                        border: const OutlineInputBorder(),
                      ),
                      items: [
                        for (final (value, label) in field.choices!)
                          DropdownMenuItem(value: value, child: Text(label)),
                      ],
                      onChanged: canEdit
                          ? (value) => setState(() {
                              _choice[field.key] = value ?? '';
                              _clearFieldError(field.key);
                              _justSaved = false;
                              _key = null;
                            })
                          : null,
                    ),
            ],
          ],
          const SizedBox(height: 24),
          RegisteredTaxesSection(
            rows: _taxes,
            errors: _errors,
            enabled: canEdit,
            canChange: canChange,
            onChanged: _setTaxes,
            onAdd: () =>
                _setTaxes([..._taxes, RegisteredTax(id: newIdempotencyKey())]),
          ),
          const SizedBox(height: 24),
          CompanyLogoSection(
            url: _logo,
            picked: _pickedLogo,
            enabled: canEdit,
            canChange: canChange,
            uploading: _uploading,
            message: _logoMessage,
            onChooseFile: () => _uploadLogo((picker) => picker.chooseFile()),
            onChoosePhoto: () => _uploadLogo((picker) => picker.choosePhoto()),
            onRemove: () {
              _logo = '';
              _pickedLogo = null;
              _logoMessage = null;
              _changed();
            },
          ),
          const SizedBox(height: 24),
          Semantics(
            header: true,
            child: Text(
              'Software and provider',
              style: theme.textTheme.titleMedium,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Managed by the platform. Read-only.',
            style: theme.textTheme.bodySmall,
          ),
          for (final (key, label) in const [
            ('softwareName', 'Software name'),
            ('softwareVersion', 'Software version'),
            ('posSupplierAccreditationNo', 'Supplier accreditation number'),
          ])
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(label),
              subtitle: Text(
                (managed[key] ?? '').isEmpty ? 'Not set' : managed[key]!,
              ),
            ),
          if (_banner case final banner?) ...[
            const SizedBox(height: 8),
            Semantics(
              container: true,
              liveRegion: true,
              child: Text(
                banner,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.error,
                ),
              ),
            ),
          ],
          const SizedBox(height: 16),
          if (canChange)
            FilledButton(
              onPressed: canEdit && dirty && !_uploading ? _save : null,
              child: Text(_busy ? 'Saving…' : 'Save company profile'),
            ),
          const SizedBox(height: 24),
        ],
      ),
    );
  }
}
