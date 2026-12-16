/// RON-341: the totals an offline draft will have, from its sync payload and
/// what was saved while online. It follows the draft-save path of
/// `sales-invoice-official-receipt.service.ts` (`computeTotals`, the shared-bill
/// allocation and the invoice adjustments). These are estimates: the server
/// stays authoritative and prices the draft again at sync.
library;

import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart' show TaxOption;
import 'package:mobile/features/invoices/data/invoice_withholding.dart'
    show invoiceMoney, invoiceMoneyCents;
import 'package:mobile/features/offline/data/offline_draft.dart'
    show OfflineItem, OfflineTaxes;
import 'package:mobile/features/offline/data/totals/group_discount.dart';
import 'package:mobile/features/offline/data/totals/invoice_calculation.dart';
import 'package:mobile/features/offline/data/totals/statutory_benefits.dart';

/// What the calculation needs of one saved catalog item.
class OfflineTotalsItem {
  const OfflineTotalsItem({
    required this.id,
    this.name = '',
    this.type,
    this.taxConfigId,
    this.statutoryClassification,
    this.isFood = false,
  });

  final int id;
  final String name;

  /// `Product`, `Service` or `Fee` (any case); `null` when it was not saved.
  final String? type;
  final int? taxConfigId;
  final Object? statutoryClassification;
  final bool isFood;
}

/// What was saved while online: the seller's VAT registration, the company's
/// active tax treatments and the items.
class OfflineTotalsCatalog {
  const OfflineTotalsCatalog({
    required this.sellerVatRegistrationType,
    required this.taxes,
    this.items = const [],
  });

  /// From the saved `offline.taxes` and `offline.items`. Each item carries its
  /// type (the goods-only programmes need it); [itemTypes] replaces it by ID.
  factory OfflineTotalsCatalog.fromSaved(
    OfflineTaxes taxes,
    List<OfflineItem> items, {
    Map<int, String> itemTypes = const {},
  }) => OfflineTotalsCatalog(
    sellerVatRegistrationType: taxes.sellerType,
    taxes: taxes.options,
    items: [
      for (final item in items)
        OfflineTotalsItem(
          id: item.id,
          name: item.name,
          type: itemTypes[item.id] ?? (item.type.isEmpty ? null : item.type),
          taxConfigId: item.taxConfigId,
          statutoryClassification: item.statutoryClassification,
          isFood: item.isFood,
        ),
    ],
  );

  /// `vat`, `non_vat` or `unconfigured`.
  final String sellerVatRegistrationType;
  final List<TaxOption> taxes;
  final List<OfflineTotalsItem> items;
}

/// Either the totals or why the server would refuse the draft.
sealed class OfflineTotalsResult {
  const OfflineTotalsResult();
}

class OfflineTotalsRefused extends OfflineTotalsResult {
  const OfflineTotalsRefused(this.message);

  /// The server's own words where it has them.
  final String message;
}

/// One priced line, with the server's names.
class OfflineTotalsLine {
  const OfflineTotalsLine({
    required this.lineNo,
    required this.description,
    required this.quantity,
    required this.unitPrice,
    required this.discountAmount,
    required this.taxType,
    required this.vatInclusive,
    required this.vatAmount,
    required this.netAmount,
    required this.grossAmount,
    required this.revenueAmount,
    this.productServiceId,
    this.taxConfigId,
  });

  final int lineNo;
  final int? productServiceId;
  final String description;
  final String quantity;
  final String unitPrice;
  final String discountAmount;
  final int? taxConfigId;
  final String? taxType;
  final bool vatInclusive;
  final String vatAmount;
  final String netAmount;
  final String grossAmount;

  /// Sales net of VAT and discounts; the basis of a withholding split.
  final String revenueAmount;

  Map<String, Object?> toJson() => {
    'lineNo': lineNo,
    'productServiceId': productServiceId,
    'description': description,
    'quantity': quantity,
    'unitPrice': unitPrice,
    'discountAmount': discountAmount,
    'taxConfigId': taxConfigId,
    'taxType': taxType,
    'vatInclusive': vatInclusive,
    'vatAmount': vatAmount,
    'netAmount': netAmount,
    'grossAmount': grossAmount,
    'revenueAmount': revenueAmount,
  };
}

/// The estimated totals. Every amount is a two-place decimal string (P05).
class OfflineTotals extends OfflineTotalsResult {
  const OfflineTotals({
    required this.transactionDate,
    required this.grossAmount,
    required this.discountAmount,
    required this.vatableAmount,
    required this.vatExemptAmount,
    required this.zeroRatedAmount,
    required this.outputVatAmount,
    required this.netAmount,
    required this.statutoryDiscountAmount,
    required this.withholdingTax,
    required this.amountDue,
    required this.lines,
    this.withholdingTaxAllocation,
    this.statutoryDiscountBreakdown,
    this.groupDiscountAllocation,
    this.salesSummary,
  });

  /// RON-419: the web's other summary rows, as the server's preview sends
  /// them.
  final SalesSummary? salesSummary;

  /// The date it was priced for. The server uses its own date at sync.
  final String transactionDate;
  final String grossAmount;
  final String discountAmount;
  final String vatableAmount;
  final String vatExemptAmount;
  final String zeroRatedAmount;
  final String outputVatAmount;

  /// Total after discounts, VAT included.
  final String netAmount;
  final String statutoryDiscountAmount;
  final String withholdingTax;

  /// [netAmount] less [withholdingTax].
  final String amountDue;
  final List<OfflineTotalsLine> lines;
  final Map<String, String>? withholdingTaxAllocation;

  /// The statutory evidence per line, when a beneficiary was verified.
  final List<Map<String, Object?>>? statutoryDiscountBreakdown;

  /// The shared-bill allocation, when there are group beneficiaries.
  final Map<String, Object?>? groupDiscountAllocation;

  /// RON-419: these figures as the form shows the server's.
  InvoicePreview get preview {
    final json = toJson();
    return InvoicePreview(
      transactionDate: transactionDate,
      sellerVatRegistrationType: '',
      salesSummary: salesSummary,
      totals: [
        for (final (key, label) in previewTotalLabels) (label, '${json[key]}'),
      ],
      lines: [
        for (final line in lines)
          PreviewLine(
            lineNo: line.lineNo,
            description: line.description,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            vatAmount: line.vatAmount,
            netAmount: line.netAmount,
            grossAmount: line.grossAmount,
            taxType: line.taxType ?? '',
            discountAmount: line.discountAmount,
            vatInclusive: line.vatInclusive,
            benefit: [
              for (final row in statutoryDiscountBreakdown ?? const [])
                if (row['lineNo'] == line.lineNo)
                  (
                    vatExemptionAmount: '${row['vatExemptionAmount']}',
                    discountAmount: '${row['discountAmount']}',
                    regularPromotion:
                        row['discountSource'] == 'regular_promotion',
                  ),
            ].firstOrNull,
          ),
      ],
    );
  }

  Map<String, Object?> toJson() => {
    'transactionDate': transactionDate,
    'grossAmount': grossAmount,
    'discountAmount': discountAmount,
    'vatableAmount': vatableAmount,
    'vatExemptAmount': vatExemptAmount,
    'zeroRatedAmount': zeroRatedAmount,
    'outputVatAmount': outputVatAmount,
    'netAmount': netAmount,
    'statutoryDiscountAmount': statutoryDiscountAmount,
    'withholdingTax': withholdingTax,
    'withholdingTaxAllocation': withholdingTaxAllocation,
    'amountDue': amountDue,
    'lines': [for (final line in lines) line.toJson()],
    'statutoryDiscountBreakdown': statutoryDiscountBreakdown,
    'groupDiscountAllocation': groupDiscountAllocation,
  };
}

class _Refusal implements Exception {
  const _Refusal(this.message);
  final String message;
}

const _invalidWithholding =
    'Enter valid withholding amounts for the invoice tax classes.';
final BigInt _maxCents = BigInt.parse('9999999999999999');

String _text(Object? value) => value is String ? value.trim() : '';

String? _string(Object? value) => value is String ? value : null;

int? _int(Object? value) => value is int ? value : null;

/// A JSON number or string with at most two decimals, in cents. Read from its
/// digits: no arithmetic on a `double`.
BigInt? _shareCents(Object? value) {
  var text = '$value'.trim();
  if (text.contains('.')) {
    text = text
        .replaceFirst(RegExp(r'0+$'), '')
        .replaceFirst(RegExp(r'\.$'), '');
  }
  return invoiceMoneyCents(text);
}

/// Prices [payload] (the `offline/sync` payload, `CreateSalesInvoiceSchema`) as
/// the server's draft save does. [transactionDate] (`yyyy-MM-dd`, Manila)
/// replaces the payload's date, which decides age and LPG interval rules.
OfflineTotalsResult computeOfflineTotals(
  Map<String, Object?> payload,
  OfflineTotalsCatalog catalog, {
  String? transactionDate,
}) {
  try {
    return _compute(
      payload,
      catalog,
      transactionDate ?? _text(payload['transactionDate']),
    );
  } on _Refusal catch (refusal) {
    return OfflineTotalsRefused(refusal.message);
  }
}

/// The calculation's summary rows that the invoice adds up (RON-419).
const _summaryKeys = [
  'totalSalesVatInclusive',
  'lessVat',
  'amountNetOfVat',
  'discountBase',
  'nonVatSales',
  'exemptSales',
];

class _Line {
  _Line(this.line, this.sales, {required this.isFood});
  final OfflineTotalsLine line;
  final Map<String, BigInt> sales;
  final bool isFood;
}

OfflineTotals _compute(
  Map<String, Object?> payload,
  OfflineTotalsCatalog catalog,
  String date,
) {
  final state = _benefitState(payload, date);
  final rawLines = payload['lineItems'];
  if (rawLines is! List || rawLines.isEmpty) {
    throw const _Refusal('At least one line item is required.');
  }
  final nonVat = catalog.sellerVatRegistrationType == 'non_vat';
  final additionalVat = _string(payload['additionalVat']) ?? '0';
  if (nonVat && RegExp('[1-9]').hasMatch(additionalVat)) {
    throw const _Refusal('NON-VAT businesses cannot add VAT to an invoice.');
  }
  if (state != null && state.errors.isNotEmpty) {
    throw _Refusal(state.errors.join(' '));
  }
  final items = {for (final item in catalog.items) item.id: item};
  final taxes = {
    for (final tax in catalog.taxes)
      if (int.tryParse(tax.id) case final id?) id: tax,
  };
  int? exemptTaxId;
  for (final entry in taxes.entries) {
    if (entry.value.taxType == 'vat_exempt') {
      exemptTaxId = entry.key;
      break;
    }
  }

  var gross = BigInt.zero;
  var discount = BigInt.zero;
  var vatable = BigInt.zero;
  var exempt = BigInt.zero;
  var zeroRated = BigInt.zero;
  var outputVat = BigInt.zero;
  var net = BigInt.zero;
  var statutory = BigInt.zero;
  final breakdown = <Map<String, Object?>>[];
  final lines = <_Line>[];
  for (final (index, raw) in rawLines.indexed) {
    final lineNo = index + 1;
    final line = raw as Map;
    final productId = _int(line['productServiceId']);
    final item = productId == null ? null : items[productId];
    if (productId != null && item == null) {
      throw _Refusal('Product/service $productId not found.');
    }
    var taxConfigId = _int(line['taxConfigId']) ?? item?.taxConfigId;
    final tax = taxConfigId == null ? null : taxes[taxConfigId];
    if (taxConfigId != null && tax == null) {
      throw _Refusal('Tax configuration $taxConfigId not found.');
    }
    if (nonVat &&
        (tax == null ||
            !const [
              'non_vat',
              'vat_exempt',
              'out_of_scope',
            ].contains(tax.taxType) ||
            RegExp('[1-9]').hasMatch(tax.rate))) {
      throw const _Refusal(
        'NON-VAT businesses must select a Non-VAT, exempt, or out-of-scope '
        'sales treatment.',
      );
    }
    final vatInclusive = !nonVat && line['vatInclusive'] != false;
    final quantity = _string(line['quantity']);
    final unitPrice = _string(line['unitPrice']);
    final excluded = line['excludeFromStatutoryBenefit'] == true;

    StatutoryDecision? decision;
    if (state != null) {
      final ordinary = calculateInvoiceAmounts([
        CalculationLine(
          quantity: quantity,
          unitPrice: unitPrice,
          discountAmount: '0',
          taxType: tax?.taxType,
          taxRate: tax?.rate,
          vatInclusive: vatInclusive,
        ),
      ], sellerIsNonVat: nonVat);
      if (!ordinary.isComplete) throw _Refusal(ordinary.errors.join(' '));
      final type = item?.type?.toLowerCase();
      decision = resolveStatutoryLineBenefit(
        StatutoryLineInput(
          lineNo: lineNo,
          productServiceId: item?.id,
          productType: type,
          classification: item?.statutoryClassification,
          quantity: quantity!,
          grossSalesVatInclusive: ordinary.lines.first.grossSalesVatInclusive,
          excluded: excluded,
        ),
        state,
      );
      final code = decision.policyCode;
      if (code != null &&
          (type == null || type.isEmpty) &&
          isGoodsOnlyProgramme(code)) {
        throw _Refusal(
          'Line $lineNo: this programme covers goods only, and the item\'s '
          'type is not saved on this phone.',
        );
      }
      if (decision.status == 'verification_required' ||
          (decision.status == 'not_eligible' &&
              code != null &&
              decision.benefit == null)) {
        throw _Refusal('Line $lineNo: ${decision.reason}');
      }
    }
    final calculated = calculateInvoiceAmounts([
      CalculationLine(
        quantity: quantity,
        unitPrice: unitPrice,
        discountAmount: _string(line['discountAmount']),
        taxType: tax?.taxType ?? 'vat_exempt',
        taxRate: tax?.rate,
        vatInclusive: vatInclusive,
        statutoryBenefit: decision?.benefit,
      ),
    ], sellerIsNonVat: nonVat);
    if (!calculated.isComplete) throw _Refusal(calculated.errors.join(' '));
    final result = calculated.lines.first;
    if (result.benefit != null && decision != null && state != null) {
      final changed = commitStatutoryBenefitUsage(state, decision);
      if (changed != null) throw _Refusal(changed);
      if (result.taxType == 'vat_exempt' && tax?.taxType == 'vatable') {
        if (exemptTaxId == null) {
          throw const _Refusal(
            'An active VAT-exempt tax configuration is required for this '
            'verified benefit.',
          );
        }
        taxConfigId = exemptTaxId;
      }
    }
    BigInt read(String value) => invoiceMoneyCents(value)!;
    gross += read(result.grossAmount);
    discount += read(result.discountAmount);
    vatable += read(calculated['vatableSales']);
    exempt += read(calculated['vatExemptSales']);
    zeroRated += read(calculated['vatZeroRatedSales']);
    outputVat += read(result.vatAmount);
    net += read(calculated['netAmount']);
    statutory += read(calculated['scPwdDiscount']);

    var description = _text(line['description']);
    if (description.isEmpty) description = item?.name ?? '';
    if (description.isEmpty) description = 'Line $lineNo';
    if (result.benefit != null && decision?.benefit != null) {
      breakdown.add({
        'lineNo': lineNo,
        'description': description,
        ...result.benefit!,
        'policyCode': ?decision!.policyCode,
        'policyVersion': statutoryPolicyVersion,
        'beneficiaryType': ?decision.beneficiaryType,
        'categoryCodes': ?decision.categoryCodes,
        'capEligibleAmount': ?decision.capEligibleAmount,
        'lpgKilograms': ?decision.lpgKilograms,
        'keroseneLitres': ?decision.keroseneLitres,
      });
    }
    lines.add(
      _Line(
        OfflineTotalsLine(
          lineNo: lineNo,
          productServiceId: item?.id,
          description: description,
          quantity: result.quantity,
          unitPrice: result.unitPrice,
          discountAmount: result.discountAmount,
          taxConfigId: taxConfigId,
          taxType: result.taxType ?? tax?.taxType,
          vatInclusive: vatInclusive,
          vatAmount: result.vatAmount,
          netAmount: result.netAmount,
          grossAmount: result.grossAmount,
          revenueAmount: result.revenueAmount,
        ),
        {for (final key in _summaryKeys) key: read(calculated[key])},
        isFood: item?.isFood ?? false,
      ),
    );
  }

  final enteredVat = invoiceMoneyCents(additionalVat);
  if ([gross, discount, net, outputVat].any((value) => value > _maxCents)) {
    throw const _Refusal('The invoice exceeds the supported monetary limit.');
  }
  if (enteredVat == null ||
      (enteredVat > BigInt.zero && enteredVat != outputVat)) {
    throw const _Refusal(
      'VAT is calculated from the invoice lines; remove the separate '
      'additional VAT adjustment.',
    );
  }

  final sales = {
    for (final key in _summaryKeys)
      key: lines.fold(BigInt.zero, (sum, entry) => sum + entry.sales[key]!),
  };
  Map<String, Object?>? group;
  final beneficiaries = payload['groupBeneficiaries'];
  if (beneficiaries is List && beneficiaries.isNotEmpty) {
    if (state != null) {
      throw const _Refusal(
        'Use either one verified beneficiary or a group allocation, not both.',
      );
    }
    final food = lines.where((entry) => entry.isFood).toList();
    if (food.isEmpty) throw const _Refusal(sharedBillFoodRequired);
    BigInt sum(Iterable<String> values) => values.fold(
      BigInt.zero,
      (total, value) => total + invoiceMoneyCents(value)!,
    );
    final foodGross = sum(food.map((e) => e.line.grossAmount));
    final foodInclusive =
        foodGross +
        sum(
          food.where((e) => !e.line.vatInclusive).map((e) => e.line.vatAmount),
        );
    final ordinary = sum(food.map((e) => e.line.discountAmount));
    final shared = foodInclusive - ordinary;
    final regime = catalog.sellerVatRegistrationType;
    if (regime != 'vat' && regime != 'non_vat') {
      throw const _Refusal(
        'Configure the company as VAT or Non-VAT before allocating a group '
        'statutory discount.',
      );
    }
    final mode = _string(payload['groupDiscountMode']);
    final allocated = allocateGroupStatutoryDiscount(
      gross: shared > BigInt.zero ? shared : BigInt.zero,
      vatSeller: regime == 'vat',
      headCount: _int(payload['groupHeadCount']) ?? 0,
      mode: mode,
      ordinaryDiscount: ordinary,
      beneficiaries: [
        for (final row in beneficiaries.cast<Map<Object?, Object?>>())
          GroupBeneficiary(
            name: _text(row['name']),
            idNo: _text(row['idNo']),
            tin: _string(row['tin']),
            signature: _string(row['signature']),
            classification: _text(row['classification']),
            exclusiveShare:
                mode == 'per_person' || row['exclusiveShare'] == null
                ? null
                : _shareCents(row['exclusiveShare']) ??
                      (throw const _Refusal(
                        'Enter each exclusive share with at most two decimal '
                        'places.',
                      )),
          ),
      ],
    );
    if (allocated.error != null) throw _Refusal(allocated.error!);
    if (food.any((e) => !e.line.vatInclusive)) {
      throw const _Refusal(
        'Group statutory allocation applies to one shared VAT-inclusive bill. '
        'Split mixed tax treatments into separate invoices.',
      );
    }
    group = allocated.json;
    final figures = groupInvoiceFigures(group!, foodGross);
    if (figures == null) {
      throw const _Refusal('Beneficiary shares exceed the invoice total.');
    }
    // The food lines' own rows are replaced by the group's.
    final embedded = regime == 'vat'
        ? groupEmbeddedVat(foodGross)
        : BigInt.zero;
    for (final MapEntry(:key, :value) in {
      'lessVat': embedded,
      'amountNetOfVat': foodGross - embedded,
      'discountBase': figures.statutoryDiscount,
    }.entries) {
      sales[key] =
          food.fold(sales[key]!, (sum, entry) => sum - entry.sales[key]!) +
          value;
    }
    final other = lines.where((entry) => !entry.isFood);
    final taxed = other.where((e) => e.line.taxType == 'vatable');
    final untaxed = other.where(
      (e) => e.line.taxType != 'vatable' && e.line.taxType != 'zero_rated',
    );
    vatable =
        figures.vatableSales + sum(taxed.map((e) => e.line.revenueAmount));
    exempt =
        figures.vatExemptSales + sum(untaxed.map((e) => e.line.revenueAmount));
    outputVat = figures.outputVat + sum(other.map((e) => e.line.vatAmount));
    net = figures.totalDue + sum(other.map((e) => e.line.netAmount));
    statutory = figures.statutoryDiscount;
  }

  // The invoice adjustments (`normalizedInvoiceAdjustments`).
  final withholding = invoiceMoneyCents(
    _string(payload['withholdingTax']) ?? '0',
  );
  final manual = invoiceMoneyCents(_string(payload['scPwdDiscount']) ?? '0');
  if (withholding == null || manual == null) {
    throw const _Refusal(
      'Enter valid nonnegative withholding and discount amounts.',
    );
  }
  if (withholding > BigInt.zero && withholding > net - outputVat) {
    throw const _Refusal(
      'Withholding tax cannot exceed the invoice amount net of VAT and '
      'discounts.',
    );
  }
  if (manual > BigInt.zero &&
      _text(payload['oscaPwdIdNo']).isEmpty &&
      payload['statutoryBenefitVerification'] == null) {
    throw const _Refusal(
      'Verify the eligible discount beneficiary before applying a statutory '
      'discount; enter trade discounts on the line items.',
    );
  }
  final allocation = _withholdingAllocation(
    payload['withholdingTaxAllocation'],
    withholding,
    [for (final entry in lines) entry.line],
  );

  return OfflineTotals(
    transactionDate: date,
    grossAmount: invoiceMoney(gross),
    discountAmount: invoiceMoney(discount),
    vatableAmount: invoiceMoney(vatable),
    vatExemptAmount: invoiceMoney(exempt),
    zeroRatedAmount: invoiceMoney(zeroRated),
    outputVatAmount: invoiceMoney(outputVat),
    netAmount: invoiceMoney(net),
    statutoryDiscountAmount: invoiceMoney(statutory),
    withholdingTax: invoiceMoney(withholding),
    withholdingTaxAllocation: allocation,
    amountDue: invoiceMoney(
      net > withholding ? net - withholding : BigInt.zero,
    ),
    lines: [for (final entry in lines) entry.line],
    statutoryDiscountBreakdown: state == null ? null : breakdown,
    groupDiscountAllocation: group,
    salesSummary: SalesSummary(
      totalSalesVatInclusive: invoiceMoney(sales['totalSalesVatInclusive']!),
      lessVat: invoiceMoney(sales['lessVat']!),
      amountNetOfVat: invoiceMoney(sales['amountNetOfVat']!),
      discountBase: invoiceMoney(sales['discountBase']!),
      nonVatSales: invoiceMoney(sales['nonVatSales']!),
      exemptSales: invoiceMoney(sales['exemptSales']!),
      amountDueBeforeVat: invoiceMoney(net - outputVat - withholding),
      statutoryBenefit:
          group != null ||
          breakdown.any((row) => row['discountSource'] != 'regular_promotion'),
    ),
  );
}

/// `prepareStatutoryBenefitContext`, without the server's allowance lookup.
StatutoryState? _benefitState(Map<String, Object?> payload, String date) {
  final verification = payload['statutoryBenefitVerification'];
  if (verification is! Map) {
    if (_text(payload['oscaPwdIdNo']).isNotEmpty) {
      throw const _Refusal(
        'Review item classifications and verify the statutory benefit before '
        'applying an automatic discount.',
      );
    }
    return null;
  }
  final type = _text(payload['beneficiaryIdType']);
  final number = _text(payload['beneficiaryIdNo']);
  if (type.isEmpty ||
      number.isEmpty ||
      _text(payload['discountBeneficiaryName']).isEmpty ||
      _text(payload['discountBeneficiaryAddress']).isEmpty) {
    throw const _Refusal(
      'Record the verified beneficiary category, ID, name and address before '
      'applying a statutory benefit.',
    );
  }
  return StatutoryState(
    beneficiaryType: type,
    beneficiaryIdNo: number,
    transactionDate: date,
    verification: verification,
  );
}

/// `normalizeWithholdingTaxAllocation`.
Map<String, String>? _withholdingAllocation(
  Object? value,
  BigInt withholding,
  List<OfflineTotalsLine> lines,
) {
  if (value == null) return null;
  const classes = ['vatable', 'zero_rated', 'vat_exempt', 'non_vat'];
  if (value is! Map || value.keys.any((key) => !classes.contains(key))) {
    throw const _Refusal(_invalidWithholding);
  }
  final revenue = <String?, BigInt>{};
  for (final line in lines) {
    revenue[line.taxType] =
        (revenue[line.taxType] ?? BigInt.zero) +
        invoiceMoneyCents(line.revenueAmount)!;
  }
  final amounts = <String, BigInt>{};
  for (final taxType in classes) {
    if (!value.containsKey(taxType)) continue;
    final amount = invoiceMoneyCents(_string(value[taxType]));
    if (amount == null) throw const _Refusal(_invalidWithholding);
    amounts[taxType] = amount;
  }
  final allocation = <String, String>{};
  var allocated = BigInt.zero;
  for (final MapEntry(key: taxType, value: amount) in amounts.entries) {
    final cap = revenue[taxType];
    if (cap == null || amount > cap) {
      throw const _Refusal(
        'Allocate withholding to tax classes on this invoice, up to each '
        "class's sale amount net of VAT and discounts.",
      );
    }
    allocation[taxType] = invoiceMoney(amount);
    allocated += amount;
  }
  if (allocated != withholding) {
    throw const _Refusal(
      'Withholding by tax class must add up to the total withholding tax.',
    );
  }
  return allocated == BigInt.zero ? null : allocation;
}
