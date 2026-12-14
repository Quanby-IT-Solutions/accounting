// RON-314: the printed layout of an invoice that is still being edited.
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_layout_preview.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_layout_preview_section.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';

Map<String, Object?> _previewJson(String price) => {
  'preview': true,
  'transactionDate': '2026-12-14',
  'sellerVatRegistrationType': 'vat',
  'grossAmount': price,
  'discountAmount': '0.00',
  'vatableAmount': '107.14',
  'vatExemptAmount': '0.00',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '12.86',
  'netAmount': '107.14',
  'statutoryDiscountAmount': '0.00',
  'withholdingTax': '0.00',
  'amountDue': price,
  'lines': [
    {
      'lineNo': 1,
      'description': 'Rice 5kg',
      'quantity': '1.00',
      'unitPrice': price,
      'vatAmount': '12.86',
      'netAmount': '107.14',
      'grossAmount': price,
      'taxType': 'vatable',
      'discountAmount': '0.00',
      'vatInclusive': true,
    },
  ],
};

LinePick _line() => LinePick(
  CatalogItem({
    'id': '1',
    'name': 'Rice 5kg',
    'unit': 'bag',
    'unitPrice': '120.00',
    'status': 'Active',
  }),
);

class _Renderer implements InvoiceLayoutRepository {
  final receipts = <Map<String, Object?>>[];
  bool fail = false;

  @override
  Future<Uint8List> render(Map<String, Object?> receipt) async {
    receipts.add(receipt);
    if (fail) throw const FormatException('no');
    return Uint8List.fromList('%PDF-${receipts.length}'.codeUnits);
  }
}

class _NoPages implements PdfPlatform {
  @override
  Stream<PdfPageImage> pages(Uint8List bytes) => const Stream.empty();

  @override
  Future<void> share(Uint8List bytes, String filename) async {}

  @override
  Future<void> print(Uint8List bytes, String name) async {}
}

void main() {
  test('the receipt carries the typed buyer and the server preview figures '
      'as they were answered', () {
    final receipt = previewReceipt(
      companyId: 'c1',
      branchId: 3,
      preview: parseInvoicePreview(_previewJson('120.00')),
      buyer: BuyerPick.empty
          .typed('Ana Cruz')
          .withTin('123-456')
          .withAddress('Legazpi'),
      lines: [_line()],
      documentType: InvoiceDocumentType.serviceInvoice,
      saleType: SaleType.charge,
      dueDate: '2026-12-30',
    );
    expect(receipt['documentLabel'], 'Service Invoice');
    expect(receipt['salesType'], 'credit');
    expect(receipt['dueDate'], '2026-12-30');
    expect(receipt['customerName'], 'Ana Cruz');
    expect(receipt['customerTin'], '123-456');
    expect(receipt['branchId'], '3');
    expect(receipt['totalAmountDue'], 120.00);
    expect(receipt['outputVat'], 12.86);
    expect(receipt['taxTreatment'], 'vatable');
    expect(receipt['isDraft'], isTrue);
    final line = (receipt['lineItems'] as List).single as Map;
    expect(line['unit'], 'bag');
    expect(line['amount'], 107.14);
  });

  testWidgets('closed until asked for; while open it renders each new server '
      'preview once', (tester) async {
    var price = '120.00';
    final renderer = _Renderer();
    final draft = InvoiceDraftController(
      send: (_) async => parseInvoicePreview(_previewJson(price)),
      workspace: const Workspace(
        userId: 'u1',
        companyId: 'c1',
        companyName: 'North',
        branchId: 1,
        branchName: 'Head Office',
        canSwitchCompany: false,
        canSwitchBranch: false,
      ),
      debounce: Duration.zero,
    );
    addTearDown(draft.dispose);
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          invoiceLayoutRepositoryProvider.overrideWithValue(renderer),
          pdfPlatformProvider.overrideWithValue(_NoPages()),
        ],
        child: MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: ListenableBuilder(
                listenable: draft,
                builder: (_, _) =>
                    InvoiceLayoutPreviewSection(controller: draft),
              ),
            ),
          ),
        ),
      ),
    );
    draft
      ..setBuyer(BuyerPick.empty.typed('Ana'))
      ..addLine(_line());
    await tester.pumpAndSettle();
    expect(renderer.receipts, isEmpty);

    await tester.tap(find.text(showLayoutLabel));
    await tester.pumpAndSettle();
    expect(renderer.receipts, hasLength(1));

    // A rebuild with the same figures does not render again.
    draft.startWithDocumentType(InvoiceDocumentType.salesInvoice);
    await tester.pumpAndSettle();
    expect(renderer.receipts, hasLength(1));

    price = '240.00';
    draft.setQuantity(0, '2');
    await tester.pumpAndSettle();
    expect(renderer.receipts, hasLength(2));
    expect(renderer.receipts.last['totalAmountDue'], 240);

    renderer.fail = true;
    price = '360.00';
    draft.setQuantity(0, '3');
    await tester.pumpAndSettle();
    expect(find.text(layoutFailedText), findsOneWidget);
    renderer.fail = false;
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(find.text(layoutFailedText), findsNothing);

    await tester.tap(find.text(hideLayoutLabel));
    await tester.pumpAndSettle();
    expect(find.text(showLayoutLabel), findsOneWidget);
  });
}
