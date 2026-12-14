// COL-1: record a collection on a charge invoice.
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
import 'package:mobile/features/collections/data/collection.dart';
import 'package:mobile/features/collections/presentation/providers/collection_provider.dart';
import 'package:mobile/features/collections/presentation/screens/collection_screen.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

Map<String, Object?> _invoice({
  String balance = '1254.40',
  String salesType = 'credit',
  String status = 'posted',
  List<Map<String, Object?>> payments = const [],
}) => {
  'id': 7,
  'invoiceNo': '0000770007',
  'status': status,
  'paymentStatus': 'unpaid',
  'salesType': salesType,
  'transactionDate': '2026-12-01',
  'lineItems': <Object>[],
  'grossAmount': '1254.40',
  'discountAmount': '0.00',
  'outputVatAmount': '134.40',
  'netAmount': '1254.40',
  'withholdingTax': '20.00',
  'totalAmountDue': '1254.40',
  'amountPaid': '0.00',
  'balanceDue': balance,
  'payments': payments,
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

Access _access(
  Set<String> routes, {
  bool readOnly = false,
  bool concrete = true,
}) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', ...routes},
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: concrete,
  );
  return Access(facts, computeCapabilities(facts));
}

final _staff = _access({'/accounting/sales-invoice'});

CollectionSource _source([String balance = '1254.40']) =>
    parseCollectionSource(_invoice(balance: balance));

CollectionDraft _draft({
  CollectionTender tender = CollectionTender.cash,
  String received = '500.00',
  String applied = '400.00',
  String withholding = '',
  String reference = '',
  String balance = '1254.40',
}) => CollectionDraft(
  source: _source(balance),
  tender: tender,
  received: received,
  applied: applied,
  withholding: withholding,
  reference: reference,
);

void main() {
  test('AC1, AC5: collection.payment.record follows the server: write on '
      'either invoice grant in a concrete branch; a read-only or All '
      'branches workspace is disabled with its reason; no grant hides it', () {
    expect(_staff.can(Capability.collectionPaymentRecord), isTrue);
    expect(
      _access({
        '/accounting/sales-invoice-official-receipt',
      }).can(Capability.collectionPaymentRecord),
      isTrue,
    );
    expect(
      actionAvailability(
        _access({'/accounting/sales-invoice'}, readOnly: true),
        Capability.collectionPaymentRecord,
      ),
      ActionAvailability.readOnly,
    );
    expect(
      actionAvailability(
        _access({'/accounting/sales-invoice'}, concrete: false),
        Capability.collectionPaymentRecord,
      ),
      ActionAvailability.allBranches,
    );
    expect(
      actionAvailability(
        _access({'/accounting/credit-memo'}),
        Capability.collectionPaymentRecord,
      ),
      ActionAvailability.hidden,
    );
  });

  test('AC2: cash received, applied, change and withholding are separate, '
      'in exact cents; the payload carries no date, receiver or receipt', () {
    final draft = _draft(received: '500.10', applied: '400.05');
    expect(draft.problems, isEmpty);
    expect(draft.changeCents, BigInt.from(10005));
    expect(draft.balanceAfterCents, BigInt.from(85435));
    expect(draft.payload(), {
      'salesInvoiceId': 7,
      'tenderType': 'cash',
      'amountTendered': '500.10',
      'amountApplied': '400.05',
    });
    final withheld = _draft(received: '0', applied: '0', withholding: '20.00');
    expect(withheld.problems, isEmpty);
    expect(withheld.payload()['withholdingApplied'], '20.00');
    expect(withheld.balanceAfterCents, BigInt.from(123440));
    // Over the balance, applied above received, a non-cash tender over
    // or without its reference, and a settled invoice.
    expect(
      _draft(received: '2000', applied: '1254.41').problems,
      contains(CollectionProblem.applied),
    );
    expect(
      _draft(received: '100', applied: '100.01').problems,
      contains(CollectionProblem.applied),
    );
    expect(
      _draft(
        tender: CollectionTender.bankTransfer,
        received: '500',
        applied: '400',
      ).problems,
      containsAll([CollectionProblem.exact, CollectionProblem.reference]),
    );
    expect(_draft(balance: '0.00').problems, [CollectionProblem.settled]);
    // Only an issued charge invoice with a balance can take one.
    expect(canCollect(_source().invoice), isTrue);
    for (final json in [
      _invoice(salesType: 'cash'),
      _invoice(status: 'draft'),
      _invoice(status: 'voided'),
      _invoice(balance: '0.00'),
    ]) {
      expect(canCollect(parseInvoiceSource(json)), isFalse, reason: '$json');
    }
  });

  group('screen', () {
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
        initialLocation: '/invoices/7',
        routes: [
          GoRoute(
            path: '/invoices/:id',
            builder: (context, state) =>
                const Scaffold(body: Center(child: Text('Invoice'))),
          ),
          GoRoute(
            path: '/invoices/:id/collect',
            builder: (context, state) => const Scaffold(
              body: ColoredBox(
                color: Colors.white,
                child: CollectionScreen(invoiceId: 7),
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
      router.push('/invoices/7/collect');
      await tester.pumpAndSettle();
    }

    Finder collect() => find.widgetWithText(FilledButton, 'Collect payment');
    List<RequestOptions> posts() =>
        server.requests.where((r) => r.method == 'POST').toList();

    Future<void> fill(
      WidgetTester tester, {
      String received = '500.00',
      String? applied,
    }) async {
      await tester.enterText(
        find.widgetWithText(TextField, 'Cash received'),
        received,
      );
      if (applied != null) {
        await tester.enterText(
          find.widgetWithText(TextField, 'Amount applied to the invoice'),
          applied,
        );
      }
      await tester.pump();
    }

    Future<void> confirm(WidgetTester tester) async {
      await tester.tap(collect());
      await tester.pumpAndSettle();
      expect(find.text('Confirm this collection?'), findsOneWidget);
      await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
      await tester.pumpAndSettle();
    }

    testWidgets('AC2: the balance and history are read fresh (no-store); '
        'change and the balance after are shown apart from what is '
        'applied', (tester) async {
      server.history = [
        {
          'id': 3,
          'paymentMethod': 'cash',
          'amount': '100.00',
          'referenceNo': null,
          'receivedAt': '2026-12-02T03:00:00.000Z',
          'receivedById': 'u1',
        },
      ];
      await pump(tester);
      final read = server.requests.single;
      expect(
        read.uri.path,
        '/api/v1/sales-invoice-official-receipt/invoices/7',
      );
      expect(read.headers['Cache-Control'], 'no-store');
      expect(find.bySemanticsLabel('Balance due ₱1,254.40'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Withholding on the invoice ₱20.00'),
        findsOneWidget,
      );
      expect(
        find.bySemanticsLabel(RegExp(r'Dec 2, 2026 · cash ₱100\.00')),
        findsOneWidget,
      );
      // Applied follows what was received until it is typed.
      await fill(tester, received: '1500.00');
      expect(
        tester
            .widget<TextField>(
              find.widgetWithText(TextField, 'Amount applied to the invoice'),
            )
            .controller!
            .text,
        '1254.40',
      );
      expect(find.bySemanticsLabel('Change ₱245.60'), findsOneWidget);
      expect(find.bySemanticsLabel('Balance after ₱0.00'), findsOneWidget);
    });

    testWidgets('AC3 (RF-3): confirmed first; the operation_record is saved '
        'before dispatch and its UUID is the key; the server\'s figures are '
        'shown', (tester) async {
      await pump(tester);
      await fill(tester, applied: '400.00');
      await tester.tap(collect());
      await tester.pumpAndSettle();
      // Cancel sends nothing.
      await tester.tap(find.widgetWithText(TextButton, 'Cancel'));
      await tester.pumpAndSettle();
      expect(posts(), isEmpty);
      await confirm(tester);
      final post = posts().single;
      final key = post.headers['Idempotency-Key'] as String;
      expect(post.uri.path, '/api/v1/payments');
      expect(post.data, {
        'salesInvoiceId': 7,
        'tenderType': 'cash',
        'amountTendered': '500.00',
        'amountApplied': '400.00',
      });
      final atDispatch = server.recordAtPost!;
      expect(atDispatch.operationUuid, key);
      expect(atDispatch.kind, 'collection.record');
      expect(atDispatch.state, OperationState.pending.name);
      expect(jsonDecode(atDispatch.payloadJson), post.data);
      final saved = (await records.find(CacheContext.of(_workspace()), key))!;
      expect(saved.state, OperationState.confirmed.name);
      expect(saved.serverRecordId, '41');
      expect(find.text('Collection recorded'), findsOneWidget);
      expect(find.bySemanticsLabel('Receipt CR-000041'), findsOneWidget);
      expect(find.bySemanticsLabel('Change ₱100.00'), findsOneWidget);
      expect(find.bySemanticsLabel('Balance due now ₱854.40'), findsOneWidget);
    });

    testWidgets('AC3: a lost answer is resent once with the same key; still '
        'lost, the form locks, and reopening it keeps it locked until Try '
        'again sends the same collection', (tester) async {
      server.postAnswers = [null, null];
      await pump(tester);
      await fill(tester, applied: '400.00');
      await confirm(tester);
      expect(posts(), hasLength(2));
      expect(find.text(collectionUnknownMessage), findsOneWidget);
      expect(collect(), findsNothing);
      // Leaving and reopening: the unanswered collection is picked up
      // from the operation_record, so no other can be entered.
      await tester.pumpWidget(const SizedBox());
      await pump(tester);
      expect(find.text(collectionUnknownMessage), findsOneWidget);
      expect(find.widgetWithText(TextField, 'Cash received'), findsNothing);
      expect(collect(), findsNothing);
      // UIUX-P5: Try again is the bottom bar's filled primary action.
      await tester.tap(find.widgetWithText(FilledButton, 'Try again'));
      await tester.pumpAndSettle();
      expect(posts(), hasLength(3));
      expect(
        posts().map((p) => p.headers['Idempotency-Key']).toSet(),
        hasLength(1),
      );
      expect(posts().map((p) => jsonEncode(p.data)).toSet(), hasLength(1));
      expect(find.text('Collection recorded'), findsOneWidget);
    });

    testWidgets('AC4: offline, the balance cannot be read, so the form and '
        'its action never show and nothing is sent', (tester) async {
      server.offline = true;
      await pump(tester);
      expect(collect(), findsNothing);
      expect(find.widgetWithText(TextField, 'Cash received'), findsNothing);
      expect(posts(), isEmpty);
    });

    testWidgets('AC5: without the key nothing is asked; a server 403 shows '
        'denied and the record is refused', (tester) async {
      await pump(tester, access: _access({'/accounting/credit-memo'}));
      expect(find.textContaining('can’t take collections'), findsOneWidget);
      expect(server.requests, isEmpty);

      await tester.pumpWidget(const SizedBox());
      server.postAnswers = [403];
      await pump(tester);
      await fill(tester, applied: '10.00');
      await confirm(tester);
      expect(find.text(CollectionFailure.denied.message), findsOneWidget);
      final key = posts().single.headers['Idempotency-Key'] as String;
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.refused.name,
      );
    });

    testWidgets('a11y: errors visible, Tab reaches the action, 320 px at '
        '200 % text has no overflow, tap targets and labels pass', (
      tester,
    ) async {
      await pump(tester, size: const Size(320, 4000), textScale: 2);
      expect(tester.takeException(), isNull);
      await tester.tap(collect());
      await tester.pumpAndSettle();
      expect(find.text(CollectionProblem.received.message), findsOneWidget);
      expect(tester.takeException(), isNull);
      var reached = false;
      for (var i = 0; i < 40 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        if (focused == null) continue;
        final node = find.byElementPredicate((e) => e == focused);
        reached = find
            .ancestor(of: node, matching: collect())
            .evaluate()
            .isNotEmpty;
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
  List<int?> postAnswers = [];
  List<Map<String, Object?>> history = [];
  bool offline = false;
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
    if (offline) {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.connectionError,
      );
    }
    final path = options.uri.path;
    if (path.endsWith('/sales-invoice-official-receipt/invoices/7')) {
      return _json(_invoice(payments: history));
    }
    if (options.method == 'POST' && path.endsWith('/payments')) {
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
      return _json({
        'id': 41,
        'paymentCode': 'PAY-41',
        'receiptNo': 'CR-000041',
        'salesInvoiceId': 7,
        'tenderType': 'cash',
        'amountTendered': '500.00',
        'amountApplied': '400.00',
        'withholdingApplied': '0.00',
        'changeAmount': '100.00',
        'balanceDueAfter': '854.40',
        'status': 'posted',
      });
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}

/// The invoice facts of a fixture, as the detail screen parses them.
InvoiceDetail parseInvoiceSource(Map<String, Object?> json) =>
    parseCollectionSource(json).invoice;
