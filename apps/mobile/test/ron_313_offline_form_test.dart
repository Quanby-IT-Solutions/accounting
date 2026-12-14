// RON-313: the offline invoice form matches the web's: catalog items, document
// and sale type, due date and notes.
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';

CatalogItem _item(String id, {String status = 'Active', String tax = ''}) =>
    CatalogItem({
      'id': id,
      'name': 'Item $id',
      'sku': 'SKU$id',
      'unit': 'bag',
      'unitPrice': '120.00',
      'status': status,
      'taxCode': tax,
    });

void main() {
  test('saved items: active ones only, each with the treatment its tax code '
      'names', () {
    final items = offlineItemsOf(
      Catalog([
        _item('1', tax: 'VAT12 - VAT 12%'),
        _item('2', status: 'Archived'),
        _item('3', tax: 'GONE - Removed'),
      ], const []),
      const [
        TaxOption(
          id: '5',
          code: 'VAT12',
          name: 'VAT 12%',
          taxType: 'vatable',
          rate: '0.12',
        ),
      ],
    );
    expect(items.map((i) => (i.id, i.taxConfigId)), [(1, 5), (3, null)]);
    final copy = OfflineItem.fromJson(items.first.toJson())!;
    expect(
      (copy.name, copy.unit, copy.unitPrice, copy.taxConfigId),
      ('Item 1', 'bag', '120.00', 5),
    );
  });

  test('a blocked customer is not saved for offline drafts', () {
    final customers = offlineCustomersOf([
      Customer({'id': '1', 'name': 'Ana', 'status': 'Active'}),
      Customer({
        'id': '2',
        'name': 'Ben',
        'status': 'Active',
        'arStatus': 'Blocked',
      }),
    ]);
    expect(customers.map((c) => c.name), ['Ana']);
  });

  test('the payload carries the web form: a catalog line with its item, the '
      'document and sale type, due date and notes', () {
    final payload = offlinePayload(
      companyId: 'north',
      branchId: 1,
      customerId: 7,
      capturedAt: DateTime.utc(2026, 12, 14, 1),
      saleType: SaleType.charge,
      documentType: InvoiceDocumentType.serviceInvoice,
      dueDate: '2026-12-30',
      notes: ' Deliver Friday ',
      lines: const [
        OfflineLine(
          description: 'Item 1',
          quantity: '2',
          unitPrice: '120.00',
          itemId: 1,
          unit: 'bag',
          taxConfigId: 5,
        ),
      ],
    );
    expect(payload, {
      'companyId': 'north',
      'branchId': 1,
      'customerId': 7,
      'transactionDate': '2026-12-14',
      'salesType': 'credit',
      'documentType': 'service_invoice',
      'dueDate': '2026-12-30',
      'notes': 'Deliver Friday',
      'lineItems': [
        {
          'productServiceId': 1,
          'unit': 'bag',
          'discountAmount': '0',
          'taxConfigId': 5,
          'description': 'Item 1',
          'quantity': '2',
          'unitPrice': '120.00',
          'vatInclusive': true,
        },
      ],
    });
  });
}
