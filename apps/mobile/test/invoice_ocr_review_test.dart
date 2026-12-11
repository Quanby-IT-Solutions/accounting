// INV-13: the OCR review in the invoice editor: auto-apply, per-field
// confirmation, replacement confirmation, customer and item picks, RF-2.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/ocr_capture.dart';
import 'package:mobile/features/invoices/data/ocr_review.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_ocr_review_sheet.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_scan_sheet.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

const _advisory =
    '$ocrStandingAdvisoryPrefix Handwriting recognition may be incomplete.';

Map<String, Object?> _ocr({
  double confidence = 92,
  bool number = true,
  List<String> warnings = const [_advisory],
}) => {
  'documentType': 'invoices',
  'fields': {
    if (number)
      'invoice_number': {
        'value': 'SI-0042',
        'confidence': 95,
        'source': 'text',
      },
    'document_date': {
      'value': '2026-12-01',
      'confidence': 90,
      'source': 'text',
    },
    'customer_name': {
      'value': 'Beta Trading',
      'confidence': 91,
      'source': 'text',
    },
    'customer_tin': {
      'value': '111-222-333-00000',
      'confidence': 88,
      'source': 'text',
    },
    'total_amount_due': {
      'value': '1,000.00',
      'confidence': 93,
      'source': 'text',
    },
  },
  'tables': [
    {
      'headers': ['Description', 'Quantity', 'Unit price', 'Amount'],
      'rows': [
        ['Rice 5kg', '2', '500.00', '1,000.00'],
      ],
    },
  ],
  'extractedText': 'SALES INVOICE',
  'overallConfidence': confidence,
  'hasHandwriting': false,
  'warnings': warnings,
};

Map<String, Object?> _customer(String id, String no, String name, String tin) =>
    {
      'id': id,
      'referenceNo': 'CUST-2026-000$id',
      'status': 'Active',
      'customerNo': no,
      'type': 'Company',
      'name': name,
      'tin': tin,
      'email': '',
      'phone': '',
      'address': 'Somewhere',
      'creditLimit': '0.00',
      'arStatus': 'Good Standing',
      'isProtected': 'No',
      'notes': '',
    };

final _rice = {
  'id': '1',
  'referenceNo': 'PS-2026-0001',
  'status': 'Active',
  'taxCode': '',
  'sku': 'RICE-5',
  'barcode': '01234567891',
  'name': 'Rice 5kg',
  'description': 'Rice 5kg',
  'type': 'Product',
  'unit': 'piece',
  'unitPrice': '120.00',
  'cost': '0.00',
  'discountable': 'No',
  'isFood': 'No',
  'statutoryDiscountClassification': null,
  'notes': '',
};

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  Map<String, Object?> result = _ocr();

  ResponseBody _json(Object? body, int status) => ResponseBody.fromString(
    jsonEncode(body),
    status,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/workspace-data/customers')) {
      return _json({
        'records': [
          _customer('1', 'CUST-0001', 'Acme Corp', '123-456-789-00000'),
          _customer('5', 'CUST-0005', 'Beta Trading', '999-888-777-00000'),
        ],
      }, 200);
    }
    if (path.endsWith('/workspace-data/products-services')) {
      return _json({
        'records': [_rice],
        'allowedItemTypes': ['Product', 'Service'],
      }, 200);
    }
    if (options.method == 'DELETE') return _json({}, 200);
    if (path.endsWith('/ocr/uploads')) {
      return _json({
        'uploadId': 'up-1',
        'chunkBytes': 3072,
        'totalParts': 1,
        'expiresAt': '2026-12-11T00:05:00.000Z',
      }, 201);
    }
    if (path.contains('/parts/')) return _json({'received': true}, 201);
    if (path.endsWith('/process')) return _json(result, 200);
    // The editor's preview: not part of these tests.
    return _json({'message': 'unexpected'}, 503);
  }

  List<String> get ocrCalls => [
    for (final r in requests)
      if (r.uri.path.contains('/ocr/')) '${r.method} ${r.uri.path}',
  ];

  @override
  void close({bool force = false}) {}
}

class _Picker implements OcrSourcePicker {
  @override
  Future<PickedOcrSource?> takePhoto() async => null;

  @override
  Future<PickedOcrSource?> choosePhoto() async => null;

  @override
  Future<PickedOcrSource?> chooseFile() async => PickedOcrSource(
    name: 'scan.png',
    bytes: Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]),
  );

  @override
  Future<Uint8List> convertHeic(Uint8List heic) async => heic;
}

Workspace _workspace({String company = 'c1'}) => Workspace(
  userId: 'u1',
  companyId: company,
  companyName: company == 'c1' ? 'North' : 'South',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

class _Ws extends Notifier<Workspace> {
  @override
  Workspace build() => _workspace();

  void set(Workspace next) => state = next;
}

final _workspaceState = NotifierProvider<_Ws, Workspace>(_Ws.new);

AccessFacts _facts() => AccessFacts(
  allowedRoutes: {GrantRoutes.salesInvoice},
  isReadOnlyWorkspace: false,
  isFirmAdmin: false,
  isAdmin: true,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

void main() {
  late _Server server;
  late ProviderContainer container;

  setUp(() => server = _Server());

  Future<void> pump(WidgetTester tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final facts = _facts();
    container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith(
          (ref) async => Access(facts, computeCapabilities(facts)),
        ),
        currentWorkspaceProvider.overrideWith(
          (ref) => ref.watch(_workspaceState),
        ),
        ocrSourcePickerProvider.overrideWithValue(_Picker()),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: const MaterialApp(home: Scaffold(body: InvoiceDraftScreen())),
      ),
    );
    await tester.pumpAndSettle();
  }

  TextField field(WidgetTester tester, String label) =>
      tester.widget<TextField>(find.widgetWithText(TextField, label));

  String selection(WidgetTester tester) =>
      tester.widget<Text>(find.byKey(const ValueKey('buyer-selection'))).data!;

  Future<void> scan(WidgetTester tester) async {
    await tester.tap(find.byKey(const ValueKey('invoice-scan')));
    await tester.pumpAndSettle();
    await tester.tap(find.text(chooseFileLabel));
    await tester.pumpAndSettle();
  }

  Future<void> tapInReview(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  testWidgets('AC1: a strong result fills an empty editor, marked from OCR', (
    tester,
  ) async {
    await pump(tester);
    await scan(tester);
    expect(find.byType(OcrReviewSheet), findsNothing);
    expect(field(tester, 'Buyer name').controller!.text, 'Beta Trading');
    // Typed name only: never a customer record (AC5, M08).
    expect(selection(tester), noCustomerSelected);
    expect(
      field(tester, 'Notes (optional)').controller!.text,
      'Scanned source document: invoice no. SI-0042, dated 2026-12-01.',
    );
    expect(find.text(fromOcrText), findsNWidgets(2));
    expect(
      tester
          .widget<Text>(find.byKey(const ValueKey('invoice-scan-summary')))
          .data,
      autoAppliedText,
    );
    // Editing the buyer drops its mark.
    await tester.enterText(
      find.widgetWithText(TextField, 'Buyer name'),
      'Beta Trading Co',
    );
    await tester.pumpAndSettle();
    expect(find.text(fromOcrText), findsOneWidget);
  });

  testWidgets('AC2: any other result opens the review; nothing is applied '
      'until confirmed', (tester) async {
    server.result = _ocr(confidence: 70, number: false);
    await pump(tester);
    await scan(tester);
    expect(find.byType(OcrReviewSheet), findsOneWidget);
    expect(
      tester
          .widget<Text>(find.byKey(const ValueKey('ocr-review-missing')))
          .data,
      'Not found on the scan: Invoice number.',
    );
    expect(find.textContaining('Overall 70% confidence'), findsOneWidget);
    expect(find.textContaining('91% confidence'), findsOneWidget);
    expect(find.text('Invoice number: not found'), findsOneWidget);
    expect(field(tester, 'Buyer name').controller!.text, isEmpty);
    final apply = find.byKey(const ValueKey('ocr-apply'));
    expect(tester.widget<FilledButton>(apply).onPressed, isNull);
    await tapInReview(tester, find.byKey(const ValueKey('ocr-use-buyer')));
    await tapInReview(tester, apply);
    expect(find.byType(OcrReviewSheet), findsNothing);
    expect(field(tester, 'Buyer name').controller!.text, 'Beta Trading');
    expect(field(tester, 'Notes (optional)').controller!.text, isEmpty);
    expect(find.text(fromOcrText), findsOneWidget);
    expect(selection(tester), noCustomerSelected);
  });

  testWidgets('AC3: current entries are replaced only after confirmation, '
      'and the rest are kept', (tester) async {
    await pump(tester);
    await tester.enterText(
      find.widgetWithText(TextField, 'Buyer name'),
      'Acme Corp',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'Notes (optional)'),
      'Deliver Monday',
    );
    await tester.pumpAndSettle();
    await scan(tester);
    // Strong, but the editor is not empty: review, no auto-apply.
    expect(find.byType(OcrReviewSheet), findsOneWidget);
    expect(
      find.text('Replace \u201cAcme Corp\u201d with \u201cBeta Trading\u201d'),
      findsOneWidget,
    );
    await tapInReview(tester, find.byKey(const ValueKey('ocr-use-buyer')));
    await tapInReview(tester, find.byKey(const ValueKey('ocr-apply')));
    expect(find.text(replaceTitle), findsOneWidget);
    await tester.tap(find.text(keepCurrentLabel));
    await tester.pumpAndSettle();
    expect(find.byType(OcrReviewSheet), findsOneWidget);
    expect(field(tester, 'Buyer name').controller!.text, 'Acme Corp');
    await tapInReview(tester, find.byKey(const ValueKey('ocr-apply')));
    await tester.tap(find.text(replaceConfirmLabel));
    await tester.pumpAndSettle();
    expect(find.byType(OcrReviewSheet), findsNothing);
    expect(field(tester, 'Buyer name').controller!.text, 'Beta Trading');
    // The notes were not chosen, so they stay.
    expect(
      field(tester, 'Notes (optional)').controller!.text,
      'Deliver Monday',
    );
  });

  testWidgets('AC5: a customer is chosen only in the picker, with a TIN cue; '
      'a line needs a picked item', (tester) async {
    server.result = _ocr(confidence: 70);
    await pump(tester);
    await scan(tester);
    await tapInReview(tester, find.byKey(const ValueKey('ocr-find-customer')));
    // The picker: the user chooses. Beta Trading's saved TIN differs from
    // the scan's.
    await tester.tap(find.text('Beta Trading').last);
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('ocr-chosen-customer')), findsOneWidget);
    expect(find.byKey(const ValueKey('ocr-tin-differs')), findsOneWidget);
    await tapInReview(tester, find.text(pickLineItemLabel));
    await tester.tap(find.text('Rice 5kg').last);
    await tester.pumpAndSettle();
    expect(find.text('Item: Rice 5kg'), findsOneWidget);
    await tapInReview(tester, find.byKey(const ValueKey('ocr-apply')));
    expect(find.byType(OcrReviewSheet), findsNothing);
    expect(selection(tester), 'CUST-0005 · Company');
    expect(find.byKey(const ValueKey('invoice-line-0')), findsOneWidget);
    expect(
      find.descendant(
        of: find.byKey(const ValueKey('invoice-line-0')),
        matching: find.widgetWithText(TextField, '500.00'),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: find.byKey(const ValueKey('invoice-line-0')),
        matching: find.widgetWithText(TextField, '2'),
      ),
      findsOneWidget,
    );
  });

  testWidgets('RF-2: a workspace switch closes the review and applies '
      'nothing', (tester) async {
    server.result = _ocr(confidence: 70);
    await pump(tester);
    await scan(tester);
    await tapInReview(tester, find.byKey(const ValueKey('ocr-use-buyer')));
    container.read(_workspaceState.notifier).set(_workspace(company: 'c2'));
    await tester.pumpAndSettle();
    expect(find.byType(OcrReviewSheet), findsNothing);
    expect(field(tester, 'Buyer name').controller!.text, isEmpty);
    expect(find.byKey(const ValueKey('invoice-scan-summary')), findsNothing);
  });

  testWidgets('Review scan reopens the review of the last scan', (
    tester,
  ) async {
    await pump(tester);
    await scan(tester);
    expect(find.byType(OcrReviewSheet), findsNothing);
    await tester.tap(find.byKey(const ValueKey('invoice-scan-review')));
    await tester.pumpAndSettle();
    expect(find.byType(OcrReviewSheet), findsOneWidget);
    // The buyer is already the scanned name: nothing to replace.
    expect(
      find.text('Use \u201cBeta Trading\u201d as the buyer name'),
      findsOneWidget,
    );
    expect(server.ocrCalls.where((c) => c.endsWith('/process')), hasLength(1));
  });
}
