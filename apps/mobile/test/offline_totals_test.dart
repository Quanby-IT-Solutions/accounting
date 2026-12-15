// RON-341: the phone's port of the invoice calculation answers every field as
// the server code does. The expected values in test/fixtures/offline_totals/
// come from the real server code
// (apps/backend/test/offline-totals-fixtures.gen.ts); never hand-edit them.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/data/invoice_withholding.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/totals/group_discount.dart';
import 'package:mobile/features/offline/data/totals/invoice_calculation.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';

Object? read(String name) => jsonDecode(
  File('test/fixtures/offline_totals/$name.json').readAsStringSync(),
);

List<Map<String, Object?>> rows(String name) =>
    (read(name) as List).cast<Map<String, Object?>>();

OfflineTotalsCatalog catalogOf(Map<String, Object?> json) =>
    OfflineTotalsCatalog(
      sellerVatRegistrationType: json['sellerVatRegistrationType'] as String,
      taxes: [
        for (final tax in (json['taxes'] as List).cast<Map>())
          TaxOption(
            id: '${tax['id']}',
            code: '',
            name: '',
            taxType: tax['taxType'] as String,
            rate: tax['rate'] as String,
          ),
      ],
      items: [
        for (final item in (json['items'] as List).cast<Map>())
          OfflineTotalsItem(
            id: item['id'] as int,
            name: item['name'] as String,
            type: item['type'] as String,
            taxConfigId: item['taxConfigId'] as int?,
            statutoryClassification: item['statutoryDiscountClassification'],
            isFood: item['isFood'] as bool,
          ),
      ],
    );

CalculationLine lineOf(Map<String, Object?> json) {
  final benefit = json['statutoryBenefit'] as Map?;
  return CalculationLine(
    quantity: json['quantity'] as String?,
    unitPrice: json['unitPrice'] as String?,
    discountAmount: json['discountAmount'] as String?,
    taxType: json['taxType'] as String?,
    taxRate: json['taxRate'] as String?,
    vatInclusive: json['vatInclusive'] as bool?,
    recordedVatAmount: json['recordedVatAmount'] as String?,
    vatExemptionRate: json['vatExemptionRate'] as String?,
    statutoryBenefit: benefit == null
        ? null
        : StatutoryLineBenefit(
            rate: benefit['rate'] as String,
            vatTreatment: benefit['vatTreatment'] as String,
            discountBasis: benefit['discountBasis'] as String,
            eligibleGrossAmount: benefit['eligibleGrossAmount'] as String,
            recordedDiscountSelection:
                benefit['recordedDiscountSelection'] as String?,
          ),
  );
}

/// What the phone would compare: the value as the JSON it would be.
Object? asJson(Object? value) => jsonDecode(jsonEncode(value));

void main() {
  final catalogs = {
    for (final entry in (read('catalogs') as Map<String, Object?>).entries)
      entry.key: catalogOf(entry.value as Map<String, Object?>),
  };

  group('draft totals match the server', () {
    final cases = rows('invoices');
    test('the cases cover the discounts and refusals', () {
      expect(cases.length, greaterThan(300));
      final expected = cases.map((c) => c['expected']).whereType<Map>();
      for (final key in [
        'statutoryDiscountBreakdown',
        'groupDiscountAllocation',
        'withholdingTaxAllocation',
      ]) {
        expect(expected.where((e) => e[key] != null), isNotEmpty, reason: key);
      }
      expect(cases.where((c) => c['refused'] != null).length, greaterThan(40));
    });

    for (final item in cases) {
      test('${item['id']}', () {
        final result = computeOfflineTotals(
          item['payload'] as Map<String, Object?>,
          catalogs[item['catalog']]!,
        );
        if (item['refused'] case final String message) {
          expect(
            result,
            isA<OfflineTotalsRefused>().having(
              (r) => r.message,
              'message',
              message,
            ),
          );
        } else {
          final totals = switch (result) {
            OfflineTotals() => result,
            OfflineTotalsRefused(:final message) => fail(message),
          };
          expect(asJson(totals.toJson()), item['expected']);
        }
      });
    }
  });

  group('calculateInvoiceAmounts matches the contract', () {
    for (final item in rows('calculator')) {
      test('${item['id']}', () {
        final input = item['input'] as Map<String, Object?>;
        final result = calculateInvoiceAmounts(
          [
            for (final line in input['lines'] as List)
              lineOf(line as Map<String, Object?>),
          ],
          sellerIsNonVat: input['sellerIsNonVat'] as bool,
          historicalRecord: input['historicalRecord'] as bool,
          statutoryDiscountEligible: input['statutoryDiscountEligible'] as bool,
          withholdingTax: input['withholdingTax'] as String?,
        );
        expect(asJson(result.toJson()), item['expected']);
      });
    }
  });

  group('the group allocation matches the contract', () {
    for (final item in rows('groups')) {
      test('${item['id']}', () {
        final input = item['input'] as Map<String, Object?>;
        final result = allocateGroupStatutoryDiscount(
          gross: invoiceMoneyCents(input['gross'] as String)!,
          vatSeller: input['vatSeller'] as bool,
          headCount: input['headCount'] as int,
          beneficiaries: [
            for (final value in input['classifications'] as List)
              GroupBeneficiary(
                name: 'Synthetic',
                idNo: 'ID-1',
                classification: value as String,
              ),
          ],
        );
        final expected = item['expected'] as Map<String, Object?>;
        expect(result.error, expected['error']);
        expect(asJson(result.json), expected['allocation']);
      });
    }
  });

  test('VAT ties round as the server\'s binary arithmetic does', () {
    // 14 x 0.12 / 1.12 is exactly 1.5; JavaScript answers 1.
    expect(groupEmbeddedVat(BigInt.from(14)), BigInt.one);
    expect(groupEmbeddedVat(BigInt.from(42)), BigInt.from(5));
  });

  test('the catalog is built from what is saved on the phone', () {
    final catalog = OfflineTotalsCatalog.fromSaved(
      const OfflineTaxes(
        sellerType: 'vat',
        options: [
          TaxOption(
            id: '1',
            code: 'VAT12',
            name: 'VAT',
            taxType: 'vatable',
            rate: '0.1200',
          ),
        ],
      ),
      const [OfflineItem(id: 7, name: 'Item', taxConfigId: 1)],
    );
    final result = computeOfflineTotals({
      'transactionDate': '2026-11-30',
      'lineItems': [
        {'productServiceId': 7, 'quantity': '1', 'unitPrice': '1120.00'},
      ],
    }, catalog);
    expect(
      result,
      isA<OfflineTotals>()
          .having((t) => t.vatableAmount, 'vatable', '1000.00')
          .having((t) => t.outputVatAmount, 'VAT', '120.00')
          .having((t) => t.amountDue, 'due', '1120.00'),
    );
  });
}
