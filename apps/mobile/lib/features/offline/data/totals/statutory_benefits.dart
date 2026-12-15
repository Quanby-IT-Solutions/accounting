/// RON-341: a Dart port of the line resolver in
/// `packages/contracts/src/statutory-benefits.ts`. It decides which statutory
/// programme a saved, reviewed item gets for the recorded beneficiary and
/// keeps the running BNPC, LPG and kerosene allowances of one invoice.
///
/// Verification and classification are read as the JSON the sync payload and
/// the saved catalog already hold. The server also subtracts what other
/// invoices used of an allowance; the phone can't see that.
library;

import 'package:mobile/features/offline/data/totals/invoice_calculation.dart';

const statutoryPolicyVersion = '2026-11-28';

const statutoryCategoryCodes = [
  'bnpc_general_5',
  'bnpc_lpg_5',
  'bnpc_kerosene_5',
  'sc_pwd_20',
  'naac_20',
  'naac_sports_equipment_20',
  'solo_parent_child_goods_10',
  'mov_20',
];

/// The programmes that cover goods only, never a service or fee.
bool isGoodsOnlyProgramme(String code) =>
    code.startsWith('bnpc_') ||
    code == 'solo_parent_child_goods_10' ||
    code == 'naac_sports_equipment_20';

const _beneficiaryTypes = [
  'senior_citizen',
  'pwd',
  'national_athlete_coach',
  'solo_parent',
  'medal_of_valor_awardee',
  'medal_of_valor_dependent',
];

final BigInt _zero = BigInt.zero;
final BigInt _weeklyCents = BigInt.from(250000);
final BigInt _weeklyDiscountCents = BigInt.from(12500);
final BigInt _litreScale = BigInt.from(1000000);
final BigInt _lpgLimit = BigInt.from(11) * _litreScale;
final BigInt _keroseneLimit = BigInt.two * _litreScale;
final BigInt _soloParentIncomeLimit = BigInt.from(25000000);
final BigInt _quantityScale = BigInt.from(10000);
final BigInt _five = BigInt.from(5);
final BigInt _fifty = BigInt.from(50);
final BigInt _hundred = BigInt.from(100);

BigInt? _decimal(Object? value, int precision) {
  if (value is! String || value.length > 40) return null;
  final match = RegExp(r'^(\d+)(?:\.(\d+))?$').firstMatch(value.trim());
  if (match == null || (match.group(2)?.length ?? 0) > precision) return null;
  return BigInt.parse(match.group(1)!) * BigInt.from(10).pow(precision) +
      BigInt.parse((match.group(2) ?? '').padRight(precision, '0'));
}

String _formatted(BigInt value, [int precision = 2]) {
  final scale = BigInt.from(10).pow(precision);
  final fraction = (value % scale).toString().padLeft(precision, '0');
  return '${value ~/ scale}.$fraction';
}

BigInt _minimum(List<BigInt> values) =>
    values.reduce((left, right) => left < right ? left : right);

BigInt _ceiling(BigInt value, BigInt divisor) =>
    (value + divisor - BigInt.one) ~/ divisor;

DateTime? _dateOnly(Object? value) {
  if (value is! String) return null;
  final match = RegExp(r'^(\d{4})-(\d{2})-(\d{2})(?:$|T)').firstMatch(value);
  if (match == null ||
      (value.length > 10 && DateTime.tryParse(value) == null)) {
    return null;
  }
  final year = int.parse(match.group(1)!);
  final month = int.parse(match.group(2)!);
  final day = int.parse(match.group(3)!);
  final date = DateTime.utc(year, month, day);
  return date.year == year && date.month == month && date.day == day
      ? date
      : null;
}

String _dateString(DateTime value) =>
    '${value.year.toString().padLeft(4, '0')}-'
    '${value.month.toString().padLeft(2, '0')}-'
    '${value.day.toString().padLeft(2, '0')}';

/// Calendar months, clamping month ends (`statutoryBenefitAddMonths`).
String? statutoryAddMonths(String value, int months) {
  final date = _dateOnly(value);
  if (date == null) return null;
  final last = DateTime.utc(date.year, date.month + months + 1, 0).day;
  final day = date.day < last ? date.day : last;
  return _dateString(DateTime.utc(date.year, date.month + months, day));
}

Map<Object?, Object?>? _map(Object? value) => value is Map ? value : null;

String _text(Object? value) => value is String ? value.trim() : '';

String? _filled(Object? value) =>
    value is String && value.isNotEmpty ? value : null;

/// One line as `StatutoryBenefitLineInput`. [classification] is the saved
/// item's reviewed classification, as the server sent it.
class StatutoryLineInput {
  const StatutoryLineInput({
    required this.lineNo,
    required this.quantity,
    required this.grossSalesVatInclusive,
    this.productServiceId,
    this.productType,
    this.classification,
    this.excluded = false,
  });

  final int lineNo;
  final int? productServiceId;

  /// `product`, `service` or `fee`.
  final String? productType;
  final Object? classification;
  final String quantity;
  final String grossSalesVatInclusive;
  final bool excluded;
}

/// `StatutoryBenefitDecision`.
class StatutoryDecision {
  const StatutoryDecision({
    required this.lineNo,
    required this.status,
    required this.reason,
    this.policyCode,
    this.beneficiaryType,
    this.categoryCodes,
    this.benefit,
    this.capEligibleAmount,
    this.lpgKilograms,
    this.keroseneLitres,
  });

  final int lineNo;

  /// `eligible`, `not_eligible`, `unclassified` or `verification_required`.
  final String status;
  final String reason;
  final String? policyCode;
  final String? beneficiaryType;
  final List<Object?>? categoryCodes;
  final StatutoryLineBenefit? benefit;
  final String? capEligibleAmount;
  final String? lpgKilograms;
  final String? keroseneLitres;

  Map<String, Object?> toJson() => {
    'lineNo': lineNo,
    'policyVersion': statutoryPolicyVersion,
    'status': status,
    'reason': reason,
    'policyCode': ?policyCode,
    'beneficiaryType': ?beneficiaryType,
    'categoryCodes': ?categoryCodes,
    'benefit': ?benefit?.toJson(),
    'capEligibleAmount': ?capEligibleAmount,
    'lpgKilograms': ?lpgKilograms,
    'keroseneLitres': ?keroseneLitres,
  };
}

/// The invoice's running allowances (`createStatutoryBenefitState`).
class StatutoryState {
  StatutoryState({
    required this.beneficiaryType,
    required this.beneficiaryIdNo,
    required this.transactionDate,
    required this.verification,
  }) {
    final type = _filled(beneficiaryType);
    if ((type != null) != _text(beneficiaryIdNo).isNotEmpty) {
      errors.add('A complete beneficiary type and ID pair is required.');
    }
    if (type != null && !_beneficiaryTypes.contains(type)) {
      errors.add('The beneficiary category is not supported.');
    }
    final transaction = _dateOnly(transactionDate);
    if (transaction == null) {
      errors.add('A valid transaction date is required.');
    }
    final bnpc = _map(verification['bnpc']);
    final weekly = _decimal(bnpc?['remainingWeeklyAmount'], 2);
    final declared = bnpc?['remainingWeeklyDiscountAmount'];
    final weeklyDiscount = _decimal(declared, 2);
    final kerosene = _decimal(bnpc?['keroseneRemainingLitres'], 6);
    final last = _filled(bnpc?['lpgLastPurchaseDate']);
    final none = bnpc?['lpgNoPreviousPurchase'] == true;
    if (transaction == null) {
      lpgAvailable = false;
    } else if (last == null) {
      lpgAvailable = none;
    } else {
      final previous = _dateOnly(last);
      final next = statutoryAddMonths(last, 5);
      lpgAvailable =
          next != null &&
          !previous!.isAfter(transaction) &&
          !_dateOnly(next)!.isAfter(transaction) &&
          !none;
    }
    final withinWeek = weekly != null && weekly <= _weeklyCents;
    remainingWeeklyCents = withinWeek ? weekly : _zero;
    if (declared == null) {
      remainingWeeklyDiscountCents = withinWeek
          ? (weekly * _five + _fifty) ~/ _hundred
          : _zero;
    } else {
      remainingWeeklyDiscountCents =
          weeklyDiscount != null && weeklyDiscount <= _weeklyDiscountCents
          ? weeklyDiscount
          : _zero;
    }
    remainingKeroseneMicrolitres =
        kerosene != null && kerosene <= _keroseneLimit ? kerosene : _zero;
    remainingLpgMilligrams = lpgAvailable ? _lpgLimit : _zero;
  }

  final String? beneficiaryType;
  final String? beneficiaryIdNo;

  /// `yyyy-MM-dd`, the Philippine business date.
  final String transactionDate;
  final Map<Object?, Object?> verification;
  final List<String> errors = [];
  late BigInt remainingWeeklyCents;
  late BigInt remainingWeeklyDiscountCents;
  late BigInt remainingKeroseneMicrolitres;
  late BigInt remainingLpgMilligrams;
  late bool lpgAvailable;
  final Set<StatutoryDecision> _committed = {};
}

/// `resolveStatutoryLineBenefit`.
StatutoryDecision resolveStatutoryLineBenefit(
  StatutoryLineInput input,
  StatutoryState state,
) {
  final classification = _map(input.classification);
  final rawCodes = classification?['categoryCodes'];
  final type = _filled(state.beneficiaryType);
  StatutoryDecision result(
    String status,
    String reason, {
    String? code,
    StatutoryLineBenefit? benefit,
    String? cap,
    String? lpg,
    String? kerosene,
  }) => StatutoryDecision(
    lineNo: input.lineNo,
    status: status,
    reason: reason,
    policyCode: code,
    beneficiaryType: type,
    categoryCodes: rawCodes is List ? List<Object?>.of(rawCodes) : null,
    benefit: benefit,
    capEligibleAmount: cap,
    lpgKilograms: lpg,
    keroseneLitres: kerosene,
  );
  if (input.excluded) {
    return result(
      'not_eligible',
      'This line is excluded from statutory benefits.',
    );
  }
  final productId = input.productServiceId;
  if (productId == null ||
      productId <= 0 ||
      classification == null ||
      classification['version'] != 1 ||
      _text(classification['reviewedById']).isEmpty ||
      _dateOnly(classification['reviewedAt']) == null ||
      _text(classification['evidence']).isEmpty ||
      rawCodes is! List ||
      rawCodes.any((code) => !statutoryCategoryCodes.contains(code))) {
    return result(
      'unclassified',
      'No reviewed catalogue classification is recorded for this line.',
    );
  }
  if (rawCodes.isEmpty) {
    return result(
      'not_eligible',
      'The reviewed catalogue item has no eligible statutory programme.',
    );
  }
  if (type == null && _text(state.beneficiaryIdNo).isEmpty) {
    return result('not_eligible', 'No beneficiary is selected.');
  }
  if (state.errors.isNotEmpty) {
    return result('verification_required', state.errors.first);
  }
  String? first(List<String> options) {
    for (final option in options) {
      if (rawCodes.contains(option)) return option;
    }
    return null;
  }

  final code = switch (type) {
    'senior_citizen' || 'pwd' => first(const [
      'sc_pwd_20',
      'bnpc_lpg_5',
      'bnpc_kerosene_5',
      'bnpc_general_5',
    ]),
    'solo_parent' => first(const ['solo_parent_child_goods_10']),
    'national_athlete_coach' => first(const [
      'naac_sports_equipment_20',
      'naac_20',
    ]),
    'medal_of_valor_awardee' ||
    'medal_of_valor_dependent' => first(const ['mov_20']),
    _ => null,
  };
  if (code == null) {
    return result(
      'not_eligible',
      "The reviewed item is not covered by this beneficiary's programme.",
    );
  }
  final productType = _filled(input.productType);
  if (productType != null &&
      productType != 'product' &&
      isGoodsOnlyProgramme(code)) {
    return result(
      'not_eligible',
      'This goods-only programme does not cover a service or fee line.',
      code: code,
    );
  }
  if (rawCodes.contains('bnpc_lpg_5') && rawCodes.contains('bnpc_kerosene_5')) {
    return result(
      'verification_required',
      'Review the conflicting LPG and kerosene item classifications.',
      code: code,
    );
  }
  final verification = state.verification;
  if (verification['identityVerified'] != true ||
      verification['personalUseVerified'] != true ||
      _text(verification['evidenceReference']).isEmpty) {
    return result(
      'verification_required',
      'Verify beneficiary identity, personal use and the evidence reference.',
      code: code,
    );
  }
  final quantity = _decimal(input.quantity, 4);
  final gross = _decimal(input.grossSalesVatInclusive, 2);
  if (quantity == null || quantity <= _zero || gross == null) {
    return result(
      'verification_required',
      'A valid recorded quantity and original retail amount are required.',
      code: code,
    );
  }
  if (gross == _zero) {
    return result(
      'not_eligible',
      'This line has no amount eligible for a discount.',
      code: code,
    );
  }
  StatutoryDecision eligible(
    String rate,
    String vatTreatment,
    String discountBasis, {
    BigInt? amount,
    String? cap,
    String? lpg,
    String? kerosene,
  }) => result(
    'eligible',
    'The item and beneficiary evidence meet the recorded programme conditions.',
    code: code,
    benefit: StatutoryLineBenefit(
      rate: rate,
      vatTreatment: vatTreatment,
      discountBasis: discountBasis,
      eligibleGrossAmount: _formatted(amount ?? gross),
    ),
    cap: cap,
    lpg: lpg,
    kerosene: kerosene,
  );
  if (code == 'sc_pwd_20') {
    return verification['scPwd20DocumentsVerified'] == true
        ? eligible('0.20', 'exempt', 'net_of_vat')
        : result(
            'verification_required',
            'Verify the required SC/PWD documents for this covered purchase.',
            code: code,
          );
  }
  if (code == 'solo_parent_child_goods_10') {
    final solo = _map(verification['soloParent']);
    final income = _decimal(solo?['annualIncome'], 2);
    final birth = _dateOnly(solo?['childBirthDate']);
    final date = _dateOnly(state.transactionDate)!;
    if (solo?['bookletVerified'] != true || income == null || birth == null) {
      return result(
        'verification_required',
        "Verify the solo-parent booklet, annual income and qualifying child's "
            'birth date.',
        code: code,
      );
    }
    final seventh = statutoryAddMonths(_dateString(birth), 84)!;
    if (income >= _soloParentIncomeLimit ||
        birth.isAfter(date) ||
        _dateString(date).compareTo(seventh) >= 0) {
      return result(
        'not_eligible',
        "The solo-parent income or child's age is outside the qualifying "
            'limits.',
        code: code,
      );
    }
    return eligible('0.10', 'exempt', 'net_of_vat');
  }
  if (code == 'naac_20' || code == 'naac_sports_equipment_20') {
    final naac = _map(verification['naac']);
    if (naac?['bookletVerified'] != true ||
        (code == 'naac_sports_equipment_20' &&
            naac?['equipmentEndorsementVerified'] != true)) {
      return result(
        'verification_required',
        'Verify the PNSTM booklet and sports-equipment endorsement when '
            'required.',
        code: code,
      );
    }
    return eligible('0.20', 'preserve_original_vat', 'net_of_vat');
  }
  if (code == 'mov_20') {
    final mov = _map(verification['mov']);
    if (mov?['entitlementVerified'] != true ||
        (type == 'medal_of_valor_dependent' &&
            mov?['dependentEligibilityVerified'] != true)) {
      return result(
        'verification_required',
        "Verify MOV entitlement and the dependent's eligibility when "
            'applicable.',
        code: code,
      );
    }
    return eligible('0.20', 'discounted_vat', 'retail_price');
  }
  final bnpc = _map(verification['bnpc']);
  final weekly = _decimal(bnpc?['remainingWeeklyAmount'], 2);
  final declared = bnpc?['remainingWeeklyDiscountAmount'];
  final discountBudget = _decimal(declared, 2);
  if (bnpc == null ||
      bnpc['bookletVerified'] != true ||
      bnpc['requirementsVerified'] != true ||
      weekly == null ||
      weekly > _weeklyCents ||
      (declared != null &&
          (discountBudget == null || discountBudget > _weeklyDiscountCents))) {
    return result(
      'verification_required',
      'Verify the BNPC booklet, purchase conditions and remaining weekly '
          'allowance (up to 2,500.00).',
      code: code,
    );
  }
  if (state.remainingWeeklyCents == _zero) {
    return result(
      'not_eligible',
      'The verified weekly BNPC allowance is exhausted.',
      code: code,
    );
  }
  if (state.remainingWeeklyDiscountCents == _zero) {
    return result(
      'not_eligible',
      'The weekly BNPC discount maximum of 125.00 is exhausted.',
      code: code,
    );
  }
  var amount = _minimum([
    gross,
    state.remainingWeeklyCents,
    state.remainingWeeklyDiscountCents * BigInt.from(20) + BigInt.from(9),
  ]);
  BigInt? physical;
  if (code == 'bnpc_lpg_5') {
    final unit = _decimal(classification['lpgUnitKg'], 6);
    final last = _filled(bnpc['lpgLastPurchaseDate']);
    final none = bnpc['lpgNoPreviousPurchase'] == true;
    var invalid = unit == null || unit == _zero || (last == null && !none);
    if (last != null) {
      final previous = _dateOnly(last);
      invalid =
          invalid ||
          previous == null ||
          previous.isAfter(_dateOnly(state.transactionDate)!) ||
          none;
    }
    if (invalid) {
      return result(
        'verification_required',
        "Verify household LPG weight and the booklet's previous purchase date "
            'or confirmed absence of a previous purchase.',
        code: code,
      );
    }
    if (unit! > _lpgLimit) {
      return result(
        'not_eligible',
        'This LPG container exceeds the 11 kg household limit.',
        code: code,
      );
    }
    if (!state.lpgAvailable || state.remainingLpgMilligrams == _zero) {
      return result(
        'not_eligible',
        'The LPG allowance is unavailable within five months of the previous '
            'purchase or is exhausted.',
        code: code,
      );
    }
    physical = _ceiling(unit * quantity, _quantityScale);
    amount = _minimum([
      amount,
      (gross * state.remainingLpgMilligrams) ~/ physical,
    ]);
  } else if (code == 'bnpc_kerosene_5') {
    final unit = _decimal(classification['keroseneUnitLitres'], 6);
    final remaining = _decimal(bnpc['keroseneRemainingLitres'], 6);
    if (unit == null ||
        unit == _zero ||
        remaining == null ||
        remaining > _keroseneLimit) {
      return result(
        'verification_required',
        "Verify kerosene unit volume and the booklet's remaining monthly "
            'litres (up to 2).',
        code: code,
      );
    }
    if (state.remainingKeroseneMicrolitres == _zero) {
      return result(
        'not_eligible',
        'The verified monthly kerosene allowance is exhausted.',
        code: code,
      );
    }
    physical = _ceiling(unit * quantity, _quantityScale);
    amount = _minimum([
      amount,
      (gross * state.remainingKeroseneMicrolitres) ~/ physical,
    ]);
  }
  if (amount == _zero) {
    return result(
      'not_eligible',
      'No remaining allowance can cover a monetary portion of this line.',
      code: code,
    );
  }
  final used = physical == null
      ? null
      : _formatted(_ceiling(physical * amount, gross), 6);
  return eligible(
    '0.05',
    'discounted_vat',
    'retail_price',
    amount: amount,
    cap: _formatted(amount),
    lpg: code == 'bnpc_lpg_5' ? used : null,
    kerosene: code == 'bnpc_lpg_5' ? null : used,
  );
}

/// `commitStatutoryBenefitUsage`: call only when the calculator selected the
/// benefit over a regular promotion. Returns the server's refusal when the
/// allowance no longer covers it.
String? commitStatutoryBenefitUsage(
  StatutoryState state,
  StatutoryDecision decision,
) {
  if (decision.status != 'eligible' ||
      decision.benefit == null ||
      state._committed.contains(decision)) {
    return null;
  }
  final weekly = _decimal(decision.capEligibleAmount ?? '0', 2)!;
  final discount = (weekly * _five + _fifty) ~/ _hundred;
  final lpg = _decimal(decision.lpgKilograms ?? '0', 6)!;
  final kerosene = _decimal(decision.keroseneLitres ?? '0', 6)!;
  if (weekly > state.remainingWeeklyCents ||
      discount > state.remainingWeeklyDiscountCents ||
      lpg > state.remainingLpgMilligrams ||
      kerosene > state.remainingKeroseneMicrolitres) {
    return 'Statutory allowance changed; recalculate this invoice before '
        'applying the benefit.';
  }
  state.remainingWeeklyCents -= weekly;
  state.remainingWeeklyDiscountCents -= discount;
  state.remainingLpgMilligrams -= lpg;
  state.remainingKeroseneMicrolitres -= kerosene;
  state.lpgAvailable = state.remainingLpgMilligrams > _zero;
  state._committed.add(decision);
  return null;
}
