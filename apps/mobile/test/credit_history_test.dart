// CRD-1: browse credit memos and refunds.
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
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/credits/presentation/screens/credit_request_screen.dart';
import 'package:mobile/features/credits/presentation/screens/invoice_credits_screen.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

final _pdfBytes = Uint8List.fromList(utf8.encode('%PDF-1.4 credit memo'));

Map<String, Object?> _memo(
  int id, {
  String approval = 'posted',
  String posting = 'posted',
  int? document = 90,
  Object? amount = '112.00',
}) => {
  'id': id,
  'returnNo': 'SR-00000$id',
  'memoKind': 'price_reduction',
  'salesInvoiceId': 7,
  'salesInvoiceLineId': 70,
  'originalReceiptNo': '0000770007',
  'originalInvoiceDate': '2026-12-01T00:00:00.000Z',
  'originalSaleReference': 'T-7',
  'customerName': 'ACME Trading',
  'terminalId': null,
  'branchId': 1,
  'itemName': 'Synthetic item',
  'quantitySold': '2.0000',
  'quantityReturned': '0.0000',
  'eligibleQuantity': '2.0000',
  'itemCondition': 'good',
  'restock': false,
  'returnReason': 'Price corrected',
  'returnAmount': amount,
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
  'adjustmentDocumentId': document,
  'adjustmentDocumentNo': document == null ? null : 'CM-000$id',
  'originalNetAmount': '1000.00',
  'returnableAmount': '1120.00',
  'notes': null,
  'createdAt': '2026-12-02T01:00:00.000Z',
  'returnedAt': posting == 'posted'
      ? '2026-12-03T01:00:00.000Z'
      : '1970-01-01T00:00:00.000Z',
};

Map<String, Object?> _refund(int id) => {
  'id': id,
  'refundNo': 'RF-00000$id',
  'salesInvoiceId': 7,
  'originalReceiptNo': '0000770007',
  'originalInvoiceDate': '2026-12-01T00:00:00.000Z',
  'originalSaleReference': 'T-7',
  'customerName': 'ACME Trading',
  'terminalId': null,
  'branchId': 1,
  'refundReason': 'Cash back',
  'refundMethod': 'cash',
  'refundAmount': '112.00',
  'outputVatAmount': '0.00',
  'tenderReversalAmount': '112.00',
  'linkedReturnRef': 'SR-000001',
  'requestedById': 'u1',
  'approvedById': null,
  'approvalStatus': 'pending',
  'postingStatus': 'unposted',
  'reversalJournalEntryId': null,
  'reversalJournalRef': null,
  'adjustmentDocumentId': null,
  'adjustmentDocumentNo': null,
  'originalNetAmount': '1000.00',
  'refundableBalance': '112.00',
  'notes': null,
  'createdAt': '2026-12-04T01:00:00.000Z',
  'refundedAt': '1970-01-01T00:00:00.000Z',
};

Map<String, Object?> _invoice(int id, {String status = 'posted'}) => {
  'id': id,
  'invoiceNo': '000077000$id',
  'transactionDate': '2026-12-01',
  'buyerName': 'ACME Trading',
  'branchId': 1,
  'status': status,
  'source': 'electronic',
  'totalAmountDue': '1120.00',
  'balanceDue': '0.00',
};

Workspace _workspace() => const Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access(Set<String> routes, {bool readOnly = false}) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', ...routes},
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

/// Branch staff with the invoice grant, and write on Credit Memo.
final _staff = _access({
  '/accounting/sales-invoice',
  '/accounting/credit-memo',
});

void main() {
  group('access (AC4)', () {
    test('credit.memo.view follows the server: either invoice grant opens it; '
        'the credit-memo grant alone does not', () {
      expect(
        _access({'/accounting/sales-invoice'}).can(Capability.creditMemoView),
        isTrue,
      );
      expect(
        _access({
          '/accounting/sales-invoice-official-receipt',
        }).can(Capability.creditMemoView),
        isTrue,
      );
      expect(
        _access({'/accounting/credit-memo'}).can(Capability.creditMemoView),
        isFalse,
      );
      final tab = shellDestinations.firstWhere((d) => d.id == 'credit-memos');
      expect(tab.visible(_access({'/accounting/sales-invoice'})), isTrue);
      expect(tab.visible(_access({'/accounting/credit-memo'})), isFalse);
    });
  });

  group('history readiness (AC2)', () {
    test('a credit write waits while either history loads or failed', () {
      for (final key in creditWriteCapabilities) {
        expect(
          actionAvailability(_staff, key, history: HistoryReadiness.loading),
          ActionAvailability.historyLoading,
          reason: key,
        );
        expect(
          actionAvailability(_staff, key, history: HistoryReadiness.failed),
          ActionAvailability.historyFailed,
          reason: key,
        );
        expect(
          actionAvailability(_staff, key, history: HistoryReadiness.ready),
          ActionAvailability.enabled,
          reason: key,
        );
      }
      // Other actions never wait for credit histories.
      expect(
        actionAvailability(
          _staff,
          Capability.invoiceDraftWrite,
          history: HistoryReadiness.loading,
        ),
        ActionAvailability.enabled,
      );
      // A missing grant still hides, and read-only still says read-only.
      // CRD-2 (approved by the user, Dec 11): credit.memo.request follows
      // the invoice grant, so a missing invoice grant is what hides it.
      expect(
        actionAvailability(
          _access({'/accounting/credit-memo'}),
          Capability.creditMemoRequest,
          history: HistoryReadiness.loading,
        ),
        ActionAvailability.hidden,
      );
      expect(
        actionAvailability(
          _access({
            '/accounting/sales-invoice',
            '/accounting/credit-memo',
          }, readOnly: true),
          Capability.creditMemoRequest,
          history: HistoryReadiness.failed,
        ),
        ActionAvailability.readOnly,
      );
      expect(disabledReason(ActionAvailability.historyLoading), isNotEmpty);
      expect(disabledReason(ActionAvailability.historyFailed), isNotEmpty);
    });

    test('readiness is ready only when both histories are settled', () {
      const loading = AsyncLoading<List<int>>();
      const done = AsyncData<List<int>>([]);
      final failed = AsyncError<List<int>>(Exception('x'), StackTrace.empty);
      expect(creditHistoryReadiness(loading, done), HistoryReadiness.loading);
      expect(creditHistoryReadiness(done, loading), HistoryReadiness.loading);
      expect(creditHistoryReadiness(failed, done), HistoryReadiness.failed);
      expect(creditHistoryReadiness(done, failed), HistoryReadiness.failed);
      expect(creditHistoryReadiness(done, done), HistoryReadiness.ready);
    });
  });

  group('parsing (AC1, P05)', () {
    test('status and source invoice number come as sent; money stays a '
        'decimal string, and a number for money is refused', () {
      final memo = parseCreditMemo(_memo(1));
      expect(memo.status, CreditStatus.posted);
      expect(memo.sourceInvoiceNo, '0000770007');
      expect(memo.amount, '112.00');
      expect(memo.hasPdf, isTrue);
      final pending = parseCreditMemo(
        _memo(2, approval: 'pending', posting: 'unposted', document: null),
      );
      expect(pending.hasPdf, isFalse);
      expect(pending.postedAt, isNull);
      expect(
        () => parseCreditMemo(_memo(3, amount: 112.0)),
        throwsA(isA<MalformedCreditHistory>()),
      );
      expect(
        () => parseCreditMemo({..._memo(4), 'approvalStatus': 'unknown'}),
        throwsA(isA<MalformedCreditHistory>()),
      );
      final refund = parseCreditRefund(_refund(1));
      expect(refund.status, CreditStatus.pending);
      expect(refund.sourceInvoiceNo, '0000770007');
      expect(refund.linkedReturnRef, 'SR-000001');
      expect(
        () => parseCreditRefund({..._refund(2), 'refundAmount': 112}),
        throwsA(isA<MalformedCreditHistory>()),
      );
    });

    test('the memo PDF must be a PDF', () {
      final pdf = parseCreditMemoPdf({
        'fileName': 'credit-memo-CM-0001.pdf',
        'mimeType': 'application/pdf',
        'base64': base64Encode(_pdfBytes),
      });
      expect(pdf.bytes, _pdfBytes);
      expect(
        () => parseCreditMemoPdf({
          'fileName': 'x.pdf',
          'mimeType': 'application/pdf',
          'base64': base64Encode(utf8.encode('<html>')),
        }),
        throwsA(isA<MalformedCreditHistory>()),
      );
      // A name for share and print only: anything odd is replaced.
      expect(
        parseCreditMemoPdf({
          'fileName': '../../etc/passwd',
          'mimeType': 'application/pdf',
          'base64': base64Encode(_pdfBytes),
        }).fileName,
        'credit-memo.pdf',
      );
    });
  });

  group('requests', () {
    late _Server server;
    setUp(() => server = _Server());

    ProviderContainer container(Access access) {
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith((ref) async => access),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
        ],
      );
      addTearDown(c.dispose);
      return c;
    }

    test('AC1: memos from listCreditMemos, refunds from listRefunds, for the '
        'invoice, never stored by HTTP caches', () async {
      final c = container(_staff);
      c
        ..listen(invoiceCreditMemosProvider(7), (_, _) {})
        ..listen(invoiceRefundsProvider(7), (_, _) {});
      final memos = await c.read(invoiceCreditMemosProvider(7).future);
      final refunds = await c.read(invoiceRefundsProvider(7).future);
      expect(server.requests.map((r) => r.uri.path), [
        '/api/v1/invoice-credits',
        '/api/v1/invoice-credits/refunds',
      ]);
      for (final r in server.requests) {
        expect(r.uri.queryParameters, {'salesInvoiceId': '7'});
        expect(r.headers['Cache-Control'], 'no-store');
      }
      expect(memos.map((m) => m.status), [
        CreditStatus.posted,
        CreditStatus.pending,
      ]);
      expect(refunds.single.refundNo, 'RF-000001');
    });

    test('the tab lists only issued electronic invoices, filtered by the '
        'server', () async {
      final c = container(_staff);
      c.listen(creditSourceInvoicesProvider, (_, _) {});
      final sources = await c.read(creditSourceInvoicesProvider.future);
      final request = server.requests.single;
      expect(
        request.uri.path,
        '/api/v1/sales-invoice-official-receipt/invoices',
      );
      expect(request.uri.queryParameters['source'], 'electronic');
      expect(request.uri.queryParameters['limit'], '$creditSourcePageSize');
      // The draft and the cancelled invoice cannot carry credits.
      expect(sources.rows.map((r) => r.id), [7]);
    });

    test('AC4: without credit.memo.view nothing is asked', () async {
      final c = container(_access({'/accounting/credit-memo'}));
      c.listen(invoiceCreditMemosProvider(7), (_, _) {});
      await expectLater(
        c.read(invoiceCreditMemosProvider(7).future),
        throwsA(isA<CreditsNotGranted>()),
      );
      expect(server.requests, isEmpty);
    });
  });

  group('screen', () {
    late _Server server;
    late _FakePlatform platform;

    setUp(() {
      server = _Server();
      platform = _FakePlatform();
    });

    Future<GoRouter> pump(
      WidgetTester tester, {
      String location = '/credit-memos/invoices/7',
      Access? access,
      Size size = const Size(800, 3000),
      double textScale = 1,
      bool settle = true,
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
          currentWorkspaceProvider.overrideWithValue(_workspace()),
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
          GoRoute(
            path: '/credit-memos/new', // RON-406
            builder: (context, state) =>
                const Scaffold(body: CreditRequestScreen()),
          ),
          GoRoute(
            path: '/credit-memos/invoices/:id',
            builder: (context, state) => Scaffold(
              body: InvoiceCreditsScreen(
                invoiceId: int.parse(state.pathParameters['id']!),
              ),
            ),
          ),
          GoRoute(
            path: '/credit-memos/invoices/:id/memos/:memo',
            builder: (context, state) => Scaffold(
              body: CreditMemoDetailScreen(
                invoiceId: int.parse(state.pathParameters['id']!),
                memoId: int.parse(state.pathParameters['memo']!),
              ),
            ),
          ),
          GoRoute(
            path: '/credit-memos/invoices/:id/request',
            builder: (context, state) => const Scaffold(body: Text('Form')),
          ),
          GoRoute(
            path: '/credit-memos/memos/:memo/pdf',
            builder: (context, state) => CreditMemoPdfScreen(
              memoId: int.parse(state.pathParameters['memo']!),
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
      if (settle) await tester.pumpAndSettle();
      return router;
    }

    FilledButton button(WidgetTester tester, String label) =>
        tester.widget<FilledButton>(
          find.ancestor(
            of: find.text(label),
            matching: find.byType(FilledButton),
          ),
        );

    testWidgets('AC1: both histories, each row with status and source '
        'invoice number', (tester) async {
      await pump(tester);
      expect(find.text('Credit memos'), findsOneWidget);
      expect(find.text('Refunds'), findsOneWidget);
      expect(find.text('CM-0001 · Posted'), findsOneWidget);
      expect(find.text('SR-000002 · Not posted'), findsOneWidget); // RON-406
      expect(find.text('RF-000001 · Pending'), findsOneWidget);
      expect(
        find.textContaining('Source invoice 0000770007'),
        findsNWidgets(3),
      );
      expect(find.textContaining('₱112.00'), findsWidgets);
    });

    Future<void> openPicker(WidgetTester tester) async {
      await tester.tap(find.widgetWithText(FilledButton, 'New credit memo'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Find an invoice')); // RON-406: on the form
      await tester.pumpAndSettle();
    }

    // RON-415: the source invoices moved from the tab to the picker, which
    // RON-406 puts on the form.
    testWidgets('the form\'s picker lists issued invoices and fills in the '
        'chosen one', (tester) async {
      await pump(tester, location: '/credit-memos');
      await openPicker(tester);
      expect(find.text('Invoice 0000770007'), findsOneWidget);
      expect(find.text('Invoice 0000770008'), findsNothing);
      await tester.tap(find.text('Invoice 0000770007'));
      await tester.pumpAndSettle();
      expect(
        find.bySemanticsLabel('Original invoice, 0000770007'), // RON-406
        findsOneWidget,
      );
    });

    testWidgets('a search in the picker is sent to the server', (tester) async {
      await pump(tester, location: '/credit-memos');
      await openPicker(tester);
      await tester.enterText(
        find.widgetWithText(TextField, 'Find an invoice'),
        ' 0000770007 ',
      );
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      final listed = server.requests.where(
        (r) => r.uri.path.endsWith('/sales-invoice-official-receipt/invoices'),
      );
      expect(listed.length, 2);
      expect(listed.last.uri.queryParameters['search'], '0000770007');
      expect(find.text('Invoice 0000770007'), findsOneWidget);
    });

    testWidgets('AC2: while a history loads, every write is disabled with '
        'the reason; once both load they are enabled', (tester) async {
      server.hold = Completer<void>();
      await pump(tester, settle: false);
      await tester.pump();
      await tester.pump();
      for (final label in ['New credit memo', 'Record refund']) {
        // RON-415
        expect(button(tester, label).onPressed, isNull, reason: label);
      }
      expect(find.text(historyLoadingReason), findsNWidgets(2));
      server.hold!.complete();
      await tester.pumpAndSettle();
      for (final label in ['New credit memo', 'Record refund']) {
        // RON-415
        expect(button(tester, label).onPressed, isNotNull, reason: label);
      }
      expect(find.text(historyLoadingReason), findsNothing);
    });

    testWidgets('AC2: a failed history disables every write with the reason, '
        'and the failure is shown with Retry', (tester) async {
      server.refundStatus = 500;
      await pump(tester);
      for (final label in ['New credit memo', 'Record refund']) {
        // RON-415
        expect(button(tester, label).onPressed, isNull, reason: label);
      }
      expect(find.text(historyFailedReason), findsNWidgets(2));
      expect(find.text('Retry'), findsOneWidget);
      // The memo history that loaded is still listed.
      expect(find.text('CM-0001 · Posted'), findsOneWidget);
    });

    testWidgets('AC3: a posted memo opens its PDF from creditMemoPdf, exactly '
        'the server bytes, with share and print', (tester) async {
      await pump(tester);
      await tester.tap(find.text('CM-0001 · Posted'));
      await tester.pumpAndSettle();
      expect(find.text('Credit memo CM-0001'), findsOneWidget);
      await tester.tap(find.text('Open credit memo PDF'));
      await tester.pumpAndSettle();
      expect(server.requests.last.uri.path, '/api/v1/invoice-credits/1/pdf');
      expect(platform.rendered.single, _pdfBytes);
      expect(find.bySemanticsLabel('Page 1 of 2'), findsOneWidget);
      await tester.tap(find.byTooltip('Share or save'));
      await tester.tap(find.byTooltip('Print'));
      expect(platform.shared.single, _pdfBytes);
      expect(platform.printed.single, _pdfBytes);
    });

    testWidgets('AC3: an unposted memo has no PDF and asks for none', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(find.text('SR-000002 · Not posted')); // RON-406
      await tester.pumpAndSettle();
      expect(find.text('Open credit memo PDF'), findsNothing);
      expect(find.textContaining('has no PDF'), findsOneWidget);
      expect(
        server.requests.where((r) => r.uri.path.endsWith('/pdf')),
        isEmpty,
      );
    });

    testWidgets('AC4: a server refusal shows denied and nothing else', (
      tester,
    ) async {
      server.memoStatus = 403;
      await pump(tester);
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(find.text('RF-000001 · Pending'), findsNothing);
      expect(find.text('New credit memo'), findsNothing); // RON-415
    });

    testWidgets('AC4: without credit.memo.view the tab is denied and asks '
        'nothing', (tester) async {
      await pump(
        tester,
        location: '/credit-memos',
        access: _access({'/accounting/credit-memo'}),
      );
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(server.requests, isEmpty);
    });

    testWidgets('320 px wide at 200% text: list, history, detail and viewer '
        'do not overflow', (tester) async {
      await pump(
        tester,
        location: '/credit-memos',
        size: const Size(320, 6000),
        textScale: 2,
      );
      expect(tester.takeException(), isNull);
      // RON-415: from the memo's menu on the register.
      await tester.tap(find.byTooltip('Actions for credit memo CM-0001'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Credits and refunds'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('CM-0001 · Posted'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Open credit memo PDF'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.byTooltip('Print'), findsOneWidget);
    });

    Future<bool> tabReaches(WidgetTester tester, Finder target) async {
      for (var i = 0; i < 40; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        if (focused == null) continue;
        final node = find.byElementPredicate((e) => e == focused);
        if (find.descendant(of: node, matching: target).evaluate().isNotEmpty ||
            find.ancestor(of: node, matching: target).evaluate().isNotEmpty) {
          return true;
        }
      }
      return false;
    }

    testWidgets('Tab reaches the writes, a memo and the PDF button', (
      tester,
    ) async {
      await pump(tester);
      expect(
        await tabReaches(tester, find.text('New credit memo')), // RON-415
        isTrue,
      );
      expect(await tabReaches(tester, find.text('CM-0001 · Posted')), isTrue);
      await tester.tap(find.text('CM-0001 · Posted'));
      await tester.pumpAndSettle();
      expect(
        await tabReaches(tester, find.text('Open credit memo PDF')),
        isTrue,
      );
    });

    testWidgets('rows are labelled for screen readers; tap targets and '
        'contrast meet the guidelines', (tester) async {
      final handle = tester.ensureSemantics();
      await pump(tester);
      expect(
        find.bySemanticsLabel(
          RegExp(
            r'^Credit memo CM-0001, Posted, Price reduction, ₱112\.00, '
            r'source invoice 0000770007\. PDF available\.',
          ),
        ),
        findsOneWidget,
      );
      expect(
        find.bySemanticsLabel(RegExp(r'^Refund RF-000001, Pending, Cash')),
        findsOneWidget,
      );
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      handle.dispose();
    });
  });
}

class _FakePlatform implements PdfPlatform {
  final rendered = <Uint8List>[];
  final shared = <Uint8List>[];
  final printed = <Uint8List>[];

  @override
  Stream<PdfPageImage> pages(Uint8List bytes) async* {
    rendered.add(bytes);
    for (var i = 0; i < 2; i++) {
      final recorder = ui.PictureRecorder();
      Canvas(recorder).drawRect(
        const Rect.fromLTWH(0, 0, 60, 84),
        Paint()..color = const Color(0xFFFFFFFF),
      );
      final image = await recorder.endRecording().toImage(60, 84);
      yield PdfPageImage(image, width: 60, height: 84);
    }
  }

  @override
  Future<void> share(Uint8List bytes, String filename) async =>
      shared.add(bytes);

  @override
  Future<void> print(Uint8List bytes, String name) async => printed.add(bytes);
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  int memoStatus = 200;
  int refundStatus = 200;

  /// Holds the refund history's answer until completed.
  Completer<void>? hold;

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
    if (path.endsWith('/sales-invoice-official-receipt/invoices')) {
      return _json([
        _invoice(7),
        {..._invoice(8), 'source': 'electronic', 'status': 'draft'},
        _invoice(9, status: 'cancelled'),
      ]);
    }
    if (path.endsWith('/invoice-credits/refunds')) {
      await hold?.future;
      if (refundStatus != 200) return _json(refused, status: refundStatus);
      return _json([_refund(1)]);
    }
    if (path.endsWith('/invoice-credits')) {
      if (memoStatus != 200) return _json(refused, status: memoStatus);
      return _json([
        _memo(1),
        _memo(2, approval: 'pending', posting: 'unposted', document: null),
      ]);
    }
    if (RegExp(r'/invoice-credits/\d+/pdf$').hasMatch(path)) {
      return _json({
        'fileName': 'credit-memo-CM-0001.pdf',
        'mimeType': 'application/pdf',
        'base64': base64Encode(_pdfBytes),
      });
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}
