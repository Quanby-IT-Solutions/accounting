// The printed layout follows edits, and only one render is in flight.
import 'dart:async';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_layout_preview.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_layout_preview_section.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';

/// The server's preview echoes the line as sent.
InvoicePreview _preview(Map<String, Object?> body) {
  final line = (body['lineItems'] as List).first as Map;
  return parseInvoicePreview({
    'preview': true,
    'transactionDate': '2026-12-14',
    'sellerVatRegistrationType': 'vat',
    for (final key in const [
      'grossAmount',
      'discountAmount',
      'vatableAmount',
      'vatExemptAmount',
      'zeroRatedAmount',
      'outputVatAmount',
      'netAmount',
      'statutoryDiscountAmount',
      'withholdingTax',
      'amountDue',
    ])
      key: '120.00',
    'lines': [
      {
        'lineNo': 1,
        'description': line['description'],
        'quantity': '1.00',
        'unitPrice': '120.00',
        'vatAmount': '12.86',
        'netAmount': '107.14',
        'grossAmount': '120.00',
        'taxType': 'vatable',
        'discountAmount': '0.00',
        'vatInclusive': true,
      },
    ],
  });
}

class _SlowRenderer
    implements InvoiceLayoutRepository, CancellableLayoutRender {
  final receipts = <Map<String, Object?>>[];
  final tokens = <CancelToken>[];
  final answers = <Completer<Uint8List>>[];

  int get live => tokens.indexed
      .where((t) => !t.$2.isCancelled && !answers[t.$1].isCompleted)
      .length;

  @override
  Future<Uint8List> render(Map<String, Object?> receipt) =>
      renderUntil(receipt, CancelToken());

  @override
  Future<Uint8List> renderUntil(
    Map<String, Object?> receipt,
    CancelToken cancel,
  ) {
    receipts.add(receipt);
    tokens.add(cancel);
    answers.add(Completer<Uint8List>());
    return answers.last.future;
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
  testWidgets('name and line edits render again after the pause; a newer '
      'render cancels the one in flight', (tester) async {
    final renderer = _SlowRenderer();
    final draft = InvoiceDraftController(
      send: (body) async => _preview(body),
      workspace: const Workspace(
        userId: 'u1',
        companyId: 'c1',
        companyName: 'North',
        branchId: 1,
        branchName: 'Head Office',
        canSwitchCompany: false,
        canSwitchBranch: false,
      ),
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
    Future<void> pause() async {
      await tester.pump(previewDebounce);
      await tester.pump();
      await tester.pump();
    }

    draft
      ..setBuyer(BuyerPick.empty.typed('Ana'))
      ..addLine(
        LinePick(
          CatalogItem({
            'id': '1',
            'name': 'Rice 5kg',
            'unit': 'bag',
            'unitPrice': '120.00',
            'status': 'Active',
          }),
        ),
      );
    await pause();
    await tester.tap(find.text(showLayoutLabel));
    await tester.pump();
    await tester.pump();
    expect(renderer.receipts, hasLength(1));

    // Typing: nothing is rendered before the pause.
    draft.setBuyer(BuyerPick.empty.typed('Ana C'));
    await tester.pump(const Duration(milliseconds: 100));
    draft.setBuyer(BuyerPick.empty.typed('Ana Cruz'));
    await tester.pump(const Duration(milliseconds: 100));
    expect(renderer.receipts, hasLength(1));
    await pause();
    expect(renderer.receipts, hasLength(2));
    expect(renderer.receipts.last['customerName'], 'Ana Cruz');
    expect(renderer.tokens.first.isCancelled, isTrue);
    expect(renderer.live, 1);

    draft.setLineDescription(0, 'Rice, red');
    await pause();
    expect(renderer.receipts, hasLength(3));
    expect(renderer.receipts.last['description'], 'Rice, red');
    expect(renderer.live, 1);

    draft.setLineUnit(0, 'sack');
    await pause();
    final line = (renderer.receipts.last['lineItems'] as List).single as Map;
    expect(line['unit'], 'sack');
    expect(renderer.live, 1);

    // Notes are not printed, on the web either: no new render.
    draft.setNotes('Deliver Monday');
    await pause();
    expect(renderer.receipts, hasLength(4));

    // With nothing left to preview the old layout goes, and so does the
    // request.
    draft.removeLine(0);
    await tester.pump();
    expect(renderer.live, 0);
    expect(find.text(layoutWaitingText), findsOneWidget);
  });
}
