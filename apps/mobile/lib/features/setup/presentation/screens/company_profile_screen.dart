import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/company_logo.dart';
import 'package:mobile/features/setup/data/company_profile.dart';
import 'package:mobile/features/setup/data/company_readiness.dart';
import 'package:mobile/features/setup/data/registered_tax.dart';
import 'package:mobile/features/setup/presentation/providers/company_profile_provider.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/widgets/company_attention_list.dart';
import 'package:mobile/features/setup/presentation/widgets/company_logo_section.dart';
import 'package:mobile/features/setup/presentation/widgets/registered_taxes_section.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_footer.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_step_scope.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// A field the screen edits: its server key and label, and its kind.
class CompanyField {
  const CompanyField(
    this.key,
    this.label, {
    this.hint,
    this.hintMaxLines = 2,
    this.choices,
    this.keyboard = TextInputType.text,
    this.maxLines = 1,
  });

  /// More than one: the field grows as the text wraps.
  final int maxLines;

  final String key;
  final String label;
  final String? hint;

  /// The lines [hint] may take before it is cut.
  final int hintMaxLines;

  /// A `YYYY-MM-DD` date, picked from a calendar.
  bool get isDate => keyboard == TextInputType.datetime;

  /// (value sent, label shown); `null` for free text.
  final List<(String, String)>? choices;
  final TextInputType keyboard;
}

/// An old reference kept for companies that have one saved (RON-371).
const _legacyCorKey = 'birCertificateOfRegistrationNo';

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
    'Address and contact',
    [
      CompanyField(
        'businessAddress',
        'Registered address',
        keyboard: TextInputType.streetAddress,
        maxLines: 3,
      ),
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
    'Registration',
    [
      CompanyField(
        'tinIssuanceDate',
        'TIN issuance date',
        keyboard: TextInputType.datetime,
      ),
      CompanyField(
        'registeringOffice',
        'Registering office',
        choices: [('Head office', 'Head office'), ('Branch', 'Branch')],
      ),
      CompanyField('rdoCode', 'Revenue district office (RDO) code'),
      // RON-371: the web's words. Shown only while one is saved.
      CompanyField(
        _legacyCorKey,
        'Legacy COR reference (optional)',
        hint:
            'An existing reference saved with this profile. Clear any '
            'placeholder, or keep the actual reference if available. This is '
            'not required from your certificate.',
        hintMaxLines: 12,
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
        hint: 'Not after today',
        keyboard: TextInputType.datetime,
      ),
      CompanyField('psicCode', 'PSIC code'),
      CompanyField('businessRegistrationCategory', 'Business category'),
      CompanyField('dtiPsicDescriptor', 'Line of business'),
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
        hint: 'Needs the permit number',
        keyboard: TextInputType.datetime,
      ),
      CompanyField(
        'eInvoicePermitValidUntil',
        'Permit valid until',
        hint: 'Not before the date issued',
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

/// The groups in the order the screen shows them (UIUX-P5): tax relief sits
/// with registration and tax, above the permits.
const _shownOrder = [
  'Identity',
  'Address and contact',
  'Registration',
  'Tax status and issuing scope',
  'Tax relief',
  'Permits',
];

final _shownFields = [
  for (final title in _shownOrder)
    ...companySections.firstWhere((s) => s.$1 == title).$2,
];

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
    'registeredTaxTypes': GlobalKey(),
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
    // The first on screen: the sections' order, top to bottom.
    final first = _shownFields
        .map((f) => f.key)
        .where(_errors.containsKey)
        .firstOrNull;
    if (first == null || !_scroll.hasClients) return;
    if (_banner case final banner?) {
      // The banner is at the top of the form, maybe out of view.
      final label = _allFields.firstWhere((f) => f.key == first).label;
      SemanticsService.sendAnnouncement(
        View.of(context),
        '$banner $label',
        Directionality.of(context),
      );
    }
    await _showField(first);
  }

  /// Brings the field [first] into view and focuses it.
  Future<void> _showField(String first) async {
    if (!_scroll.hasClients) return;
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

  /// True once the server has taken the profile.
  Future<bool> _save() async {
    if (_busy) return false;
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
      return false;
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
      if (!_stillHere(workspace)) return false;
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
      return true;
    } on DioException catch (error) {
      // An answer for another workspace is discarded; that form is gone
      // (RF-2).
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
      // No field to jump to: the banner at the top says why.
      if (_banner != null && !_fieldBanner && _scroll.hasClients) {
        _scroll.jumpTo(0);
      }
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// RON-318: how to bring an issue's field into view, or `null` when the
  /// screen has no field for it.
  VoidCallback? _attentionTarget(String key) =>
      _fieldKeys.containsKey(key) ? () => _showField(key) : null;

  bool _stillHere(Object? workspace) =>
      mounted && ref.read(currentWorkspaceProvider) == workspace;

  /// The web's rule for the legacy COR reference (RON-371): shown while one
  /// is saved or typed, so it stays while it is being cleared and goes once
  /// the cleared profile is saved. Hidden, its blank value is still sent. A
  /// refusal always has its field to show on.
  bool _shown(CompanyField field) =>
      field.key != _legacyCorKey ||
      (_saved[field.key] ?? '').trim().isNotEmpty ||
      _text[field.key]!.text.trim().isNotEmpty ||
      _errors.containsKey(field.key);

  Widget _field(
    CompanyField field, {
    required bool canEdit,
    required String databaseNotice,
    int errorMaxLines = 3,
    int? helperLines,
  }) {
    final helperMaxLines = helperLines ?? field.hintMaxLines;
    final enabled =
        canEdit &&
        (databaseNotice.isEmpty || !_permitColumns.contains(field.key));
    if (field.isDate) {
      return CalendarDateField(
        label: field.label,
        fieldKey: _fieldKeys[field.key],
        focusNode: _focus[field.key],
        controller: _text[field.key],
        enabled: enabled,
        helperText: field.hint,
        helperMaxLines: helperMaxLines,
        errorText: _errors[field.key],
        errorMaxLines: errorMaxLines,
        clearable: true,
      );
    }
    final decoration = InputDecoration(
      labelText: field.label,
      helperText: field.hint,
      helperMaxLines: helperMaxLines,
      errorText: _errors[field.key],
      errorMaxLines: errorMaxLines,
      border: const OutlineInputBorder(),
    );
    if (field.choices == null) {
      return TextFormField(
        key: _fieldKeys[field.key],
        focusNode: _focus[field.key],
        controller: _text[field.key],
        enabled: enabled,
        keyboardType: field.keyboard,
        minLines: 1,
        maxLines: field.maxLines,
        textInputAction: field.maxLines > 1 ? TextInputAction.next : null,
        decoration: decoration,
      );
    }
    return DropdownButtonFormField<String>(
      key: _fieldKeys[field.key],
      focusNode: _focus[field.key],
      initialValue: _choice[field.key]!.isEmpty ? null : _choice[field.key],
      isExpanded: true,
      decoration: decoration,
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
    );
  }

  /// The fields of one [companySections] group. The TIN and its branch code
  /// are one number, so they share a row where both fit: at least
  /// [_pairWidth] of room and text no larger than 1.3x. Narrower, they
  /// stack, so neither label nor hint is squeezed.
  List<Widget> _group(
    String title, {
    required bool canEdit,
    required String databaseNotice,
  }) {
    final fields = companySections.firstWhere((s) => s.$1 == title).$2;
    Widget single(CompanyField field) =>
        _field(field, canEdit: canEdit, databaseNotice: databaseNotice);
    Widget part(String key, int flex) => Expanded(
      flex: flex,
      child: _field(
        fields.firstWhere((f) => f.key == key),
        canEdit: canEdit,
        databaseNotice: databaseNotice,
        errorMaxLines: 6,
        helperLines: 6,
      ),
    );
    return [
      for (final field in fields)
        if (field.key == 'tin')
          LayoutBuilder(
            builder: (context, box) {
              final paired =
                  box.maxWidth >= _pairWidth &&
                  MediaQuery.textScalerOf(context).scale(1) <= 1.3;
              if (!paired) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    single(field),
                    const SizedBox(height: AppSpacing.s16),
                    single(fields.firstWhere((f) => f.key == 'branchCode')),
                  ],
                );
              }
              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  part('tin', 3),
                  const SizedBox(width: AppSpacing.s12),
                  part('branchCode', 2),
                ],
              );
            },
          )
        else if (field.key != 'branchCode' && _shown(field))
          single(field),
    ];
  }

  /// The room a section needs to hold the TIN and its branch code side by
  /// side: a 390 dp phone has it, a 360 dp one stacks them.
  static const double _pairWidth = 320;

  /// A label inside a section, above the fields it names.
  Widget _subheading(String title) => Padding(
    padding: const EdgeInsets.only(top: AppSpacing.s8),
    child: Semantics(
      header: true,
      child: Text(title, style: AppTypography.groupLabel(Theme.of(context))),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final access = ref.watch(accessProvider).value!;
    final availability = queueableAvailability(
      access,
      Capability.setupCompanyManage,
      ref.watch(resumeRevalidationProvider),
    );
    final canEdit = availability == ActionAvailability.enabled && !_busy;
    final managed = widget.profile.managed;
    final canChange =
        availability != ActionAvailability.hidden &&
        availability != ActionAvailability.readOnly;
    final databaseNotice = widget.profile.text('databaseUpdateNotice');
    final dirty = _dirty;
    // RON-333: in the first-run wizard its "Save and Continue" saves.
    final wizard = SetupStepScope.maybeOf(context);
    wizard
      ?..save = _save
      ..canSave = canEdit && !_uploading
      ..dirty = dirty;
    // RON-318: what the web lists as needing attention, for the values now on
    // the screen.
    final values = _current;
    final issues = companyReadinessIssues(
      fields: values,
      tin: composedTin(values['tin'] ?? '', values['branchCode'] ?? ''),
      status: widget.profile.text('status'),
      taxes: _taxes,
    );
    final status = dirty
        ? 'Unsaved changes'
        : _justSaved
        ? 'Saved'
        : 'All changes saved';
    List<Widget> group(String title) =>
        _group(title, canEdit: canEdit, databaseNotice: databaseNotice);
    const gap = SizedBox(height: AppSpacing.s24);
    return UnsavedChangesGuard(
      dirty: canChange && dirty,
      formName: 'company profile',
      child: ActionFooterLayout(
        actions: [
          if (canChange && wizard == null)
            SetupFooter(
              status: status,
              dirty: dirty,
              primaryLabel: _busy ? 'Saving…' : 'Save company profile',
              onPrimary: canEdit && dirty && !_uploading ? _save : null,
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
            ShellHeading(
              child: Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.s12),
                child: Semantics(
                  header: true,
                  child: Text(
                    'Company Profile',
                    style: theme.textTheme.headlineSmall,
                  ),
                ),
              ),
            ),
            if (!canChange) ...[
              SetupStatusLine(status: status, dirty: dirty),
              const SizedBox(height: AppSpacing.s8),
            ],
            if (availability != ActionAvailability.enabled) ...[
              SetupNote(
                disabledReason(availability) ??
                    'Your account can view this profile but not change it.',
              ),
              const SizedBox(height: AppSpacing.s12),
            ],
            if (widget.profile.empty) ...[
              const SetupNote(
                'No company profile is saved for this workspace yet. Saving '
                'creates it.',
              ),
              const SizedBox(height: AppSpacing.s12),
            ],
            if (_banner case final banner?) ...[
              FormErrorBanner(
                message: banner,
                onShow: _errors.isEmpty ? null : _showFirstError,
              ),
              const SizedBox(height: AppSpacing.s16),
            ],
            if (issues.isNotEmpty) ...[
              CompanyAttentionList(issues: issues, onShow: _attentionTarget),
              const SizedBox(height: AppSpacing.s16),
            ],
            // UIUX-P5: the header card, then the profile as sections.
            CompanyLogoSection(
              url: _logo,
              picked: _pickedLogo,
              enabled: canEdit,
              canChange: canChange,
              uploading: _uploading,
              message: _logoMessage,
              onChooseFile: () => _uploadLogo((picker) => picker.chooseFile()),
              onChoosePhoto: () =>
                  _uploadLogo((picker) => picker.choosePhoto()),
              onRemove: () {
                _logo = '';
                _pickedLogo = null;
                _logoMessage = null;
                _changed();
              },
            ),
            gap,
            FormSection(title: 'Company', children: group('Identity')),
            gap,
            FormSection(
              title: 'Address and contact',
              children: group('Address and contact'),
            ),
            gap,
            FormSection(
              title: 'Registration and tax',
              children: [
                ...group('Registration'),
                _subheading('Tax status and issuing scope'),
                ...group('Tax status and issuing scope'),
                _subheading('Tax relief'),
                ...group('Tax relief'),
                RegisteredTaxesSection(
                  key: _fieldKeys['registeredTaxTypes'],
                  rows: _taxes,
                  errors: _errors,
                  enabled: canEdit,
                  canChange: canChange,
                  onChanged: _setTaxes,
                  onAdd: () => _setTaxes([
                    ..._taxes,
                    RegisteredTax(id: newIdempotencyKey()),
                  ]),
                ),
              ],
            ),
            gap,
            FormSection(
              title: 'Permits',
              children: [
                if (databaseNotice.isNotEmpty) SetupNote(databaseNotice),
                ...group('Permits'),
              ],
            ),
            gap,
            FormSection(
              title: 'Software and provider',
              description: 'Managed by the platform. Read-only.',
              children: [
                for (final (key, label) in const [
                  ('softwareName', 'Software name'),
                  ('softwareVersion', 'Software version'),
                  (
                    'posSupplierAccreditationNo',
                    'Supplier accreditation number',
                  ),
                ])
                  FactRow(
                    label,
                    (managed[key] ?? '').isEmpty ? 'Not set' : managed[key]!,
                  ),
              ],
            ),
            ...inline,
          ],
        ),
      ),
    );
  }
}
