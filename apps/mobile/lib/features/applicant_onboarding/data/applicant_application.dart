/// ACC-9: the applicant's onboarding application, as the server answers it
/// (`ApplicantApplicationSchema`, `packages/contracts/src/modules/v1/
/// applicant-onboarding/applicant-onboarding.schema.ts`), and the web's form
/// rules (`apps/web/features/landing/components/marketing-onboarding.tsx`).
/// Every limit, label and option here is copied from those two files.
library;

/// `APPLICANT_DOCUMENT_MAX_BYTES`: 5 MB per document.
const applicantDocumentMaxBytes = 5 * 1024 * 1024;

/// `APPLICANT_DOCUMENT_MAX_PER_KIND`.
const applicantDocumentMaxPerKind = 3;

/// `APPLICANT_DOCUMENT_MAX_COUNT`.
const applicantDocumentMaxCount = 20;

/// The application's states (`ApplicantStatusSchema`). There is no
/// "rejected": a reviewer approves or asks for changes.
enum ApplicantStatus {
  draft('draft', 'Draft'),
  submitted('submitted', 'Under review'),
  changesRequested('changes_requested', 'Changes requested'),
  approved('approved', 'Approved');

  const ApplicantStatus(this.wire, this.label);

  final String wire;

  /// The web's `statusLabels`.
  final String label;

  /// The applicant may still change details and documents.
  bool get editable =>
      this == ApplicantStatus.draft || this == ApplicantStatus.changesRequested;

  static ApplicantStatus? parse(Object? value) {
    for (final status in values) {
      if (status.wire == value) return status;
    }
    return null;
  }
}

/// The document categories the server knows (`ApplicantDocumentKindSchema`),
/// in its order. The form asks only for the [requested] ones; an older
/// application may hold a file of any other.
enum ApplicantDocumentKind {
  birRegistration(
    'bir-registration',
    'BIR Certificate of Registration (BIR Form 2303)',
  ),
  representativeId(
    'representative-id',
    'Valid government ID of the authorized representative',
  ),
  systemDetails('system-details', 'Invoicing system details and branch list'),
  casPermit(
    'cas-permit',
    'CAS/CBA Acknowledgement Certificate or Permit to Use (if any)',
  ),
  representativeAuthority(
    'representative-authority',
    'Proof of authority of the representative',
  ),
  businessRegistration('business-registration', 'SEC, DTI or CDA registration'),
  businessPermit(
    'business-permit',
    'Mayor’s or business permit (current year)',
  ),
  providerCertification(
    'provider-certification',
    'Provider or developer certification',
  ),
  sampleInvoice('sample-invoice', 'Sample invoice from your current system');

  const ApplicantDocumentKind(this.wire, this.title);

  final String wire;
  final String title;

  /// `APPLICANT_REQUIRED_DOCUMENTS`.
  bool get required =>
      this == ApplicantDocumentKind.birRegistration ||
      this == ApplicantDocumentKind.representativeId;

  /// The web's form asks for this one (`documentChecklist`, RON-394).
  bool get requested =>
      required ||
      this == ApplicantDocumentKind.businessRegistration ||
      this == ApplicantDocumentKind.businessPermit;

  static ApplicantDocumentKind? parse(Object? value) {
    for (final kind in values) {
      if (kind.wire == value) return kind;
    }
    return null;
  }
}

/// The three file types the server accepts.
enum ApplicantDocumentType {
  pdf('application/pdf', 'pdf'),
  jpeg('image/jpeg', 'jpg'),
  png('image/png', 'png');

  const ApplicantDocumentType(this.mime, this.extension);

  final String mime;
  final String extension;
}

class ApplicantDocument {
  const ApplicantDocument({
    required this.id,
    required this.kind,
    required this.name,
    required this.size,
    required this.mimeType,
  });

  final String id;
  final ApplicantDocumentKind kind;
  final String name;
  final int size;
  final String mimeType;
}

/// One business detail or document the reviewer marked for correction
/// (`ApplicantCorrectionSchema`, RON-395).
class ApplicantCorrection {
  const ApplicantCorrection(this.item, {this.remark});

  /// A detail key or a document kind's wire value.
  final String item;
  final String? remark;
}

/// The application. [details] keeps every key the server sent (older
/// applications may carry fields the form no longer shows), so a save sends
/// them back unchanged.
class ApplicantApplication {
  const ApplicantApplication({
    required this.userId,
    required this.email,
    required this.name,
    required this.status,
    required this.version,
    required this.details,
    required this.documents,
    required this.reviewNote,
    this.corrections = const [],
    this.submittedAt,
    this.updatedAt,
  });

  final String userId;
  final String email;
  final String name;
  final ApplicantStatus status;
  final int version;
  final Map<String, Object?> details;
  final List<ApplicantDocument> documents;
  final String? reviewNote;

  /// Set only while corrections are requested for specific items, in the
  /// server's order.
  final List<ApplicantCorrection> corrections;

  /// When the application was last submitted (RON-398).
  final DateTime? submittedAt;

  /// When the server last saved the application (RON-374); `null` when the
  /// answer has no readable time.
  final DateTime? updatedAt;

  List<ApplicantDocument> documentsOf(ApplicantDocumentKind kind) =>
      documents.where((document) => document.kind == kind).toList();

  /// The kinds the Documents step shows, as the web's
  /// `requestedDocumentKinds`: those asked for, and any other that already
  /// has a file, so the applicant can see and remove it.
  List<ApplicantDocumentKind> get shownDocumentKinds => [
    for (final kind in ApplicantDocumentKind.values)
      if (kind.requested || documentsOf(kind).isNotEmpty) kind,
  ];

  /// Every required category has at least one document.
  bool get hasRequiredDocuments => ApplicantDocumentKind.values
      .where((kind) => kind.required)
      .every((kind) => documents.any((document) => document.kind == kind));

  /// Another file of [kind] fits the server's limits.
  bool canAdd(ApplicantDocumentKind kind) =>
      documentsOf(kind).length < applicantDocumentMaxPerKind &&
      documents.length < applicantDocumentMaxCount;

  /// Parses the server's answer; `null` when it is not an application.
  static ApplicantApplication? fromJson(Object? json) {
    if (json is! Map) return null;
    final status = ApplicantStatus.parse(json['status']);
    final version = json['version'];
    final userId = json['userId'];
    final details = json['details'];
    final documents = json['documents'];
    if (status == null ||
        version is! int ||
        userId is! String ||
        details is! Map ||
        documents is! List) {
      return null;
    }
    final parsed = <ApplicantDocument>[];
    for (final item in documents) {
      if (item is! Map) return null;
      final kind = ApplicantDocumentKind.parse(item['kind']);
      final id = item['id'];
      final name = item['name'];
      final size = item['size'];
      final mime = item['mimeType'];
      if (kind == null ||
          id is! String ||
          name is! String ||
          size is! int ||
          mime is! String) {
        return null;
      }
      parsed.add(
        ApplicantDocument(
          id: id,
          kind: kind,
          name: name,
          size: size,
          mimeType: mime,
        ),
      );
    }
    final note = json['reviewNote'];
    return ApplicantApplication(
      userId: userId,
      email: json['email'] is String ? json['email'] as String : '',
      name: json['name'] is String ? json['name'] as String : '',
      status: status,
      version: version,
      details: Map<String, Object?>.from(details),
      documents: parsed,
      reviewNote: note is String && note.isNotEmpty ? note : null,
      submittedAt: switch (json['submittedAt']) {
        final String value => DateTime.tryParse(value),
        _ => null,
      },
      corrections: [
        if (json['corrections'] case final List<Object?> items)
          for (final item in items)
            if (item case {'item': final String id} when id.isNotEmpty)
              ApplicantCorrection(
                id,
                remark: switch (item['remark']) {
                  final String text when text.trim().isNotEmpty => text.trim(),
                  _ => null,
                },
              ),
      ],
      updatedAt: switch (json['updatedAt']) {
        final String at => DateTime.tryParse(at),
        _ => null,
      },
    );
  }
}

/// One field of the business details form (the web's `businessFields`).
class ApplicantField {
  const ApplicantField(
    this.id,
    this.label, {
    required this.maxLength,
    this.optional = false,
    this.hint,
    this.help,
    this.numeric = false,
    this.phone = false,
    this.multiline = false,
    this.options,
  });

  final String id;
  final String label;

  /// The contract's `max` for this key (`ApplicantDetailsSchema`).
  final int maxLength;
  final bool optional;
  final String? hint;
  final String? help;
  final bool numeric;
  final bool phone;
  final bool multiline;
  final List<String>? options;
}

/// The form's fields in the web's order. The notes field follows the
/// categories, as on the web.
const applicantBusinessFields = [
  ApplicantField('legalName', 'Registered business name', maxLength: 200),
  ApplicantField('tradeName', 'Trade name', maxLength: 200, optional: true),
  ApplicantField(
    'tin',
    'TIN',
    maxLength: 20,
    hint: '123-456-789',
    help: '9 digits, for example 123-456-789',
    numeric: true,
  ),
  ApplicantField(
    'branchCode',
    'Branch code',
    maxLength: 5,
    optional: true,
    hint: '00000',
    help: '00000 for the head office',
    numeric: true,
  ),
  ApplicantField(
    'rdo',
    'RDO (Revenue District Office)',
    maxLength: 120,
    help:
        'The RDO code or name on your COR, for example RDO 39 South Quezon '
        'City',
  ),
  ApplicantField(
    'address',
    'Registered address',
    maxLength: 500,
    multiline: true,
  ),
  ApplicantField('contactName', 'Contact person', maxLength: 160),
  ApplicantField('position', 'Position', maxLength: 120, optional: true),
  ApplicantField(
    'phone',
    'Mobile or phone',
    maxLength: 40,
    hint: '09XX XXX XXXX',
    phone: true,
  ),
  ApplicantField(
    'taxpayerSize',
    'Taxpayer size (EOPT classification)',
    maxLength: 50,
    options: [
      'Micro (less than ₱3 million)',
      'Small',
      'Medium',
      'Large',
      'Not sure',
    ],
  ),
];

const applicantNotesField = ApplicantField(
  'notes',
  'Anything we should know?',
  maxLength: 1500,
  optional: true,
  multiline: true,
);

/// The categories' key and the web's question over them.
const applicantCategoriesItem = 'categories';
const applicantCategoriesLabel = 'Which of these apply to your business?';

/// The web's `categories`, sent as given (at most five, each up to 100).
const applicantCategories = [
  'We sell online (e-commerce or internet transactions)',
  'We are under the BIR Large Taxpayers Service',
  'We are classified as a Large Taxpayer under the EOPT Act',
  'We use a CAS/CBA, POS or other invoicing software',
  'None of these / not sure',
];

/// The submission's TIN rule (`ApplicantSubmissionDetailsSchema`): nine
/// digits, or three groups of three split by hyphens.
final applicantTinPattern = RegExp(
  r'^(?:[0-9]{9}|[0-9]{3}-[0-9]{3}-[0-9]{3})$',
);

/// The submission's branch code rule: empty or five digits.
final applicantBranchCodePattern = RegExp(r'^(?:[0-9]{5})?$');

/// The text value of [id] in [details], trimmed as the server trims it.
String applicantText(Map<String, Object?> details, String id) {
  final value = details[id];
  return value is String ? value.trim() : '';
}

/// The categories in [details].
List<String> applicantCategoriesOf(Map<String, Object?> details) {
  final value = details['categories'];
  return value is List ? value.whereType<String>().toList() : const [];
}

/// Why the details can't go on to the documents step, by field ID; empty
/// when they can. The web asks for these before "Next: documents" (its
/// required fields and patterns), and the server asks for the same ones at
/// submission. The messages are the app's own.
Map<String, String> applicantDetailProblems(Map<String, Object?> details) {
  final problems = <String, String>{};
  for (final field in applicantBusinessFields) {
    final value = applicantText(details, field.id);
    if (!field.optional && value.isEmpty) {
      problems[field.id] = '${field.label} is required.';
      continue;
    }
    if (value.length > field.maxLength) {
      problems[field.id] = 'Use at most ${field.maxLength} characters.';
      continue;
    }
    if (field.id == 'tin' && !applicantTinPattern.hasMatch(value)) {
      problems[field.id] = 'Enter a valid nine-digit TIN.';
    }
    if (field.id == 'branchCode' &&
        !applicantBranchCodePattern.hasMatch(value)) {
      problems[field.id] = 'Enter 5 digits, for example 00000.';
    }
  }
  if (applicantText(details, applicantNotesField.id).length >
      applicantNotesField.maxLength) {
    problems[applicantNotesField.id] =
        'Use at most ${applicantNotesField.maxLength} characters.';
  }
  return problems;
}

/// The details a save sends: every key the server sent, with the form's
/// values trimmed (the server trims them too). Empty optional text is sent
/// as an empty string, as on the web.
Map<String, Object?> applicantSaveDetails(Map<String, Object?> values) => {
  for (final entry in values.entries)
    entry.key: entry.value is String
        ? (entry.value as String).trim()
        : entry.value,
};

/// The web's message when a required document is missing.
const applicantMissingDocumentsMessage =
    'Upload your BIR Form 2303 and your authorized representative’s '
    'valid government ID before continuing.';

/// The consent the web asks for before submitting. "privacy policy" is a
/// link on the web.
const applicantConsentBefore = 'I’ve read the ';
const applicantConsentLink = 'privacy policy';
const applicantConsentAfter =
    ' and consent to the use of my information for onboarding.';
