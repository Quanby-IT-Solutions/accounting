// INV-3: retry of a failed saved PDF (invoice.document.retry).
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/presentation/providers/document_retry_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

const _ready = '6f1b6a8e-1d2c-4a5b-9c3d-000000000001';
const _failed = '6f1b6a8e-1d2c-4a5b-9c3d-000000000004';

Map<String, Object?> _doc(String id, String status, {String? error}) => {
  'id': id,
  'kind': 'invoice',
  'event': 'invoice_posted',
  'status': status,
  'documentNumber': '0000770001',
  'invoiceId': 1,
  'paymentId': null,
  'createdAt': id == _ready
      ? '2026-11-15T02:05:00.000Z'
      : '2026-11-18T00:00:00.000Z',
  'readyAt': status == 'ready' ? '2026-11-18T00:00:00.000Z' : null,
  'attempts': error == null ? 0 : 3,
  'lastErrorCode': error,
  'retention': null,
};

Map<String, Object?> _invoice() => {
  'id': 1,
  'invoiceNo': '0000770001',
  'primaryDocumentNo': '0000770001',
  'receiptNo': 'R-1',
  'documentLabel': 'Sales Invoice',
  'transactionDate': '2026-11-15',
  'dueDate': null,
  'status': 'posted',
  'paymentStatus': 'unpaid',
  'recordOrigin': 'system_issued',
  'manualSerial': null,
  'customerId': 3,
  'sourceCustomerName': null,
  'grossAmount': '1000.00',
  'discountAmount': '0.00',
  'outputVatAmount': '120.00',
  'netAmount': '1000.00',
  'withholdingTax': '0.00',
  'totalAmountDue': '1120.00',
  'amountPaid': '0.00',
  'balanceDue': '1120.00',
  'lineItems': [
    {
      'id': 1,
      'lineNo': 1,
      'description': 'Item 1',
      'quantity': '1.0000',
      'unitPrice': '500.00',
      'netAmount': '500.00',
      'discountAmount': '0.00',
      'grossAmount': '560.00',
      'vatAmount': '60.00',
    },
  ],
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

Access _access({
  bool register = true,
  bool readOnly = false,
  bool concrete = true,
}) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', if (register) '/accounting/sales-invoice'},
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

/// The archive and the retry endpoint, as far as this feature sees them.
class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];

  /// Status of the failed version as the list endpoint reports it.
  String failedStatus = 'pending';
  String? failedError = 'RENDER_FAILED';
  int retryStatus = 200;
  Object? retryBody = {'status': 'pending'};

  /// Throws before answering the next [lose] retry requests.
  int lose = 0;

  /// Runs when a retry is received, before it is answered.
  void Function()? onRetry;

  Iterable<RequestOptions> get retries =>
      requests.where((r) => r.method == 'POST');
  int get listReads => requests
      .where((r) => r.method == 'GET' && r.uri.path.endsWith('/documents'))
      .length;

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
    if (options.method == 'POST' && path.endsWith('/retry')) {
      onRetry?.call();
      if (lose > 0) {
        lose--;
        throw DioException.connectionError(
          requestOptions: options,
          reason: 'lost',
        );
      }
      return _json(retryBody, status: retryStatus);
    }
    if (path.endsWith('/accounting/documents')) {
      return _json({
        'documents': [
          // RON-420: newest first, as the server sends them.
          _doc(_failed, failedStatus, error: failedError),
          _doc(_ready, 'ready'),
        ],
      });
    }
    if (RegExp(r'/invoices/\d+$').hasMatch(path)) return _json(_invoice());
    return _json({'message': 'unexpected'}, status: 500);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  group('repository', () {
    test('parses only ready or pending', () {
      expect(parseRetryResult({'status': 'ready'}), DocumentRetryResult.ready);
      expect(
        parseRetryResult({'status': 'pending'}),
        DocumentRetryResult.pending,
      );
      for (final bad in [
        {'status': 'failed'},
        {'status': 1},
        {'ok': true},
        'pending',
        null,
      ]) {
        expect(() => parseRetryResult(bad), throwsA(isA<MalformedDocument>()));
      }
    });

    test('is a registered, replay-safe write', () {
      expect(WriteOperation.documentRetry.id, 'document.retry');
      expect(WriteOperation.documentRetry.replaySafe, isTrue);
    });

    test('sends one POST with a key; a lost answer is resent with the SAME '
        'key (RF-4 replay)', () async {
      final server = _Server()..lose = 1;
      final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
        ..httpClientAdapter = server
        ..interceptors.add(IdempotencyInterceptor());
      final repo = InvoiceDocumentsRepository(dio);
      final result = await repo.retry(_failed);
      expect(result, DocumentRetryResult.pending);
      expect(server.retries, hasLength(2));
      final keys = server.retries
          .map((r) => r.headers['Idempotency-Key'])
          .toSet();
      expect(keys, hasLength(1));
      expect(keys.single, isA<String>());
      expect(
        server.retries.first.uri.path,
        '/api/v1/accounting/documents/$_failed/retry',
      );
    });

    test('a refusal is not resent, and a bad id sends nothing', () async {
      final server = _Server()..retryStatus = 403;
      final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
        ..httpClientAdapter = server
        ..interceptors.add(IdempotencyInterceptor());
      final repo = InvoiceDocumentsRepository(dio);
      await expectLater(repo.retry(_failed), throwsA(isA<DioException>()));
      expect(server.retries, hasLength(1));
      await expectLater(
        repo.retry('../../x'),
        throwsA(isA<MalformedDocument>()),
      );
      expect(server.retries, hasLength(1));
    });
  });

  group('provider', () {
    late _Server server;
    setUp(() => server = _Server());

    ProviderContainer container() {
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server
              ..interceptors.add(IdempotencyInterceptor()),
          ),
          accessProvider.overrideWith((ref) async => _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
          documentRetryFollowUpsProvider.overrideWithValue(const [
            Duration(milliseconds: 1),
            Duration(milliseconds: 1),
          ]),
          workspaceCacheStoreProvider.overrideWith(
            (ref) => throw UnsupportedError('no cache'),
          ),
        ],
      );
      addTearDown(c.dispose);
      c.listen(invoiceDocumentsProvider(1), (_, _) {});
      c.listen(documentRetryProvider(1), (_, _) {});
      return c;
    }

    Future<void> settle() =>
        Future<void>.delayed(const Duration(milliseconds: 600));

    test('one tap sends one retry; the version shows as requested, then '
        'follow-up reads only read', () async {
      final c = container();
      await c.read(invoiceDocumentsProvider(1).future);
      await c.read(documentRetryProvider(1).notifier).retry(_failed);
      final state = c.read(documentRetryProvider(1));
      expect(server.retries, hasLength(1));
      expect(state.busy, isEmpty);
      expect(state.requested, contains(_failed));
      expect(state.notices[_failed], RetryNotice.requested);
      await settle();
      // The worker never finished: the follow-ups gave up and said so.
      expect(server.retries, hasLength(1));
      expect(
        c.read(documentRetryProvider(1)).notices[_failed],
        RetryNotice.stillPending,
      );
      expect(c.read(documentRetryProvider(1)).requested, isEmpty);
    });

    test('a double tap while busy sends nothing more', () async {
      final c = container();
      await c.read(invoiceDocumentsProvider(1).future);
      final notifier = c.read(documentRetryProvider(1).notifier);
      final first = notifier.retry(_failed);
      final second = notifier.retry(_failed);
      await Future.wait([first, second]);
      expect(server.retries, hasLength(1));
    });

    test('the follow-up that sees the PDF ready clears the notice', () async {
      final c = container();
      await c.read(invoiceDocumentsProvider(1).future);
      server.onRetry = () {
        server
          ..failedStatus = 'ready'
          ..failedError = null;
      };
      await c.read(documentRetryProvider(1).notifier).retry(_failed);
      await settle();
      final state = c.read(documentRetryProvider(1));
      expect(state.requested, isEmpty);
      expect(state.notices, isEmpty);
      final docs = c.read(invoiceDocumentsProvider(1)).requireValue;
      expect(
        docs.firstWhere((d) => d.id == _failed).status,
        DocumentStatus.ready,
      );
    });

    for (final (status, notice) in [
      (403, RetryNotice.denied),
      (404, RetryNotice.gone),
      (409, RetryNotice.inProgress),
      (400, RetryNotice.failed),
    ]) {
      test('a $status is explained in fixed words and not resent', () async {
        server.retryStatus = status;
        server.retryBody = {
          'success': false,
          'error': {'code': 'X', 'message': 'server words http://secret'},
        };
        final c = container();
        await c.read(invoiceDocumentsProvider(1).future);
        await c.read(documentRetryProvider(1).notifier).retry(_failed);
        final state = c.read(documentRetryProvider(1));
        expect(state.notices[_failed], notice);
        expect(state.requested, isEmpty);
        expect(server.retries, hasLength(1));
        expect(notice.message, isNot(contains('secret')));
      });
    }

    test('two lost answers leave it unconfirmed; the next tap reads the list '
        'first and sends again only if still failed (P08)', () async {
      server.lose = 2;
      final c = container();
      await c.read(invoiceDocumentsProvider(1).future);
      final notifier = c.read(documentRetryProvider(1).notifier);
      await notifier.retry(_failed);
      expect(
        c.read(documentRetryProvider(1)).notices[_failed],
        RetryNotice.unconfirmed,
      );
      expect(server.retries, hasLength(2));
      final readsBefore = server.listReads;
      await notifier.retry(_failed);
      expect(server.listReads, greaterThan(readsBefore));
      expect(server.retries, hasLength(3));
      expect(
        server.retries.map((r) => r.headers['Idempotency-Key']).toSet(),
        hasLength(2),
        reason: 'the second intent is a new key',
      );
    });

    test('after a lost answer, a version that is no longer failed is not '
        'retried again', () async {
      server.lose = 2;
      final c = container();
      await c.read(invoiceDocumentsProvider(1).future);
      final notifier = c.read(documentRetryProvider(1).notifier);
      await notifier.retry(_failed);
      server
        ..failedStatus = 'ready'
        ..failedError = null;
      await notifier.retry(_failed);
      expect(server.retries, hasLength(2));
      expect(
        c.read(documentRetryProvider(1)).notices[_failed],
        RetryNotice.alreadyChanged,
      );
    });

    test('a malformed answer is treated as unconfirmed', () async {
      server.retryBody = {'status': 'weird'};
      final c = container();
      await c.read(invoiceDocumentsProvider(1).future);
      await c.read(documentRetryProvider(1).notifier).retry(_failed);
      expect(
        c.read(documentRetryProvider(1)).notices[_failed],
        RetryNotice.unconfirmed,
      );
    });
  });

  group('screen', () {
    late _Server server;
    setUp(() => server = _Server());

    Future<void> pump(
      WidgetTester tester, {
      Access? access,
      double textScale = 1,
      Completer<void>? hold,
    }) async {
      tester.view.physicalSize = const Size(800, 3000);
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
          documentRetryFollowUpsProvider.overrideWithValue(const [
            Duration(seconds: 30),
          ]),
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
            builder: (context, state) => const Scaffold(
              body: InvoiceDetailScreen(id: 1, buyerHint: 'ACME Trading'),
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

    testWidgets('AC1: the failed PDF has Retry; a ready one shows no status', (
      tester,
    ) async {
      await pump(tester);
      expect(find.text('Retry PDF preparation'), findsOneWidget);
      expect(find.text('PDF preparation failed'), findsOneWidget); // RON-420
      expect(find.textContaining('PDF ready'), findsNothing); // RON-420
    });

    testWidgets('AC2: tap sends one retry, shows it as being prepared with '
        'the fixed notice, and the button goes away', (tester) async {
      await pump(tester);
      await tester.tap(find.text('Retry PDF preparation'));
      await tester.pumpAndSettle();
      expect(server.retries, hasLength(1));
      // RON-420
      expect(
        find.text('The saved invoice PDF is being prepared.'),
        findsOneWidget,
      );
      expect(find.text('PDF preparation failed'), findsNothing);
      expect(find.text('Retry PDF preparation'), findsNothing);
      expect(
        find.text(
          'Retry requested. The record is saved; its PDF is being prepared.',
        ),
        findsOneWidget,
      );
      // The worker never finished: after the follow-up read it says so and
      // Retry is offered again (one more tap is one more intent).
      await tester.pump(const Duration(seconds: 31));
      await tester.pumpAndSettle();
      expect(find.text('PDF preparation failed'), findsOneWidget); // RON-420
      expect(find.textContaining('has not finished yet'), findsOneWidget);
      expect(find.text('Retry PDF preparation'), findsOneWidget);
    });

    testWidgets('AC3: no register grant, or a read-only workspace, shows no '
        'Retry', (tester) async {
      await pump(tester, access: _access(register: false));
      expect(find.text('Retry PDF preparation'), findsNothing);
    });

    testWidgets('AC3: read-only workspace shows no Retry', (tester) async {
      await pump(tester, access: _access(readOnly: true));
      expect(find.text('Retry PDF preparation'), findsNothing);
    });

    testWidgets('a refusal is shown in fixed words and nothing else is '
        'sent', (tester) async {
      server
        ..retryStatus = 403
        ..retryBody = {
          'success': false,
          'error': {'code': 'FORBIDDEN', 'message': 'server words'},
        };
      await pump(tester);
      await tester.tap(find.text('Retry PDF preparation'));
      await tester.pumpAndSettle();
      expect(
        find.text('You do not have permission to retry this PDF.'),
        findsOneWidget,
      );
      expect(find.textContaining('server words'), findsNothing);
      expect(server.retries, hasLength(1));
    });

    testWidgets('large text and a 48dp target', (tester) async {
      final handle = tester.ensureSemantics();
      await pump(tester, textScale: 2);
      expect(tester.takeException(), isNull);
      final size = tester.getSize(
        find.widgetWithText(FilledButton, 'Retry PDF preparation'),
      );
      expect(size.height, greaterThanOrEqualTo(48));
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
    });
  });
}
