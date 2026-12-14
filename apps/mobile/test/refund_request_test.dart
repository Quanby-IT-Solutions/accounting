// CRD-5: request a linked refund.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/refund_request.dart';
import 'package:mobile/features/credits/presentation/providers/refund_request_provider.dart';
import 'package:mobile/features/credits/presentation/screens/invoice_credits_screen.dart';
import 'package:mobile/features/credits/presentation/screens/refund_request_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

Map<String, Object?> _memo(
  int id, {
  String approval = 'posted',
  String? refund,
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
  'returnAmount': '112.00',
  'outputVatAmount': '12.00',
  'linkedRefundId': refund == null ? null : 50,
  'linkedRefundRef': refund,
  'creditMemoRef': null,
  'requestedById': 'u1',
  'approvedById': 'u2',
  'approvalStatus': approval,
  'postingStatus': approval == 'posted' ? 'posted' : 'unposted',
  'reversalJournalEntryId': approval == 'posted' ? 501 : null,
  'reversalJournalRef': null,
  'adjustmentDocumentId': approval == 'posted' ? 90 + id : null,
  'adjustmentDocumentNo': approval == 'posted' ? 'CM-00000$id' : null,
  'originalNetAmount': '1120.00',
  'returnableAmount': '1120.00',
  'notes': null,
  'createdAt': '2026-12-02T01:00:00.000Z',
  'returnedAt': approval == 'posted'
      ? '2026-12-03T01:00:00.000Z'
      : '1970-01-01T00:00:00.000Z',
};

Map<String, Object?> _refund(int id, String linked) => {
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
  'refundAmount': '50.00',
  'outputVatAmount': '0.00',
  'tenderReversalAmount': '50.00',
  'linkedReturnRef': linked,
  'requestedById': 'u1',
  'approvedById': null,
  'approvalStatus': 'pending',
  'postingStatus': 'unposted',
  'reversalJournalEntryId': null,
  'reversalJournalRef': null,
  'adjustmentDocumentId': null,
  'adjustmentDocumentNo': null,
  'originalNetAmount': '1120.00',
  'refundableBalance': '0.00',
  'notes': null,
  'createdAt': '2026-12-04T01:00:00.000Z',
  'refundedAt': '1970-01-01T00:00:00.000Z',
};

Map<String, Object?> _invoice(String balance) => {
  'id': 7,
  'invoiceNo': '0000770007',
  'status': 'paid',
  'paymentStatus': 'paid',
  'transactionDate': '2026-12-01',
  'lineItems': <Object>[],
  'grossAmount': '1120.00',
  'discountAmount': '0.00',
  'outputVatAmount': '120.00',
  'netAmount': '1120.00',
  'withholdingTax': '0.00',
  'totalAmountDue': '1120.00',
  'amountPaid': balance == '0.00' ? '1120.00' : '0.00',
  'balanceDue': balance,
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

final _staff = _access({'/accounting/sales-invoice'});

void main() {
  test('AC5: credit.refund.manage follows the server: write with either '
      'invoice grant; the credit-memo grant alone or a read-only workspace '
      'has none', () {
    expect(_staff.can(Capability.creditRefundManage), isTrue);
    expect(
      _access({
        '/accounting/sales-invoice-official-receipt',
      }).can(Capability.creditRefundManage),
      isTrue,
    );
    expect(
      _access({'/accounting/credit-memo'}).can(Capability.creditRefundManage),
      isFalse,
    );
    expect(
      _access({
        '/accounting/sales-invoice',
      }, readOnly: true).can(Capability.creditRefundManage),
      isFalse,
    );
  });

  test('AC2: only a posted memo with no active refund can take one', () {
    final refunds = [parseCreditRefund(_refund(50, 'SR-000002'))];
    bool can(Map<String, Object?> memo) =>
        canRefund(parseCreditMemo(memo), refunds);
    expect(can(_memo(1)), isTrue);
    expect(can(_memo(3, approval: 'pending')), isFalse);
    expect(can(_memo(3, approval: 'approved')), isFalse);
    expect(can(_memo(3, approval: 'rejected')), isFalse);
    expect(can(_memo(2)), isFalse, reason: 'already has a refund');
    expect(can(_memo(4, refund: 'RF-000009')), isFalse);
    // A rejected refund frees the memo again.
    expect(
      canRefund(parseCreditMemo(_memo(2)), [
        parseCreditRefund({
          ..._refund(50, 'SR-000002'),
          'approvalStatus': 'rejected',
        }),
      ]),
      isTrue,
    );
  });

  group('screens', () {
    late _Server server;
    late LocalDatabase db;
    late OperationRecordStore records;

    setUp(() {
      server = _Server();
      db = LocalDatabase(NativeDatabase.memory());
      records = OperationRecordStore(database: (_) async => db);
      server.records = records;
    });
    tearDown(() => db.close());

    Future<void> pump(
      WidgetTester tester, {
      String location = '/credit-memos/invoices/7/refund?memo=1',
      Access? access,
      Size size = const Size(800, 2400),
      double textScale = 1,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server
              ..interceptors.add(IdempotencyInterceptor()),
          ),
          accessProvider.overrideWith((ref) async => access ?? _staff),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
          operationRecordStoreProvider.overrideWithValue(records),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: '/credit-memos/invoices/7',
        routes: [
          GoRoute(
            path: '/credit-memos/invoices/:id',
            builder: (context, state) =>
                const Scaffold(body: Center(child: Text('History'))),
          ),
          GoRoute(
            path: '/credit-memos/invoices/:id/refund',
            builder: (context, state) => Scaffold(
              body: ColoredBox(
                color: Colors.white,
                child: RefundRequestScreen(
                  invoiceId: 7,
                  memoId: int.tryParse(state.uri.queryParameters['memo'] ?? ''),
                ),
              ),
            ),
          ),
          GoRoute(
            path: '/credit-memos/invoices/:id/memos/:memo',
            builder: (context, state) => Scaffold(
              body: ColoredBox(
                color: Colors.white,
                child: CreditMemoDetailScreen(
                  invoiceId: 7,
                  memoId: int.parse(state.pathParameters['memo']!),
                ),
              ),
            ),
          ),
        ],
      );
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MediaQuery(
            data: MediaQueryData(textScaler: TextScaler.linear(textScale)),
            child: MaterialApp.router(routerConfig: router),
          ),
        ),
      );
      await tester.pumpAndSettle();
      router.push(location);
      await tester.pumpAndSettle();
    }

    Finder submit() => find.widgetWithText(FilledButton, 'Request refund');
    List<RequestOptions> posts() =>
        server.requests.where((r) => r.method == 'POST').toList();

    Future<void> fill(WidgetTester tester, String amount) async {
      await tester.enterText(
        find.widgetWithText(TextField, 'Refund amount'),
        amount,
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Reason'),
        'Tender returned',
      );
      await tester.pump();
    }

    testWidgets('AC1: the maximum, credit and tender come fresh from the '
        'server, with the invoice outstanding; over the maximum is caught', (
      tester,
    ) async {
      await pump(tester);
      final cap = server.requests.firstWhere(
        (r) => r.uri.path.endsWith('/invoice-credits/refunds/refundable'),
      );
      expect(cap.uri.queryParameters, {
        'salesInvoiceId': '7',
        'linkedReturnRef': 'SR-000001',
      });
      expect(cap.headers['Cache-Control'], 'no-store');
      expect(find.bySemanticsLabel('Maximum refund ₱112.00'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Credit remaining on the memo ₱112.00'),
        findsOneWidget,
      );
      expect(
        find.bySemanticsLabel(
          'Refundable tender (withholding excluded) ₱112.00',
        ),
        findsOneWidget,
      );
      expect(
        find.bySemanticsLabel('Invoice outstanding ₱0.00'),
        findsOneWidget,
      );
      expect(find.textContaining('never moves money'), findsOneWidget);
      await fill(tester, '112.01');
      await tester.tap(submit());
      await tester.pumpAndSettle();
      expect(find.text(RefundDraftProblem.amount.message), findsOneWidget);
      expect(posts(), isEmpty);
    });

    testWidgets('AC2: a pending, approved or rejected memo, or one with a '
        'refund, offers no refund; a posted one does', (tester) async {
      for (final (id, shown) in [
        (1, true),
        (2, false),
        (3, false),
        (5, false),
        (6, false),
      ]) {
        await tester.pumpWidget(const SizedBox());
        await pump(tester, location: '/credit-memos/invoices/7/memos/$id');
        expect(
          find.widgetWithText(OutlinedButton, 'Request refund'),
          shown ? findsOneWidget : findsNothing,
          reason: 'memo $id',
        );
      }
      // The form lists only the memo that can take one.
      await tester.pumpWidget(const SizedBox());
      await pump(tester, location: '/credit-memos/invoices/7/refund');
      await tester.tap(find.byType(DropdownButtonFormField<int>));
      await tester.pumpAndSettle();
      expect(find.textContaining('CM-000001'), findsWidgets);
      expect(find.textContaining('CM-000002'), findsNothing);
    });

    testWidgets('AC3: the operation_record (UUID and exact payload) is saved '
        'first; requestRefund uses that UUID as requestId and key', (
      tester,
    ) async {
      await pump(tester);
      await fill(tester, '100.50');
      await tester.tap(submit());
      await tester.pumpAndSettle();
      final post = posts().single;
      final key = post.headers['Idempotency-Key'] as String;
      expect(post.uri.path, '/api/v1/invoice-credits/refunds');
      expect(post.data, {
        'requestId': key,
        'salesInvoiceId': 7,
        'linkedReturnRef': 'SR-000001',
        'refundMethod': 'cash',
        'refundAmount': 100.5,
        'refundReason': 'Tender returned',
      });
      final atDispatch = server.recordAtPost!;
      expect(atDispatch.operationUuid, key);
      expect(atDispatch.kind, 'credit.refundRequest');
      expect(atDispatch.state, OperationState.pending.name);
      expect(jsonDecode(atDispatch.payloadJson), post.data);
      final saved = (await records.find(CacheContext.of(_workspace()), key))!;
      expect(saved.state, OperationState.confirmed.name);
      expect(saved.serverRecordId, '60');
      expect(find.text(refundRequestedMessage), findsOneWidget);
      expect(find.text('History'), findsOneWidget);
      // The refunded memo's cap is not read again (the server would refuse
      // it: one refund per memo).
      final postAt = server.requests.indexOf(post);
      expect(
        server.requests
            .skip(postAt + 1)
            .where((r) => r.uri.path.endsWith('/refunds/refundable')),
        isEmpty,
      );
    });

    testWidgets('AC4: paid and unpaid fixtures show the server\'s values; '
        'the unpaid one has nothing to refund and sends nothing', (
      tester,
    ) async {
      await pump(tester);
      expect(find.bySemanticsLabel('Maximum refund ₱112.00'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Invoice outstanding ₱0.00'),
        findsOneWidget,
      );

      await tester.pumpWidget(const SizedBox());
      server.unpaid = true;
      await pump(tester);
      expect(find.bySemanticsLabel('Maximum refund ₱0.00'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Refundable tender (withholding excluded) ₱0.00'),
        findsOneWidget,
      );
      expect(
        find.bySemanticsLabel('Invoice outstanding ₱1,008.00'),
        findsOneWidget,
      );
      await fill(tester, '1');
      await tester.tap(submit());
      await tester.pumpAndSettle();
      expect(find.text(RefundDraftProblem.nothing.message), findsOneWidget);
      expect(posts(), isEmpty);
    });

    testWidgets('AC5: without credit.refund.manage nothing is asked; a server '
        '403 shows denied and the record is refused', (tester) async {
      await pump(tester, access: _access({'/accounting/credit-memo'}));
      expect(find.textContaining('can’t request refunds'), findsOneWidget);
      expect(server.requests, isEmpty);

      await tester.pumpWidget(const SizedBox());
      server.postAnswers = [403];
      await pump(tester);
      await fill(tester, '10');
      await tester.tap(submit());
      await tester.pumpAndSettle();
      expect(posts(), hasLength(1));
      expect(find.text(RefundRequestFailure.denied.message), findsOneWidget);
      final key = posts().single.headers['Idempotency-Key'] as String;
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.refused.name,
      );
    });

    testWidgets('a lost answer is resent once with the same key; if still '
        'lost, the form locks and Try again sends the same request', (
      tester,
    ) async {
      server.postAnswers = [null, null];
      await pump(tester);
      await fill(tester, '10');
      await tester.tap(submit());
      await tester.pumpAndSettle();
      expect(posts(), hasLength(2));
      expect(find.text(refundUnknownMessage), findsOneWidget);
      expect(
        tester
            .widget<TextField>(find.widgetWithText(TextField, 'Reason'))
            .enabled,
        isFalse,
      );
      // UIUX-P5: Try again is the bottom bar's filled primary action.
      await tester.tap(find.widgetWithText(FilledButton, 'Try again'));
      await tester.pumpAndSettle();
      expect(posts(), hasLength(3));
      expect(
        posts().map((p) => p.headers['Idempotency-Key']).toSet(),
        hasLength(1),
      );
      expect(posts().map((p) => jsonEncode(p.data)).toSet(), hasLength(1));
      expect(find.text(refundRequestedMessage), findsOneWidget);
    });

    testWidgets('a2y: errors visible, Tab reaches the controls, 320 px at '
        '200 % text has no overflow, tap targets pass', (tester) async {
      await pump(tester, size: const Size(320, 4000), textScale: 2);
      expect(tester.takeException(), isNull);
      await tester.tap(submit());
      await tester.pumpAndSettle();
      expect(find.text(RefundDraftProblem.amount.message), findsOneWidget);
      expect(find.text(RefundDraftProblem.reason.message), findsOneWidget);
      expect(tester.takeException(), isNull);
      var reached = false;
      for (var i = 0; i < 40 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        if (focused == null) continue;
        final node = find.byElementPredicate((e) => e == focused);
        reached =
            find.ancestor(of: node, matching: submit()).evaluate().isNotEmpty ||
            find.descendant(of: node, matching: submit()).evaluate().isNotEmpty;
      }
      expect(reached, isTrue);
      final handle = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
    });
  });
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  bool unpaid = false;
  List<int?> postAnswers = [];
  late OperationRecordStore records;
  OperationRecord? recordAtPost;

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
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/sales-invoice-official-receipt/invoices/7')) {
      return _json(_invoice(unpaid ? '1008.00' : '0.00'));
    }
    if (path.endsWith('/invoice-credits/refunds/refundable')) {
      return _json({
        'salesInvoiceId': 7,
        'linkedReturnRef': options.uri.queryParameters['linkedReturnRef'],
        'maximum': unpaid ? '0.00' : '112.00',
        'creditRemaining': '112.00',
        'refundableTender': unpaid ? '0.00' : '112.00',
      });
    }
    if (path.endsWith('/invoice-credits/refunds') && options.method == 'GET') {
      return _json([_refund(50, 'SR-000002')]);
    }
    if (path.endsWith('/invoice-credits') && options.method == 'GET') {
      return _json([
        _memo(1),
        _memo(2),
        _memo(3, approval: 'pending'),
        _memo(5, approval: 'approved'),
        _memo(6, approval: 'rejected'),
      ]);
    }
    if (options.method == 'POST') {
      final key = options.headers['Idempotency-Key'] as String;
      recordAtPost ??= await records.find(CacheContext.of(_workspace()), key);
      final status = postAnswers.isEmpty ? 200 : postAnswers.removeAt(0);
      if (status == null) {
        throw DioException(
          requestOptions: options,
          type: DioExceptionType.connectionError,
        );
      }
      if (status != 200) {
        return _json({
          'success': false,
          'error': {'code': 'FORBIDDEN', 'message': 'anything'},
        }, status: status);
      }
      return _json({..._refund(60, 'SR-000001'), 'refundAmount': '100.50'});
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}
