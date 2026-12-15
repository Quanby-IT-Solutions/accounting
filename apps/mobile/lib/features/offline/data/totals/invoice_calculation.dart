/// RON-341: a Dart port of `packages/contracts/src/invoice-calculation.ts`
/// (`calculateInvoiceAmounts`), so an offline draft can show the figures the
/// server will compute. The server stays authoritative and recalculates at
/// sync. Decimal strings and [BigInt] only, never `double` (P05).
///
/// Change the TypeScript first, then mirror it here and regenerate the parity
/// fixtures (`apps/backend/test/offline-totals-fixtures.gen.ts`).
library;

import 'package:mobile/features/invoices/data/invoice_withholding.dart'
    show invoiceMoney, invoiceMoneyCents;

final BigInt _zero = BigInt.zero;
final BigInt _scale = BigInt.from(1000000);
final BigInt _maxCents = BigInt.parse('9999999999999999');
final BigInt _maxQuantity = BigInt.parse('100000000000000');
final BigInt _quantityScale = BigInt.from(10000);
final BigInt _twenty = BigInt.from(20);
final BigInt _hundred = BigInt.from(100);
final Set<BigInt> _statutoryRates = {
  BigInt.from(50000),
  BigInt.from(100000),
  BigInt.from(200000),
};

/// [value] divided by [divisor], half up, for nonnegative values.
BigInt divideHalfUp(BigInt value, BigInt divisor) =>
    (value + divisor ~/ BigInt.two) ~/ divisor;

/// [value] scaled by 10^[digits], or `null` when it is not a nonnegative
/// decimal with at most [digits] places and 14 whole digits.
BigInt? scaledInput(String? value, int digits) {
  final text = (value ?? '').trim();
  if (!RegExp('^\\d+(?:\\.\\d{1,$digits})?\$').hasMatch(text)) return null;
  final parts = text.split('.');
  if (parts.first.length > 14) return null;
  final fraction = parts.length > 1 ? parts[1] : '';
  return BigInt.parse(parts.first) * BigInt.from(10).pow(digits) +
      BigInt.parse(fraction.padRight(digits, '0'));
}

/// What JavaScript's `String(Number(text))` writes for a small decimal such as
/// a rate: `"0.120000"` is `"0.12"`.
String plainDecimal(String? value) {
  final text = (value ?? '').trim();
  final match = RegExp(r'^(\d*)(?:\.(\d*))?$').firstMatch(text);
  if (match == null) return text;
  var whole = (match.group(1) ?? '').replaceFirst(RegExp(r'^0+'), '');
  if (whole.isEmpty) whole = '0';
  final fraction = (match.group(2) ?? '').replaceFirst(RegExp(r'0+$'), '');
  return fraction.isEmpty ? whole : '$whole.$fraction';
}

BigInt _cents(String value) => invoiceMoneyCents(value)!;

/// A resolved statutory benefit on one line.
class StatutoryLineBenefit {
  const StatutoryLineBenefit({
    required this.rate,
    required this.vatTreatment,
    required this.discountBasis,
    required this.eligibleGrossAmount,
    this.recordedDiscountSelection,
  });

  final String rate;

  /// `exempt`, `discounted_vat` or `preserve_original_vat`.
  final String vatTreatment;

  /// `net_of_vat` or `retail_price`.
  final String discountBasis;
  final String eligibleGrossAmount;
  final String? recordedDiscountSelection;

  Map<String, Object?> toJson() => {
    'rate': rate,
    'vatTreatment': vatTreatment,
    'discountBasis': discountBasis,
    'eligibleGrossAmount': eligibleGrossAmount,
    'recordedDiscountSelection': ?recordedDiscountSelection,
  };
}

/// One line as `InvoiceCalculationLineInput`.
class CalculationLine {
  const CalculationLine({
    this.quantity,
    this.unitPrice,
    this.discountAmount,
    this.taxType,
    this.taxRate,
    this.vatInclusive,
    this.recordedVatAmount,
    this.vatExemptionRate,
    this.statutoryBenefit,
  });

  final String? quantity;
  final String? unitPrice;
  final String? discountAmount;
  final String? taxType;
  final String? taxRate;
  final bool? vatInclusive;
  final String? recordedVatAmount;
  final String? vatExemptionRate;
  final StatutoryLineBenefit? statutoryBenefit;

  /// This line without its benefit, optionally with another discount.
  CalculationLine _plain({String? discountAmount}) => CalculationLine(
    quantity: quantity,
    unitPrice: unitPrice,
    discountAmount: discountAmount ?? this.discountAmount,
    taxType: taxType,
    taxRate: taxRate,
    vatInclusive: vatInclusive,
    recordedVatAmount: recordedVatAmount,
    vatExemptionRate: vatExemptionRate,
  );
}

/// `InvoiceCalculatedLine`. Amounts are empty strings while incomplete.
class CalculatedLine {
  const CalculatedLine({
    this.isComplete = false,
    this.errors = const [],
    this.quantity = '',
    this.unitPrice = '',
    this.grossAmount = '',
    this.grossSalesVatInclusive = '',
    this.vatBeforeDiscount = '',
    this.amountNetOfVat = '',
    this.discountAmount = '',
    this.discountBase = '',
    this.statutoryDiscount = '',
    this.revenueAmount = '',
    this.vatAmount = '',
    this.netAmount = '',
    this.totalAmount = '',
    this.taxType,
    this.vatInclusive = false,
    this.benefit,
  });

  final bool isComplete;
  final List<String> errors;
  final String quantity;
  final String unitPrice;
  final String grossAmount;
  final String grossSalesVatInclusive;
  final String vatBeforeDiscount;
  final String amountNetOfVat;
  final String discountAmount;
  final String discountBase;
  final String statutoryDiscount;
  final String revenueAmount;
  final String vatAmount;
  final String netAmount;
  final String totalAmount;
  final String? taxType;
  final bool vatInclusive;

  /// The statutory evidence, keyed as the server records it.
  final Map<String, Object?>? benefit;

  Map<String, Object?> toJson() => {
    'isComplete': isComplete,
    'errors': errors,
    'quantity': quantity,
    'unitPrice': unitPrice,
    'grossAmount': grossAmount,
    'grossSalesVatInclusive': grossSalesVatInclusive,
    'vatBeforeDiscount': vatBeforeDiscount,
    'amountNetOfVat': amountNetOfVat,
    'discountAmount': discountAmount,
    'discountBase': discountBase,
    'statutoryDiscount': statutoryDiscount,
    'revenueAmount': revenueAmount,
    'vatAmount': vatAmount,
    'netAmount': netAmount,
    'totalAmount': totalAmount,
    'taxType': taxType,
    'vatInclusive': vatInclusive,
    'benefit': benefit,
  };
}

const _moneyFields = [
  'grossAmount',
  'lineDiscount',
  'totalSalesVatInclusive',
  'lessVat',
  'amountNetOfVat',
  'discountBase',
  'scPwdDiscount',
  'vatableSales',
  'vatExemptSales',
  'nonVatSales',
  'exemptSales',
  'vatZeroRatedSales',
  'vatAmount',
  'netAmount',
];

/// `InvoiceAmountCalculation`. [money] holds the invoice sums by the server's
/// names; they are empty strings while incomplete.
class InvoiceCalculation {
  const InvoiceCalculation({
    required this.money,
    required this.isComplete,
    required this.errors,
    required this.lines,
    required this.withholdingTax,
    required this.amountDue,
    required this.additionalVat,
    required this.totalAmountDue,
  });

  final Map<String, String> money;
  final bool isComplete;
  final List<String> errors;
  final List<CalculatedLine> lines;
  final String withholdingTax;
  final String amountDue;
  final String additionalVat;
  final String totalAmountDue;

  String operator [](String field) => money[field]!;

  Map<String, Object?> toJson() => {
    ...money,
    'isComplete': isComplete,
    'errors': errors,
    'lines': [for (final line in lines) line.toJson()],
    'withholdingTax': withholdingTax,
    'amountDue': amountDue,
    'additionalVat': additionalVat,
    'totalAmountDue': totalAmountDue,
  };
}

/// Decimal inputs, integer-cent calculations, one rounding decision per line.
InvoiceCalculation calculateInvoiceAmounts(
  List<CalculationLine> input, {
  bool sellerIsNonVat = false,
  bool historicalRecord = false,
  bool statutoryDiscountEligible = false,
  String? withholdingTax,
}) {
  if (!historicalRecord && input.any((line) => line.statutoryBenefit != null)) {
    return _calculateBenefitInvoice(input, sellerIsNonVat, withholdingTax);
  }
  final errors = <String>[];
  final statutoryEligible = statutoryDiscountEligible && !historicalRecord;
  final money = {for (final field in _moneyFields) field: _zero};
  void add(String field, BigInt value) => money[field] = money[field]! + value;
  if (input.isEmpty) errors.add('Add at least one invoice line.');
  final lines = <CalculatedLine>[];
  for (final (index, line) in input.indexed) {
    final lineErrors = <String>[];
    void fail(String message) => lineErrors.add('Line ${index + 1}: $message');
    void refuse() {
      errors.addAll(lineErrors);
      lines.add(CalculatedLine(errors: lineErrors));
    }

    final quantity = scaledInput(line.quantity, 4);
    final price = scaledInput(line.unitPrice, 2);
    final discount = scaledInput(line.discountAmount ?? '0', 2);
    final rate = scaledInput(line.taxRate, 6);
    final taxType = line.taxType;
    if (quantity == null || quantity <= _zero || quantity >= _maxQuantity) {
      fail(
        'enter a positive quantity below ten billion with at most four '
        'decimal places.',
      );
    }
    if (price == null) {
      fail('enter a valid unit price with at most two decimal places.');
    }
    if (discount == null) fail('enter a valid nonnegative line discount.');
    if (!sellerIsNonVat && taxType == null) {
      fail('confirm the tax treatment before calculating VAT.');
    }
    if (!historicalRecord &&
        !statutoryEligible &&
        taxType == 'vatable' &&
        (rate == null || rate > _scale)) {
      fail('confirm a valid VAT rate.');
    }
    if (sellerIsNonVat && (taxType == 'vatable' || taxType == 'zero_rated')) {
      fail(
        'a NON-VAT seller cannot charge VAT or issue a zero-rated VAT sale.',
      );
    }
    if (lineErrors.isNotEmpty ||
        quantity == null ||
        price == null ||
        discount == null) {
      refuse();
      continue;
    }
    final gross = divideHalfUp(quantity * price, _quantityScale);
    if (gross > _maxCents) {
      fail('the line amount exceeds the supported monetary limit.');
    }
    if (discount > gross) {
      fail('the line discount cannot exceed its gross amount.');
    }
    var beforeVat = _zero;
    var afterVat = _zero;
    var base = gross;
    var discountBase = discount;
    var faceDiscount = discount;
    var statutory = _zero;
    final inclusive = !sellerIsNonVat && line.vatInclusive != false;
    if (historicalRecord) {
      final recorded = scaledInput(line.recordedVatAmount, 2);
      if (recorded == null) {
        fail('confirm the VAT amount recorded on the original invoice.');
      } else if (sellerIsNonVat && recorded > _zero) {
        fail('a NON-VAT original invoice cannot contain VAT.');
      } else {
        final remaining = gross >= discount ? gross - discount : _zero;
        if (inclusive && recorded > remaining) {
          fail('recorded VAT exceeds the original line amount.');
        } else {
          afterVat = recorded;
          beforeVat = remaining > _zero
              ? divideHalfUp(gross * recorded, remaining)
              : _zero;
          base = inclusive ? gross - beforeVat : gross;
          discountBase = inclusive
              ? discount - (beforeVat - recorded)
              : discount;
        }
      }
    } else if (statutoryEligible) {
      final originalRate = scaledInput(line.vatExemptionRate, 6);
      if (!sellerIsNonVat &&
          inclusive &&
          (originalRate == null || originalRate > _scale)) {
        fail(
          'verify the original VAT rate before applying the statutory '
          'exemption.',
        );
      } else {
        base = !sellerIsNonVat && inclusive && originalRate != null
            ? divideHalfUp(gross * _scale, _scale + originalRate)
            : gross;
        beforeVat = sellerIsNonVat || !inclusive ? _zero : gross - base;
        statutory = divideHalfUp(base * _twenty, _hundred);
        discountBase = statutory;
        faceDiscount = statutory + beforeVat;
      }
    } else if (!sellerIsNonVat && taxType == 'vatable' && rate != null) {
      if (inclusive) {
        base = divideHalfUp(gross * _scale, _scale + rate);
        final afterBase = divideHalfUp(
          (gross - discount) * _scale,
          _scale + rate,
        );
        beforeVat = gross - base;
        discountBase = base - afterBase;
        afterVat = gross - discount - afterBase;
      } else {
        beforeVat = divideHalfUp(gross * rate, _scale);
        afterVat = divideHalfUp((gross - discount) * rate, _scale);
      }
    }
    if (lineErrors.isNotEmpty) {
      refuse();
      continue;
    }
    final revenue = base - discountBase;
    final total = revenue + afterVat;
    final inclusiveGross = base + beforeVat;
    if (total > _maxCents || inclusiveGross > _maxCents) {
      fail('the line amount exceeds the supported monetary limit.');
      refuse();
      continue;
    }
    add('grossAmount', gross);
    add('lineDiscount', faceDiscount);
    add('totalSalesVatInclusive', inclusiveGross);
    add('lessVat', beforeVat);
    add('amountNetOfVat', base);
    add('discountBase', discountBase);
    add('scPwdDiscount', statutory);
    add('vatAmount', afterVat);
    add('netAmount', total);
    if (statutoryEligible ||
        taxType == 'vat_exempt' ||
        taxType == 'non_vat' ||
        taxType == 'out_of_scope' ||
        sellerIsNonVat ||
        taxType == null) {
      add('vatExemptSales', revenue);
    } else if (taxType == 'zero_rated') {
      add('vatZeroRatedSales', revenue);
    } else {
      add('vatableSales', revenue);
    }
    if (taxType == 'non_vat') add('nonVatSales', revenue);
    if (statutoryEligible ||
        taxType == 'vat_exempt' ||
        taxType == 'out_of_scope') {
      add('exemptSales', revenue);
    }
    final fraction = (quantity % _quantityScale).toString().padLeft(4, '0');
    lines.add(
      CalculatedLine(
        isComplete: true,
        quantity: '${quantity ~/ _quantityScale}.$fraction',
        unitPrice: invoiceMoney(price),
        grossAmount: invoiceMoney(gross),
        grossSalesVatInclusive: invoiceMoney(inclusiveGross),
        vatBeforeDiscount: invoiceMoney(beforeVat),
        amountNetOfVat: invoiceMoney(base),
        discountAmount: invoiceMoney(faceDiscount),
        discountBase: invoiceMoney(discountBase),
        statutoryDiscount: invoiceMoney(statutory),
        revenueAmount: invoiceMoney(revenue),
        vatAmount: invoiceMoney(afterVat),
        netAmount: invoiceMoney(inclusive ? total : revenue),
        totalAmount: invoiceMoney(total),
        taxType: statutoryEligible ? 'vat_exempt' : taxType,
        vatInclusive: inclusive,
      ),
    );
  }
  final withholding = scaledInput(withholdingTax ?? '0', 2);
  if (withholding == null) {
    errors.add('Enter a valid nonnegative withholding-tax amount.');
  }
  final baseAfterDiscount = money['amountNetOfVat']! - money['discountBase']!;
  if (withholding != null && withholding > baseAfterDiscount) {
    errors.add(
      'Withholding tax cannot exceed the invoice amount net of VAT and '
      'discounts.',
    );
  }
  if (money.values.any((value) => value > _maxCents)) {
    errors.add('The invoice exceeds the supported monetary limit.');
  }
  final complete = errors.isEmpty;
  String done(BigInt value) => complete ? invoiceMoney(value) : '';
  return InvoiceCalculation(
    money: {for (final entry in money.entries) entry.key: done(entry.value)},
    isComplete: complete,
    errors: errors,
    lines: lines,
    withholdingTax: done(withholding ?? _zero),
    amountDue: done(baseAfterDiscount - (withholding ?? _zero)),
    additionalVat: done(money['vatAmount']!),
    totalAmountDue: done(money['netAmount']! - (withholding ?? _zero)),
  );
}

InvoiceCalculation _calculateBenefitInvoice(
  List<CalculationLine> input,
  bool sellerIsNonVat,
  String? withholdingTax,
) {
  final totals = {for (final field in _moneyFields) field: _zero};
  final errors = <String>[];
  final lines = <CalculatedLine>[];
  for (final (index, line) in input.indexed) {
    final ordinary = calculateInvoiceAmounts([
      line._plain(),
    ], sellerIsNonVat: sellerIsNonVat);
    var selected = ordinary;
    if (ordinary.isComplete && line.statutoryBenefit != null) {
      selected = _calculateBenefitLine(line, ordinary, sellerIsNonVat);
    }
    if (!selected.isComplete) {
      errors.addAll(
        selected.errors.map(
          (error) =>
              error.replaceFirst(RegExp(r'^Line 1:'), 'Line ${index + 1}:'),
        ),
      );
    } else {
      for (final field in _moneyFields) {
        totals[field] = totals[field]! + _cents(selected[field]);
      }
    }
    lines.add(
      selected.lines.isEmpty ? const CalculatedLine() : selected.lines.first,
    );
  }
  final withholding = invoiceMoneyCents(withholdingTax ?? '0');
  if (withholding == null) {
    errors.add('Enter a valid nonnegative withholding-tax amount.');
  }
  final netBase = totals['amountNetOfVat']! - totals['discountBase']!;
  if (withholding != null && withholding > netBase) {
    errors.add(
      'Withholding tax cannot exceed the invoice amount net of VAT and '
      'discounts.',
    );
  }
  if (totals.values.any((value) => value > _maxCents)) {
    errors.add('The invoice exceeds the supported monetary limit.');
  }
  final complete = errors.isEmpty;
  String done(BigInt value) => complete ? invoiceMoney(value) : '';
  return InvoiceCalculation(
    money: {for (final field in _moneyFields) field: done(totals[field]!)},
    isComplete: complete,
    errors: errors,
    lines: lines,
    withholdingTax: done(withholding ?? _zero),
    amountDue: done(netBase - (withholding ?? _zero)),
    additionalVat: done(totals['vatAmount']!),
    totalAmountDue: done(totals['netAmount']! - (withholding ?? _zero)),
  );
}

InvoiceCalculation _calculateBenefitLine(
  CalculationLine line,
  InvoiceCalculation ordinary,
  bool sellerIsNonVat,
) {
  final benefit = line.statutoryBenefit!;
  InvoiceCalculation fail(String message) {
    final shown = ordinary.lines.first;
    return InvoiceCalculation(
      money: ordinary.money,
      isComplete: false,
      errors: ['Line 1: $message'],
      lines: [
        CalculatedLine(
          errors: [message],
          quantity: shown.quantity,
          unitPrice: shown.unitPrice,
          grossAmount: shown.grossAmount,
          grossSalesVatInclusive: shown.grossSalesVatInclusive,
          vatBeforeDiscount: shown.vatBeforeDiscount,
          amountNetOfVat: shown.amountNetOfVat,
          discountAmount: shown.discountAmount,
          discountBase: shown.discountBase,
          statutoryDiscount: shown.statutoryDiscount,
          revenueAmount: shown.revenueAmount,
          vatAmount: shown.vatAmount,
          netAmount: shown.netAmount,
          totalAmount: shown.totalAmount,
          taxType: shown.taxType,
          vatInclusive: shown.vatInclusive,
        ),
      ],
      withholdingTax: ordinary.withholdingTax,
      amountDue: ordinary.amountDue,
      additionalVat: ordinary.additionalVat,
      totalAmountDue: ordinary.totalAmountDue,
    );
  }

  final rate = scaledInput(benefit.rate, 6);
  final eligible = invoiceMoneyCents(benefit.eligibleGrossAmount);
  if (rate == null || !_statutoryRates.contains(rate) || eligible == null) {
    return fail(
      'Confirm a supported statutory discount rate and eligible amount.',
    );
  }
  if (!const [
        'exempt',
        'discounted_vat',
        'preserve_original_vat',
      ].contains(benefit.vatTreatment) ||
      !const ['net_of_vat', 'retail_price'].contains(benefit.discountBasis)) {
    return fail('Confirm the statutory VAT treatment and discount basis.');
  }
  final undiscounted = calculateInvoiceAmounts([
    line._plain(discountAmount: '0'),
  ], sellerIsNonVat: sellerIsNonVat);
  if (!undiscounted.isComplete) return undiscounted;
  final original = undiscounted.lines.first;
  final grossInclusive = _cents(undiscounted['totalSalesVatInclusive']);
  final originalBase = _cents(undiscounted['amountNetOfVat']);
  final originalVat = _cents(undiscounted['vatAmount']);
  final sourceGross = _cents(original.grossAmount);
  if (eligible > grossInclusive) {
    return fail(
      'The eligible amount cannot exceed the original line price including VAT.',
    );
  }
  if (grossInclusive == _zero || eligible == _zero) return ordinary;
  if (benefit.vatTreatment == 'exempt' && eligible != grossInclusive) {
    return fail(
      'Split eligible personal items and other purchases into separate '
      'invoice lines.',
    );
  }
  final eligibleBase = divideHalfUp(originalBase * eligible, grossInclusive);
  final discountBasis = benefit.discountBasis == 'retail_price'
      ? eligible
      : eligibleBase;
  final minimumDiscount = divideHalfUp(discountBasis * rate, _scale);
  final ordinaryDiscount = _cents(line.discountAmount ?? '0');
  final promotionNetOfVat = _cents(ordinary['discountBase']);
  // Covered exempt sales stay VAT-exempt when a higher promotion replaces the
  // statutory percentage (RR7-2010 s10, RR5-2017 s7.1, RR1-2023 s7).
  final selectedPromotion =
      benefit.vatTreatment == 'exempt' &&
      benefit.recordedDiscountSelection != 'statutory' &&
      ordinaryDiscount > _zero &&
      promotionNetOfVat > minimumDiscount;
  final statutoryDiscount = selectedPromotion
      ? promotionNetOfVat
      : minimumDiscount;
  final originalType = original.taxType!;
  final taxable = !sellerIsNonVat && originalType == 'vatable';
  final taxRate = taxable ? scaledInput(line.taxRate, 6)! : _zero;
  final BigInt total;
  final BigInt revenue;
  final BigInt outputVat;
  var exemption = _zero;
  var effectiveType = originalType;
  if (benefit.vatTreatment == 'exempt') {
    revenue = originalBase - statutoryDiscount;
    outputVat = _zero;
    total = revenue;
    exemption = originalVat;
    if (taxable) effectiveType = 'vat_exempt';
  } else if (benefit.vatTreatment == 'preserve_original_vat') {
    total = grossInclusive - statutoryDiscount;
    outputVat = originalVat;
    revenue = total - outputVat;
  } else if (benefit.discountBasis == 'net_of_vat') {
    revenue = originalBase - statutoryDiscount;
    outputVat = taxable ? divideHalfUp(revenue * taxRate, _scale) : _zero;
    total = revenue + outputVat;
  } else {
    total = grossInclusive - statutoryDiscount;
    revenue = taxable ? divideHalfUp(total * _scale, _scale + taxRate) : total;
    outputVat = total - revenue;
  }
  if (revenue < _zero || total < _zero) {
    return fail('The statutory discount exceeds the eligible price.');
  }
  // A regular promotional discount is an alternative, never an addition.
  if (benefit.vatTreatment != 'exempt' &&
      ordinaryDiscount > _zero &&
      _cents(ordinary['netAmount']) <= total) {
    return ordinary;
  }
  final sourceDiscount = original.vatInclusive
      ? sourceGross - total
      : sourceGross - revenue;
  final netDiscount = originalBase - revenue;
  final vatable = effectiveType != 'vatable'
      ? _zero
      : benefit.vatTreatment == 'preserve_original_vat'
      ? originalBase
      : revenue;
  final exempt =
      const ['vat_exempt', 'out_of_scope', 'non_vat'].contains(effectiveType)
      ? revenue
      : _zero;
  final zeroRated = effectiveType == 'zero_rated' ? revenue : _zero;
  final sourceNet = invoiceMoney(original.vatInclusive ? total : revenue);
  final evidence = <String, Object?>{
    'discountRate': selectedPromotion ? null : plainDecimal(benefit.rate),
    'discountSource': selectedPromotion ? 'regular_promotion' : 'statutory',
    'statutoryDiscountRate': plainDecimal(benefit.rate),
    'discountBase': invoiceMoney(discountBasis),
    'discountAmount': invoiceMoney(statutoryDiscount),
    'vatExemptionRate': benefit.vatTreatment == 'exempt' && taxable
        ? plainDecimal(line.taxRate)
        : '0',
    'vatExemptionAmount': invoiceMoney(exemption),
    'discountBasis': benefit.discountBasis,
    'vatTreatment': benefit.vatTreatment,
    'eligibleGrossAmount': invoiceMoney(eligible),
    'originalTaxType': originalType,
    'originalTaxRate': taxable ? plainDecimal(line.taxRate) : '0',
    'originalVatInclusive': original.vatInclusive,
    'originalDiscountAmount': invoiceMoney(ordinaryDiscount),
    'totalSalesVatInclusive': invoiceMoney(grossInclusive),
    'lessVat': invoiceMoney(originalVat),
    'amountNetOfVat': invoiceMoney(originalBase),
    'discountBaseNetOfVat': invoiceMoney(netDiscount),
    'outputVat': invoiceMoney(outputVat),
    'netAmount': invoiceMoney(total),
    'revenueAmount': invoiceMoney(revenue),
    'vatableSales': invoiceMoney(vatable),
    'vatExemptSales': invoiceMoney(exempt),
    'vatZeroRatedSales': invoiceMoney(zeroRated),
    'sourceDiscountAmount': invoiceMoney(sourceDiscount),
    'sourceNetAmount': sourceNet,
  };
  return InvoiceCalculation(
    money: {
      ...undiscounted.money,
      'lineDiscount': invoiceMoney(sourceDiscount),
      'discountBase': invoiceMoney(netDiscount),
      'scPwdDiscount': invoiceMoney(statutoryDiscount),
      'vatableSales': invoiceMoney(vatable),
      'vatExemptSales': invoiceMoney(exempt),
      'vatZeroRatedSales': invoiceMoney(zeroRated),
      'nonVatSales': invoiceMoney(effectiveType == 'non_vat' ? revenue : _zero),
      'exemptSales': invoiceMoney(
        const ['vat_exempt', 'out_of_scope'].contains(effectiveType)
            ? revenue
            : _zero,
      ),
      'vatAmount': invoiceMoney(outputVat),
      'netAmount': invoiceMoney(total),
    },
    isComplete: true,
    errors: const [],
    withholdingTax: undiscounted.withholdingTax,
    amountDue: invoiceMoney(revenue),
    additionalVat: invoiceMoney(outputVat),
    totalAmountDue: invoiceMoney(total),
    lines: [
      CalculatedLine(
        isComplete: original.isComplete,
        errors: original.errors,
        quantity: original.quantity,
        unitPrice: original.unitPrice,
        grossAmount: original.grossAmount,
        grossSalesVatInclusive: original.grossSalesVatInclusive,
        vatBeforeDiscount: original.vatBeforeDiscount,
        amountNetOfVat: original.amountNetOfVat,
        discountAmount: invoiceMoney(sourceDiscount),
        discountBase: invoiceMoney(netDiscount),
        statutoryDiscount: invoiceMoney(statutoryDiscount),
        revenueAmount: invoiceMoney(revenue),
        vatAmount: invoiceMoney(outputVat),
        netAmount: sourceNet,
        totalAmount: invoiceMoney(total),
        taxType: effectiveType,
        vatInclusive: original.vatInclusive,
        benefit: evidence,
      ),
    ],
  );
}
