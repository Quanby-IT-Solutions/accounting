// CRD-6: approve, reject and post a linked refund.
import 'dart:async';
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
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/presentation/providers/refund_decision_provider.dart';
import 'package:mobile/features/credits/presentation/screens/refund_detail_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

Map<String, Object?> _refund(String status) => {
  'id': 5,
  'refundNo': 'RF-000005',
  'salesInvoiceId': 7,
  'originalReceiptNo': '0000770007',
  'originalInvoiceDate': '2026-12-01T00:00:00.000Z',
  'originalSaleReference': 'T-7',
  'customerName': 'ACME Trading',
  'terminalId': null,
  'branchId': 1,
  'refundReason': status == 'rejected' ? 'Wrong tender' : 'Cash back',
  'refundMethod': 'cash',
  'refundAmount': '6000.00',
  'outputVatAmount': '0.00',
  'tenderReversalAmount': '6000.00',
  'linkedReturnRef': 'SR-000003',
  'requestedById': 'u1',
  'approvedById': status == 'approved' || status == 'posted' ? 'u2' : null,
  'approvalStatus': status,
  'postingStatus': status == 'posted' ? 'posted' : 'unposted',
  'reversalJournalEntryId': status == 'posted' ? 601 : null,
  'reversalJournalRef': null,
  'adjustmentDocumentId': null,
  'adjustmentDocumentNo': null,
  'originalNetAmount': '11200.00',
  'refundableBalance': '0.00',
  'notes': null,
  'createdAt': '2026-12-04T01:00:00.000Z',
  'refundedAt': status == 'posted'
      ? '2026-12-05T01:00:00.000Z'
      : '1970-01-01T00:00:00.000Z',
};

CreditRefund _parsed(String status) => parseCreditRefund(_refund(status));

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
  test('which actions a refund offers follows the server: pending → approve '
      'or reject; approved → post or reject; rejected or posted → none', () {
    expect(canApproveRefund(_parsed('pending')), isTrue);
    expect(canRejectRefund(_parsed('pending')), isTrue);
    expect(canPostRefund(_parsed('pending')), isFalse);
    expect(canApproveRefund(_parsed('approved')), isFalse);
    expect(canRejectRefund(_parsed('approved')), isTrue);
    expect(canPostRefund(_parsed('approved')), isTrue);
    for (final status in ['rejected', 'posted']) {
      expect(canApproveRefund(_parsed(status)), isFalse);
      expect(canRejectRefund(_parsed(status)), isFalse);
      expect(canPostRefund(_parsed(status)), isFalse);
    }
  });

  test('AC4: credit.refund.manage is write on either invoice grant; the '
      'credit-memo grant alone or a read-only workspace has none', () {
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

  group('refund detail', () {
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
        initialLocation: '/credit-memos/invoices/7/refunds/5',
        routes: [
          GoRoute(
            path: '/credit-memos/invoices/:id/refunds/:refund',
            builder: (context, state) => Scaffold(
              body: ColoredBox(
                color: Colors.white,
                child: RefundDetailScreen(
                  invoiceId: int.parse(state.pathParameters['id']!),
                  refundId: int.parse(state.pathParameters['refund']!),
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
    }

    Finder approveButton() => find.widgetWithText(FilledButton, 'Approve');
    Finder rejectButton() => find.widgetWithText(OutlinedButton, 'Reject');
    Finder postButton() => find.widgetWithText(FilledButton, 'Post refund');
    List<RequestOptions> posts() =>
        server.requests.where((r) => r.method == 'POST').toList();

    Future<void> decide(
      WidgetTester tester,
      Finder button,
      String confirm,
      String reason,
    ) async {
      await tester.tap(button);
      await tester.pumpAndSettle();
      await tester.enterText(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.byType(TextField),
        ),
        reason,
      );
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.widgetWithText(FilledButton, confirm),
        ),
      );
      await tester.pumpAndSettle();
    }

    Future<void> confirmPost(WidgetTester tester) async {
      await tester.tap(postButton());
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.widgetWithText(FilledButton, 'Post'),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('AC1: approve with a reason, then post: the post is confirmed, '
        'saved first with its UUID as key, and the refund shows posted; '
        'only the two writes are sent, with no VAT', (tester) async {
      await pump(tester);
      expect(postButton(), findsNothing);
      await decide(tester, approveButton(), 'Approve', 'Checked the tender');
      final approve = posts().single;
      expect(approve.uri.path, '/api/v1/invoice-credits/refunds/5/approve');
      expect(approve.data, {'id': 5, 'notes': 'Checked the tender'});
      expect(approve.headers['Idempotency-Key'], isA<String>());
      expect(find.text('Refund approved.'), findsOneWidget);
      expect(find.bySemanticsLabel('Status, Approved'), findsOneWidget);
      expect(approveButton(), findsNothing);

      await tester.tap(postButton());
      await tester.pumpAndSettle();
      expect(find.textContaining('not reduced again'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(posts(), hasLength(1));

      await confirmPost(tester);
      final post = posts().last;
      final key = post.headers['Idempotency-Key'] as String;
      expect(post.uri.path, '/api/v1/invoice-credits/refunds/5/post');
      expect(post.data, {'id': 5});
      final atDispatch = server.recordAtPost!;
      expect(atDispatch.operationUuid, key);
      expect(atDispatch.kind, 'credit.refundPost');
      expect(atDispatch.state, OperationState.pending.name);
      expect(jsonDecode(atDispatch.payloadJson), {'id': 5});
      final saved = (await records.find(CacheContext.of(_workspace()), key))!;
      expect(saved.state, OperationState.confirmed.name);
      expect(saved.serverRecordId, '5');
      expect(
        find.text('Refund posted. No money is moved by this app.'),
        findsOneWidget,
      );
      expect(find.bySemanticsLabel('Status, Posted'), findsOneWidget);
      expect(postButton(), findsNothing);
      expect(rejectButton(), findsNothing);
      expect(
        server.requests
            .where((r) => r.method != 'GET')
            .map((r) => '${r.method} ${r.uri.path}'),
        [
          'POST /api/v1/invoice-credits/refunds/5/approve',
          'POST /api/v1/invoice-credits/refunds/5/post',
        ],
      );
    });

    testWidgets('AC2: reject needs a reason; once confirmed it is sent as '
        '`reason` and the refund shows rejected with no actions', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(rejectButton());
      await tester.pumpAndSettle();
      expect(find.textContaining('can take a new refund'), findsOneWidget);
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.widgetWithText(FilledButton, 'Reject'),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Enter a reason.'), findsOneWidget);
      expect(posts(), isEmpty);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();

      await decide(tester, rejectButton(), 'Reject', 'Wrong tender');
      final reject = posts().single;
      expect(reject.uri.path, '/api/v1/invoice-credits/refunds/5/reject');
      expect(reject.data, {'id': 5, 'reason': 'Wrong tender'});
      expect(
        find.text('Refund rejected. Its credit memo can take a refund again.'),
        findsOneWidget,
      );
      expect(find.bySemanticsLabel('Status, Rejected'), findsOneWidget);
      expect(rejectButton(), findsNothing);
      expect(approveButton(), findsNothing);
      expect(postButton(), findsNothing);
    });

    testWidgets('an approved refund can still be rejected (the server '
        'allows it); a posted refund offers nothing', (tester) async {
      server.status = 'approved';
      await pump(tester);
      expect(postButton(), findsOneWidget);
      expect(rejectButton(), findsOneWidget);
      expect(approveButton(), findsNothing);

      await tester.pumpWidget(const SizedBox());
      server.status = 'posted';
      await pump(tester);
      expect(postButton(), findsNothing);
      expect(rejectButton(), findsNothing);
      expect(approveButton(), findsNothing);
    });

    testWidgets('a lost decision is resent once with the same key '
        '(replay-safe); a second loss locks it until Try again sends the same '
        'key and body', (tester) async {
      server.postAnswers = [null, null];
      await pump(tester);
      await decide(tester, approveButton(), 'Approve', 'Checked');
      expect(find.text(RefundDecisionFailure.unknown.message), findsOneWidget);
      await tester.tap(find.widgetWithText(FilledButton, 'Try again: Approve'));
      await tester.pumpAndSettle();
      expect(posts(), hasLength(3));
      expect(
        posts().map((p) => p.headers['Idempotency-Key']).toSet(),
        hasLength(1),
      );
      expect(posts().map((p) => jsonEncode(p.data)).toSet(), hasLength(1));
      expect(find.bySemanticsLabel('Status, Approved'), findsOneWidget);
    });

    testWidgets('AC3: a lost post is not resent; the history is read first '
        'and, showing it posted, settles it with no second post', (
      tester,
    ) async {
      server.status = 'approved';
      server.postAnswers = [null];
      server.postedAnyway = true;
      await pump(tester);
      final gets = server.requests.length;
      await confirmPost(tester);
      expect(posts(), hasLength(1));
      expect(
        server.requests
            .skip(gets)
            .where((r) => r.method == 'GET' && r.uri.path.endsWith('/refunds')),
        isNotEmpty,
      );
      final key = posts().single.headers['Idempotency-Key'] as String;
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.confirmed.name,
      );
      expect(find.bySemanticsLabel('Status, Posted'), findsOneWidget);
    });

    testWidgets('AC3: still not posted after the refresh: Try again reads the '
        'history first, then sends the same UUID and payload once', (
      tester,
    ) async {
      server.status = 'approved';
      server.postAnswers = [null];
      await pump(tester);
      await confirmPost(tester);
      expect(posts(), hasLength(1));
      expect(find.text(RefundPostFailure.unknown.message), findsOneWidget);

      final before = server.requests.length;
      await tester.tap(
        find.widgetWithText(FilledButton, 'Check and try again'),
      );
      await tester.pumpAndSettle();
      final after = server.requests.skip(before).toList();
      final firstGet = after.indexWhere(
        (r) => r.method == 'GET' && r.uri.path.endsWith('/refunds'),
      );
      final retryPost = after.indexWhere((r) => r.method == 'POST');
      expect(firstGet, isNonNegative);
      expect(retryPost, greaterThan(firstGet));
      expect(posts(), hasLength(2));
      expect(
        posts().map((p) => p.headers['Idempotency-Key']).toSet(),
        hasLength(1),
      );
      expect(posts().map((p) => jsonEncode(p.data)).toSet(), hasLength(1));
      expect(find.bySemanticsLabel('Status, Posted'), findsOneWidget);
    });

    testWidgets('while the histories refresh, every action is disabled with '
        'the reason', (tester) async {
      server.status = 'approved';
      server.hold = Completer<void>();
      await pump(tester);
      expect(tester.widget<FilledButton>(postButton()).onPressed, isNull);
      expect(tester.widget<OutlinedButton>(rejectButton()).onPressed, isNull);
      expect(
        find.text(disabledReason(ActionAvailability.historyLoading)!),
        findsWidgets,
      );
      server.hold!.complete();
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(postButton()).onPressed, isNotNull);
    });

    testWidgets('AC4: without the key the refund is denied; read-only is '
        'disabled with the reason; a server 403 shows denied', (tester) async {
      await pump(tester, access: _access({'/accounting/credit-memo'}));
      expect(find.text('Refund RF-000005'), findsNothing);
      expect(approveButton(), findsNothing);

      await tester.pumpWidget(const SizedBox());
      await pump(
        tester,
        access: _access({'/accounting/sales-invoice'}, readOnly: true),
      );
      expect(tester.widget<FilledButton>(approveButton()).onPressed, isNull);
      expect(
        find.text(disabledReason(ActionAvailability.readOnly)!),
        findsOneWidget,
      );

      await tester.pumpWidget(const SizedBox());
      server.status = 'approved';
      server.postAnswers = [403];
      await pump(tester);
      await confirmPost(tester);
      expect(posts(), hasLength(1));
      expect(find.text(RefundPostFailure.denied.message), findsOneWidget);
      final key = posts().single.headers['Idempotency-Key'] as String;
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.refused.name,
      );
      expect(find.bySemanticsLabel('Status, Approved'), findsOneWidget);
    });

    testWidgets('a2y: 320 px at 200 % text has no overflow, Tab reaches Post, '
        'tap targets pass, the dialogs fit', (tester) async {
      server.status = 'approved';
      await pump(tester, size: const Size(320, 4000), textScale: 2);
      expect(tester.takeException(), isNull);
      expect(find.bySemanticsLabel('Amount, ₱6,000.00'), findsOneWidget);
      var reached = false;
      for (var i = 0; i < 40 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        if (focused == null) continue;
        final node = find.byElementPredicate((e) => e == focused);
        reached =
            find
                .ancestor(of: node, matching: postButton())
                .evaluate()
                .isNotEmpty ||
            find
                .descendant(of: node, matching: postButton())
                .evaluate()
                .isNotEmpty;
      }
      expect(reached, isTrue);
      final handle = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
      await tester.tap(postButton());
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      await tester.tap(rejectButton());
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.bySemanticsLabel('Rejection reason'), findsWidgets);
    });
  });
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  String status = 'pending';

  /// The answer is lost, but the server did record it.
  bool postedAnyway = false;
  Completer<void>? hold;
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
    if (path.endsWith('/invoice-credits/refunds') && options.method == 'GET') {
      return _json([_refund(status)]);
    }
    if (path.endsWith('/invoice-credits') && options.method == 'GET') {
      await hold?.future;
      return _json(<Object>[]);
    }
    if (options.method == 'POST') {
      final action = path.split('/').last;
      final next = switch (action) {
        'approve' => 'approved',
        'reject' => 'rejected',
        _ => 'posted',
      };
      if (action == 'post') {
        final key = options.headers['Idempotency-Key'] as String;
        recordAtPost ??= await records.find(CacheContext.of(_workspace()), key);
      }
      final answer = postAnswers.isEmpty ? 200 : postAnswers.removeAt(0);
      if (answer == null) {
        if (postedAnyway) status = next;
        throw DioException(
          requestOptions: options,
          type: DioExceptionType.connectionError,
        );
      }
      if (answer != 200) {
        return _json({
          'success': false,
          'error': {'code': 'FORBIDDEN', 'message': 'anything'},
        }, status: answer);
      }
      status = next;
      return _json(_refund(status));
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}
