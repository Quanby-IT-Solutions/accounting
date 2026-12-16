// Offline capture from "All branches" (owner decision, 2026-12-14): an
// administrator with no connection chooses the branch, and each draft is sent
// once with that branch.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_editor_screen.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_session.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/offline/presentation/offline_sync_host.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/data/workspace_rules.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/connection_monitor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/shared/widgets/display/quick_action.dart';

const _env = 'http://10.0.2.2:3000/api';

const _all = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: null,
  branchName: 'All branches',
  canSwitchCompany: false,
  canSwitchBranch: true,
);

CacheContext _ctx({
  String userId = 'u1',
  String company = 'north',
  String branch = 'all',
}) => CacheContext(
  env: _env,
  userId: userId,
  companyId: company,
  branch: branch,
  generation: 0,
);

Access _access({bool readOnly = false}) {
  final facts = AccessFacts(
    allowedRoutes: const {'/dashboard', '/accounting/sales-invoice'},
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: false,
  );
  return Access(facts, computeCapabilities(facts));
}

class _Auth extends AuthState {
  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {'id': 'u1', 'name': 'Admin', 'email': 'a@x.test'},
  });
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

Map<String, Object?> _lease({Object? branchId, List<String>? routes}) => {
  'userId': 'u1',
  'companyId': 'north',
  'branchId': branchId,
  'name': 'Admin',
  'allowedRoutes': routes ?? ['/accounting/sales-invoice'],
  'expiresAt': DateTime.now()
      .toUtc()
      .add(const Duration(hours: 24))
      .toIso8601String(),
  'lastInvoiceNumber': 0,
};

Future<void> _keepLease(PreparedSnapshotStore store) async {
  final body = _lease();
  await store.save(_ctx(), parseOfflineContext(body), jsonEncode(body));
}

Future<OfflineDraft> _capture(
  OfflineDraftStore store,
  CacheContext context,
  int minute,
) {
  final uuid = newOperationUuid();
  final createdAt = canonicalInstant(DateTime.utc(2026, 12, 14, 2, minute));
  return store.capture(
    context,
    operationUuid: uuid,
    offReference: formatOfflineReference(createdAt, uuid),
    capturedAt: DateTime.parse(createdAt),
    payloadJson: canonicalJson(
      offlinePayload(
        companyId: context.companyId,
        branchId: int.parse(context.branch),
        customerId: 7,
        capturedAt: DateTime.parse(createdAt),
        lines: const [
          OfflineLine(description: 'Coffee', quantity: '1', unitPrice: '10'),
        ],
      ),
    ),
  );
}

/// The cache without files, for widget tests.
class _MemoryCache implements WorkspaceCacheStore {
  final _rows = <String, Object?>{};

  @override
  Future<bool> write(
    CacheContext context,
    String resource,
    Object? payload, {
    DateTime? expiresAt,
  }) async {
    _rows['${context.branch}|$resource'] = jsonDecode(jsonEncode(payload));
    return true;
  }

  @override
  Future<Object?> read(CacheContext context, String resource) async =>
      _rows['${context.branch}|$resource'];

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Answers by path; with [online] false nothing is reachable.
class _Server implements HttpClientAdapter {
  bool online = true;
  final requests = <RequestOptions>[];
  int contextStatus = 200;
  Set<int> inactiveBranches = {};

  List<RequestOptions> get syncs => [
    for (final r in requests)
      if (r.uri.path.endsWith('/offline/sync')) r,
  ];

  ResponseBody _json(Object? body, [int status = 200]) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  ResponseBody _refused(String message) => _json({
    'success': false,
    'error': {'code': 'FORBIDDEN', 'message': message},
  }, 403);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (!online) {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.connectionError,
      );
    }
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/offline/context')) {
      return contextStatus == 200
          ? _json(_lease())
          : _refused('This accounting page is no longer enabled.');
    }
    if (path.endsWith('/branch-workspaces')) {
      return _json({
        'companyId': 'north',
        'isAdmin': true,
        'assignedBranchId': null,
        'branches': [
          {'id': 1, 'name': 'Main', 'code': 'HO', 'isHeadOffice': true},
          {'id': 2, 'name': 'North', 'code': 'N1', 'isHeadOffice': false},
        ],
      });
    }
    if (path.endsWith('/workspace-data/customers')) {
      return _json({
        'records': [
          {
            'id': '7',
            // RON-405: the walk-in record is no longer saved on the phone.
            'name': 'ACME Trading',
            'type': 'Company',
            'status': 'Active',
            'isProtected': 'No',
          },
        ],
      });
    }
    if (path.endsWith('/offline/sync')) {
      final body = options.data as Map;
      final branch = (body['payload'] as Map)['branchId'] as int;
      if (inactiveBranches.contains(branch)) {
        return _refused(
          'The selected branch is not active in this company workspace.',
        );
      }
      return _json({
        'mutationId': body['mutationId'],
        'recordId': '${40 + syncs.length}',
        'referenceNo': 'DRAFT-${40 + syncs.length}',
      });
    }
    return _refused('Not in this test.');
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  late LocalDatabase db;
  late OfflineDraftStore drafts;
  late PreparedSnapshotStore leases;
  late _Server server;
  late WorkspaceInterceptor interceptor;
  var rejected = 0;

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    db = LocalDatabase(NativeDatabase.memory());
    drafts = OfflineDraftStore(database: (_) async => db);
    leases = PreparedSnapshotStore(database: (_) async => db);
    server = _Server();
    rejected = 0;
    interceptor = WorkspaceInterceptor()
      ..bind(
        const WorkspaceHeaders(userId: 'u1', companyId: 'north', branch: 'all'),
      )
      ..onRejected = () => rejected++;
  });
  tearDown(() async {
    connectionMonitor.value = null;
    await db.close();
  });

  Dio dio() => Dio(BaseOptions(baseUrl: _env))
    ..httpClientAdapter = server
    ..interceptors.addAll([
      interceptor,
      ConnectionMonitorInterceptor(connectionMonitor),
      IdempotencyInterceptor(),
    ]);

  ProviderContainer container({
    Access? access,
    Workspace workspace = _all,
    List<dynamic> more = const [],
  }) {
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(dio()),
        workspaceInterceptorProvider.overrideWithValue(interceptor),
        offlineStorageProvider.overrideWithValue(SecureStorageService()),
        authStateProvider.overrideWith(_Auth.new),
        accessProvider.overrideWith((ref) async => access ?? _access()),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        currentWorkspaceProvider.overrideWithValue(workspace),
        offlineDraftStoreProvider.overrideWithValue(drafts),
        preparedSnapshotStoreProvider.overrideWithValue(leases),
        ...more.cast(),
      ],
    );
    addTearDown(c.dispose);
    return c;
  }

  Future<void> sync(ProviderContainer c) async {
    await c.read(authStateProvider.future);
    final keep = c.listen(offlineSyncProvider, (_, _) {});
    await c.read(offlineSyncProvider.notifier).run();
    keep.close();
  }

  group('sync from All branches', () {
    test('sends each branch\'s draft once, under the "all" header with its '
        'own branch; never another user\'s or company\'s', () async {
      final one = await _capture(drafts, _ctx(branch: '1'), 1);
      final two = await _capture(drafts, _ctx(branch: '2'), 2);
      await _capture(drafts, _ctx(userId: 'u2', branch: '1'), 3);
      await _capture(drafts, _ctx(company: 'south', branch: '9'), 4);

      final c = container();
      await sync(c);
      await sync(c);

      expect(server.syncs.map((r) => r.headers['Idempotency-Key']), [
        one.operationUuid,
        two.operationUuid,
      ]);
      expect(server.syncs.map((r) => r.headers[workspaceBranchHeader]), [
        'all',
        'all',
      ]);
      expect(
        server.syncs.map(
          (r) => ((r.data as Map)['payload'] as Map)['branchId'],
        ),
        [1, 2],
      );
      final rows = await drafts.list(_ctx());
      expect(rows.map((r) => '${r.branchId}:${r.status}'), [
        '2:synced',
        '1:synced',
      ]);
    });

    test('a branch the server no longer takes fails that draft only, and '
        'keeps the workspace', () async {
      await _capture(drafts, _ctx(branch: '1'), 1);
      await _capture(drafts, _ctx(branch: '2'), 2);
      server.inactiveBranches = {1};

      await sync(container());

      final rows = await drafts.list(_ctx());
      expect(rows.map((r) => '${r.branchId}:${r.status}'), [
        '2:synced',
        '1:failed',
      ]);
      expect(rejected, 0);
    });

    test('that refusal is still a workspace rejection in a branch', () {
      const body = {
        'error': {
          'message':
              'The selected branch is not active in this company workspace.',
        },
      };
      expect(isWorkspaceRejection(403, body), isTrue);
      expect(isWorkspaceRejection(403, body, allBranches: true), isFalse);
    });

    test('a branch workspace sends only its own drafts', () async {
      await _capture(drafts, _ctx(branch: '1'), 1);
      await _capture(drafts, _ctx(branch: '2'), 2);
      expect((await drafts.toSync(_ctx(branch: '2'))).map((r) => r.branchId), [
        '2',
      ]);
    });
  });

  group('what All branches keeps while online', () {
    late Directory root;
    late WorkspaceCacheStore cache;

    setUp(() async {
      root = await Directory.systemTemp.createTemp('off-all-');
      cache = WorkspaceCacheStore(
        root: () async => root,
        keys: SecureStorageService(),
        currentGeneration: () => 0,
        requireCipher: false,
      );
    });
    tearDown(() async {
      await cache.close();
      await root.delete(recursive: true);
    });

    Future<ProviderContainer> refresh({Access? access}) async {
      final c = container(
        access: access,
        more: [workspaceCacheStoreProvider.overrideWithValue(cache)],
      );
      c.listen(offlineCapturePreparedProvider, (_, _) {});
      c.listen(offlineCaptureReadyProvider, (_, _) {});
      await c.read(authStateProvider.future);
      await c.read(accessProvider.future);
      await c.read(offlineCustomersRefreshProvider.future);
      await c.read(offlineLeaseProvider.future);
      await Future<void>.delayed(Duration.zero);
      return c;
    }

    test('the lease, the branches and the customers; capture then starts '
        'only without a connection', () async {
      final c = await refresh();

      expect(
        (await c.read(offlineBranchesProvider.future)).map((b) => b.name),
        ['HO · Main', 'N1 · North'],
      );
      expect(
        (await c.read(offlineCustomersProvider.future)).single.name,
        'ACME Trading',
      );
      expect(c.read(offlineCapturePreparedProvider), isTrue);
      expect(c.read(offlineCaptureReadyProvider), isFalse);

      connectionMonitor.value = false;
      await Future<void>.delayed(Duration.zero);
      expect(c.read(offlineCaptureReadyProvider), isTrue);
    });

    test('a read-only workspace keeps nothing', () async {
      final c = await refresh(access: _access(readOnly: true));
      expect(server.requests, isEmpty);
      expect(c.read(offlineCapturePreparedProvider), isFalse);
    });

    test('a refusal drops the lease; no answer keeps it', () async {
      await _keepLease(leases);
      server.online = false;
      var c = await refresh();
      expect(c.read(offlineCapturePreparedProvider), isTrue);
      expect(c.read(offlineCaptureReadyProvider), isTrue);

      server
        ..online = true
        ..contextStatus = 403;
      c = await refresh();
      expect(c.read(offlineCapturePreparedProvider), isFalse);
    });
  });

  group('screens in All branches', () {
    final screenOverrides = [
      offlineCustomersProvider.overrideWith(
        (ref) async => const [
          OfflineCustomer(id: 7, name: 'Walk-in', walkIn: true),
        ],
      ),
      offlineItemsProvider.overrideWith((ref) async => const <OfflineItem>[]),
      offlineBranchesProvider.overrideWith(
        (ref) async => const [
          OfflineBranch(id: 1, name: 'HO · Main'),
          OfflineBranch(id: 2, name: 'N1 · North'),
        ],
      ),
    ];
    final queue = shellDestinations.firstWhere((d) => d.id == 'offline-queue');

    Widget app(ProviderContainer c, Widget child) => UncontrolledProviderScope(
      container: c,
      child: MaterialApp(home: child),
    );

    void tall(WidgetTester tester) {
      tester.view.physicalSize = const Size(800, 3000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
    }

    FilledButton save(WidgetTester tester) => tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'Save on this device'),
    );

    testWidgets('New invoice with no connection asks for the branch, saves '
        'under it, lists it by name and sends it once when the connection '
        'returns', (tester) async {
      tall(tester);
      await _keepLease(leases);
      final c = container(
        more: [
          ...screenOverrides,
          offlineCustomersRefreshProvider.overrideWith((ref) async {}),
        ],
      );
      server.online = false;
      connectionMonitor.value = false;

      await tester.pumpWidget(
        app(c, const Scaffold(body: InvoiceEditorScreen())),
      );
      await tester.pumpAndSettle();
      expect(find.byType(OfflineDraftScreen), findsOneWidget);
      await tester.enterText(
        find.byKey(const ValueKey('line-0-description')),
        'Coffee',
      );
      await tester.enterText(
        find.byKey(const ValueKey('line-0-unit-price')),
        '100.00',
      );
      // RON-419: a blank line starts with no quantity.
      await tester.enterText(
        find.byKey(const ValueKey('line-0-quantity')),
        '1',
      );
      expect(save(tester).onPressed, isNotNull);

      // No branch chosen: nothing is written.
      await tester.tap(find.text('Save on this device'));
      await tester.pumpAndSettle();
      expect(find.text(OfflineDraftProblem.branch.message), findsOneWidget);
      expect(await db.select(db.offlineDrafts).get(), isEmpty);

      await tester.tap(find.text('Issuing branch (required)'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('N1 · North').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Save on this device'));
      await tester.pumpAndSettle();

      expect(find.text('Saved offline'), findsOneWidget);
      expect(find.text('N1 · North'), findsOneWidget);
      final draft = (await db.select(db.offlineDrafts).get()).single;
      expect(draft.branchId, '2');
      expect(jsonDecode(draft.payloadJson), containsPair('branchId', 2));

      await tester.pumpWidget(app(c, const OfflineSyncHost(child: Scaffold())));
      await tester.pumpAndSettle();
      expect(server.syncs, isEmpty);
      server.online = true;
      connectionMonitor.value = true;
      await tester.pumpAndSettle();
      connectionMonitor.value = false;
      connectionMonitor.value = true;
      await tester.pumpAndSettle();

      expect(server.syncs, hasLength(1));
      expect(server.syncs.single.headers[workspaceBranchHeader], 'all');
      expect(
        ((server.syncs.single.data as Map)['payload'] as Map)['branchId'],
        2,
      );
      expect((await db.select(db.offlineDrafts).get()).single.status, 'synced');
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('the queue turns New offline draft on only without a '
        'connection', (tester) async {
      tall(tester);
      await _keepLease(leases);
      await _capture(drafts, _ctx(branch: '1'), 1);
      final c = container(
        more: [
          ...screenOverrides,
          offlineCustomersRefreshProvider.overrideWith((ref) async {}),
        ],
      );
      server.online = false;
      connectionMonitor.value = true;
      // The queue's own sync finds no connection.
      await tester.pumpWidget(
        app(c, Scaffold(body: OfflineQueueScreen(queue))),
      );
      connectionMonitor.value = true;
      await tester.pumpAndSettle();
      expect(find.text('HO · Main'), findsOneWidget);
      expect(find.text('Prepare for offline'), findsNothing);

      connectionMonitor.value = true;
      await tester.pumpAndSettle();
      expect(find.text(allBranchesReason), findsOneWidget);
      QuickAction newDraft() => tester.widget<QuickAction>(
        find.widgetWithText(QuickAction, 'New offline draft'),
      );
      expect(newDraft().onPressed, isNull);

      connectionMonitor.value = false;
      await tester.pumpAndSettle();
      expect(find.text(allBranchesReason), findsNothing);
      expect(find.text('Ready for offline'), findsOneWidget);
      expect(newDraft().onPressed, isNotNull);
    });

    testWidgets('opening the queue online asks for the lease once, not over '
        'and over', (tester) async {
      tall(tester);
      final c = container(
        more: [workspaceCacheStoreProvider.overrideWithValue(_MemoryCache())],
      );

      await tester.pumpWidget(
        app(c, Scaffold(body: OfflineQueueScreen(queue))),
      );
      for (var i = 0; i < 20; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }

      expect(
        server.requests.where((r) => r.uri.path.endsWith('/offline/context')),
        hasLength(1),
      );
      expect(find.text('Ready for offline'), findsOneWidget);
      expect(find.text(allBranchesReason), findsOneWidget);
    });

    testWidgets('without the lease it says to go online once', (tester) async {
      tall(tester);
      final c = container(
        more: [
          ...screenOverrides,
          offlineCustomersRefreshProvider.overrideWith((ref) async {}),
        ],
      );
      server.online = false;
      connectionMonitor.value = false;

      await tester.pumpWidget(
        app(c, Scaffold(body: OfflineQueueScreen(queue))),
      );
      await tester.pumpAndSettle();
      expect(find.text('Offline capture is off'), findsOneWidget);
      expect(
        find.textContaining('Go online once, then try again'),
        findsWidgets,
      );

      await tester.pumpWidget(
        app(c, const Scaffold(body: InvoiceEditorScreen())),
      );
      await tester.pumpAndSettle();
      expect(find.text(offlineGoOnlineOnce), findsOneWidget);
    });
  });

  test('All branches capture needs the grant, a writable workspace and an '
      'administrator\'s branch switch', () {
    expect(mayCaptureOffline(_access(), _all), isTrue);
    expect(mayCaptureOffline(_access(readOnly: true), _all), isFalse);
    expect(
      mayCaptureOffline(
        _access(),
        const Workspace(
          userId: 'u1',
          companyId: 'north',
          companyName: 'North',
          branchId: null,
          branchName: 'All branches',
          canSwitchCompany: false,
          canSwitchBranch: false,
        ),
      ),
      isFalse,
    );
  });
}
