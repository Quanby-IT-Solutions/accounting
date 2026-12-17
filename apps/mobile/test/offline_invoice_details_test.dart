// Owner, 2026-12-17: an invoice's details open with no connection, from the
// phone's saved copy, and a draft captured offline shows everything entered.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_invoice_view.dart';
import 'package:mobile/features/offline/presentation/offline_post.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/services/api/connection_monitor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _auditGrant = '/accounting/audit-trail';

const _ownerRoutes = {
  '/dashboard',
  '/account',
  '/accounting/sales-invoice',
  '/accounting/credit-memo',
  _auditGrant,
  GrantRoutes.companyProfile,
  GrantRoutes.invoiceSetup,
  GrantRoutes.taxConfiguration,
  GrantRoutes.posTerminals,
  GrantRoutes.customers,
  GrantRoutes.productsServices,
  GrantRoutes.userManagement,
  '/accounting/offline-reconciliation',
  '/accounting/manual-invoices',
};

Access _access({Set<String> routes = _ownerRoutes, bool admin = true}) {
  final facts = AccessFacts(
    allowedRoutes: routes,
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: admin,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

class _Server implements HttpClientAdapter {
  /// No connection at all.
  bool offline = false;

  /// The register's rows, as the server holds them now.
  final invoices = <Map<String, Object?>>[];
  int registerReads = 0;

  /// Every request is answered with this status.
  int? refuse;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'no connection',
      );
    }
    if (refuse != null) {
      return ResponseBody.fromString(
        '{}',
        refuse!,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );
    }
    Object? body = const <Object?>[];
    final id = int.tryParse(path.split('/').last);
    if (path.contains('/sales-invoice-official-receipt/') && id != null) {
      body = invoices.firstWhere((i) => i['id'] == id);
    }
    if (path.endsWith('/sales-invoice-official-receipt/invoices')) {
      registerReads++;
      body = [...invoices];
    }
    if (path.endsWith('/accounting-audit-entries')) {
      body = {
        'rows': [
          {
            'id': 1,
            'userName': 'Ana Cruz',
            'action': 'post',
            'module': 'sales-invoice',
            'entityName': 'sales_invoice',
            'entityId': '41',
            'activity': 'Invoice posted',
            'reference': '0000041',
            'createdAt': '2026-12-10T17:30:00.000Z',
            'origin': 'audit_log',
            'sourceInvoiceId': 41,
          },
        ],
        'total': 1,
        'truncated': false,
      };
    } else if (path.endsWith('/support-tickets')) {
      body = {
        'tickets': <Object?>[],
        'nextCursor': null,
        'contacts': <String, Object?>{},
        'canSubmit': true,
        'canResolve': false,
        'canEditContacts': false,
      };
    } else if (path.endsWith('/service-notices')) {
      body = {'entries': <Object?>[], 'nextCursor': null, 'canPublish': false};
    } else if (path.endsWith('/setup/state')) {
      body = {
        'companyId': 'c1',
        'isComplete': true,
        'onboardingFinished': true,
        'requirements': const <String, Object?>{},
        'setupSteps': const {'company': true, 'tax': true, 'template': true},
        'skippedSteps': const <Object?>[],
      };
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// The phone's saved copies, in memory.
class _Cache implements WorkspaceCacheStore {
  final saved = <String, Object?>{};

  @override
  Future<Object?> read(CacheContext context, String resource) async =>
      saved[resource];

  @override
  Future<bool> write(
    CacheContext context,
    String resource,
    Object? payload, {
    DateTime? expiresAt,
  }) async {
    saved[resource] = jsonDecode(jsonEncode(payload));
    return true;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnimplementedError();
}

/// Sends nothing for real: [onRun] says what the run did.
class _Sync extends OfflineSync {
  static void Function()? onRun;

  @override
  Future<void> run() async {
    state = const OfflineSyncState(running: true);
    onRun?.call();
    state = const OfflineSyncState(
      lastRun: (sent: 1, synced: 1, failed: 0, unconfirmed: 0),
    );
  }
}

OfflineDraft _draft(
  int id,
  String status, {
  String? error,
  String branch = '1',
}) => OfflineDraft(
  id: id,
  env: 'test',
  userId: 'u1',
  companyId: 'c1',
  branchId: branch,
  offReference: 'OFF-20261211-0000000$id',
  operationUuid: 'uuid-$id',
  capturedAtDevice: DateTime.utc(2026, 12, 11, 2, id).millisecondsSinceEpoch,
  payloadJson: jsonEncode({
    'transactionDate': '2026-12-11',
    'documentType': 'service_invoice',
    'salesType': 'credit',
    'dueDate': '2026-12-31',
    'terms': 'Net 20',
    'notes': 'Deliver at gate 2',
    'offlineBuyer': {
      'name': 'Typed Buyer Co.',
      'tin': '123-456-789-00000',
      'address': '12 Rizal Street',
    },
    'lineItems': [
      {'description': 'Coffee', 'quantity': '2', 'unitPrice': '150.00'},
    ],
  }),
  payloadHash: 'hash-$id',
  status: status,
  serverRecordId: status == 'synced' ? '4$id' : null,
  serverSerial: status == 'synced' ? 'R-4$id' : null,
  lastError: error,
);

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

class _Auth extends AuthState {
  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {'id': 'u1', 'name': 'Sam Staff', 'email': 's@x.test'},
  });
}

class _Workspaces extends WorkspaceController {
  static bool all = false;

  @override
  Future<WorkspaceStep> build() async => WorkspaceReady(
    Workspace(
      userId: 'u1',
      companyId: 'c1',
      companyName: 'Example Trading',
      branchId: all ? null : 1,
      branchName: all ? 'All branches' : 'Head Office',
      canSwitchCompany: false,
      canSwitchBranch: all,
    ),
  );
}

const _phone = Size(360, 640);
const _tall = Size(390, 2400);

Future<GoRouter> _pump(
  WidgetTester tester,
  String path, {
  Access? access,
  Size size = _phone,
  double textScale = 1,
  Brightness brightness = Brightness.light,
  List<QueuedWrite>? queued = const [],
  List<OfflineDraft>? drafts,
  bool allBranches = false,
  bool ready = true,
  _Server? server,
  _Cache? cache,
}) async {
  // A second start in one test: close the first app before it.
  await tester.pumpWidget(const SizedBox());
  final held = drafts ?? <OfflineDraft>[];
  _Sync.onRun = null;
  _Workspaces.all = allBranches;
  connectionMonitor.value = server?.offline == true ? false : null;
  addTearDown(() => connectionMonitor.value = null);
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  SharedPreferences.setMockInitialValues({});
  final prefs = await SharedPreferences.getInstance();
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server ?? _Server(),
      ),
      authStateProvider.overrideWith(_Auth.new),
      workspaceControllerProvider.overrideWith(_Workspaces.new),
      accessProvider.overrideWith((ref) async => access ?? _access()),
      resumeRevalidationProvider.overrideWith(_Idle.new),
      sharedPreferencesProvider.overrideWithValue(prefs),
      workspaceCacheStoreProvider.overrideWithValue(cache ?? _Cache()),
      offlineSyncProvider.overrideWith(_Sync.new),
      queuedWriteStoreProvider.overrideWithValue(_queue),
      if (queued != null)
        queuedWritesProvider.overrideWith((ref) async => queued),
      offlineLeaseProvider.overrideWith((ref) async => const LeaseCheck(null)),
      offlineCustomersProvider.overrideWith((ref) async => const []),
      offlineCustomersRefreshProvider.overrideWith((ref) async {}),
      offlineDraftsProvider.overrideWith((ref) async => [...held]),
      offlineCaptureReadyProvider.overrideWithValue(ready),
      offlineBranchesProvider.overrideWith(
        (ref) async => const [OfflineBranch(id: 2, name: 'Cebu Branch')],
      ),
    ],
  );
  addTearDown(container.dispose);
  addTearDown(() => tester.pumpWidget(const SizedBox()));
  final router = container.read(appRouterProvider);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp.router(
        routerConfig: router,
        theme: brightness == Brightness.dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pump(const Duration(seconds: 1));
  router.go(path);
  await _settle(tester);
  return router;
}

/// Some pages show a spinner that never ends, so this is not
/// `pumpAndSettle`.
Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Map<String, Object?> _invoice({
  String status = 'draft',
  bool complete = false,
}) => {
  'companyId': complete ? 'c1' : null,
  'id': 910,
  'invoiceNo': status == 'draft' ? null : '0000910',
  'receiptNo': 'R-910',
  'documentLabel': 'Sales Invoice',
  'transactionDate': '2026-12-11',
  'status': status,
  'paymentStatus': 'unpaid',
  'recordOrigin': 'system_issued',
  'source': status == 'draft' ? 'draft' : 'electronic',
  'customerId': 3,
  'buyerName': 'Saved Buyer',
  'branchId': 1,
  'grossAmount': '560.00',
  'discountAmount': '0.00',
  'outputVatAmount': '60.00',
  'netAmount': '500.00',
  'withholdingTax': '0.00',
  'totalAmountDue': '560.00',
  'amountPaid': '0.00',
  'balanceDue': '560.00',
  'lineItems': [
    {
      'id': 1,
      'lineNo': 1,
      'description': 'Kape Barako',
      'quantity': '1.0000',
      'unitPrice': '500.00',
      'netAmount': '500.00',
      'discountAmount': '0.00',
      'grossAmount': '560.00',
      'vatAmount': '60.00',
      'productServiceId': complete ? 1 : null,
    },
  ],
};

/// The saves waiting on the phone.
QueuedWriteStore _queue = QueuedWriteStore(null);

Finder get _kept => find.byKey(const ValueKey('invoice-kept-copy'));

void main() {
  setUpAll(() async {
    for (final (family, files) in [
      ('Inter', ['Regular', 'Medium', 'SemiBold', 'Bold']),
      ('Parkinsans', ['Bold']),
    ]) {
      final loader = FontLoader(family);
      for (final weight in files) {
        loader.addFont(
          File(
            'assets/fonts/$family-$weight.ttf',
          ).readAsBytes().then(ByteData.sublistView),
        );
      }
      await loader.load();
    }
  });

  group('a saved invoice with no connection', () {
    for (final status in ['draft', 'posted']) {
      testWidgets('a $status never opened shows its details from the saved '
          'list, with no action', (tester) async {
        final server = _Server()..invoices.add(_invoice(status: status));
        final cache = _Cache();
        await _pump(tester, '/invoices', server: server, cache: cache);
        expect(cache.saved, isNotEmpty);
        server.offline = true;
        await _pump(
          tester,
          '/invoices/910',
          size: _tall,
          server: server,
          cache: cache,
        );
        expect(_kept, findsOneWidget);
        expect(find.textContaining('Kape Barako'), findsOneWidget);
        expect(find.text('₱560.00'), findsWidgets);
        for (final action in [
          'View PDF',
          'Post invoice',
          'Edit draft',
          'Email to buyer',
          'Collect payment',
        ]) {
          expect(find.text(action), findsNothing, reason: action);
        }
        expect(tester.takeException(), isNull);

        // Back online, Retry shows the live page.
        server.offline = false;
        await tester.tap(find.text('Retry').first);
        await _settle(tester);
        expect(_kept, findsNothing);
      });
    }

    testWidgets('an invoice opened before is kept', (tester) async {
      final server = _Server()..invoices.add(_invoice());
      final cache = _Cache();
      await _pump(tester, '/invoices/910', server: server, cache: cache);
      cache.saved.removeWhere((key, _) => key.startsWith('invoice-register'));
      server.offline = true;
      await _pump(
        tester,
        '/invoices/910',
        size: _tall,
        server: server,
        cache: cache,
      );
      expect(_kept, findsOneWidget);
      expect(find.textContaining('Kape Barako'), findsOneWidget);
    });

    testWidgets('a refusal is never replaced by a kept copy, nor later', (
      tester,
    ) async {
      final server = _Server()..invoices.add(_invoice());
      final cache = _Cache();
      await _pump(tester, '/invoices', server: server, cache: cache);
      server.refuse = 403;
      await _pump(tester, '/invoices/910', server: server, cache: cache);
      expect(find.textContaining('Kape Barako'), findsNothing);
      server
        ..refuse = null
        ..offline = true;
      await _pump(tester, '/invoices/910', server: server, cache: cache);
      expect(_kept, findsNothing);
      expect(find.textContaining('Kape Barako'), findsNothing);
    });

    testWidgets('a server failure shows no copy', (tester) async {
      final server = _Server()..invoices.add(_invoice());
      final cache = _Cache();
      await _pump(tester, '/invoices', server: server, cache: cache);
      server.refuse = 500;
      await _pump(tester, '/invoices/910', server: server, cache: cache);
      expect(_kept, findsNothing);
    });

    testWidgets('nothing saved: offline, as before', (tester) async {
      final server = _Server()..offline = true;
      await _pump(tester, '/invoices/910', server: server);
      expect(_kept, findsNothing);
      expect(find.text('Retry'), findsOneWidget);
    });
  });

  group('a draft captured offline', () {
    testWidgets('View details shows everything entered, with no connection', (
      tester,
    ) async {
      final router = await _pump(
        tester,
        '/invoices',
        size: _tall,
        server: _Server()..offline = true,
        drafts: [_draft(1, 'captured')],
      );
      await tester.tap(find.text('View details'));
      await _settle(tester);
      expect(router.state.uri.path, '/more/offline-queue/draft/uuid-1');
      for (final text in [
        'Typed Buyer Co.',
        '123-456-789-00000',
        '12 Rizal Street',
        'Service Invoice',
        'Charge sale',
        'Net 20',
        'Deliver at gate 2',
        'Given when the invoice is posted',
        '₱300.00',
      ]) {
        expect(find.text(text), findsWidgets, reason: text);
      }
      // In the lines and on the invoice view above them.
      expect(find.textContaining('Coffee'), findsNWidgets(2));
      expect(find.byType(OfflineInvoicePaper), findsOneWidget);
      expect(find.text('View details'), findsNothing);
    });

    testWidgets('a draft removed meanwhile says so', (tester) async {
      await _pump(tester, '/more/offline-queue/draft/uuid-9');
      expect(
        find.text('This draft is no longer on this phone.'),
        findsOneWidget,
      );
    });
  });

  group('360x640 at 200 % text', () {
    for (final brightness in Brightness.values) {
      testWidgets('both pages fit, ${brightness.name}', (tester) async {
        final server = _Server()..invoices.add(_invoice());
        final cache = _Cache();
        await _pump(tester, '/invoices', server: server, cache: cache);
        server.offline = true;
        for (final path in [
          '/invoices/910',
          '/more/offline-queue/draft/uuid-1',
        ]) {
          await _pump(
            tester,
            path,
            server: server,
            cache: cache,
            textScale: 2,
            brightness: brightness,
            drafts: [_draft(1, 'captured')],
          );
          for (var i = 0; i < 8; i++) {
            await tester.drag(
              find.byType(Scrollable).last,
              const Offset(0, -400),
            );
            await tester.pump(const Duration(milliseconds: 100));
          }
          expect(tester.takeException(), isNull, reason: path);
        }
      });
    }
  });

  // Owner, 2026-12-17: numbers follow the posting time, so the details say
  // when an invoice was created and when it was posted.
  for (final (name, facts, shown, hidden) in [
    (
      'made offline',
      {
        'transactionNo': 'OFFLINE-a',
        'offlineCreatedAt': '2026-12-17T01:53:00.000Z',
        'createdAt': '2026-12-17T02:14:00.000Z',
        'postedAt': '2026-12-17T02:15:00.000Z',
      },
      {
        'Created offline (device time)': 'Dec 17, 2026, 9:53 AM',
        'Synced': 'Dec 17, 2026, 10:14 AM',
        'Posted': 'Dec 17, 2026, 10:15 AM',
      },
      ['Created'],
    ),
    (
      'made online, not posted',
      {
        'transactionNo': 'TXN-a',
        'createdAt': '2026-12-17T02:00:00.000Z',
        'postedAt': null,
      },
      {'Created': 'Dec 17, 2026, 10:00 AM'},
      ['Synced'],
    ),
    (
      'made offline, from a server without the phone time',
      {'transactionNo': 'OFFLINE-a', 'createdAt': '2026-12-17T02:14:00.000Z'},
      {'Synced': 'Dec 17, 2026, 10:14 AM'},
      ['Created', 'Created offline (device time)'],
    ),
  ]) {
    testWidgets('the times of an invoice $name', (tester) async {
      await _pump(
        tester,
        '/invoices/910',
        size: _tall,
        server: _Server()..invoices.add({..._invoice(), ...facts}),
      );
      for (final MapEntry(:key, :value) in shown.entries) {
        expect(find.text(key), findsOneWidget);
        expect(find.text(value), findsOneWidget);
      }
      for (final label in hidden) {
        expect(find.text(label), findsNothing);
      }
      await _pump(
        tester,
        '/invoices/910',
        textScale: 2,
        server: _Server()..invoices.add({..._invoice(), ...facts}),
      );
      expect(tester.takeException(), isNull);
    });
  }

  // Owner, 2026-12-17: an invoice can be posted with no connection.
  group('posting offline', () {
    setUp(() {
      FlutterSecureStorage.setMockInitialValues({});
      _queue = QueuedWriteStore(SecureStorageService());
    });
    tearDown(() => _queue = QueuedWriteStore(null));

    Future<List<QueuedWrite>> waiting(WidgetTester tester) async =>
        (await tester.runAsync(() => _queue.all(cacheEnvironment, 'u1')))!;

    Future<void> post(WidgetTester tester) async {
      await tester.ensureVisible(find.text('Post invoice'));
      await tester.tap(find.text('Post invoice'));
      await _settle(tester);
      expect(find.text(offlinePostConfirmText), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('offline-post-confirm')));
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 100)),
      );
      await _settle(tester);
    }

    testWidgets('a phone draft: kept once, said, and taken back', (
      tester,
    ) async {
      await _pump(
        tester,
        offlineDraftRoute('uuid-1'),
        size: _tall,
        queued: null,
        drafts: [_draft(1, 'captured')],
        server: _Server()..offline = true,
      );
      await post(tester);
      final item = (await waiting(tester)).single;
      expect(item.path, queuedDraftPostPath('uuid-1'));
      expect(item.isPost, isTrue);
      expect(find.text(offlinePostedText), findsWidgets);
      expect(find.text('Post invoice'), findsNothing);
      expect(find.textContaining('Issued'), findsNothing);

      await tester.tap(find.text('Cancel posting'));
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 100)),
      );
      await _settle(tester);
      expect(await waiting(tester), isEmpty);
      expect(find.text('Post invoice'), findsOneWidget);
    });

    testWidgets('a saved server draft that is complete', (tester) async {
      final server = _Server()..invoices.add(_invoice(complete: true));
      final cache = _Cache();
      await _pump(tester, '/invoices/910', server: server, cache: cache);
      server.offline = true;
      await _pump(
        tester,
        '/invoices/910',
        size: _tall,
        queued: null,
        server: server,
        cache: cache,
      );
      expect(_kept, findsOneWidget);
      await post(tester);
      expect((await waiting(tester)).single.path, queuedPostPath(910));
      expect(find.text(offlinePostedText), findsWidgets);
    });

    testWidgets('never in All branches, nor for a failed draft', (
      tester,
    ) async {
      for (final (status, all) in [('captured', true), ('failed', false)]) {
        await _pump(
          tester,
          offlineDraftRoute('uuid-1'),
          size: _tall,
          drafts: [_draft(1, status)],
          allBranches: all,
          server: _Server()..offline = true,
        );
        expect(find.textContaining('Typed Buyer Co.'), findsWidgets);
        expect(find.text('Post invoice'), findsNothing, reason: status);
      }
    });

    for (final brightness in Brightness.values) {
      testWidgets('360x640 at 200 % text, ${brightness.name}: the posted '
          'draft fits', (tester) async {
        await _pump(
          tester,
          offlineDraftRoute('uuid-1'),
          textScale: 2,
          brightness: brightness,
          drafts: [_draft(1, 'captured')],
          queued: [
            QueuedWrite(
              key: 'k',
              operation: 'invoice.post',
              label: 'l',
              title: 't',
              method: 'POST',
              path: queuedDraftPostPath('uuid-1'),
              body: const {},
              companyId: 'c1',
              branch: '1',
              status: QueuedStatus.failed,
            ),
          ],
          server: _Server()..offline = true,
        );
        await tester.scrollUntilVisible(
          find.text('Post invoice'),
          150,
          scrollable: find.byType(Scrollable).first,
        );
        expect(tester.takeException(), isNull);
        await tester.scrollUntilVisible(
          find.byType(OfflineInvoicePaper),
          150,
          scrollable: find.byType(Scrollable).first,
        );
        await _settle(tester);
        expect(tester.takeException(), isNull);
      });
    }
  });

  testWidgets('the invoice view shows the entries on the layout', (
    tester,
  ) async {
    await _pump(
      tester,
      offlineDraftRoute('uuid-1'),
      size: _tall,
      drafts: [_draft(1, 'captured')],
      server: _Server()..offline = true,
    );
    final paper = find.byType(OfflineInvoicePaper);
    for (final text in [
      'No number yet',
      'Typed Buyer Co.',
      '123-456-789-00000',
      '12 Rizal Street',
      'Coffee',
      '150.00',
      '300.00',
    ]) {
      expect(
        find.descendant(of: paper, matching: find.textContaining(text)),
        findsWidgets,
        reason: text,
      );
    }
    for (final sample in ['Customer name', '1,600.00', '06/15/2026']) {
      expect(find.textContaining(sample), findsNothing, reason: sample);
    }
  });
}
