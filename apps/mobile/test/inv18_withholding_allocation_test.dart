// INV-18: the CWT split across tax classes on a mixed invoice, as the web's
// `resolveInvoiceWithholdingAllocation` works it out, in exact cents.
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_withholding.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';

const _mixed = <WithholdingLine>[
  (taxType: 'vatable', revenueAmount: '1000.00'),
  (taxType: 'vat_exempt', revenueAmount: '500.00'),
];

Map<String, Object?> _previewJson({String seller = 'vat'}) => {
  'preview': true,
  'transactionDate': '2026-12-14',
  'sellerVatRegistrationType': seller,
  'grossAmount': '1620.00',
  'discountAmount': '0.00',
  'vatableAmount': '1000.00',
  'vatExemptAmount': '500.00',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '120.00',
  'netAmount': '1500.00',
  'statutoryDiscountAmount': '0.00',
  'withholdingTax': '15.00',
  'amountDue': '1605.00',
  'lines': [
    {
      'lineNo': 1,
      'description': 'Goods',
      'quantity': '1',
      'unitPrice': '1120.00',
      'taxType': 'vatable',
      'vatInclusive': true,
      'vatAmount': '120.00',
      'netAmount': '1120.00',
      'grossAmount': '1120.00',
    },
    {
      'lineNo': 2,
      'description': 'Books',
      'quantity': '1',
      'unitPrice': '500.00',
      'taxType': 'vat_exempt',
      'vatInclusive': true,
      'vatAmount': '0.00',
      'netAmount': '500.00',
      'grossAmount': '500.00',
    },
  ],
};

void main() {
  group('resolveWithholdingAllocation', () {
    test('applies with a CWT and two or more classes', () {
      final none = resolveWithholdingAllocation('0.00', _mixed, const {});
      expect(none.applies, isFalse);
      final single = resolveWithholdingAllocation('10.00', [
        _mixed.first,
      ], const {});
      expect(single.applies, isFalse);
      final other = resolveWithholdingAllocation('10.00', [
        ..._mixed,
        (taxType: 'non_vat', revenueAmount: '1.00'),
      ], const {});
      expect(other.applies, isFalse);
      final mixed = resolveWithholdingAllocation('15.00', _mixed, const {});
      expect(mixed.classes.map((c) => c.$2), [
        'VATable sales',
        'VAT-exempt sales',
      ]);
      expect(mixed.allocation, isNull);
      expect(mixed.error, isNull);
    });

    test('a split that adds up is sent in two-place strings', () {
      final result = resolveWithholdingAllocation('15.00', _mixed, {
        'vatable': '10',
        'vat_exempt': '5.0',
      });
      expect(result.error, isNull);
      expect(result.allocation, {'vatable': '10.00', 'vat_exempt': '5.00'});
    });

    test('the web’s two refusals', () {
      expect(
        resolveWithholdingAllocation('15.00', _mixed, {
          'vatable': '10.00',
        }).error,
        withholdingAllocationSumError,
      );
      expect(
        resolveWithholdingAllocation('15.00', _mixed, {
          'vatable': '1000.01',
        }).error,
        withholdingAllocationRangeError,
      );
      expect(
        resolveWithholdingAllocation('15.00', _mixed, {
          'vatable': '1.005',
        }).error,
        withholdingAllocationRangeError,
      );
      // Cents add exactly: 0.10 + 0.20 is 0.30.
      expect(
        resolveWithholdingAllocation('0.30', _mixed, {
          'vatable': '0.10',
          'vat_exempt': '0.20',
        }).allocation,
        {'vatable': '0.10', 'vat_exempt': '0.20'},
      );
    });

    test('a line’s class revenue is its net less VAT when VAT is '
        'included', () {
      final preview = parseInvoicePreview(_previewJson());
      expect(lineRevenue(preview.lines.first), '1000.00');
      expect(previewWithholdingLines(preview), [
        (taxType: 'vatable', revenueAmount: '1000.00'),
        (taxType: 'vat_exempt', revenueAmount: '500.00'),
      ]);
      expect(invoiceMoneyCents('123456789012345.00'), isNull);
      expect(invoiceMoney(BigInt.from(-5)), '-0.05');
    });
  });

  group('the editor', () {
    late List<Map<String, Object?>> sent;
    late InvoiceDraftController draft;
    var seller = 'vat';

    setUp(() {
      sent = [];
      seller = 'vat';
      draft = InvoiceDraftController(
        send: (body) async {
          sent.add(body);
          return parseInvoicePreview(_previewJson(seller: seller));
        },
        workspace: const Workspace(
          userId: 'u1',
          companyId: 'c1',
          companyName: 'North',
          branchId: 1,
          branchName: 'Head Office',
          canSwitchCompany: false,
          canSwitchBranch: false,
        ),
        debounce: const Duration(milliseconds: 5),
      );
    });

    tearDown(() => draft.dispose());

    Future<void> settle() =>
        Future<void>.delayed(const Duration(milliseconds: 30));

    test('the split is offered once the server priced two classes, and sent '
        'when it adds up', () async {
      draft
        ..setBuyer(const BuyerPick(name: 'Juan'))
        // RON-419: a line is priced once it has a unit price, as on the web.
        ..addItem(
          const CatalogItem({
            'id': '1',
            'name': 'Goods',
            'unitPrice': '1120.00',
          }),
        )
        ..addItem(
          const CatalogItem({
            'id': '2',
            'name': 'Books',
            'unitPrice': '500.00',
          }),
        )
        ..setWithholdingTax('15.00');
      await settle();
      expect(draft.withholdingAllocation.applies, isTrue);
      draft.setAllocation('vatable', '10.00');
      expect(draft.withholdingAllocation.error, withholdingAllocationSumError);
      await settle();
      expect(sent.last.containsKey('withholdingTaxAllocation'), isFalse);
      draft.setAllocation('vat_exempt', '5.00');
      await settle();
      expect(draft.withholdingAllocation.error, isNull);
      expect(sent.last['withholdingTaxAllocation'], {
        'vatable': '10.00',
        'vat_exempt': '5.00',
      });
    });

    test('a non-VAT seller gets no split', () async {
      seller = 'non_vat';
      draft
        ..setBuyer(const BuyerPick(name: 'Juan'))
        ..addItem(
          const CatalogItem({
            'id': '1',
            'name': 'Goods',
            'unitPrice': '1120.00',
          }),
        )
        ..setWithholdingTax('15.00');
      await settle();
      expect(draft.withholdingAllocation.applies, isFalse);
    });
  });
}
