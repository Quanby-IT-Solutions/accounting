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
    this.placeholder,
    this.required = false,
    this.choices,
    this.keyboard = TextInputType.text,
    this.maxLines = 1,
  });

  /// More than one: the field grows as the text wraps.
  final int maxLines;

  final String key;
  final String label;
  final String? hint;

  /// An example shown while the field is empty.
  final String? placeholder;

  /// The server refuses a save without it.
  final bool required;

  /// A `YYYY-MM-DD` date, picked from a calendar.
  bool get isDate => keyboard == TextInputType.datetime;

  /// (value sent, label shown); `null` for free text.
  final List<(String, String)>? choices;
  final TextInputType keyboard;
}

/// An old reference kept for companies that have one saved (RON-371).
const _legacyCorKey = 'birCertificateOfRegistrationNo';
const _rdoKey = 'rdoCode';

final _placeholderPtu = RegExp(
  r'\b(sample|placeholder)\b|do[- ]not[- ]file|not[- ]valid|^tmp-',
  caseSensitive: false,
);

/// BIR Revenue District Office codes for the Company Profile dropdown
/// (RON-452, matching web `RDO_OFFICES`). The stored value is the code; the
/// dropdown shows `code – office`. A code saved before this list stays
/// selectable, so nothing on file is lost.
const rdoOffices = <String, String>{
  '001': 'Laoag City, Ilocos Norte',
  '002': 'Vigan, Ilocos Sur',
  '003': 'San Fernando, La Union',
  '004': 'Calasiao, West Pangasinan',
  '005': 'Alaminos, Pangasinan',
  '006': 'Urdaneta, Pangasinan',
  '007': 'Bangued, Abra',
  '008': 'Baguio City',
  '009': 'La Trinidad, Benguet',
  '010': 'Bontoc, Mt. Province',
  '011': 'Tabuk City, Kalinga',
  '012': 'Lagawe, Ifugao',
  '013': 'Tuguegarao, Cagayan',
  '014': 'Bayombong, Nueva Vizcaya',
  '015': 'Naguilian, Isabela',
  '016': 'Cabarroguis, Quirino',
  '17A': 'Tarlac City, Tarlac',
  '17B': 'Paniqui, Tarlac',
  '018': 'Olongapo City',
  '019': 'Subic Bay Freeport Zone',
  '020': 'Balanga, Bataan',
  '21A': 'North Pampanga',
  '21B': 'South Pampanga',
  '21C': 'Clark Freeport Zone',
  '022': 'Baler, Aurora',
  '23A': 'North Nueva Ecija',
  '23B': 'South Nueva Ecija',
  '024': 'Valenzuela City',
  '25A': 'West Bulacan (Plaridel)',
  '25B': 'East Bulacan (Sta. Maria)',
  '026': 'Malabon-Navotas',
  '027': 'Caloocan City',
  '028': 'Novaliches',
  '029': 'Tondo – San Nicolas',
  '030': 'Binondo',
  '031': 'Sta. Cruz',
  '032': 'Quiapo-Sampaloc-San Miguel-Sta. Mesa',
  '033': 'Intramuros-Ermita-Malate',
  '034': 'Paco-Pandacan-Sta. Ana-San Andres',
  '035': 'Romblon',
  '036': 'Puerto Princesa',
  '037': 'San Jose, Occidental Mindoro',
  '038': 'North Quezon City',
  '039': 'South Quezon City',
  '040': 'Cubao',
  '041': 'Mandaluyong City',
  '042': 'San Juan',
  '043': 'Pasig',
  '044': 'Taguig-Pateros',
  '045': 'Marikina',
  '046': 'Cainta-Taytay',
  '047': 'East Makati',
  '048': 'West Makati',
  '049': 'North Makati',
  '050': 'South Makati',
  '051': 'Pasay City',
  '052': 'Parañaque',
  '53A': 'Las Piñas City',
  '53B': 'Muntinlupa City',
  '54A': 'Trece Martires City, East Cavite',
  '54B': 'Kawit, West Cavite',
  '055': 'San Pablo City',
  '056': 'Calamba, Laguna',
  '057': 'Biñan, Laguna',
  '058': 'Batangas City',
  '059': 'Lipa City',
  '060': 'Lucena City',
  '061': 'Gumaca, Quezon',
  '062': 'Boac, Marinduque',
  '063': 'Calapan, Oriental Mindoro',
  '064': 'Talisay, Camarines Norte',
  '065': 'Naga City',
  '066': 'Iriga City',
  '067': 'Legazpi City, Albay',
  '068': 'Sorsogon, Sorsogon',
  '069': 'Virac, Catanduanes',
  '070': 'Masbate, Masbate',
  '071': 'Kalibo, Aklan',
  '072': 'Roxas City',
  '073': 'San Jose, Antique',
  '074': 'Iloilo City',
  '075': 'Zarraga, Iloilo',
  '076': 'Victorias City, Negros Occidental',
  '077': 'Bacolod City',
  '078': 'Binalbagan, Negros Occidental',
  '079': 'Dumaguete City',
  '080': 'Mandaue City',
  '081': 'Cebu City North',
  '082': 'Cebu City South',
  '083': 'Talisay City, Cebu',
  '084': 'Tagbilaran City',
  '085': 'Catarman, Northern Samar',
  '086': 'Borongan, Eastern Samar',
  '087': 'Calbayog City, Samar',
  '088': 'Tacloban City',
  '089': 'Ormoc City',
  '090': 'Maasin, Southern Leyte',
  '091': 'Dipolog City',
  '092': 'Pagadian City, Zamboanga del Sur',
  '093A': 'Zamboanga City, Zamboanga del Sur',
  '093B': 'Ipil, Zamboanga Sibugay',
  '094': 'Isabela, Basilan',
  '095': 'Jolo, Sulu',
  '096': 'Bongao, Tawi-Tawi',
  '097': 'Gingoog City',
  '098': 'Cagayan de Oro City',
  '099': 'Malaybalay City, Bukidnon',
  '100': 'Ozamiz City',
  '101': 'Iligan City',
  '102': 'Marawi City',
  '103': 'Butuan City',
  '104': 'Bayugan City, Agusan del Sur',
  '105': 'Surigao City',
  '106': 'Tandag, Surigao del Sur',
  '107': 'Cotabato City',
  '108': 'Kidapawan, North Cotabato',
  '109': 'Tacurong, Sultan Kudarat',
  '110': 'General Santos City',
  '111': 'Koronadal City, South Cotabato',
  '112': 'Tagum, Davao del Norte',
  '113A': 'West Davao City',
  '113B': 'East Davao City',
  '114': 'Mati, Davao Oriental',
  '115': 'Digos, Davao del Sur',
  '116': 'Large Taxpayers',
  '121': 'Large Taxpayers',
  '123': 'Large Taxpayers',
  '124': 'Large Taxpayers',
  '125': 'Large Taxpayers',
  '126': 'Large Taxpayers',
  '127': 'Large Taxpayers',
};

final rdoChoices = <(String, String)>[
  for (final entry in rdoOffices.entries)
    (entry.key, '${entry.key} \u2013 ${entry.value}'),
];

/// The single-value fields, with the web's labels and help (RON-399, RON-452):
/// identity and registration (SET-1, M16 part 1), and permits (SET-2, M16 part
/// 2). Registered taxes and the logo have their own sections.
final companySections = <(String, List<CompanyField>)>[
  (
    'Identity',
    [
      CompanyField(
        'legalName',
        'Name of Taxpayer',
        required: true,
        placeholder: 'Name of taxpayer printed on the certificate',
      ),
      CompanyField(
        'tradeName',
        'Trade / Registered Business Name',
        required: true,
        placeholder: 'Enter your trade or registered business name',
      ),
      CompanyField(
        'tin',
        'TIN',
        required: true,
        hint: '9 digits, for example 123-456-701.',
        keyboard: TextInputType.number,
      ),
      CompanyField(
        'branchCode',
        'Branch Code',
        required: true,
        placeholder: '00000',
        hint: 'Exactly five digits. 00000 is the head office.',
        keyboard: TextInputType.number,
      ),
    ],
  ),
  (
    'Address and contact',
    [
      CompanyField(
        'businessAddress',
        'Registered Address',
        required: true,
        placeholder: 'Building, street, barangay, city, and province',
        keyboard: TextInputType.streetAddress,
        maxLines: 3,
      ),
      CompanyField(
        'zipCode',
        'ZIP Code',
        required: true,
        placeholder: 'Enter the registered ZIP code',
        keyboard: TextInputType.number,
      ),
      CompanyField(
        'registeredEmail',
        'Registered Email',
        required: true,
        placeholder: 'Email for company correspondence',
        keyboard: TextInputType.emailAddress,
      ),
      CompanyField(
        'registeredPhone',
        'Registered Phone',
        required: true,
        placeholder: 'Company contact number',
        keyboard: TextInputType.phone,
      ),
    ],
  ),
  (
    'Registration',
    [
      CompanyField(
        'registeringOffice',
        'Registering Office',
        required: true,
        choices: [('Head office', 'Head office'), ('Branch', 'Branch')],
      ),
      CompanyField(
        _rdoKey,
        'RDO Code',
        choices: rdoChoices,
        hint:
            'Required for live use. Required for live invoicing and tax '
            'finalization. You can save your profile while completing this '
            'field.',
      ),
      // RON-371: the web's words. Shown only while one is saved.
      CompanyField(
        _legacyCorKey,
        'Legacy COR reference (optional)',
        hint:
            'An existing reference saved with this profile. Clear any '
            'placeholder, or keep the actual reference if available. This is '
            'not required from your certificate.',
      ),
      CompanyField(
        'taxpayerType',
        'Taxpayer Type (COR)',
        placeholder: 'Copy the taxpayer type printed on your certificate',
        hint:
            'This is separate from the taxpayer size used for tax-return '
            'preparation.',
      ),
      CompanyField(
        'vatTaxpayerClassification',
        'Taxpayer Size Classification',
        required: true,
        hint:
            'Additional tax-return setting; this is not the Taxpayer Type '
            'printed on the COR.',
        choices: [
          ('micro', 'Micro'),
          ('small', 'Small'),
          ('medium', 'Medium'),
          ('large', 'Large'),
        ],
      ),
      CompanyField(
        'businessRegistrationDate',
        'Business Registration Date (COR)',
        hint: 'The registration date under Business Information Details.',
        keyboard: TextInputType.datetime,
      ),
      CompanyField(
        'psicCode',
        'PSIC Code',
        placeholder: 'Code printed under PSIC on your COR',
      ),
      CompanyField(
        'businessRegistrationCategory',
        'Business Category (COR)',
        placeholder: 'Copy the category printed on your certificate',
      ),
      CompanyField(
        'dtiPsicDescriptor',
        'Line of Business / Registered Activity',
        placeholder:
            'Copy the line of business printed under Business Information '
            'Details',
        hint:
            'Optional reference from your COR. Enter the PSIC code separately '
            'above if available.',
        maxLines: 3,
      ),
    ],
  ),
  (
    'Tax status and issuing scope',
    [
      CompanyField(
        'businessTaxRegime',
        'Business Tax Registration',
        required: true,
        hint:
            'Controls invoice tax options for your business registration. '
            'Non-VAT uses the selling price without VAT; keep the applicable '
            'non-VAT or exempt sales treatment. COR entries do not change '
            'this setting automatically.',
        choices: [('vat', 'VAT registered'), ('non_vat', 'Non-VAT')],
      ),
      CompanyField(
        'issuingScope',
        'Issuing Scope',
        required: true,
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
      CompanyField(
        'eInvoicePermitNo',
        'PTI No. (optional)',
        placeholder: 'Permit to Issue e-invoice number',
        hint:
            'The PTI number from your BIR Permit to Issue certificate. Its PTU '
            'number is part of that certificate, so it is not entered '
            'separately. Kept on file, not printed on your invoices.',
      ),
      CompanyField(
        'eInvoicePermitIssuedAt',
        'PTI date issued (optional)',
        keyboard: TextInputType.datetime,
      ),
      CompanyField(
        'eInvoicePermitValidUntil',
        'PTI valid until (optional)',
        hint:
            'Kept on file, not printed on your invoices. It cannot be earlier '
            'than the date issued.',
        keyboard: TextInputType.datetime,
      ),
    ],
  ),
];

/// Setup's grouping (RON-399, RON-452, the web's `COMPANY_ONBOARDING_LAYOUT`):
/// what is asked, what is usually on file already, the permit, and the rest.
const _setupNeeded = ['businessTaxRegime', 'issuingScope'];
const _setupOnFile = [
  'legalName',
  'tradeName',
  'tin',
  'branchCode',
  'registeringOffice',
  _rdoKey,
  'businessAddress',
  'zipCode',
  'registeredEmail',
  'registeredPhone',
  'vatTaxpayerClassification',
];
const _setupPermit = [
  'eInvoicePermitNo',
  'eInvoicePermitIssuedAt',
  'eInvoicePermitValidUntil',
];
const _setupOptional = [
  'taxpayerType',
  'businessRegistrationDate',
  'psicCode',
  'businessRegistrationCategory',
  'dtiPsicDescriptor',
  _legacyCorKey,
];

/// Read-only facts from the platform, with the web's labels.
const _managedFacts = [
  ('softwareName', 'Software Name', 'Not set'),
  ('softwareVersion', 'Software Version', 'Not set'),
];

CompanyField _fieldOf(String key) =>
    _allFields.firstWhere((field) => field.key == key);

/// The fields the server cannot store until its database is updated.
const _permitColumns = {
  'eInvoicePermitNo',
  'eInvoicePermitIssuedAt',
  'eInvoicePermitValidUntil',
};

final _allFields = [for (final (_, fields) in companySections) ...fields];

/// The groups in the order the screen shows them (UIUX-P5, RON-452).
const _shownOrder = [
  'Identity',
  'Address and contact',
  'Registration',
  'Tax status and issuing scope',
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
  // RON-452: a code saved before the RDO list existed stays selectable.
  if (field.key == _rdoKey && saved.trim().isNotEmpty) return saved.trim();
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

  /// RON-399, setup only: the sections opened, and the problems shown on
  /// their fields.
  bool _onFileOpen = false;
  bool _optionalOpen = false;
  Map<String, String> _issues = const {};

  bool get _inSetup => SetupStepScope.maybeOf(context) != null;

  Map<String, String> _issuesOf(
    Map<String, String> values,
    List<RegisteredTax> taxes,
  ) => companyReadinessIssues(
    fields: values,
    tin: composedTin(values['tin'] ?? '', values['branchCode'] ?? ''),
    status: widget.profile.text('status'),
    taxes: taxes,
  );

  /// The details on file: complete in the saved profile, so a field never
  /// moves while it is typed in.
  List<String> get _onFile {
    final issues = _issuesOf(_saved, const []);
    return [
      for (final key in _setupOnFile)
        if ((_saved[key] ?? '').trim().isNotEmpty && !issues.containsKey(key))
          key,
    ];
  }

  /// The fields in the order the screen shows them.
  List<String> get _order {
    if (!_inSetup) return [for (final field in _shownFields) field.key];
    final onFile = _onFile;
    return [
      for (final key in _setupOnFile)
        if (!onFile.contains(key)) key,
      ..._setupNeeded,
      ...onFile,
      ..._setupPermit,
      ..._setupOptional,
    ];
  }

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
    final first = _order.where(_errors.containsKey).firstOrNull;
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
    if (_inSetup) {
      // Its section may be closed.
      final onFile = _onFile.contains(first);
      final optional = _setupOptional.contains(first);
      if ((onFile && !_onFileOpen) || (optional && !_optionalOpen)) {
        setState(() {
          _onFileOpen |= onFile;
          _optionalOpen |= optional;
        });
        await WidgetsBinding.instance.endOfFrame;
        if (!mounted) return;
      }
    }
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
    final savedPtu = widget.profile.text('ptuAccreditationNo');
    final edits = {
      ...fields,
      // A nine-digit TIN is sent with its branch code as the full TIN
      // (R2-F3). The screen keeps showing what was loaded.
      'tin': composedTin(fields['tin'] ?? '', fields['branchCode'] ?? ''),
      'registeredTaxTypes': encodeRegisteredTaxes(taxes),
      'logoUrl': logo,
      // RON-452: PTU has no field now; clear any placeholder left on file.
      if (_placeholderPtu.hasMatch(savedPtu)) 'ptuAccreditationNo': '',
    };
    final problems = {
      // In setup the user learns of every missing field at once (RON-399).
      if (_inSetup) ..._missing(fields),
      ...companyFieldProblems(fields),
    };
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

  Map<String, String> _missing(Map<String, String> fields) => {
    for (final field in _allFields)
      if (field.required && fields[field.key]!.trim().isEmpty)
        field.key: '${field.label} is required.',
  };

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
  ///
  bool _shown(CompanyField field) =>
      field.key != _legacyCorKey ||
      (_saved[field.key] ?? '').trim().isNotEmpty ||
      _text[field.key]!.text.trim().isNotEmpty ||
      _errors.containsKey(field.key);

  Widget _field(
    CompanyField field, {
    required bool canEdit,
    required String databaseNotice,
  }) {
    // Large text on a small phone wraps a lot; nothing is cut.
    const helperMaxLines = 24;
    const errorMaxLines = 12;
    final error = _errors[field.key] ?? _issues[field.key];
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
        errorText: error,
        errorMaxLines: errorMaxLines,
        clearable: true,
        required: field.required,
      );
    }
    final decoration = InputDecoration(
      labelText: field.required ? null : field.label,
      label: field.required ? RequiredLabel(field.label) : null,
      hintText: field.choices == null ? field.placeholder : null,
      hintMaxLines: 3,
      floatingLabelBehavior: field.placeholder != null || field.choices != null
          ? FloatingLabelBehavior.always
          : null,
      helperText: field.hint,
      helperMaxLines: helperMaxLines,
      errorText: error,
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
    final current = _choice[field.key]!;
    final choices = field.choices!;
    final hasLegacy =
        field.key == _rdoKey &&
        current.isNotEmpty &&
        !choices.any((c) => c.$1 == current);
    final dropdown = DropdownButtonFormField<String>(
      key: _fieldKeys[field.key],
      focusNode: _focus[field.key],
      initialValue: current.isEmpty ? null : current,
      isExpanded: true,
      decoration: decoration,
      hint: Text(
        'Select ${field.label.toLowerCase().replaceAll('?', '')}',
        overflow: TextOverflow.ellipsis,
      ),
      items: [
        if (hasLegacy)
          DropdownMenuItem(
            value: current,
            child: Text(current, overflow: TextOverflow.ellipsis),
          ),
        for (final (value, label) in choices)
          DropdownMenuItem(
            value: value,
            child: Text(label, overflow: TextOverflow.ellipsis),
          ),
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
    if (field.key != _rdoKey) return dropdown;
    // RON-399: an error replaces the help, but this one says the profile
    // can be saved without the code, so it stays (as on the web).
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        dropdown,
        if (error != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s16,
              AppSpacing.s4,
              AppSpacing.s16,
              0,
            ),
            child: Text(
              field.hint!,
              style: AppTypography.helper(Theme.of(context)),
            ),
          ),
      ],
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
    return _fieldsOf(
      companySections.firstWhere((s) => s.$1 == title).$2,
      canEdit: canEdit,
      databaseNotice: databaseNotice,
    );
  }

  List<Widget> _fieldsOf(
    List<CompanyField> fields, {
    required bool canEdit,
    required String databaseNotice,
  }) {
    final both =
        fields.any((f) => f.key == 'tin') &&
        fields.any((f) => f.key == 'branchCode');
    Widget single(CompanyField field) =>
        _field(field, canEdit: canEdit, databaseNotice: databaseNotice);
    Widget part(String key, int flex) => Expanded(
      flex: flex,
      child: _field(
        fields.firstWhere((f) => f.key == key),
        canEdit: canEdit,
        databaseNotice: databaseNotice,
      ),
    );
    return [
      for (final field in fields)
        if (both && field.key == 'tin')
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
        else if (!(both && field.key == 'branchCode') && _shown(field))
          single(field),
    ];
  }

  /// The room a section needs to hold the TIN and its branch code side by
  /// side: a 390 dp phone has it, a 360 dp one stacks them.
  static const double _pairWidth = 320;

  Widget _managedFact((String, String, String) fact) {
    final value = widget.profile.managed[fact.$1] ?? '';
    return FactRow(fact.$2, value.isEmpty ? fact.$3 : value);
  }

  /// RON-399: setup's four sections, with the progress card above them.
  List<Widget> _setupSections({
    required Map<String, String> values,
    required bool canEdit,
    required String databaseNotice,
    required Widget logo,
    required Widget taxes,
  }) {
    final theme = Theme.of(context);
    final onFile = _onFile;
    final taxProblem =
        _issues.containsKey('registeredTaxTypes') ||
        _errors.keys.any((key) => key.startsWith('registeredTaxTypes'));
    bool wrong(String key) =>
        _issues.containsKey(key) || _errors.containsKey(key);
    int count(List<String> keys) => keys.where(wrong).length;
    final optionalCount = count(_setupOptional) + (taxProblem ? 1 : 0);
    // A problem opens its section. It stays open once the problem is fixed,
    // so nothing closes over the field being typed in.
    if (count(onFile) > 0) _onFileOpen = true;
    if (optionalCount > 0) _optionalOpen = true;
    List<Widget> fields(List<String> keys) => _fieldsOf(
      [for (final key in keys) _fieldOf(key)],
      canEdit: canEdit,
      databaseNotice: databaseNotice,
    );
    Widget problems(int count) => Text(
      '$count to complete or correct',
      style: theme.textTheme.bodyMedium?.copyWith(
        color: theme.colorScheme.error,
        fontWeight: FontWeight.w600,
      ),
    );
    Widget toggle(String label, bool open, VoidCallback? onPressed) => Align(
      alignment: AlignmentDirectional.centerStart,
      child: Semantics(
        expanded: open,
        child: TextButton.icon(
          style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
          onPressed: onPressed,
          icon: Icon(open ? Icons.expand_less : Icons.expand_more),
          label: Text(label),
        ),
      ),
    );
    final needed = [
      for (final key in _setupOnFile)
        if (!onFile.contains(key)) key,
      ..._setupNeeded,
    ];
    final asked = [
      for (final field in _allFields)
        if (field.required || field.key == _rdoKey) field.key,
    ];
    const gap = SizedBox(height: AppSpacing.s24);
    return [
      _SetupProgress(
        done: [
          for (final key in asked)
            if (values[key]!.trim().isNotEmpty && !_issues.containsKey(key))
              key,
        ].length,
        total: asked.length,
      ),
      gap,
      FormSection(
        title: 'Details we still need',
        description:
            'Copy these from your BIR Certificate of Registration (Form '
            '2303).',
        children: [
          if (count(needed) case final n when n > 0) problems(n),
          ...fields(needed),
        ],
      ),
      gap,
      if (onFile.isNotEmpty) ...[
        FormSection(
          title: 'Details already on file',
          description:
              'Check that these match your Certificate of Registration.',
          children: [
            if (count(onFile) case final n when n > 0) problems(n),
            for (final key in onFile) FactRow(_fieldOf(key).label, _label(key)),
            toggle(
              'Change these details',
              _onFileOpen,
              count(onFile) > 0
                  ? null
                  : () => setState(() => _onFileOpen = !_onFileOpen),
            ),
            if (_onFileOpen) ...fields(onFile),
          ],
        ),
        gap,
      ],
      FormSection(
        title: 'Permit to Issue (PTI)',
        description:
            'Your BIR office (RDO or Large Taxpayers office) issues this '
            'permit to your business. It is kept on file here and is not '
            'printed on your invoices. If you do not have it yet, leave this '
            'blank and add it in Company Profile later.',
        children: [
          if (count(_setupPermit) case final n when n > 0) problems(n),
          if (databaseNotice.isNotEmpty) SetupNote(databaseNotice),
          ...fields(_setupPermit),
        ],
      ),
      gap,
      FormSection(
        title: 'Optional details',
        description:
            'Your logo, other Certificate of Registration references, and '
            'system information. You can add these later in Company Profile.',
        children: [
          if (optionalCount > 0) problems(optionalCount),
          toggle(
            'Show optional details',
            _optionalOpen,
            optionalCount > 0
                ? null
                : () => setState(() => _optionalOpen = !_optionalOpen),
          ),
          if (_optionalOpen) ...[
            logo,
            ...fields(_setupOptional),
            // A filing reference, not an invoice detail: the full Company
            // Profile has it. Here only a problem brings it up.
            if (taxProblem) taxes,
            const FactRow('Default Goods Invoice Title', 'Sales Invoice'),
            const FactRow('Default Services Invoice Title', 'Service Invoice'),
            for (final fact in _managedFacts) _managedFact(fact),
          ],
        ],
      ),
    ];
  }

  /// A field's entry in words.
  String _label(String key) {
    final field = _fieldOf(key);
    final value = _current[key]!;
    if (value.isEmpty) return 'Not provided';
    if (field.choices case final choices?) {
      return choices
          .firstWhere((choice) => choice.$1 == value, orElse: () => (value, value))
          .$2;
    }
    return value;
  }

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
    final issues = _issuesOf(values, _taxes);
    // In setup each problem is on its own field, as on the web (RON-399).
    _issues = wizard == null ? const {} : issues;
    final status = dirty
        ? 'Unsaved changes'
        : _justSaved
        ? 'Saved'
        : 'All changes saved';
    List<Widget> group(String title) =>
        _group(title, canEdit: canEdit, databaseNotice: databaseNotice);
    const gap = SizedBox(height: AppSpacing.s24);
    final logo = CompanyLogoSection(
      plain: wizard != null,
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
    );
    final taxes = RegisteredTaxesSection(
      key: _fieldKeys['registeredTaxTypes'],
      rows: _taxes,
      errors: _errors,
      enabled: canEdit,
      canChange: canChange,
      onChanged: _setTaxes,
      onAdd: () =>
          _setTaxes([..._taxes, RegisteredTax(id: newIdempotencyKey())]),
    );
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
            if (wizard != null) ...[
              Text(
                'We kept the details you already gave us. Add the few that '
                'are missing so your invoices meet BIR requirements.',
                style: theme.textTheme.bodyMedium,
              ),
              const SizedBox(height: AppSpacing.s8),
            ],
            Text('* Required information', style: AppTypography.helper(theme)),
            const SizedBox(height: AppSpacing.s12),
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
            if (wizard != null)
              ..._setupSections(
                values: values,
                canEdit: canEdit,
                databaseNotice: databaseNotice,
                logo: logo,
                taxes: taxes,
              )
            else ...[
              if (issues.isNotEmpty) ...[
                CompanyAttentionList(issues: issues, onShow: _attentionTarget),
                const SizedBox(height: AppSpacing.s16),
              ],
              // UIUX-P5: the header card, then the profile as sections.
              logo,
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
                  taxes,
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
                  for (final fact in _managedFacts) _managedFact(fact),
                ],
              ),
            ],
            ...inline,
          ],
        ),
      ),
    );
  }
}

/// How many of the required details are entered (RON-399).
class _SetupProgress extends StatelessWidget {
  const _SetupProgress({required this.done, required this.total});

  final int done;
  final int total;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Material(
      color: AppSurfaces.cardFill(theme.colorScheme),
      shape: AppSurfaces.cardShape(theme.colorScheme),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(
              header: true,
              child: Text(
                'Company details',
                style: AppTypography.sectionTitle(theme).copyWith(fontSize: 17),
              ),
            ),
            const SizedBox(height: AppSpacing.s4),
            Text(
              'These details are printed on your invoices, as the BIR '
              'requires.',
              style: AppTypography.helper(theme),
            ),
            const SizedBox(height: AppSpacing.s16),
            Semantics(
              container: true,
              label: 'Required fields, $done of $total entered',
              excludeSemantics: true,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  FactRow('Required fields', '$done / $total', strong: true),
                  const SizedBox(height: AppSpacing.s8),
                  LinearProgressIndicator(
                    value: total == 0 ? 0 : done / total,
                    minHeight: AppSpacing.s8,
                    borderRadius: BorderRadius.circular(AppRadii.small),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
