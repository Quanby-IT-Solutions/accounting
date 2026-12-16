// CRD-4: post a credit memo and open its PDF.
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
import 'package:mobile/features/credits/presentation/providers/credit_post_provider.dart';
import 'package:mobile/features/credits/presentation/screens/invoice_credits_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

Map<String, Object?> _memo(int id, {String approval = 'approved'}) => {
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
  'linkedRefundId': null,
  'linkedRefundRef': null,
  'creditMemoRef': null,
  'requestedById': 'u1',
  'approvedById': 'u2',
  'approvalStatus': approval,
  'postingStatus': approval == 'posted' ? 'posted' : 'unposted',
  'reversalJournalEntryId': approval == 'posted' ? 501 : null,
  'reversalJournalRef': null,
  'adjustmentDocumentId': approval == 'posted' ? 90 : null,
  'adjustmentDocumentNo': approval == 'posted' ? 'CM-000003' : null,
  'originalNetAmount': '1000.00',
  'returnableAmount': '1120.00',
  'notes': null,
  'createdAt': '2026-12-02T01:00:00.000Z',
  'returnedAt': approval == 'posted'
      ? '2026-12-03T01:00:00.000Z'
      : '1970-01-01T00:00:00.000Z',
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
  test('AC4: credit.memo.post follows the server: write with either invoice '
      'grant; the credit-memo grant alone or a read-only workspace has '
      'none', () {
    expect(_staff.can(Capability.creditMemoPost), isTrue);
    expect(
      _access({
        '/accounting/sales-invoice-official-receipt',
      }).can(Capability.creditMemoPost),
      isTrue,
    );
    expect(
      _access({'/accounting/credit-memo'}).can(Capability.creditMemoPost),
      isFalse,
    );
    expect(
      _access({
        '/accounting/sales-invoice',
      }, readOnly: true).can(Capability.creditMemoPost),
      isFalse,
    );
  });

  group('memo detail', () {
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
        initialLocation: '/credit-memos/invoices/7/memos/3',
        routes: [
          GoRoute(
            path: '/credit-memos/invoices/:id/memos/:memo',
            builder: (context, state) => Scaffold(
              body: ColoredBox(
                color: Colors.white,
                child: CreditMemoDetailScreen(
                  invoiceId: int.parse(state.pathParameters['id']!),
                  memoId: int.parse(state.pathParameters['memo']!),
                ),
              ),
            ),
          ),
          GoRoute(
            path: '/credit-memos/memos/:memo/pdf',
            builder: (context, state) =>
                Scaffold(body: Text('PDF ${state.pathParameters['memo']}')),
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

    Finder postButton() =>
        find.widgetWithText(FilledButton, 'Post credit memo');
    List<RequestOptions> posts() =>
        server.requests.where((r) => r.method == 'POST').toList();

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

    testWidgets('AC1: an approved memo is confirmed, saved first, posted with '
        'its UUID as key, shows posted with its number, and its PDF opens', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(postButton());
      await tester.pumpAndSettle();
      expect(find.textContaining('cannot be undone'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(posts(), isEmpty);

      await confirmPost(tester);
      final post = posts().single;
      final key = post.headers['Idempotency-Key'] as String;
      expect(post.uri.path, '/api/v1/invoice-credits/3/post');
      expect(post.data, {'id': 3});
      final atDispatch = server.recordAtPost!;
      expect(atDispatch.operationUuid, key);
      expect(atDispatch.kind, 'credit.post');
      expect(atDispatch.state, OperationState.pending.name);
      expect(jsonDecode(atDispatch.payloadJson), {'id': 3});
      final saved = (await records.find(CacheContext.of(_workspace()), key))!;
      expect(saved.state, OperationState.confirmed.name);
      expect(saved.serverRecordId, '3');
      expect(find.text('Credit memo posted as CM-000003.'), findsOneWidget);
      expect(find.text('PDF 3'), findsOneWidget);
    });

    testWidgets('AC1: back from the PDF, the detail shows posted with its '
        'document number and no post action', (tester) async {
      await pump(tester);
      await confirmPost(tester);
      GoRouter.of(tester.element(find.text('PDF 3'))).pop();
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel('Status, Posted'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Credit memo document, CM-000003'),
        findsOneWidget,
      );
      expect(postButton(), findsNothing);
      expect(find.text('Open credit memo PDF'), findsOneWidget);
    });

    testWidgets('RON-406: a pending memo is approved and then posted in one '
        'step, with no approval reason asked', (tester) async {
      server.unposted = 'pending';
      await pump(tester);
      expect(find.bySemanticsLabel('Status, Not posted'), findsOneWidget);
      await confirmPost(tester);
      expect(posts().map((r) => r.uri.path), [
        '/api/v1/invoice-credits/3/approve',
        '/api/v1/invoice-credits/3/post',
      ]);
      expect(posts().first.data, {'id': 3});
      expect(
        posts().map((p) => p.headers['Idempotency-Key']).toSet(),
        hasLength(2),
      );
      expect(find.text('PDF 3'), findsOneWidget);
    });

    testWidgets('RON-406: a refused approval posts nothing; a lost post is '
        'retried without approving again', (tester) async {
      server
        ..unposted = 'pending'
        ..postAnswers = [400];
      await pump(tester);
      await confirmPost(tester);
      expect(posts(), hasLength(1));
      expect(find.text(CreditPostFailure.refused.message), findsOneWidget);

      server.postAnswers = [200, null];
      await confirmPost(tester);
      expect(posts(), hasLength(3));
      await tester.tap(
        find.widgetWithText(FilledButton, 'Check and try again'),
      );
      await tester.pumpAndSettle();
      expect(posts().skip(1).map((r) => r.uri.path.split('/').last), [
        'approve',
        'post',
        'post',
      ]);
      expect(find.text('PDF 3'), findsOneWidget);
    });

    testWidgets('AC2: a lost answer is not resent; the history is read first '
        'and, showing it posted, settles it with no second post', (
      tester,
    ) async {
      server.postAnswers = [null];
      server.postedAnyway = true;
      await pump(tester);
      final gets = server.requests.length;
      await confirmPost(tester);
      expect(posts(), hasLength(1));
      expect(
        server.requests
            .skip(gets)
            .where(
              (r) =>
                  r.method == 'GET' && r.uri.path.endsWith('/invoice-credits'),
            ),
        isNotEmpty,
      );
      final key = posts().single.headers['Idempotency-Key'] as String;
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.confirmed.name,
      );
      expect(find.text('PDF 3'), findsOneWidget);
    });

    testWidgets('AC2: still not posted after the refresh: Try again reads the '
        'history first, then sends the same UUID and payload', (tester) async {
      server.postAnswers = [null];
      await pump(tester);
      await confirmPost(tester);
      expect(posts(), hasLength(1));
      expect(find.text(CreditPostFailure.unknown.message), findsOneWidget);

      final before = server.requests.length;
      await tester.tap(
        find.widgetWithText(FilledButton, 'Check and try again'),
      );
      await tester.pumpAndSettle();
      final after = server.requests.skip(before).toList();
      final firstGet = after.indexWhere(
        (r) => r.method == 'GET' && r.uri.path.endsWith('/invoice-credits'),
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
      expect(find.text('PDF 3'), findsOneWidget);
    });

    testWidgets('while the histories refresh, Post is disabled with the '
        'reason', (tester) async {
      server.hold = Completer<void>();
      await pump(tester);
      expect(tester.widget<FilledButton>(postButton()).onPressed, isNull);
      expect(
        find.text(disabledReason(ActionAvailability.historyLoading)!),
        findsOneWidget,
      );
      server.hold!.complete();
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(postButton()).onPressed, isNotNull);
    });

    testWidgets('AC3: posting sends only the post: nothing writes the '
        'original invoice', (tester) async {
      await pump(tester);
      await confirmPost(tester);
      expect(
        server.requests
            .where((r) => r.method != 'GET')
            .map((r) => '${r.method} ${r.uri.path}'),
        ['POST /api/v1/invoice-credits/3/post'],
      );
    });

    testWidgets('AC4: without credit.memo.post there is no post; read-only is '
        'disabled with the reason; a server 403 shows denied', (tester) async {
      await pump(tester, access: _access({'/accounting/credit-memo'}));
      expect(postButton(), findsNothing);

      await tester.pumpWidget(const SizedBox());
      await pump(
        tester,
        access: _access({'/accounting/sales-invoice'}, readOnly: true),
      );
      expect(tester.widget<FilledButton>(postButton()).onPressed, isNull);
      expect(
        find.text(disabledReason(ActionAvailability.readOnly)!),
        findsOneWidget,
      );

      await tester.pumpWidget(const SizedBox());
      server.postAnswers = [403];
      await pump(tester);
      await confirmPost(tester);
      expect(posts(), hasLength(1));
      expect(find.text(CreditPostFailure.denied.message), findsOneWidget);
      final key = posts().single.headers['Idempotency-Key'] as String;
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.refused.name,
      );
      expect(find.text('PDF 3'), findsNothing);
    });

    testWidgets('a2y: 320 px at 200 % text has no overflow, Tab reaches Post, '
        'tap targets pass, the confirmation fits', (tester) async {
      await pump(tester, size: const Size(320, 4000), textScale: 2);
      expect(tester.takeException(), isNull);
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
    });
  });
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  bool posted = false;

  /// RON-406: what the memo's approval record says before it is posted.
  String unposted = 'approved';

  /// The answer is lost, but the server did post it.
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
    if (path.endsWith('/invoice-credits/refunds')) {
      await hold?.future;
      return _json(<Object>[]);
    }
    if (path.endsWith('/invoice-credits') && options.method == 'GET') {
      return _json([_memo(3, approval: posted ? 'posted' : unposted)]);
    }
    if (options.method == 'POST') {
      final key = options.headers['Idempotency-Key'] as String;
      final approving = path.endsWith('/approve'); // RON-406
      if (!approving) {
        recordAtPost ??= await records.find(CacheContext.of(_workspace()), key);
      }
      final status = postAnswers.isEmpty ? 200 : postAnswers.removeAt(0);
      if (status == null) {
        if (postedAnyway) posted = true;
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
      if (approving) {
        unposted = 'approved';
        return _json(_memo(3));
      }
      posted = true;
      return _json(_memo(3, approval: 'posted'));
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}
