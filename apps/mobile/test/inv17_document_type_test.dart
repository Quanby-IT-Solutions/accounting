// INV-17: the invoice type (Sales, Service or Commercial invoice), as the
// web offers it for the company's issuing scope.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/historical_record.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_document_type_section.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';

CatalogItem _item(String id, String name, String type) => CatalogItem({
  'id': id,
  'name': name,
  'type': type,
  'status': 'Active',
  'unitPrice': '100.00',
});

Map<String, Object?> _previewJson() => {
  'preview': true,
  'transactionDate': '2026-12-14',
  'sellerVatRegistrationType': 'vat',
  'grossAmount': '100.00',
  'discountAmount': '0.00',
  'vatableAmount': '89.29',
  'vatExemptAmount': '0.00',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '10.71',
  'netAmount': '89.29',
  'statutoryDiscountAmount': '0.00',
  'withholdingTax': '0.00',
  'amountDue': '100.00',
  'lines': <Object?>[],
};

void main() {
  test('the types each issuing scope allows, with the web’s labels', () {
    expect(
      allowedDocumentTypes('goods_and_services'),
      InvoiceDocumentType.values,
    );
    expect(allowedDocumentTypes('goods_only'), [
      InvoiceDocumentType.salesInvoice,
      InvoiceDocumentType.commercialInvoice,
    ]);
    expect(allowedDocumentTypes('services_only'), [
      InvoiceDocumentType.serviceInvoice,
    ]);
    expect(
      allowedDocumentTypes('', historical: true),
      InvoiceDocumentType.values,
    );
    expect(
      defaultDocumentType('services_only'),
      InvoiceDocumentType.serviceInvoice,
    );
    expect(defaultDocumentType('goods_only'), InvoiceDocumentType.salesInvoice);
    expect(
      InvoiceDocumentType.commercialInvoice.description,
      contains('COMMERCIAL'),
    );
    expect(
      InvoiceDocumentType.fromWire('nope'),
      InvoiceDocumentType.salesInvoice,
    );
  });

  test('a service invoice takes services and fees; the others products and '
      'fees', () {
    final product = _item('1', 'Rice', 'Product');
    final service = _item('2', 'Repair', 'Service');
    final fee = _item('3', 'Delivery', 'Fee');
    const service$ = InvoiceDocumentType.serviceInvoice;
    const sales = InvoiceDocumentType.salesInvoice;
    expect(itemMatchesDocumentType(product, service$), isFalse);
    expect(itemMatchesDocumentType(service, service$), isTrue);
    expect(itemMatchesDocumentType(fee, service$), isTrue);
    expect(itemMatchesDocumentType(product, sales), isTrue);
    expect(itemMatchesDocumentType(service, sales), isFalse);
    final catalog = Catalog(
      [product, service, fee],
      const ['Product', 'Service', 'Fee'],
      issuingScope: 'goods_and_services',
    );
    expect(searchItems(catalog, '').length, 3);
    expect(
      searchItems(catalog, '', documentType: service$).map((i) => i.name),
      ['Repair', 'Delivery'],
    );
    // Before a type is picked, the company's default filters.
    expect(
      pickerDocumentType(catalog, current: sales, chosen: false),
      InvoiceDocumentType.salesInvoice,
    );
    expect(
      pickerDocumentType(
        Catalog(const [], const [], issuingScope: 'services_only'),
        current: sales,
        chosen: false,
      ),
      InvoiceDocumentType.serviceInvoice,
    );
    expect(
      pickerDocumentType(
        Catalog(const [], const []),
        current: sales,
        chosen: false,
      ),
      isNull,
    );
    expect(
      parseCatalog({'records': [], 'issuingScope': 'goods_only'}).issuingScope,
      'goods_only',
    );
  });

  group('the editor', () {
    late List<Map<String, Object?>> sent;
    late InvoiceDraftController draft;

    setUp(() {
      sent = [];
      draft = InvoiceDraftController(
        send: (body) async {
          sent.add(body);
          return parseInvoicePreview(_previewJson());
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

    test('a new invoice is a sales invoice; the type picked is sent, and '
        'lines the type does not take become free text', () async {
      draft
        ..setBuyer(const BuyerPick(name: 'Juan'))
        ..addItem(_item('1', 'Rice', 'Product'))
        ..addItem(_item('3', 'Delivery', 'Fee'));
      await settle();
      expect(sent.last['documentType'], 'sales_invoice');
      final items = {
        for (final item in [
          _item('1', 'Rice', 'Product'),
          _item('3', 'Delivery', 'Fee'),
        ])
          item.id: item,
      };
      draft.setDocumentType(
        InvoiceDocumentType.serviceInvoice,
        keepLine: (line) {
          final item = items[line.itemId];
          return item == null ||
              itemMatchesDocumentType(item, InvoiceDocumentType.serviceInvoice);
        },
      );
      expect(draft.documentTypeChosen, isTrue);
      expect(draft.lines.first.isFreeText, isTrue);
      expect(draft.lines.first.label, 'Rice');
      expect(draft.lines.first.unitPrice, '100.00');
      expect(draft.lines.last.isFreeText, isFalse);
      await settle();
      expect(sent.last['documentType'], 'service_invoice');
      final line = (sent.last['lineItems'] as List).first as Map;
      expect(line.containsKey('productServiceId'), isFalse);
    });

    test('the default applies only before a line or a pick', () {
      draft.startWithDocumentType(InvoiceDocumentType.serviceInvoice);
      expect(draft.documentType, InvoiceDocumentType.serviceInvoice);
      draft.startWithDocumentType(InvoiceDocumentType.salesInvoice);
      expect(draft.documentType, InvoiceDocumentType.serviceInvoice);
    });

    test('a numbered draft keeps its type', () {
      draft.loadDraft(
        parseEditableDraft({
          'id': 41,
          'companyId': 'c1',
          'branchId': 1,
          'invoiceNo': 'SI-0001',
          'documentType': 'commercial_invoice',
          'lineItems': [
            {'productServiceId': 1, 'quantity': '1', 'unitPrice': '1.00'},
          ],
        }),
        const BuyerPick(name: 'Walk-in Customer'),
      );
      expect(draft.documentTypeLocked, isTrue);
      draft.setDocumentType(InvoiceDocumentType.salesInvoice);
      expect(draft.documentType, InvoiceDocumentType.commercialInvoice);
    });
  });

  test('a historical record saves the type picked', () {
    final body = historicalSaveBody(
      companyId: 'c1',
      branchId: 1,
      draft: const HistoricalDraft(
        documentType: InvoiceDocumentType.commercialInvoice,
      ),
    );
    expect(body['documentType'], 'commercial_invoice');
    expect(
      historicalSaveBody(
        companyId: 'c1',
        branchId: 1,
        draft: const HistoricalDraft(),
      )['documentType'],
      'sales_invoice',
    );
  });

  testWidgets('the type row says why it is locked, and the sheet offers the '
      'allowed types with their help', (tester) async {
    InvoiceDocumentType? picked;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => Column(
              children: [
                InvoiceDocumentTypeTile(
                  type: InvoiceDocumentType.salesInvoice,
                  onChange: () async {
                    picked = await showDocumentTypeSheet(
                      context,
                      allowed: allowedDocumentTypes('goods_only'),
                      current: InvoiceDocumentType.salesInvoice,
                    );
                  },
                ),
                const InvoiceDocumentTypeTile(
                  key: ValueKey('locked'),
                  type: InvoiceDocumentType.serviceInvoice,
                  onChange: null,
                  lockedReason: documentTypeNumberedText,
                ),
              ],
            ),
          ),
        ),
      ),
    );
    expect(find.text(documentTypeNumberedText), findsOneWidget);
    expect(find.text('Change'), findsOneWidget);
    await tester.tap(find.text('Change'));
    await tester.pumpAndSettle();
    expect(find.text('Service Invoice'), findsOneWidget); // only the locked row
    expect(find.text('Commercial Invoice'), findsOneWidget);
    await tester.tap(find.text('Commercial Invoice'));
    await tester.pumpAndSettle();
    expect(picked, InvoiceDocumentType.commercialInvoice);
  });
}
