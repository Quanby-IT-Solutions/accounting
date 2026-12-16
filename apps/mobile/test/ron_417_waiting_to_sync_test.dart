// RON-417: offline drafts wait in the Invoices tab ("Waiting to sync"), and
// the other offline pages open from its menu. Runs on the app's own router.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/shell/floating_pill_nav.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/offline/presentation/waiting_to_sync.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/services/api/connection_monitor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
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
    Object? body = const <Object?>[];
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

/// Nothing saved on this phone.
class _Cache implements WorkspaceCacheStore {
  @override
  Future<Object?> read(CacheContext context, String resource) async => null;

  @override
  Future<bool> write(
    CacheContext context,
    String resource,
    Object? payload, {
    DateTime? expiresAt,
  }) async => false;

  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnimplementedError();
}

/// Sends nothing for real: [onRun] says what the run did.
class _Sync extends OfflineSync {
  static int runs = 0;
  static void Function()? onRun;

  @override
  Future<void> run() async {
    runs++;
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
    'customerId': 7,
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
  List<QueuedWrite> queued = const [],
  List<OfflineDraft>? drafts,
  bool allBranches = false,
  bool ready = true,
  _Server? server,
}) async {
  final held = drafts ?? <OfflineDraft>[];
  _Sync.runs = 0;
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
      workspaceCacheStoreProvider.overrideWithValue(_Cache()),
      offlineSyncProvider.overrideWith(_Sync.new),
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

String _location(GoRouter router) =>
    router.routerDelegate.currentConfiguration.uri.path;

const _noInvoices = {
  '/dashboard',
  '/accounting/offline-reconciliation',
  '/accounting/manual-invoices',
};

Finder get _group => find.byType(WaitingToSyncGroup);

Finder _inGroup(String text) =>
    find.descendant(of: _group, matching: find.textContaining(text));

int _litTab(WidgetTester tester) => tester
    .widget<FloatingPillBottomNav>(find.byType(FloatingPillBottomNav))
    .selectedIndex;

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

  group('Waiting to sync', () {
    testWidgets('waiting, failed and unconfirmed drafts sit above the list, '
        'each a draft and never a number', (tester) async {
      final server = _Server()
        ..invoices.add({
          'id': 9,
          'invoiceNo': '0000009',
          'buyerName': 'Server Buyer',
          'status': 'posted',
          'source': 'electronic',
          'transactionDate': '2026-12-11',
          'totalAmountDue': '10.00',
          'balanceDue': '0.00',
          'branchId': 1,
        });
      await _pump(
        tester,
        '/invoices',
        size: _tall,
        server: server,
        drafts: [
          _draft(1, 'captured'),
          _draft(2, 'failed', error: 'The server refused this draft.'),
          _draft(3, 'unconfirmed'),
          _draft(4, 'synced'),
        ],
      );
      expect(
        tester.getTopLeft(find.text('Server Buyer')).dy,
        greaterThan(tester.getBottomLeft(_group).dy),
      );
      expect(_inGroup('Waiting to sync'), findsWidgets);
      expect(
        find.descendant(of: _group, matching: find.text(draftNotIssued)),
        findsNWidgets(3),
      );
      for (final pill in ['Waiting', 'Failed', 'Unconfirmed']) {
        expect(
          find.descendant(
            of: _group,
            matching: find.widgetWithText(StatusPill, pill),
          ),
          findsOneWidget,
          reason: pill,
        );
      }
      // What to do next, on both that need it.
      expect(_inGroup('Edit it as a new draft'), findsOneWidget);
      expect(_inGroup('sent again'), findsOneWidget);
      // A synced draft belongs to the server's list only.
      expect(find.text('OFF-20261211-00000004'), findsNothing);
      expect(find.textContaining('R-44'), findsNothing);
      expect(_inGroup('Sync now (2)'), findsOneWidget);
      expect(_inGroup('Download unsynced drafts'), findsOneWidget);
      expect(
        tester.getTopLeft(_group).dy,
        lessThan(tester.getTopLeft(find.text('Incomplete drafts')).dy),
      );
    });

    testWidgets('nothing waiting: no group', (tester) async {
      await _pump(tester, '/invoices', drafts: [_draft(4, 'synced')]);
      expect(find.text('Waiting to sync'), findsNothing);
      expect(find.textContaining('Sync now'), findsNothing);
    });

    testWidgets('only failed drafts: nothing to send, so no Sync now', (
      tester,
    ) async {
      await _pump(tester, '/invoices', drafts: [_draft(2, 'failed')]);
      expect(_inGroup('Waiting to sync'), findsWidgets);
      expect(find.textContaining('Sync now'), findsNothing);
    });

    testWidgets('a synced draft leaves the group, and the list is read again '
        'once', (tester) async {
      final server = _Server();
      final drafts = [_draft(1, 'captured')];
      await _pump(
        tester,
        '/invoices',
        size: _tall,
        server: server,
        drafts: drafts,
      );
      final reads = server.registerReads;
      _Sync.onRun = () => drafts[0] = _draft(1, 'synced');
      await tester.tap(find.text('Sync now (1)'));
      await _settle(tester);
      expect(_Sync.runs, 1);
      expect(find.text('OFF-20261211-00000001'), findsNothing);
      expect(find.text('Waiting to sync'), findsNothing);
      expect(server.registerReads, reads + 1);
    });

    testWidgets('All branches names each draft\u2019s branch', (tester) async {
      await _pump(
        tester,
        '/invoices',
        size: _tall,
        allBranches: true,
        drafts: [_draft(1, 'captured', branch: '2')],
      );
      expect(_inGroup('Cebu Branch'), findsOneWidget);
    });

    testWidgets('saves waiting on this phone show too', (tester) async {
      await _pump(tester, '/invoices', size: _tall, queued: const [_write]);
      expect(find.text('Waiting Buyer'), findsOneWidget);
      expect(find.text('Download unsynced drafts'), findsOneWidget);
    });

    testWidgets('no connection: the drafts, what is wrong, and New invoice '
        'opens the offline form', (tester) async {
      final router = await _pump(
        tester,
        '/invoices',
        size: const Size(390, 1400),
        server: _Server()..offline = true,
        drafts: [_draft(1, 'captured')],
      );
      expect(find.text('OFF-20261211-00000001'), findsOneWidget);
      expect(find.textContaining('offline'), findsWidgets);
      await tester.tap(find.byTooltip('New invoice'));
      await _settle(tester);
      expect(find.byType(OfflineDraftScreen), findsOneWidget);
      router.pop();
      await _settle(tester);
      expect(_location(router), '/invoices');
      expect(_group, findsOneWidget);
    });

    testWidgets('no connection and an unprepared phone: says what to do', (
      tester,
    ) async {
      await _pump(
        tester,
        '/invoices',
        size: const Size(390, 1400),
        server: _Server()..offline = true,
        ready: false,
      );
      expect(find.text(offlineNotReadyHere), findsOneWidget);
    });

    for (final brightness in Brightness.values) {
      testWidgets('fits 360x640 at 200 % text, ${brightness.name}', (
        tester,
      ) async {
        await _pump(
          tester,
          '/invoices',
          textScale: 2,
          brightness: brightness,
          drafts: [
            _draft(1, 'captured'),
            _draft(2, 'failed', error: 'The server refused this draft.'),
          ],
        );
        for (var i = 0; i < 12; i++) {
          await tester.drag(
            find.byType(InvoiceRegisterScreen),
            const Offset(0, -300),
          );
          await tester.pump(const Duration(milliseconds: 100));
          expect(tester.takeException(), isNull);
        }
      });
    }
  });

  group('the Invoices menu', () {
    Future<void> open(WidgetTester tester) async {
      await tester.tap(find.byTooltip('More actions'));
      await _settle(tester);
    }

    testWidgets('opens each offline page; Back returns to Invoices', (
      tester,
    ) async {
      final router = await _pump(tester, '/invoices', size: _tall);
      for (final (label, path) in const [
        ('Prepare for offline', '/more/offline-queue/prepare'),
        ('Saved records', '/more/offline-queue/records'),
        ('Downtime Records', '/more/downtime-records'),
        ('Reconciliation', '/more/reconciliation'),
        ('Offline Audit Trail', '/more/audit-trail'),
        ('Downtime Report', '/more/downtime-report'),
      ]) {
        await open(tester);
        await tester.tap(find.widgetWithText(ListTile, label));
        await _settle(tester);
        expect(router.state.uri.path, path, reason: label);
        await tester.binding.handlePopRoute();
        await _settle(tester);
        expect(_location(router), '/invoices', reason: label);
        expect(find.byType(InvoiceRegisterScreen), findsOneWidget);
      }
    });

    testWidgets('lists only what the user may open', (tester) async {
      await _pump(
        tester,
        '/invoices',
        size: _tall,
        access: _access(
          routes: {'/dashboard', '/accounting/sales-invoice'},
          admin: false,
        ),
      );
      await open(tester);
      expect(find.text('Prepare for offline'), findsOneWidget);
      expect(find.text('Offline Audit Trail'), findsNothing);
    });
  });

  group('old links', () {
    testWidgets('the queue opens the Invoices tab', (tester) async {
      final router = await _pump(
        tester,
        '/more/offline-queue',
        drafts: [_draft(1, 'captured')],
      );
      expect(_location(router), '/invoices');
      expect(_group, findsOneWidget);
    });

    for (final path in const [
      '/more/offline-queue/new',
      '/more/offline-queue/prepare',
      '/more/offline-queue/records',
    ]) {
      testWidgets('$path still opens; Back goes to Invoices', (tester) async {
        final router = await _pump(tester, path);
        expect(_location(router), path);
        await tester.binding.handlePopRoute();
        await _settle(tester);
        expect(_location(router), '/invoices');
      });
    }

    for (final path in const [
      '/more/downtime-records',
      '/more/reconciliation',
      '/more/audit-trail',
      '/more/downtime-report',
    ]) {
      testWidgets('$path opens under Invoices', (tester) async {
        final router = await _pump(tester, path);
        expect(_location(router), path);
        expect(_litTab(tester), 1);
        await tester.tap(find.byType(BackButton).first);
        await _settle(tester);
        expect(_location(router), '/invoices');
      });
    }
  });

  group('Setup', () {
    testWidgets('lists no offline page for a user with the Invoices tab', (
      tester,
    ) async {
      await _pump(
        tester,
        '/more',
        size: _tall,
        drafts: [_draft(1, 'captured')],
      );
      for (final gone in const [
        'Offline and downtime',
        'Offline Queue',
        'Downtime Records',
        'Reconciliation',
        'Offline Audit Trail',
        'Downtime Report',
      ]) {
        expect(find.text(gone), findsNothing, reason: gone);
      }
    });

    testWidgets('without the invoice grant, unsynced drafts are one tap from '
        'Setup', (tester) async {
      final router = await _pump(
        tester,
        '/more',
        size: _tall,
        access: _access(routes: _noInvoices, admin: false),
        drafts: [_draft(1, 'captured'), _draft(2, 'failed')],
      );
      final row = find.widgetWithText(EntityRowTile, 'Offline Queue');
      expect(
        find.descendant(of: row, matching: find.text('2 not synced')),
        findsOneWidget,
      );
      // Pages their other grants open are not left to Search alone.
      expect(find.text('Reconciliation'), findsOneWidget);
      await tester.tap(row);
      await _settle(tester);
      expect(_location(router), '/more/offline-queue');
      expect(find.byType(OfflineQueueScreen), findsOneWidget);
      expect(find.text('OFF-20261211-00000001'), findsOneWidget);
      expect(find.text('OFF-20261211-00000002'), findsOneWidget);
      await tester.tap(find.byType(BackButton).first);
      await _settle(tester);
      expect(_location(router), '/more');
    });

    testWidgets('without the grant or any draft, no queue row', (tester) async {
      await _pump(
        tester,
        '/more',
        size: _tall,
        access: _access(routes: {'/dashboard'}, admin: false),
        drafts: [_draft(4, 'synced')],
      );
      expect(find.text('Offline Queue'), findsNothing);
      expect(find.text('Offline and downtime'), findsNothing);
    });
  });
}

const _write = QueuedWrite(
  key: '5f0c1d1e-0000-4000-8000-000000000001',
  operation: 'customer.save',
  label: 'Customer',
  title: 'Waiting Buyer',
  method: 'POST',
  path: '/workspace-data/customers',
  body: {'name': 'Waiting Buyer'},
  companyId: 'c1',
  branch: '1',
  status: QueuedStatus.waiting,
);
