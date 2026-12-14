// COL-2: show payment history and receipts.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/collections/data/collection.dart';
import 'package:mobile/features/collections/presentation/screens/collection_history_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

Map<String, Object?> _payment(
  int id, {
  required String receivedAt,
  required String applied,
  required String after,
  String status = 'posted',
}) => {
  'id': id,
  'paymentCode': 'PAY-$id',
  'salesInvoiceId': 7,
  'receiptType': 'collection_receipt',
  'saleReference': 'T-7',
  'receiptNo': 'CR-00000$id',
  'invoiceNo': '0000770007',
  'primaryDocumentNo': 'CR-00000$id',
  'customerId': 1,
  'customerName': 'ACME Trading',
  'tenderType': 'cash',
  'amountTendered': applied,
  'amountApplied': applied,
  'withholdingApplied': '0.00',
  'changeAmount': '0.00',
  'balanceDueAfter': after,
  'referenceNo': null,
  'bankName': null,
  'terminalId': null,
  'branchId': 1,
  'reconciliationStatus': 'pending',
  'status': status,
  'canonicalJournalEntryId': 9,
  'batchNo': null,
  'bookRecordIds': <int>[],
  'notes': null,
  'createdAt': receivedAt,
  'receivedAt': receivedAt,
};

// The server answers newest first.
final _newestFirst = [
  _payment(
    42,
    receivedAt: '2026-12-05T02:00:00.000Z',
    applied: '300.00',
    after: '554.40',
  ),
  _payment(
    41,
    receivedAt: '2026-12-03T02:00:00.000Z',
    applied: '400.00',
    after: '854.40',
  ),
];

Map<String, Object?> _document(String id, String status, {String? error}) => {
  'id': id,
  'kind': 'payment-receipt',
  'event': 'payment_recorded',
  'status': status,
  'documentNumber': 'CR-000041',
  'createdAt': '2026-12-03T02:00:01.000Z',
  'lastErrorCode': error,
};

const _ready = '11111111-1111-4111-8111-111111111111';
const _pending = '22222222-2222-4222-8222-222222222222';

Workspace _workspace() => const Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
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

final _staff = _access({'/accounting/sales-invoice'});

void main() {
  test('AC2: the history reads in the order received, each with its own '
      'amount and balance after, whatever order the server sends', () {
    final history = parseCollectionHistory(_newestFirst);
    expect(history.map((e) => e.id), [41, 42]);
    expect(history.map((e) => e.balanceDueAfter), ['854.40', '554.40']);
    expect(history.first.amountApplied, '400.00');
    expect(history.first.receiptLabel, 'Collection receipt');
    // Money stays a decimal string; a number is refused (P05).
    expect(
      () => parseCollectionHistory([
        {..._newestFirst.first, 'balanceDueAfter': 554.4},
      ]),
      throwsA(isA<MalformedCollection>()),
    );
  });

  group('screens', () {
    late _Server server;

    setUp(() => server = _Server());

    Future<void> pump(
      WidgetTester tester, {
      required String location,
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
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith((ref) async => access ?? _staff),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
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
            path: '/invoices/:id/receipts',
            builder: (context, state) =>
                const Scaffold(body: CollectionHistoryScreen(invoiceId: 7)),
          ),
          GoRoute(
            path: '/invoices/:id/receipts/:receipt',
            builder: (context, state) => Scaffold(
              body: CollectionReceiptScreen(
                invoiceId: 7,
                paymentId: int.parse(state.pathParameters['receipt']!),
              ),
            ),
          ),
          GoRoute(
            path: '/invoices/:id/documents/:documentId',
            builder: (context, state) => Scaffold(
              body: Text('PDF ${state.pathParameters['documentId']}'),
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

    testWidgets('AC1, AC2: payments.list is asked fresh for this invoice; '
        'rows list oldest first with the balance after each; a row opens '
        'its receipt', (tester) async {
      await pump(tester, location: '/invoices/7/receipts');
      final list = server.requests.single;
      expect(list.uri.path, '/api/v1/payments');
      expect(list.uri.queryParameters, {'salesInvoiceId': '7'});
      expect(list.headers['Cache-Control'], 'no-store');
      final first = find.bySemanticsLabel(
        'Payment 1, Dec 3, 2026, Cash, applied ₱400.00, balance after '
        '₱854.40',
      );
      final second = find.bySemanticsLabel(
        'Payment 2, Dec 5, 2026, Cash, applied ₱300.00, balance after '
        '₱554.40',
      );
      expect(first, findsOneWidget);
      expect(second, findsOneWidget);
      expect(
        tester.getTopLeft(first).dy,
        lessThan(tester.getTopLeft(second).dy),
      );
      await tester.tap(first);
      await tester.pumpAndSettle();
      expect(
        server.requests.map((r) => r.uri.path),
        contains('/api/v1/payments/41'),
      );
      expect(find.text('Collection receipt CR-0000041'), findsOneWidget);
    });

    testWidgets('AC3: a ready receipt PDF opens from the archive; a pending '
        'one reads as a document status, with no way to pay again', (
      tester,
    ) async {
      await pump(tester, location: '/invoices/7/receipts/41');
      final documents = server.requests.firstWhere(
        (r) => r.uri.path.endsWith('/accounting/documents'),
      );
      expect(documents.uri.queryParameters, {'paymentId': '41'});
      expect(find.bySemanticsLabel('Balance after ₱854.40'), findsOneWidget);
      expect(find.textContaining('PDF being prepared'), findsOneWidget);
      expect(
        find.textContaining('nothing needs to be paid again'),
        findsOneWidget,
      );
      // One Open, for the ready PDF only; no payment action anywhere.
      expect(find.widgetWithText(TextButton, 'Open'), findsOneWidget);
      expect(find.textContaining('Collect payment'), findsNothing);
      await tester.tap(find.widgetWithText(TextButton, 'Open'));
      await tester.pumpAndSettle();
      expect(find.text('PDF $_ready'), findsOneWidget);
    });

    testWidgets('AC4: without the key nothing is asked; a server 403 shows '
        'denied', (tester) async {
      await pump(
        tester,
        location: '/invoices/7/receipts',
        access: _access({'/accounting/credit-memo'}),
      );
      expect(
        find.textContaining('can’t see this invoice’s payments'),
        findsOneWidget,
      );
      expect(server.requests, isEmpty);

      await tester.pumpWidget(const SizedBox());
      server.status = 403;
      await pump(tester, location: '/invoices/7/receipts/41');
      expect(
        find.textContaining('can’t see this invoice’s payments'),
        findsOneWidget,
      );
      expect(find.textContaining('CR-0000041'), findsNothing);
    });

    testWidgets('a11y: 320 px at 200 % text has no overflow; rows and Open '
        'are labelled tap targets; Tab reaches Open', (tester) async {
      await pump(
        tester,
        location: '/invoices/7/receipts',
        size: const Size(320, 4000),
        textScale: 2,
      );
      expect(tester.takeException(), isNull);
      final handle = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();

      await tester.pumpWidget(const SizedBox());
      await pump(
        tester,
        location: '/invoices/7/receipts/41',
        size: const Size(320, 4000),
        textScale: 2,
      );
      expect(tester.takeException(), isNull);
      final open = find.widgetWithText(TextButton, 'Open');
      var reached = false;
      for (var i = 0; i < 30 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        if (focused == null) continue;
        reached = find
            .ancestor(
              of: find.byElementPredicate((e) => e == focused),
              matching: open,
            )
            .evaluate()
            .isNotEmpty;
      }
      expect(reached, isTrue);
      final h2 = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      h2.dispose();
    });
  });
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  int status = 200;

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
    if (status != 200) {
      return _json({
        'success': false,
        'error': {'code': 'FORBIDDEN', 'message': 'anything'},
      }, status: status);
    }
    final path = options.uri.path;
    if (path == '/api/v1/payments') return _json(_newestFirst);
    if (path == '/api/v1/payments/41') return _json(_newestFirst.last);
    if (path.endsWith('/accounting/documents')) {
      return _json({
        'documents': [
          _document(_ready, 'ready'),
          {
            ..._document(_pending, 'pending'),
            'createdAt': '2026-12-03T02:05:00.000Z',
          },
          {..._document(_ready, 'ready'), 'kind': 'invoice'},
        ],
      });
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}
