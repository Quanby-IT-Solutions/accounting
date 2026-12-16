// RON-407: a credit memo opens as its document, as on the web: the issued PDF
// once posted, else a draft page that says where it stands.
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memo_document_screen.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/credits/presentation/widgets/credit_memo_paper.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';

final _pdf = Uint8List.fromList(utf8.encode('%PDF-1.7 issued credit memo'));
const _failed = 'This credit memo could not be loaded.';

Map<String, Object?> _memo(
  int id, {
  String approval = 'posted',
  String kind = 'quantity_return',
  int line = 70,
}) => {
  'id': id,
  'returnNo': 'SR-00000$id',
  'memoKind': kind,
  'salesInvoiceId': 7,
  'salesInvoiceLineId': line,
  'originalReceiptNo': '0000770007',
  'customerName': 'ACME Trading',
  'itemName': 'Synthetic item',
  'quantitySold': '3.0000',
  'quantityReturned': kind == 'price_reduction' ? '0.0000' : '1.5000',
  'itemCondition': 'good',
  'restock': false,
  'returnReason': 'Wrong size',
  'returnAmount': '224.00',
  'outputVatAmount': '24.00',
  'linkedRefundRef': null,
  'approvalStatus': approval,
  'postingStatus': approval == 'posted' ? 'posted' : 'unposted',
  'adjustmentDocumentId': approval == 'posted' ? 90 : null,
  'adjustmentDocumentNo': approval == 'posted' ? 'CM-000$id' : null,
  'branchId': 1,
  'createdAt': '2026-12-02T03:00:00.000Z',
  'returnedAt': '2026-12-02T03:00:00.000Z',
};

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access({bool readOnly = false}) {
  final facts = AccessFacts(
    allowedRoutes: const {'/dashboard', '/accounting/sales-invoice'},
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  int pdfStatus = 200;
  int sourceStatus = 200;
  List<Map<String, Object?>> memos = [
    _memo(1),
    _memo(2, approval: 'pending'),
    _memo(3, approval: 'rejected'),
    _memo(4, approval: 'approved', kind: 'price_reduction'),
    _memo(5, approval: 'pending', line: 99),
  ];

  int count(String end) =>
      requests.where((r) => r.uri.path.endsWith(end)).length;

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    const refused = {
      'success': false,
      'error': {'code': 'ERROR', 'message': 'anything'},
    };
    if (path.endsWith('/pdf')) {
      return pdfStatus == 200
          ? _json({
              'fileName': 'credit-memo-CM-0001.pdf',
              'mimeType': 'application/pdf',
              'base64': base64Encode(_pdf),
            })
          : _json(refused, status: pdfStatus);
    }
    if (path.endsWith('/invoice-credits/source')) {
      return sourceStatus == 200
          ? _json({
              'salesInvoiceId': 7,
              'originalDocumentNo': '0000770007',
              'transactionNo': 'T-7',
              'transactionDate': '2026-12-01',
              'seller': {'registeredName': 'North Trading Corp'},
              'customer': {'name': 'ACME Trading'},
              'netAfterCredits': '1120.00',
              'amountPaid': '500.00',
            })
          : _json(refused, status: sourceStatus);
    }
    if (path.endsWith('/invoice-credits')) return _json(memos);
    if (path.endsWith('/sales-invoice-official-receipt/invoices/7')) {
      return _json({
        'id': 7,
        'invoiceNo': '0000770007',
        'status': 'posted',
        'postedAt': '2026-12-01T01:00:00.000Z',
        'postingStatus': 'posted',
        'transactionDate': '2026-12-01',
        'grossAmount': '1000.00',
        'discountAmount': '0.00',
        'outputVatAmount': '120.00',
        'netAmount': '1120.00',
        'withholdingTax': '0.00',
        'totalAmountDue': '1120.00',
        'amountPaid': '500.00',
        'changeAmount': '0.00',
        'balanceDue': '620.00',
        'lineItems': [
          {
            'id': 70,
            'lineNo': 1,
            'description': 'Synthetic item',
            'quantity': '3.0000',
            'unit': 'pcs',
            'unitPrice': '200.00',
            'discountAmount': '0.00',
            'vatAmount': '72.00',
            'netAmount': '600.00',
            'priceIncludesVat': false,
            'taxType': 'vatable',
          },
        ],
        'payments': const <Object?>[],
      });
    }
    return _json(refused, status: 404);
  }

  @override
  void close({bool force = false}) {}
}

class _FakePlatform implements PdfPlatform {
  final rendered = <Uint8List>[];
  final shared = <(Uint8List, String)>[];
  final printed = <(Uint8List, String)>[];

  @override
  Stream<PdfPageImage> pages(Uint8List bytes) async* {
    rendered.add(bytes);
    final recorder = ui.PictureRecorder();
    Canvas(recorder).drawRect(
      const Rect.fromLTWH(0, 0, 60, 84),
      Paint()..color = const Color(0xFFFFFFFF),
    );
    final image = await recorder.endRecording().toImage(60, 84);
    yield PdfPageImage(image, width: 60, height: 84);
  }

  @override
  Future<void> share(Uint8List bytes, String filename) async =>
      shared.add((bytes, filename));

  @override
  Future<void> print(Uint8List bytes, String name) async =>
      printed.add((bytes, name));
}

void main() {
  late _Server server;
  late _FakePlatform platform;
  late Access access;

  setUp(() {
    server = _Server();
    platform = _FakePlatform();
    access = _access();
  });

  Future<ProviderContainer> pump(
    WidgetTester tester, {
    String location = '/credit-memos',
    Size size = const Size(800, 3000),
    double textScale = 1,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith((ref) async => access),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        pdfPlatformProvider.overrideWithValue(platform),
      ],
    );
    addTearDown(c.dispose);
    Widget text(String value) => Scaffold(body: Text(value));
    final router = GoRouter(
      initialLocation: location,
      routes: [
        GoRoute(
          path: '/credit-memos',
          builder: (_, _) => const Scaffold(body: CreditMemosScreen()),
          routes: [
            GoRoute(
              path: 'memos/:memo',
              builder: (_, state) => Scaffold(
                body: CreditMemoDocumentScreen(
                  memoId: int.parse(state.pathParameters['memo']!),
                ),
              ),
            ),
            GoRoute(
              path: 'invoices/:id/memos/:memo',
              builder: (_, state) =>
                  text('Manage memo ${state.pathParameters['memo']}'),
            ),
          ],
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: MaterialApp.router(
          routerConfig: router,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    return c;
  }

  final manage = find.widgetWithText(FilledButton, 'Post or reject');

  testWidgets('one tap on a posted memo shows the issued PDF, exactly the '
      'server\'s bytes, with share and print', (tester) async {
    await pump(tester);
    await tester.tap(find.text('CM-0001'));
    await tester.pumpAndSettle();
    expect(find.text('Credit memo CM-0001'), findsOneWidget);
    expect(platform.rendered.single, _pdf);
    expect(find.bySemanticsLabel('Page 1 of 1'), findsOneWidget);
    expect(find.byType(CreditMemoPaper), findsNothing);
    expect(manage, findsNothing);
    await tester.tap(find.byTooltip('Share or save'));
    await tester.tap(find.byTooltip('Print'));
    for (final (bytes, name) in [...platform.shared, ...platform.printed]) {
      expect(bytes, _pdf);
      expect(name, 'credit-memo-CM-0001.pdf');
    }
    expect((platform.shared.length, platform.printed.length), (1, 1));
  });

  // Each read of an issued memo is audited on the server.
  testWidgets('the PDF is read once per opening: a refresh of the register '
      'or of access doesn\'t read it again, the next opening does', (
    tester,
  ) async {
    final c = await pump(tester, location: '/credit-memos/memos/1');
    expect(server.count('/pdf'), 1);
    c
      ..invalidate(creditMemoRegisterProvider)
      ..invalidate(accessProvider);
    await tester.pumpAndSettle();
    expect(server.count('/invoice-credits'), 2);
    expect(server.count('/pdf'), 1);
    expect(platform.rendered, hasLength(1));

    GoRouter.of(
      tester.element(find.byType(CreditMemoDocumentScreen)),
    ).go('/credit-memos');
    await tester.pumpAndSettle();
    await tester.tap(find.text('CM-0001'));
    await tester.pumpAndSettle();
    expect(server.count('/pdf'), 2);
  });

  testWidgets('access taken away closes the open PDF', (tester) async {
    final c = await pump(tester, location: '/credit-memos/memos/1');
    final facts = AccessFacts(
      allowedRoutes: const {'/dashboard'},
      isReadOnlyWorkspace: false,
      isFirmAdmin: false,
      isAdmin: false,
      workspaceRole: null,
      isClientWorkspace: false,
      hasWorkspace: true,
      concreteBranch: true,
    );
    access = Access(facts, computeCapabilities(facts));
    c.invalidate(accessProvider);
    await tester.pumpAndSettle();
    expect(find.text('You don’t have access'), findsOneWidget);
    expect(find.bySemanticsLabel('Page 1 of 1'), findsNothing);
  });

  testWidgets('an unposted memo shows its draft page and leads to Post or '
      'reject; no PDF is asked for', (tester) async {
    await pump(tester);
    await tester.tap(find.text('SR-000002'));
    await tester.pumpAndSettle();
    expect(find.text('Credit memo SR-000002'), findsOneWidget);
    expect(
      find.text('Not posted yet. It has no official number.'),
      findsOneWidget,
    );
    Finder inPaper(String text) => find.descendant(
      of: find.byType(CreditMemoPaper),
      matching: find.textContaining(text, findRichText: true),
    );
    for (final text in [
      'North Trading Corp',
      'Credit Memo No.: Assigned when posted',
      'Registered Name: ACME Trading',
      'Reference Invoice No. 0000770007',
      'Reason for Credit: Wrong size',
      '1. Synthetic item',
      'Qty. returned: 1.5 pcs',
      'VAT credited: PHP 24.00',
      'Amount credited: PHP 224.00',
      // 1,120.00 − 224.00 − 500.00 paid.
      'Resulting invoice balance: PHP 396.00',
    ]) {
      expect(inPaper(text), findsWidgets, reason: text);
    }
    expect(server.count('/pdf'), 0);
    await tester.tap(manage);
    await tester.pumpAndSettle();
    expect(find.text('Manage memo 2'), findsOneWidget);
  });

  testWidgets('a price reduction returns zero', (tester) async {
    await pump(tester, location: '/credit-memos/memos/4');
    expect(
      find.textContaining('Qty. returned: 0', findRichText: true),
      findsOneWidget,
    );
    expect(manage, findsOneWidget);
  });

  testWidgets('a rejected memo says it was never issued, with no balance and '
      'nothing to do', (tester) async {
    await pump(tester, location: '/credit-memos/memos/3');
    expect(
      find.text('Rejected. This credit memo was never issued.'),
      findsOneWidget,
    );
    expect(find.byType(CreditMemoPaper), findsOneWidget);
    expect(find.textContaining('396.00', findRichText: true), findsNothing);
    expect(manage, findsNothing);
    expect(server.count('/pdf'), 0);
  });

  testWidgets('a read-only workspace sees the draft without Post or reject', (
    tester,
  ) async {
    access = _access(readOnly: true);
    await pump(tester, location: '/credit-memos/memos/2');
    expect(find.byType(CreditMemoPaper), findsOneWidget);
    expect(manage, findsNothing);
  });

  testWidgets('a failed load says so, and Try again reads it again', (
    tester,
  ) async {
    server.pdfStatus = 500;
    await pump(tester, location: '/credit-memos/memos/1');
    expect(find.text(_failed), findsOneWidget);
    expect(find.byTooltip('Print'), findsNothing);
    server.pdfStatus = 200;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel('Page 1 of 1'), findsOneWidget);

    server.sourceStatus = 500;
    GoRouter.of(
      tester.element(find.byType(CreditMemoDocumentScreen)),
    ).go('/credit-memos/memos/2');
    await tester.pumpAndSettle();
    expect(find.text(_failed), findsOneWidget);
    expect(find.byType(CreditMemoPaper), findsNothing);
    server.sourceStatus = 200;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.byType(CreditMemoPaper), findsOneWidget);
  });

  testWidgets('a memo whose invoice line is not there is a failed load', (
    tester,
  ) async {
    await pump(tester, location: '/credit-memos/memos/5');
    expect(find.text(_failed), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
  });

  testWidgets('a refused PDF is denied; a memo not in the workspace too', (
    tester,
  ) async {
    server.pdfStatus = 403;
    await pump(tester, location: '/credit-memos/memos/1');
    expect(find.text('You don’t have access'), findsOneWidget);
    GoRouter.of(
      tester.element(find.byType(CreditMemoDocumentScreen)),
    ).go('/credit-memos/memos/404');
    await tester.pumpAndSettle();
    expect(find.text('You don’t have access'), findsOneWidget);
  });

  testWidgets('360x640 at 200 % text: no overflow, and Post or reject is '
      'reachable', (tester) async {
    for (final memo in [1, 2, 3]) {
      await pump(
        tester,
        location: '/credit-memos/memos/$memo',
        size: const Size(360, 640),
        textScale: 2,
      );
      expect(tester.takeException(), isNull, reason: '$memo');
      if (memo == 2) {
        await tester.scrollUntilVisible(
          manage,
          300,
          scrollable: find.byType(Scrollable).first,
        );
        expect(manage, findsOneWidget);
      }
      await tester.pumpWidget(const SizedBox());
    }
  });

  test('the document opens beside the register, titled Credit memo', () {
    expect(listPaneRoot('/credit-memos/memos/1'), '/credit-memos');
    expect(listPaneRoot('/credit-memos/memos/x'), isNull);
    expect(routeTitle('/credit-memos/memos/1'), 'Credit memo');
    expect(hidesShellNav('/credit-memos/memos/1'), isFalse);
  });
}
