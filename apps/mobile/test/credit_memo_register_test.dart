// CRD-8: the credit memo register with search. CRD-9: the credit memo
// template preview. Both as on the web's Credit Memo page. RON-415: the
// register is the Credit Memos tab itself.
import 'dart:async';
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
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memo_template_screen.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

final _pdf = Uint8List.fromList(utf8.encode('%PDF-1.7 credit memo template'));

Map<String, Object?> _memo(
  int id, {
  String approval = 'posted',
  String posting = 'posted',
  bool document = true,
  int branch = 1,
  int invoice = 7,
  String invoiceNo = '0000770007',
  String? customer = 'ACME Trading',
  String kind = 'price_reduction',
}) => {
  'id': id,
  'returnNo': 'SR-00000$id',
  'memoKind': kind,
  'salesInvoiceId': invoice,
  'salesInvoiceLineId': 70,
  'originalReceiptNo': invoiceNo,
  'originalInvoiceDate': '2026-12-01T00:00:00.000Z',
  'originalSaleReference': 'T-7',
  'customerName': customer,
  'terminalId': null,
  'branchId': branch,
  'itemName': 'Synthetic item',
  'quantitySold': '2.0000',
  'quantityReturned': '0.0000',
  'eligibleQuantity': '2.0000',
  'itemCondition': 'good',
  'restock': false,
  'returnReason': 'Price corrected',
  'returnAmount': '112.00',
  'outputVatAmount': '12.00',
  'linkedRefundId': null,
  'linkedRefundRef': null,
  'creditMemoRef': null,
  'requestedById': 'u1',
  'approvedById': null,
  'approvalStatus': approval,
  'postingStatus': posting,
  'reversalJournalEntryId': null,
  'reversalJournalRef': null,
  'adjustmentDocumentId': document ? 90 + id : null,
  'adjustmentDocumentNo': document ? 'CM-000$id' : null,
  'originalNetAmount': '1000.00',
  'returnableAmount': '1120.00',
  'notes': null,
  // 17:00 UTC is the next day in Manila.
  'createdAt': '2026-12-02T17:00:00.000Z',
  'returnedAt': '1970-01-01T00:00:00.000Z',
};

Workspace _workspace({int? branchId = 1}) => Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: branchId,
  branchName: branchId == null ? 'All branches' : 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access(Set<String> routes) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', ...routes},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

final _staff = _access({
  '/accounting/sales-invoice',
  '/accounting/credit-memo',
});

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  int registerStatus = 200;
  int templateStatus = 200;
  String templateType = 'application/pdf';
  List<Map<String, Object?>> memos = [
    _memo(1),
    _memo(
      2,
      approval: 'pending',
      posting: 'unposted',
      document: false,
      invoice: 8,
      invoiceNo: '0000770008',
      customer: 'Bravo Foods',
      kind: 'quantity_return',
    ),
    _memo(3, branch: 2, customer: 'Other Branch Co'),
  ];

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
    final refused = {
      'success': false,
      'error': {'code': 'FORBIDDEN', 'message': 'anything'},
    };
    if (path.endsWith('/adjustment-documents/credit-memo-template.pdf')) {
      if (templateStatus != 200) {
        return _json(refused, status: templateStatus);
      }
      return ResponseBody.fromBytes(
        _pdf,
        200,
        headers: {
          Headers.contentTypeHeader: [templateType],
        },
      );
    }
    if (path.endsWith('/invoice-credits')) {
      if (registerStatus != 200) return _json(refused, status: registerStatus);
      return _json(memos);
    }
    if (path.endsWith('/invoice-credits/refunds')) return _json([]);
    return _json({'message': 'not found'}, status: 404);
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
  group('register data (CRD-8)', () {
    late _Server server;
    late CreditHistoryRepository repository;

    setUp(() {
      server = _Server();
      repository = CreditHistoryRepository(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server,
      );
    });

    test('a branch workspace asks for its branch, with no invoice, fresh, '
        'and keeps only that branch\'s memos', () async {
      final memos = await repository.register(branchId: 1);
      final request = server.requests.single;
      expect(request.uri.queryParameters, {'branchId': '1'});
      expect(request.headers['Cache-Control'], 'no-store');
      expect([for (final m in memos) m.id], [1, 2]);
    });

    test('All branches asks for the company\'s register', () async {
      final memos = await repository.register();
      expect(server.requests.single.uri.queryParameters, isEmpty);
      expect(memos, hasLength(3));
    });

    test('the search matches memo, return and invoice numbers and the '
        'customer, ignoring case, as on the web', () {
      final memo = parseCreditMemo(_memo(1));
      expect(creditMemoMatches(memo, ''), isTrue);
      expect(creditMemoMatches(memo, 'cm-0001'), isTrue);
      expect(creditMemoMatches(memo, 'SR-000001'), isTrue);
      expect(creditMemoMatches(memo, '770007'), isTrue);
      expect(creditMemoMatches(memo, ' acme '), isTrue);
      expect(creditMemoMatches(memo, 'Synthetic'), isFalse);
      expect(creditMemoMatches(memo, 'Bravo'), isFalse);
    });

    test('the status reads as on the web', () {
      expect(parseCreditMemo(_memo(1)).statusLabel, 'Posted');
      for (final (approval, label) in [
        ('pending', 'Not posted'), // RON-415
        ('approved', 'Not posted'), // RON-415
        ('rejected', 'Rejected'),
      ]) {
        expect(
          parseCreditMemo(
            _memo(1, approval: approval, posting: 'unposted', document: false),
          ).statusLabel,
          label,
        );
      }
    });

    test('the template must be a PDF', () async {
      expect(await repository.templatePdf(), _pdf);
      final request = server.requests.single;
      expect(request.headers['Accept'], 'application/pdf');
      expect(request.headers['Cache-Control'], 'no-store');
      server.templateType = 'text/html';
      await expectLater(
        repository.templatePdf(),
        throwsA(isA<MalformedCreditHistory>()),
      );
    });
  });

  group('screens', () {
    late _Server server;
    late _FakePlatform platform;

    setUp(() {
      server = _Server();
      platform = _FakePlatform();
    });

    Future<GoRouter> pump(
      WidgetTester tester, {
      String location = '/credit-memos',
      Access? access,
      Workspace? workspace,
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
          accessProvider.overrideWith((ref) async => access ?? _staff),
          currentWorkspaceProvider.overrideWithValue(workspace ?? _workspace()),
          pdfPlatformProvider.overrideWithValue(platform),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: location,
        routes: [
          GoRoute(
            path: '/credit-memos',
            builder: (context, state) =>
                const Scaffold(body: CreditMemosScreen()),
          ),
          // RON-407: a row opens the memo as its document.
          GoRoute(
            path: '/credit-memos/memos/:memo',
            builder: (context, state) => Scaffold(
              body: Text('Document of memo ${state.pathParameters['memo']}'),
            ),
          ),
          GoRoute(
            path: '/credit-memos/template',
            builder: (context, state) => const CreditMemoTemplateScreen(),
          ),
          GoRoute(
            path: '/credit-memos/invoices/:id',
            builder: (context, state) => Scaffold(
              body: Text(
                'Credits of invoice ${state.pathParameters['id']} '
                '${state.extra}',
              ),
            ),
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
      return router;
    }

    testWidgets('AC1: the register lists the branch\'s memos with their '
        'reference, invoice, customer, Manila date, type, amount and status', (
      tester,
    ) async {
      await pump(tester);
      expect(find.text('CM-0001'), findsOneWidget);
      expect(find.text('SR-000002'), findsOneWidget);
      expect(find.text('Other Branch Co'), findsNothing);
      expect(find.text('Invoice 0000770007 · Dec 3, 2026'), findsOneWidget);
      expect(find.text('Not posted'), findsOneWidget); // RON-415
      expect(find.text('Posted'), findsOneWidget);
      expect(find.text('Price reduction'), findsOneWidget);
      expect(find.text('Quantity return'), findsOneWidget);
      expect(find.text('2 credit memos'), findsOneWidget);
      expect(server.requests.single.uri.queryParameters, {'branchId': '1'});
    });

    testWidgets('AC2: the search narrows the rows on the phone; no match '
        'says so and clears', (tester) async {
      await pump(tester);
      await tester.enterText(find.byType(TextField), 'bravo');
      await tester.pumpAndSettle();
      expect(find.text('SR-000002'), findsOneWidget);
      expect(find.text('CM-0001'), findsNothing);
      expect(find.text('1 credit memo'), findsOneWidget); // RON-415
      await tester.enterText(find.byType(TextField), 'zzz');
      await tester.pumpAndSettle();
      expect(find.text('No credit memos match your search.'), findsOneWidget);
      // One request: the search never asks the server again.
      expect(server.requests, hasLength(1));
    });

    testWidgets('RON-415: a row opens its memo; its menu also opens the '
        'original invoice\'s credits and refunds', (tester) async {
      final router = await pump(tester);
      await tester.tap(find.text('SR-000002'));
      await tester.pumpAndSettle();
      expect(find.text('Document of memo 2'), findsOneWidget); // RON-407
      router.go('/credit-memos');
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Actions for credit memo SR-000002'));
      await tester.pumpAndSettle();
      expect(find.text('View'), findsOneWidget);
      await tester.tap(find.text('Credits and refunds'));
      await tester.pumpAndSettle();
      expect(find.text('Credits of invoice 8 0000770008'), findsOneWidget);
    });

    testWidgets('RON-415: the tab is the register, with the web\'s words and '
        'none of the old parts', (tester) async {
      await pump(tester);
      // RON-462: the notes are behind the closed disclosure.
      await tester.tap(find.text('How credit memos work'));
      await tester.pumpAndSettle();
      expect(
        find.text(
          'Create and post credit memos against issued invoices. The '
          'original invoice never changes.',
        ),
        findsOneWidget,
      );
      expect(
        find.text(
          'Withholding-tax-only (CWT) corrections require separate handling '
          'and must not reduce sales or output VAT.',
        ),
        findsOneWidget,
      );
      expect(
        find.widgetWithText(FilledButton, 'New credit memo'),
        findsOneWidget,
      );
      for (final gone in [
        'By invoice',
        'All memos',
        'Issued invoices',
        'Credit memo register',
        'Awaiting approval',
        'December 2026',
      ]) {
        expect(find.text(gone), findsNothing, reason: gone);
      }
      expect(find.byType(ChoiceChip), findsNothing);
    });

    testWidgets('RON-415: a posted memo shows the date it was posted, in '
        'Manila', (tester) async {
      server.memos = [
        {..._memo(1), 'returnedAt': '2026-12-04T17:00:00.000Z'},
      ];
      await pump(tester);
      expect(find.text('Invoice 0000770007 · Dec 5, 2026'), findsOneWidget);
    });

    testWidgets('AC4: pull to refresh reads the register again', (
      tester,
    ) async {
      await pump(tester);
      final refresh = tester.state<RefreshIndicatorState>(
        find.byType(RefreshIndicator),
      );
      unawaited(refresh.show());
      await tester.pumpAndSettle();
      expect(server.requests.length, greaterThanOrEqualTo(2));
    });

    testWidgets('AC5: empty, refused and without the key', (tester) async {
      server.memos = [];
      await pump(tester);
      expect(find.text('No credit memos in this workspace.'), findsOneWidget);
    });

    testWidgets('AC5: a refusal shows denied and no rows', (tester) async {
      server.registerStatus = 403;
      await pump(tester);
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(find.text('CM-0001'), findsNothing);
    });

    testWidgets('AC5: without credit.memo.view nothing is asked', (
      tester,
    ) async {
      await pump(tester, access: _access({'/accounting/credit-memo'}));
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(server.requests, isEmpty);
    });

    testWidgets('the Credit Memos tab opens the template', (tester) async {
      await pump(tester, location: '/credit-memos');
      await tester.tap(find.text('View template'));
      await tester.pumpAndSettle();
      expect(find.text('Credit memo template'), findsOneWidget);
    });

    testWidgets('CRD-9: the template shows the server\'s PDF, with share and '
        'print of exactly those bytes', (tester) async {
      await pump(tester, location: '/credit-memos/template');
      expect(platform.rendered.single, _pdf);
      expect(find.textContaining('It is not a credit memo'), findsOneWidget);
      await tester.tap(find.byTooltip('Share or save'));
      await tester.tap(find.byTooltip('Print'));
      await tester.pumpAndSettle();
      expect(platform.shared.single.$1, _pdf);
      expect(platform.shared.single.$2, 'credit-memo-template.pdf');
      expect(platform.printed.single.$1, _pdf);
      expect(platform.printed.single.$2, 'credit-memo-template.pdf');
    });

    testWidgets('CRD-9: a refusal is denied; a non-PDF answer failed with '
        'retry; neither offers share', (tester) async {
      server.templateStatus = 403;
      await pump(tester, location: '/credit-memos/template');
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(find.byTooltip('Share or save'), findsNothing);
      expect(platform.rendered, isEmpty);
    });

    testWidgets('CRD-9: a non-PDF answer is failed with retry', (tester) async {
      server.templateType = 'text/html';
      await pump(tester, location: '/credit-memos/template');
      expect(
        find.text('Could not load the credit memo template.'),
        findsOneWidget,
      );
      expect(find.byTooltip('Share or save'), findsNothing);
      server.templateType = 'application/pdf';
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(platform.rendered.single, _pdf);
    });

    testWidgets('320 px wide at 200 % text: tab and template do not '
        'overflow', (tester) async {
      final router = await pump(
        tester,
        location: '/credit-memos',
        size: const Size(320, 4000),
        textScale: 2,
      );
      expect(tester.takeException(), isNull);
      router.go('/credit-memos/template');
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });

    testWidgets('rows are labelled for screen readers; tap targets meet the '
        'guidelines', (tester) async {
      final handle = tester.ensureSemantics();
      await pump(tester);
      expect(
        find.bySemanticsLabel(
          RegExp(
            r'^Credit memo CM-0001, ACME Trading, original invoice '
            r'0000770007, Dec 3, 2026, Price reduction, total '
            r'₱112\.00, Posted\.$', // RON-415
          ),
        ),
        findsOneWidget,
      );
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
    });

    testWidgets('Tab reaches the search and a row', (tester) async {
      await pump(tester);
      var reached = false;
      for (var i = 0; i < 20 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        if (focused == null) continue;
        reached = find
            .descendant(
              of: find.byElementPredicate((e) => e == focused),
              matching: find.text('CM-0001'),
            )
            .evaluate()
            .isNotEmpty;
      }
      expect(reached, isTrue);
    });
  });
}
