// DLV-2: email an invoice and show delivery history.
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
import 'package:mobile/features/delivery/data/buyer_delivery.dart';
import 'package:mobile/features/delivery/presentation/buyer_email_section.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

Map<String, Object?> _detail({String status = 'posted'}) => {
  'id': 1,
  'invoiceNo': '0000770001',
  'primaryDocumentNo': '0000770001',
  'receiptNo': 'R-1',
  'documentLabel': 'Sales Invoice',
  'transactionDate': '2026-12-11',
  'dueDate': null,
  'status': status,
  'paymentStatus': 'paid',
  'recordOrigin': 'system_issued',
  'manualSerial': null,
  'customerId': 3,
  'sourceCustomerName': null,
  'grossAmount': '560.00',
  'discountAmount': '0.00',
  'outputVatAmount': '60.00',
  'netAmount': '500.00',
  'withholdingTax': '0.00',
  'totalAmountDue': '560.00',
  'amountPaid': '560.00',
  'balanceDue': '0.00',
  'lineItems': [
    {
      'id': 1,
      'lineNo': 1,
      'description': 'Item',
      'quantity': '1.0000',
      'unitPrice': '500.00',
      'netAmount': '500.00',
      'discountAmount': '0.00',
      'grossAmount': '560.00',
      'vatAmount': '60.00',
    },
  ],
};

Map<String, Object?> _event(
  int id,
  String status,
  int attempt, {
  String? category,
}) => {
  'id': id,
  'status': status,
  'occurredAt': '2026-12-11T02:0$id:00.000Z',
  'attemptId': attempt,
  'channel': 'smtp',
  'recipient': 'buyer@example.test',
  'messageId': status == 'sent' ? '<m$id@example.test>' : null,
  'errorCategory': category,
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

Access _access({bool readOnly = false, bool invoices = true}) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', if (invoices) '/accounting/sales-invoice'},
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

void main() {
  group('delivery states (AC2)', () {
    test('each state has its own wording and none says "delivered"; SMTP '
        'accepted says it is not proof of inbox delivery', () {
      final labels = DeliveryStatus.values.map((s) => s.label).toSet();
      expect(labels, hasLength(DeliveryStatus.values.length));
      expect(labels, {'Pending', 'Email sent', 'Email failed', 'Unknown'});
      final meanings = DeliveryStatus.values.map((s) => s.meaning).toSet();
      expect(meanings, hasLength(DeliveryStatus.values.length));
      for (final status in DeliveryStatus.values) {
        expect(
          '${status.label} ${status.meaning}',
          isNot(contains('elivered')),
        );
      }
      expect(DeliveryStatus.smtpAccepted.meaning, contains('not proof'));
      for (final failure in BuyerEmailFailure.values) {
        expect(failure.message, isNot(contains('elivered')));
      }
    });

    test('the server values map one to one; anything else is refused', () {
      expect(DeliveryStatus.fromWire('sent'), DeliveryStatus.smtpAccepted);
      expect(DeliveryStatus.fromWire('pending'), DeliveryStatus.pending);
      expect(DeliveryStatus.fromWire('failed'), DeliveryStatus.failed);
      expect(DeliveryStatus.fromWire('unknown'), DeliveryStatus.unknown);
      expect(
        () => parseDeliveryEvent(_event(1, 'delivered', 1)),
        throwsA(isA<MalformedDelivery>()),
      );
    });

    test('events group by attempt: newest first, each with its latest '
        'status', () {
      final attempts = attemptsOf([
        parseDeliveryEvent(_event(4, 'failed', 3, category: 'transport')),
        parseDeliveryEvent(_event(3, 'pending', 3)),
        parseDeliveryEvent(_event(2, 'sent', 1)),
        parseDeliveryEvent(_event(1, 'pending', 1)),
      ]);
      expect(attempts.map((a) => a.id), [3, 1]);
      expect(attempts.map((a) => a.status), [
        DeliveryStatus.failed,
        DeliveryStatus.smtpAccepted,
      ]);
    });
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
              ..httpClientAdapter = server
              ..interceptors.add(IdempotencyInterceptor()),
          ),
          accessProvider.overrideWith((ref) async => access ?? _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
          operationRecordStoreProvider.overrideWithValue(records),
          workspaceCacheStoreProvider.overrideWith(
            (ref) => throw UnsupportedError('no cache'),
          ),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: '/invoices/1',
        routes: [
          GoRoute(
            path: '/invoices/:id',
            builder: (context, state) => Scaffold(
              body: InvoiceDetailScreen(
                id: int.parse(state.pathParameters['id']!),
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
    }

    Finder sendButton() => find.widgetWithText(FilledButton, 'Email to buyer');
    List<RequestOptions> sends() => server.requests
        .where((r) => r.uri.path.endsWith('/einvoice/send'))
        .toList();
    List<RequestOptions> historyReads() => server.requests
        .where((r) => r.uri.path.contains('/buyer-delivery-history/'))
        .toList();

    Future<void> confirmSend(WidgetTester tester) async {
      await tester.ensureVisible(sendButton());
      await tester.tap(sendButton());
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.widgetWithText(FilledButton, 'Send'),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('AC1: sending is confirmed, saved first, sent once with its '
        'UUID as key, and the history shows the new attempt', (tester) async {
      await pump(tester);
      expect(find.text('This invoice has not been emailed yet.'), findsOne);
      await tester.ensureVisible(sendButton());
      await tester.tap(sendButton());
      await tester.pumpAndSettle();
      expect(find.textContaining('once'), findsWidgets);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(sends(), isEmpty);

      final readsBefore = historyReads().length;
      await confirmSend(tester);
      final send = sends().single;
      final key = send.headers['Idempotency-Key'] as String;
      expect(send.method, 'POST');
      expect(send.data, {'id': 1});
      final atDispatch = server.recordAtSend!;
      expect(atDispatch.operationUuid, key);
      expect(atDispatch.kind, 'invoice.email');
      expect(atDispatch.state, OperationState.pending.name);
      expect(jsonDecode(atDispatch.payloadJson), {'id': 1});
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.confirmed.name,
      );
      expect(historyReads().length, greaterThan(readsBefore));
      expect(
        find.bySemanticsLabel(RegExp(r'^Email attempt, Email sent\.')),
        findsOneWidget,
      );
      expect(find.textContaining('Email sent: The mail server'), findsOne);
      expect(find.textContaining('not proof'), findsWidgets);
    });

    testWidgets('AC2: each state shows its own words in the history, and '
        'nothing reads "delivered"', (tester) async {
      server.events = [
        _event(7, 'unknown', 7),
        _event(6, 'failed', 5, category: 'validation'),
        _event(5, 'pending', 5),
        _event(4, 'pending', 4),
        _event(3, 'sent', 2),
        _event(2, 'pending', 2),
      ];
      await pump(tester);
      for (final label in [
        'Unknown',
        'Email failed',
        'Pending',
        'Email sent',
      ]) {
        expect(
          find.bySemanticsLabel(RegExp('^Email attempt, $label\\.')),
          findsOneWidget,
          reason: label,
        );
      }
      expect(find.textContaining('missing or not valid'), findsOneWidget);
      expect(find.textContaining('elivered'), findsNothing);
    });

    testWidgets('a failed attempt (4xx) shows failed, refreshes the history, '
        'and is not resent', (tester) async {
      server.sendAnswer = 'failed';
      await pump(tester);
      await confirmSend(tester);
      expect(sends(), hasLength(1));
      expect(find.text(BuyerEmailFailure.failed.message), findsOneWidget);
      expect(
        find.bySemanticsLabel(RegExp(r'^Email attempt, Email failed\.')),
        findsOneWidget,
      );
      final key = sends().single.headers['Idempotency-Key'] as String;
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.refused.name,
      );
    });

    testWidgets('AC3: a timeout shows unknown and offers Check again, not a '
        'resend; Check again finds the attempt and settles it', (tester) async {
      server.sendAnswer = 'lost';
      server.recordedAnyway = true;
      await pump(tester);
      await confirmSend(tester);
      expect(sends(), hasLength(1));
      expect(find.text(BuyerEmailFailure.unknown.message), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'Check again'), findsOneWidget);
      expect(sendButton(), findsNothing);
      expect(find.text('Send again'), findsNothing);
      final key = sends().single.headers['Idempotency-Key'] as String;
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.unknown.name,
      );

      final reads = historyReads().length;
      await tester.tap(find.widgetWithText(FilledButton, 'Check again'));
      await tester.pumpAndSettle();
      expect(historyReads().length, greaterThan(reads));
      expect(sends(), hasLength(1));
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.confirmed.name,
      );
      expect(find.textContaining('Email sent: The mail server'), findsOne);
      expect(sendButton(), findsOneWidget);
    });

    testWidgets('AC3: Check again finding nothing keeps it unknown; only then '
        'is Send again offered, and it sends the same UUID and payload once', (
      tester,
    ) async {
      server.sendAnswer = 'lost';
      await pump(tester);
      await confirmSend(tester);
      await tester.tap(find.widgetWithText(FilledButton, 'Check again'));
      await tester.pumpAndSettle();
      expect(sends(), hasLength(1));
      expect(find.text(BuyerEmailFailure.nothingYet.message), findsOneWidget);

      server.sendAnswer = 'sent';
      await tester.tap(find.widgetWithText(OutlinedButton, 'Send again'));
      await tester.pumpAndSettle();
      expect(sends(), hasLength(2));
      expect(
        sends().map((s) => s.headers['Idempotency-Key']).toSet(),
        hasLength(1),
      );
      expect(sends().map((s) => jsonEncode(s.data)).toSet(), hasLength(1));
      expect(find.textContaining('Email sent: The mail server'), findsOne);
    });

    testWidgets('AC4: without invoice.delivery.send there is no send; '
        'read-only is disabled with the reason; a server 403 shows denied', (
      tester,
    ) async {
      await pump(tester, access: _access(invoices: false));
      expect(sendButton(), findsNothing);

      await tester.pumpWidget(const SizedBox());
      await pump(tester, access: _access(readOnly: true));
      expect(tester.widget<FilledButton>(sendButton()).onPressed, isNull);
      expect(
        find.text(disabledReason(ActionAvailability.readOnly)!),
        findsWidgets,
      );

      await tester.pumpWidget(const SizedBox());
      server.sendAnswer = 'denied';
      await pump(tester);
      await confirmSend(tester);
      expect(sends(), hasLength(1));
      expect(find.text(BuyerEmailFailure.denied.message), findsOneWidget);
      final key = sends().single.headers['Idempotency-Key'] as String;
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.refused.name,
      );
    });

    testWidgets('a draft has no email action or history', (tester) async {
      server.detail = _detail(status: 'draft');
      await pump(tester);
      expect(sendButton(), findsNothing);
      expect(find.text('Email history'), findsNothing);
    });

    testWidgets('a2y: 320 px at 200 % text has no overflow, Tab reaches '
        'Email to buyer, tap targets pass, the confirmation fits', (
      tester,
    ) async {
      server.events = [_event(2, 'sent', 1), _event(1, 'pending', 1)];
      await pump(tester, size: const Size(320, 6000), textScale: 2);
      expect(tester.takeException(), isNull);
      var reached = false;
      for (var i = 0; i < 60 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        if (focused == null) continue;
        final node = find.byElementPredicate((e) => e == focused);
        reached =
            find
                .ancestor(of: node, matching: sendButton())
                .evaluate()
                .isNotEmpty ||
            find
                .descendant(of: node, matching: sendButton())
                .evaluate()
                .isNotEmpty;
      }
      expect(reached, isTrue);
      final handle = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
      await tester.ensureVisible(sendButton());
      await tester.tap(sendButton());
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  });
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  Map<String, Object?> detail = _detail();
  List<Map<String, Object?>> events = [];

  /// sent | pending | failed | denied | lost
  String sendAnswer = 'sent';

  /// The answer is lost, but the server did send it.
  bool recordedAnyway = false;
  late OperationRecordStore records;
  OperationRecord? recordAtSend;

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  void _record(String outcome, {String? category}) {
    final next = events.isEmpty ? 1 : (events.first['id']! as int) + 1;
    events = [
      _event(next + 1, outcome, next, category: category),
      _event(next, 'pending', next),
      ...events,
    ];
  }

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/einvoice/send')) {
      final key = options.headers['Idempotency-Key'] as String;
      recordAtSend ??= await records.find(CacheContext.of(_workspace()), key);
      switch (sendAnswer) {
        case 'lost':
          if (recordedAnyway) _record('sent');
          throw DioException(
            requestOptions: options,
            type: DioExceptionType.connectionError,
          );
        case 'denied':
          return _json({
            'success': false,
            'error': {'code': 'FORBIDDEN', 'message': 'anything'},
          }, status: 403);
        case 'failed':
          _record('failed', category: 'transport');
          return _json({
            'success': false,
            'error': {'code': 'BAD_REQUEST', 'message': 'anything'},
          }, status: 400);
        default:
          _record(sendAnswer);
          return _json({'status': sendAnswer, 'expiresAt': null});
      }
    }
    if (path.contains('/einvoice/buyer-delivery-history/')) {
      return _json(events);
    }
    if (RegExp(r'/invoices/\d+$').hasMatch(path)) return _json(detail);
    if (path.endsWith('/accounting/documents')) return _json({'documents': []});
    return _json([]);
  }

  @override
  void close({bool force = false}) {}
}
