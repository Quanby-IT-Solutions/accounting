/// The web's statutory benefit classification review (RON-317), ported from
/// `apps/web/features/products-services/lib/statutory-classification.ts`.
/// The reviewer records the categories and the evidence; nothing is inferred
/// from the item. The server records who reviewed it and when.
library;

const unclassified = 'Unclassified';
const notEligible = 'Not eligible';
const reviewedEligible = 'Reviewed eligible items';
const statutoryReviewOptions = [unclassified, notEligible, reviewedEligible];

/// `STATUTORY_CATEGORY_LABELS`, in the contract's order.
const statutoryCategoryLabels = {
  'bnpc_general_5':
      'SC/PWD: eligible basic necessities and prime commodities (5%)',
  'bnpc_lpg_5': 'SC/PWD: household LPG up to 11 kg (5%)',
  'bnpc_kerosene_5': 'SC/PWD: kerosene up to 2 litres per month (5%)',
  'sc_pwd_20': 'SC/PWD: covered personal goods or services (20%, VAT exempt)',
  'naac_20': 'National athlete or coach: covered goods or services (20%)',
  'naac_sports_equipment_20':
      'National athlete or coach: endorsed sports equipment (20%)',
  'solo_parent_child_goods_10':
      'Solo parent: covered child goods (10%, VAT exempt)',
  'mov_20': 'Medal of Valor: covered goods or services (20%)',
};

/// The server's rule for a kilogram or litre figure.
final _unit = RegExp(r'^\d+(\.\d{1,6})?$');
final _zero = RegExp(r'^0+(\.0+)?$');

bool _positive(String value) => _unit.hasMatch(value) && !_zero.hasMatch(value);

/// What the review fields hold.
class StatutoryReview {
  const StatutoryReview({
    this.review = unclassified,
    this.codes = const {},
    this.evidence = '',
    this.lpgUnitKg = '',
    this.keroseneUnitLitres = '',
  });

  /// From a saved record's `statutoryDiscountClassification`.
  factory StatutoryReview.of(Object? saved) {
    if (saved is! Map) return const StatutoryReview();
    final codes = saved['categoryCodes'];
    final set = <String>{
      if (codes is List)
        for (final code in codes)
          if (code is String && statutoryCategoryLabels.containsKey(code)) code,
    };
    String text(String key) => saved[key] is String ? saved[key] as String : '';
    return StatutoryReview(
      review: set.isEmpty ? notEligible : reviewedEligible,
      codes: set,
      evidence: text('evidence'),
      lpgUnitKg: text('lpgUnitKg'),
      keroseneUnitLitres: text('keroseneUnitLitres'),
    );
  }

  final String review;
  final Set<String> codes;
  final String evidence;
  final String lpgUnitKg;
  final String keroseneUnitLitres;

  bool _has(String code) => review == reviewedEligible && codes.contains(code);

  bool get needsLpg => _has('bnpc_lpg_5');
  bool get needsKerosene => _has('bnpc_kerosene_5');

  /// What a save sends (`classificationFromFormFields`): `null` for
  /// Unclassified.
  Map<String, Object?>? get body => review == unclassified
      ? null
      : {
          'categoryCodes': [
            if (review == reviewedEligible)
              for (final code in statutoryCategoryLabels.keys)
                if (codes.contains(code)) code,
          ],
          'evidence': evidence.trim(),
          if (needsLpg) 'lpgUnitKg': lpgUnitKg.trim(),
          if (needsKerosene) 'keroseneUnitLitres': keroseneUnitLitres.trim(),
        };

  /// Whether [other] would save the same classification.
  bool sameAs(StatutoryReview other) => '$body' == '${other.body}';

  /// The web's `validateClassificationFields`, by field.
  Map<String, String> validate() => {
    if (review != unclassified && evidence.trim().isEmpty)
      'evidence':
          'Enter the evidence or reference used to review item eligibility.',
    if (review == reviewedEligible && codes.isEmpty)
      'categories':
          'Select at least one reviewed statutory benefit category, or '
          'choose Not eligible.',
    if (needsLpg && !_positive(lpgUnitKg.trim()))
      'lpgUnitKg': 'Enter the LPG kilograms per catalog unit.',
    if (needsKerosene && !_positive(keroseneUnitLitres.trim()))
      'keroseneUnitLitres': 'Enter the kerosene litres per catalog unit.',
  };
}
