import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/setup/data/products_services.dart';

/// INV-10 (M09, guide §6): a verified statutory benefit on a new invoice.
///
/// The phone records the beneficiary and the verification the
/// statutory-benefit contract asks for (`packages/contracts/src/
/// statutory-benefits.ts`, `StatutoryBenefitVerificationSchema`) and sends
/// them with the preview. The server decides each line's eligibility and
/// prices the benefit; the phone never applies a rate or a discount of its
/// own (P05). It is not a discount picker and there is no universal 20%.

/// The beneficiary categories the contract accepts (`BENEFICIARY_ID_TYPES`).
const beneficiaryTypes = [
  ('senior_citizen', 'Senior citizen'),
  ('pwd', 'Person with disability (PWD)'),
  ('national_athlete_coach', 'National athlete or coach'),
  ('solo_parent', 'Solo parent'),
  ('medal_of_valor_awardee', 'Medal of Valor awardee'),
  ('medal_of_valor_dependent', 'Medal of Valor dependent'),
];

/// The ID wording for [type], as the web words it (`getBeneficiaryIdLabel`).
String beneficiaryIdLabel(String type) => switch (type) {
  'senior_citizen' => 'OSCA or SC ID No.',
  'pwd' => 'PWD ID No.',
  'national_athlete_coach' =>
    'Philippine National Sports Team (PNSTM) Identification Card No.',
  'solo_parent' => 'Solo Parent Identification Card No.',
  'medal_of_valor_awardee' => 'MOV ID No.',
  'medal_of_valor_dependent' => 'MOV Dependent ID No.',
  _ => 'Beneficiary ID No.',
};

/// The reviewed programme codes (`STATUTORY_CATEGORY_CODES`).
const statutoryCategoryCodes = {
  'bnpc_general_5',
  'bnpc_lpg_5',
  'bnpc_kerosene_5',
  'sc_pwd_20',
  'naac_20',
  'naac_sports_equipment_20',
  'solo_parent_child_goods_10',
  'mov_20',
};

/// The programme codes [item]'s reviewed classification lists. Empty when
/// it is unclassified or reviewed as not eligible. Read-only: the
/// classification is reviewed in Products and Services.
Set<String> itemStatutoryCodes(CatalogItem item) {
  final value = item.record['statutoryDiscountClassification'];
  if (value is! Map) return const {};
  final codes = value['categoryCodes'];
  if (codes is! List) return const {};
  return {
    for (final code in codes)
      if (code is String && statutoryCategoryCodes.contains(code)) code,
  };
}

/// Every programme code the editor's lines carry.
Set<String> lineStatutoryCodes(Iterable<LinePick> lines) => {
  // RON-311: an excluded line asks for no programme, as on the web.
  for (final line in lines)
    if (!line.excludedFromBenefit) ...itemStatutoryCodes(line.item),
};

/// Verification keys, as the contract nests them (`bnpc.bookletVerified` is
/// `bnpc: {bookletVerified}`).
abstract final class BenefitKey {
  static const identityVerified = 'identityVerified';
  static const personalUseVerified = 'personalUseVerified';
  static const evidenceReference = 'evidenceReference';
  static const scPwdDocuments = 'scPwd20DocumentsVerified';
  static const bnpcBooklet = 'bnpc.bookletVerified';
  static const bnpcRequirements = 'bnpc.requirementsVerified';
  static const bnpcRemainingWeekly = 'bnpc.remainingWeeklyAmount';
  static const lpgNoPrevious = 'bnpc.lpgNoPreviousPurchase';
  static const lpgLastPurchase = 'bnpc.lpgLastPurchaseDate';
  static const keroseneRemaining = 'bnpc.keroseneRemainingLitres';
  static const soloIncome = 'soloParent.annualIncome';
  static const soloChildBirth = 'soloParent.childBirthDate';
  static const soloBooklet = 'soloParent.bookletVerified';
  static const naacBooklet = 'naac.bookletVerified';
  static const naacEquipment = 'naac.equipmentEndorsementVerified';
  static const movEntitlement = 'mov.entitlementVerified';
  static const movDependent = 'mov.dependentEligibilityVerified';
}

enum BenefitFieldKind { check, text, money, quantity, date }

/// One verification field the section shows.
class BenefitField {
  const BenefitField(this.key, this.label, this.kind, {this.group});

  final String key;
  final String label;
  final BenefitFieldKind kind;

  /// The programme heading it sits under, or `null` for the common fields.
  final String? group;

  bool get isCheck => kind == BenefitFieldKind.check;
}

/// What the editor holds for the benefit: the beneficiary, and the
/// verification as typed and ticked. Immutable; each change is a copy.
class BenefitDraft {
  const BenefitDraft({
    this.type = '',
    this.idNo = '',
    this.name = '',
    this.address = '',
    this.flags = const {},
    this.texts = const {},
  });

  /// A [beneficiaryTypes] code, or empty for no benefit.
  final String type;
  final String idNo;
  final String name;
  final String address;
  final Map<String, bool> flags;
  final Map<String, String> texts;

  bool get selected => type.isNotEmpty;
  bool flag(String key) => flags[key] == true;
  String text(String key) => texts[key] ?? '';

  /// Whether anything is ticked as verified.
  bool get anyVerified => flags.values.any((ticked) => ticked);

  BenefitDraft _copy({
    String? type,
    String? idNo,
    String? name,
    String? address,
    Map<String, bool>? flags,
    Map<String, String>? texts,
  }) => BenefitDraft(
    type: type ?? this.type,
    idNo: idNo ?? this.idNo,
    name: name ?? this.name,
    address: address ?? this.address,
    flags: flags ?? this.flags,
    texts: texts ?? this.texts,
  );

  BenefitDraft withType(String value) => _copy(type: value);
  BenefitDraft withIdNo(String value) => _copy(idNo: value);
  BenefitDraft withName(String value) => _copy(name: value);
  BenefitDraft withAddress(String value) => _copy(address: value);
  BenefitDraft withFlag(String key, bool value) =>
      _copy(flags: {...flags, key: value});
  BenefitDraft withText(String key, String value) =>
      _copy(texts: {...texts, key: value});

  /// Every tick cleared; what was typed stays (AC3 reverification).
  BenefitDraft unverified() => _copy(flags: const {});
}

bool _scPwd(String type) => type == 'senior_citizen' || type == 'pwd';

/// AC1: the verification fields the contract requires for [draft]'s
/// programme and the lines' reviewed codes, as the web's
/// `StatutoryBenefitVerificationFields` shows them.
List<BenefitField> benefitFields(BenefitDraft draft, Set<String> codes) {
  if (!draft.selected) return const [];
  final type = draft.type;
  const bnpcGroup = 'SC/PWD basic necessities and prime commodities (BNPC)';
  return [
    const BenefitField(
      BenefitKey.identityVerified,
      'Beneficiary identity and current ID verified',
      BenefitFieldKind.check,
    ),
    const BenefitField(
      BenefitKey.personalUseVerified,
      'Personal or exclusive beneficiary use verified',
      BenefitFieldKind.check,
    ),
    const BenefitField(
      BenefitKey.evidenceReference,
      'Verification evidence / reference',
      BenefitFieldKind.text,
    ),
    if (_scPwd(type) && codes.contains('sc_pwd_20'))
      const BenefitField(
        BenefitKey.scPwdDocuments,
        'Required SC/PWD documents for the covered goods or services verified',
        BenefitFieldKind.check,
      ),
    if (_scPwd(type) && codes.any((c) => c.startsWith('bnpc_'))) ...[
      const BenefitField(
        BenefitKey.bnpcBooklet,
        'Required purchase booklet checked against the SC/PWD ID',
        BenefitFieldKind.check,
        group: bnpcGroup,
      ),
      const BenefitField(
        BenefitKey.bnpcRequirements,
        'Merchant eligibility and applicable purchase conditions verified',
        BenefitFieldKind.check,
        group: bnpcGroup,
      ),
      const BenefitField(
        BenefitKey.bnpcRemainingWeekly,
        'Verified remaining weekly eligible purchases (\u20b1)',
        BenefitFieldKind.money,
        group: bnpcGroup,
      ),
      if (codes.contains('bnpc_lpg_5')) ...[
        const BenefitField(
          BenefitKey.lpgNoPrevious,
          'No previous household LPG purchase',
          BenefitFieldKind.check,
          group: bnpcGroup,
        ),
        if (!draft.flag(BenefitKey.lpgNoPrevious))
          const BenefitField(
            BenefitKey.lpgLastPurchase,
            'Last household LPG purchase date (YYYY-MM-DD)',
            BenefitFieldKind.date,
            group: bnpcGroup,
          ),
      ],
      if (codes.contains('bnpc_kerosene_5'))
        const BenefitField(
          BenefitKey.keroseneRemaining,
          'Remaining monthly kerosene allowance (litres)',
          BenefitFieldKind.quantity,
          group: bnpcGroup,
        ),
    ],
    if (type == 'solo_parent' &&
        codes.contains('solo_parent_child_goods_10')) ...[
      const BenefitField(
        BenefitKey.soloIncome,
        'Verified annual income (\u20b1)',
        BenefitFieldKind.money,
        group: 'Solo parent verification',
      ),
      const BenefitField(
        BenefitKey.soloChildBirth,
        'Child\u2019s date of birth (YYYY-MM-DD)',
        BenefitFieldKind.date,
        group: 'Solo parent verification',
      ),
      const BenefitField(
        BenefitKey.soloBooklet,
        'Solo parent purchase booklet verified',
        BenefitFieldKind.check,
        group: 'Solo parent verification',
      ),
    ],
    if (type == 'national_athlete_coach' &&
        (codes.contains('naac_20') ||
            codes.contains('naac_sports_equipment_20'))) ...[
      const BenefitField(
        BenefitKey.naacBooklet,
        'Athlete / coach purchase booklet verified',
        BenefitFieldKind.check,
        group: 'National athlete / coach verification',
      ),
      if (codes.contains('naac_sports_equipment_20'))
        const BenefitField(
          BenefitKey.naacEquipment,
          'Required National Sports Association equipment endorsement '
          'verified',
          BenefitFieldKind.check,
          group: 'National athlete / coach verification',
        ),
    ],
    if ((type == 'medal_of_valor_awardee' ||
            type == 'medal_of_valor_dependent') &&
        codes.contains('mov_20')) ...[
      const BenefitField(
        BenefitKey.movEntitlement,
        'Medal of Valor entitlement verified',
        BenefitFieldKind.check,
        group: 'Medal of Valor verification',
      ),
      if (type == 'medal_of_valor_dependent')
        const BenefitField(
          BenefitKey.movDependent,
          'Dependent eligibility verified',
          BenefitFieldKind.check,
          group: 'Medal of Valor verification',
        ),
    ],
  ];
}

/// The benefit part of the preview and create body, as the web's
/// `statutoryBenefitVerificationPayload` builds it. Values are sent as
/// typed (trimmed); the server accepts or refuses them.
///
/// - The beneficiary type and ID go only as a pair (the contract refuses
///   one without the other).
/// - The verification goes once an evidence reference is entered; until
///   then no benefit is asked for, and the section says why.
Map<String, Object?> benefitPayload(BenefitDraft draft, Set<String> codes) {
  if (!draft.selected) return const {};
  final type = draft.type;
  final idNo = draft.idNo.trim();
  final evidence = draft.text(BenefitKey.evidenceReference).trim();
  String t(String key) => draft.text(key).trim();
  bool f(String key) => draft.flag(key);
  return {
    if (idNo.isNotEmpty) ...{
      'beneficiaryIdType': type,
      'beneficiaryIdNo': idNo,
    },
    if (draft.name.trim().isNotEmpty)
      'discountBeneficiaryName': draft.name.trim(),
    if (draft.address.trim().isNotEmpty)
      'discountBeneficiaryAddress': draft.address.trim(),
    if (evidence.isNotEmpty)
      'statutoryBenefitVerification': {
        'identityVerified': f(BenefitKey.identityVerified),
        'personalUseVerified': f(BenefitKey.personalUseVerified),
        'evidenceReference': evidence,
        if (_scPwd(type)) ...{
          'scPwd20DocumentsVerified': f(BenefitKey.scPwdDocuments),
          if (codes.any((c) => c.startsWith('bnpc_')))
            'bnpc': {
              'bookletVerified': f(BenefitKey.bnpcBooklet),
              'requirementsVerified': f(BenefitKey.bnpcRequirements),
              'remainingWeeklyAmount': t(BenefitKey.bnpcRemainingWeekly),
              if (codes.contains('bnpc_lpg_5')) ...{
                'lpgNoPreviousPurchase': f(BenefitKey.lpgNoPrevious),
                'lpgLastPurchaseDate':
                    f(BenefitKey.lpgNoPrevious) ||
                        t(BenefitKey.lpgLastPurchase).isEmpty
                    ? null
                    : t(BenefitKey.lpgLastPurchase),
              },
              if (codes.contains('bnpc_kerosene_5'))
                'keroseneRemainingLitres': t(BenefitKey.keroseneRemaining),
            },
        },
        if (type == 'solo_parent' &&
            codes.contains('solo_parent_child_goods_10'))
          'soloParent': {
            'annualIncome': t(BenefitKey.soloIncome),
            'childBirthDate': t(BenefitKey.soloChildBirth),
            'bookletVerified': f(BenefitKey.soloBooklet),
          },
        if (type == 'national_athlete_coach' &&
            (codes.contains('naac_20') ||
                codes.contains('naac_sports_equipment_20')))
          'naac': {
            'bookletVerified': f(BenefitKey.naacBooklet),
            if (codes.contains('naac_sports_equipment_20'))
              'equipmentEndorsementVerified': f(BenefitKey.naacEquipment),
          },
        if ((type == 'medal_of_valor_awardee' ||
                type == 'medal_of_valor_dependent') &&
            codes.contains('mov_20'))
          'mov': {
            'entitlementVerified': f(BenefitKey.movEntitlement),
            if (type == 'medal_of_valor_dependent')
              'dependentEligibilityVerified': f(BenefitKey.movDependent),
          },
      },
  };
}

/// Shown when the beneficiary, date or lines changed after verification
/// (AC3). The ticks are cleared; the benefit is not applied until they are
/// ticked again.
const reverifyText =
    'The beneficiary, date or items changed after verification. Verify '
    'again to apply the benefit.';

/// RON-419: "Apply verified statutory benefits" is ticked with no
/// beneficiary.
const benefitNeedsTypeText =
    'Select the beneficiary identification type before applying statutory '
    'benefits.';

/// Why no benefit is asked for yet, or `null` once everything the server
/// needs is entered. A cue, not an eligibility decision: the server decides.
String? benefitCue(BenefitDraft draft, Set<String> codes) {
  if (!draft.selected) return null;
  if (draft.idNo.trim().isEmpty) {
    return 'Enter the beneficiary ID number. No benefit is applied until '
        'the beneficiary is complete.';
  }
  if (draft.name.trim().isEmpty || draft.address.trim().isEmpty) {
    return 'Enter the beneficiary name and address. The server needs both '
        'to apply a benefit.';
  }
  if (draft.text(BenefitKey.evidenceReference).trim().isEmpty) {
    return 'Enter the verification evidence or reference. No benefit is '
        'applied until it is verified.';
  }
  if (codes.isEmpty) {
    return 'None of these items has a reviewed statutory classification, so '
        'no benefit applies to them.';
  }
  return null;
}

/// The invoice fields whose refusals the benefit section shows.
const benefitPreviewFields = {
  'statutoryBenefitVerification',
  'beneficiaryIdType',
  'beneficiaryIdNo',
  'discountBeneficiaryName',
  'discountBeneficiaryAddress',
  'oscaPwdIdNo',
};
