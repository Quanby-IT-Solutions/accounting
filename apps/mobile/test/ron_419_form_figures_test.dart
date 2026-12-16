// RON-419: the money, VAT and benefit figures of the one-page form. Online
// they are the server's own strings; offline the phone's estimate adds up the
// same summary rows as the server (invoice-sales-summary.spec.ts).
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';

import 'support/invoice_form_host.dart';

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

// Every figure is different, so a row can only show its own.
const _summary = {
  'totalSalesVatInclusive': '1001.01',
  'lessVat': '102.02',
  'amountNetOfVat': '903.03',
  'discountBase': '204.04',
  'nonVatSales': '305.05',
  'exemptSales': '406.06',
  'amountDueBeforeVat': '507.07',
  'statutoryBenefit': true,
};

Map<String, Object?> _json({
  Map<String, Object?>? summary = _summary,
  Map<String, Object?>? benefit,
  String seller = 'vat',
}) => {
  'preview': true,
  'transactionDate': '2026-12-17',
  'sellerVatRegistrationType': seller,
  'grossAmount': '112.00',
  'discountAmount': '20.00',
  'vatableAmount': '11.11',
  'vatExemptAmount': '22.22',
  'zeroRatedAmount': '33.33',
  'outputVatAmount': '44.44',
  'netAmount': '80.00',
  'statutoryDiscountAmount': '20.00',
  'withholdingTax': '0.00',
  'amountDue': '77.77',
  'salesSummary': ?summary,
  'lines': [
    {
      'lineNo': 1,
      'description': 'Meal',
      'quantity': '1.00',
      'unitPrice': '112.00',
      'taxType': 'vat_exempt',
      'vatInclusive': true,
      'vatAmount': '0.00',
      'discountAmount': '0.00',
      'netAmount': '80.00',
      'grossAmount': '112.00',
      'benefit': ?benefit,
    },
  ],
};

void main() {
  group('online', () {
    Future<void> pump(
      WidgetTester tester,
      Map<String, Object?> answer, {
      String seller = 'vat',
    }) async {
      tester.view.physicalSize = invoiceFormSize;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final draft = InvoiceDraftController(
        send: (_) async => parseInvoicePreview(answer),
        workspace: _workspace,
        debounce: const Duration(milliseconds: 1),
      );
      addTearDown(draft.dispose);
      await tester.pumpWidget(invoiceFormHost(draft, seller: seller));
      draft.addItem(
        const CatalogItem({'id': '1', 'name': 'Meal', 'unitPrice': '112.00'}),
      );
      await tester.pump(const Duration(milliseconds: 5));
      await tester.pump();
      expect(draft.phase, PreviewPhase.ready);
    }

    /// Each row's label and value, in the order they are shown.
    Map<String, String?> rows(WidgetTester tester) => {
      for (final row in tester.widgetList<FactRow>(find.byType(FactRow)))
        row.label: row.value,
    };

    testWidgets('a VAT seller: every row is the server’s own figure', (
      tester,
    ) async {
      await pump(tester, _json());
      final shown = rows(tester);
      expect(shown, containsPair('VATable Sales', '₱11.11'));
      expect(shown, containsPair('VAT Amount', '₱44.44'));
      expect(shown, containsPair('VAT Exempt Sales', '₱22.22'));
      expect(shown, containsPair('Zero-Rated Sales', '₱33.33'));
      expect(shown, containsPair('Total Sales (VAT Inclusive)', '₱1,001.01'));
      expect(shown, containsPair('Less: VAT', '₱102.02'));
      expect(shown, containsPair('Amount: Net of VAT', '₱903.03'));
      expect(
        shown,
        containsPair(
          'Less: Statutory / Line Discounts (net of VAT)',
          '₱204.04',
        ),
      );
      expect(shown, containsPair('Amount Due', '₱507.07'));
      expect(shown, containsPair('Add: VAT', '₱44.44'));
      expect(shown, containsPair('Total Amount Due', '₱77.77'));
    });

    testWidgets('a Non-VAT seller: SSPT and exempt sales, no VAT rows', (
      tester,
    ) async {
      await pump(tester, _json(seller: 'non_vat'), seller: 'non_vat');
      final shown = rows(tester);
      expect(
        shown,
        containsPair('Sales Subject to Percentage Tax (SSPT)', '₱305.05'),
      );
      expect(shown, containsPair('Exempt Sales', '₱406.06'));
      expect(shown, containsPair('Total Sales', '₱1,001.01'));
      expect(shown, containsPair('Total Amount Due', '₱77.77'));
      expect(shown.keys.where((l) => l.contains('VAT')), isEmpty);
    });

    testWidgets('an older server’s missing rows are a dash, never worked out '
        'on the phone (P05)', (tester) async {
      await pump(tester, _json(summary: null));
      final shown = rows(tester);
      expect(shown, containsPair('Less: VAT', '\u2014'));
      expect(shown, containsPair('Amount Due', '\u2014'));
      expect(shown, containsPair('Total Amount Due', '₱77.77'));
    });

    testWidgets('a line with a benefit shows its VAT exemption, discount and '
        'the treatment applied', (tester) async {
      await pump(
        tester,
        _json(
          benefit: const {
            'vatExemptionAmount': '12.00',
            'discountAmount': '20.00',
            'regularPromotion': false,
          },
        ),
      );
      final shown = rows(tester);
      expect(shown, containsPair('Calculated amount', '₱80.00'));
      expect(shown, containsPair('VAT exemption', '₱12.00'));
      expect(shown, containsPair('Statutory discount', '₱20.00'));
      expect(
        find.text('Effective tax treatment: ${lineTaxTypeLabel('vat_exempt')}'),
        findsOneWidget,
      );
    });

    testWidgets('a promotion better than the benefit is named as one', (
      tester,
    ) async {
      await pump(
        tester,
        _json(
          benefit: const {
            'vatExemptionAmount': '0.00',
            'discountAmount': '30.00',
            'regularPromotion': true,
          },
        ),
      );
      final shown = rows(tester);
      expect(shown, containsPair('Regular promotional discount', '₱30.00'));
      expect(shown.containsKey('VAT exemption'), isFalse);
      expect(shown.containsKey('Statutory discount'), isFalse);
    });
  });

  group('offline summary rows are the server’s', () {
    TaxOption tax(String id, String type, String rate) =>
        TaxOption(id: id, code: '', name: '', taxType: type, rate: rate);

    SalesSummary of(
      List<Map<String, Object?>> lines, {
      String seller = 'vat',
      Map<String, Object?> extra = const {},
    }) {
      final result = computeOfflineTotals(
        {'transactionDate': '2026-12-17', 'lineItems': lines, ...extra},
        OfflineTotalsCatalog(
          sellerVatRegistrationType: seller,
          taxes: [
            tax('1', 'vatable', '0.1200'),
            tax('2', 'vat_exempt', '0.0000'),
            tax('3', 'zero_rated', '0.0000'),
            tax('5', 'non_vat', '0.0000'),
          ],
          items: const [
            OfflineTotalsItem(
              id: 11,
              name: 'Set meal',
              type: 'product',
              taxConfigId: 1,
              statutoryClassification: null,
              isFood: true,
            ),
          ],
        ),
      );
      if (result is! OfflineTotals) {
        fail((result as OfflineTotalsRefused).message);
      }
      return result.salesSummary!;
    }

    Map<String, Object?> line(
      String price, {
      int taxId = 1,
      bool inclusive = true,
      String discount = '0.00',
      int? item,
    }) => {
      'description': 'Synthetic line',
      'quantity': '1',
      'unitPrice': price,
      'discountAmount': discount,
      'taxConfigId': taxId,
      'vatInclusive': inclusive,
      'productServiceId': ?item,
    };

    test('a discount is taken net of VAT, and CWT off the amount due', () {
      final sales = of(
        [line('1120.00', discount: '112.00')],
        extra: const {'withholdingTax': '10.00'},
      );
      expect(sales.totalSalesVatInclusive, '1120.00');
      expect(sales.lessVat, '120.00');
      expect(sales.amountNetOfVat, '1000.00');
      expect(sales.discountBase, '100.00');
      expect(sales.amountDueBeforeVat, '890.00');
      expect(sales.statutoryBenefit, isFalse);
    });

    test('mixed treatments and price bases add up', () {
      final sales = of([
        line('1120.00'),
        line('100.00', inclusive: false),
        line('50.00', taxId: 2),
        line('70.00', taxId: 3),
      ]);
      expect(sales.totalSalesVatInclusive, '1352.00');
      expect(sales.lessVat, '132.00');
      expect(sales.amountNetOfVat, '1220.00');
      expect(sales.amountDueBeforeVat, '1220.00');
    });

    test('a Non-VAT seller’s sales are split, as in the server’s spec', () {
      final sales = of([
        line('80.00', taxId: 5, inclusive: false),
        line('20.00', taxId: 2, inclusive: false, discount: '5.00'),
      ], seller: 'non_vat');
      expect(sales.nonVatSales, '80.00');
      expect(sales.exemptSales, '15.00');
      expect(sales.discountBase, '5.00');
      expect(sales.amountDueBeforeVat, '95.00');
    });

    test('a shared bill’s group figures, as in the server’s spec', () {
      final sales = of(
        [line('1120.00', item: 11), line('112.00')],
        extra: const {
          'groupHeadCount': 4,
          'groupDiscountMode': 'per_person',
          'groupBeneficiaries': [
            {
              'classification': 'senior_citizen',
              'name': 'Synthetic Senior',
              'idNo': 'SC-1',
            },
          ],
        },
      );
      expect(sales.totalSalesVatInclusive, '1232.00');
      expect(sales.lessVat, '132.00');
      expect(sales.amountNetOfVat, '1100.00');
      expect(sales.discountBase, '50.00');
      expect(sales.amountDueBeforeVat, '1050.00');
      expect(sales.statutoryBenefit, isTrue);
    });
  });
}
