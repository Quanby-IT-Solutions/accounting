// OFF-3: sync queued offline drafts and review outcomes.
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
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

const _env = 'http://10.0.2.2:3000/api';

Workspace _workspace({
  String userId = 'u1',
  String company = 'north',
  int branch = 1,
}) => Workspace(
  userId: userId,
  companyId: company,
  companyName: 'North Trading Demo',
  branchId: branch,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

CacheContext _ctx({
  String userId = 'u1',
  String company = 'north',
  String branch = '1',
}) => CacheContext(
  env: _env,
  userId: userId,
  companyId: company,
  branch: branch,
  generation: 0,
);

Access _access({bool invoices = true}) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', if (invoices) '/accounting/sales-invoice'},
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

class _Auth extends AuthState {
  _Auth([this.userId = 'u1']);
  final String userId;

  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': userId},
    'user': {'id': userId, 'name': 'Staff', 'email': 's@x.test'},
  });
}

/// Captures a draft for [ctx] at [at], the way OFF-2 does.
Future<OfflineDraft> _capture(
  OfflineDraftStore store,
  CacheContext ctx,
  DateTime at, {
  String description = 'Coffee',
}) {
  final uuid = newOperationUuid();
  final createdAt = canonicalInstant(at);
  return store.capture(
    ctx,
    operationUuid: uuid,
    offReference: formatOfflineReference(createdAt, uuid),
    capturedAt: DateTime.parse(createdAt),
    payloadJson: canonicalJson(
      offlinePayload(
        companyId: ctx.companyId,
        branchId: int.parse(ctx.branch),
        customerId: 7,
        capturedAt: at,
        lines: [
          OfflineLine(
            description: description,
            quantity: '1',
            unitPrice: '100.00',
          ),
        ],
      ),
    ),
  );
}

void main() {
  late LocalDatabase db;
  late OfflineDraftStore store;
  late _Server server;

  setUp(() {
    db = LocalDatabase(NativeDatabase.memory());
    store = OfflineDraftStore(database: (_) async => db);
    server = _Server();
  });
  tearDown(() => db.close());

  ProviderContainer container({
    Workspace? workspace,
    String sessionUser = 'u1',
    Access? access,
  }) {
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: _env))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        accessProvider.overrideWith((ref) async => access ?? _access()),
        currentWorkspaceProvider.overrideWithValue(workspace ?? _workspace()),
        authStateProvider.overrideWith(() => _Auth(sessionUser)),
        offlineDraftStoreProvider.overrideWithValue(store),
      ],
    );
    addTearDown(c.dispose);
    return c;
  }

  Future<void> runSync(ProviderContainer c) async {
    await c.read(authStateProvider.future);
    // The queue screen watches the sync; here a listener keeps it alive.
    final keep = c.listen(offlineSyncProvider, (_, _) {});
    await c.read(offlineSyncProvider.notifier).run();
    keep.close();
  }

  List<Map<String, Object?>> bodies() => [
    for (final r in server.syncs) Map<String, Object?>.from(r.data as Map),
  ];

  group('sync (AC1, AC2, AC3)', () {
    test('AC1: each draft is sent once with its original UUID, capture '
        'instant, OFF reference and payload, in capture order, keyed by its '
        'UUID; each maps to its server record and reference', () async {
      final ctx = _ctx();
      final second = await _capture(
        store,
        ctx,
        DateTime.utc(2026, 12, 11, 2, 5),
        description: 'second',
      );
      final first = await _capture(
        store,
        ctx,
        DateTime.utc(2026, 12, 11, 2, 1),
        description: 'first',
      );
      final third = await _capture(
        store,
        ctx,
        DateTime.utc(2026, 12, 11, 2, 9),
        description: 'third',
      );
      await runSync(container());
      expect(bodies().map((b) => b['mutationId']), [
        first.operationUuid,
        second.operationUuid,
        third.operationUuid,
      ]);
      for (final (index, draft) in [first, second, third].indexed) {
        final body = bodies()[index];
        expect(body, {
          'companyId': 'north',
          'mutationId': draft.operationUuid,
          'kind': 'sales-draft',
          'createdAt': draft.createdAt,
          'offlineReference': draft.offReference,
          'payload': jsonDecode(draft.payloadJson),
        });
        expect(
          server.syncs[index].headers['Idempotency-Key'],
          draft.operationUuid,
        );
      }
      final rows = await store.list(ctx);
      expect(rows.map((r) => r.status).toSet(), {'synced'});
      final mapped = rows.firstWhere((r) => r.id == first.id);
      expect(mapped.serverRecordId, server.recordFor(first.operationUuid));
      expect(mapped.serverSerial, 'R-${server.recordFor(first.operationUuid)}');
      // UUID, reference and payload never change.
      expect(mapped.operationUuid, first.operationUuid);
      expect(mapped.payloadJson, first.payloadJson);
      // A second run sends nothing more.
      await runSync(container());
      expect(server.syncs, hasLength(3));
    });

    test('AC2: a lost acknowledgement is sent again with the same UUID and '
        'payload (replay-safe); twice lost stays unconfirmed, and the next '
        'sync sends the same operation and settles it once', () async {
      final ctx = _ctx();
      final draft = await _capture(store, ctx, DateTime.utc(2026, 12, 11, 2));
      server.lose = 1;
      await runSync(container());
      expect(server.syncs, hasLength(2));
      expect((await store.list(ctx)).single.status, 'synced');

      final next = await _capture(store, ctx, DateTime.utc(2026, 12, 11, 3));
      server.lose = 2;
      await runSync(container());
      final unconfirmed = (await store.list(
        ctx,
      )).firstWhere((r) => r.id == next.id);
      expect(unconfirmed.status, 'unconfirmed');
      expect(unconfirmed.lastError, OfflineSyncFailure.unconfirmed.message);
      await runSync(container());
      final settled = (await store.list(
        ctx,
      )).firstWhere((r) => r.id == next.id);
      expect(settled.status, 'synced');
      final sentForNext = server.syncs.where(
        (r) => (r.data as Map)['mutationId'] == next.operationUuid,
      );
      expect(sentForNext.map((r) => jsonEncode(r.data)).toSet(), hasLength(1));
      expect(sentForNext.map((r) => r.headers['Idempotency-Key']).toSet(), {
        next.operationUuid,
      });
      expect(
        server.created.keys,
        containsAll([draft.operationUuid, next.operationUuid]),
      );
      expect(server.created, hasLength(2));
    });

    test('AC3: drafts of another user, company or branch are never sent; a '
        'different signed-in user sends nothing', () async {
      await _capture(store, _ctx(branch: '2'), DateTime.utc(2026, 12, 11, 1));
      await _capture(
        store,
        _ctx(company: 'south'),
        DateTime.utc(2026, 12, 11, 1),
      );
      await _capture(store, _ctx(userId: 'u2'), DateTime.utc(2026, 12, 11, 1));
      final mine = await _capture(store, _ctx(), DateTime.utc(2026, 12, 11, 2));
      await runSync(container());
      expect(bodies().map((b) => b['mutationId']), [mine.operationUuid]);

      final other = await _capture(
        store,
        _ctx(),
        DateTime.utc(2026, 12, 11, 3),
      );
      await runSync(container(sessionUser: 'u9'));
      expect(bodies().map((b) => b['mutationId']), [mine.operationUuid]);
      expect(
        (await store.list(_ctx())).firstWhere((r) => r.id == other.id).status,
        'captured',
      );
    });

    test(
      'a workspace rejection ("Workspace changed…", nested as the server '
      'sends it) is no verdict: the drafts keep waiting and the run stops',
      () async {
        final ctx = _ctx();
        await _capture(store, ctx, DateTime.utc(2026, 12, 11, 1));
        await _capture(store, ctx, DateTime.utc(2026, 12, 11, 2));
        server.workspaceChanged = true;
        await runSync(container());
        expect(server.syncs, hasLength(1));
        expect((await store.list(ctx)).map((r) => r.status).toSet(), {
          'captured',
        });
      },
    );

    test('no connection at all: nothing reached the server, the draft keeps '
        'waiting and the run stops', () async {
      final ctx = _ctx();
      await _capture(store, ctx, DateTime.utc(2026, 12, 11, 1));
      await _capture(store, ctx, DateTime.utc(2026, 12, 11, 2));
      server.offline = true;
      await runSync(container());
      expect((await store.list(ctx)).map((r) => r.status).toSet(), {
        'captured',
      });
    });
  });

  group('outcomes (AC5, AC6)', () {
    test('AC5: a refusal is failed and a timeout unconfirmed, each with its '
        'own state and words', () async {
      final ctx = _ctx();
      final refused = await _capture(store, ctx, DateTime.utc(2026, 12, 11, 1));
      final timedOut = await _capture(
        store,
        ctx,
        DateTime.utc(2026, 12, 11, 2),
      );
      server.answers = {refused.operationUuid: 400, timedOut.operationUuid: -1};
      await runSync(container());
      final rows = await store.list(ctx);
      final a = rows.firstWhere((r) => r.id == refused.id);
      final b = rows.firstWhere((r) => r.id == timedOut.id);
      expect(a.status, 'failed');
      expect(a.lastError, OfflineSyncFailure.refused.message);
      expect(b.status, 'unconfirmed');
      expect(
        offlineStatusLabel('failed'),
        isNot(offlineStatusLabel('unconfirmed')),
      );
      expect({
        for (final s in [
          'captured',
          'syncing',
          'synced',
          'failed',
          'unconfirmed',
        ])
          offlineStatusLabel(s),
      }, hasLength(5));
    });

    test('AC6: with the invoice grant removed, the server\'s 403 leaves each '
        'draft failed with its reason; nothing is resent on its own', () async {
      final ctx = _ctx();
      await _capture(store, ctx, DateTime.utc(2026, 12, 11, 1));
      await _capture(store, ctx, DateTime.utc(2026, 12, 11, 2));
      server.status = 403;
      await runSync(container(access: _access(invoices: false)));
      final rows = await store.list(ctx);
      expect(rows.map((r) => r.status).toSet(), {'failed'});
      expect(rows.map((r) => r.lastError).toSet(), {
        OfflineSyncFailure.denied.message,
      });
      await runSync(container(access: _access(invoices: false)));
      expect(server.syncs, hasLength(2));
    });
  });

  group('queue screen (AC4, AC5, AC6)', () {
    Future<GoRouter> pump(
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
            Dio(BaseOptions(baseUrl: _env))
              ..httpClientAdapter = server
              ..interceptors.add(IdempotencyInterceptor()),
          ),
          accessProvider.overrideWith((ref) async => access ?? _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
          authStateProvider.overrideWith(_Auth.new),
          offlineDraftStoreProvider.overrideWithValue(store),
          preparedSnapshotStoreProvider.overrideWith(
            (ref) => PreparedSnapshotStore(database: (_) async => db),
          ),
          offlineCustomersRefreshProvider.overrideWith((ref) async {}),
          offlineCustomersProvider.overrideWith((ref) async => const []),
        ],
      );
      addTearDown(c.dispose);
      final queue = shellDestinations.firstWhere(
        (d) => d.id == 'offline-queue',
      );
      final router = GoRouter(
        initialLocation: '/more/offline-queue',
        routes: [
          GoRoute(
            path: '/more/offline-queue',
            builder: (_, _) => Scaffold(body: OfflineQueueScreen(queue)),
            routes: [
              GoRoute(
                path: 'new',
                builder: (_, state) => Scaffold(
                  body: Text(
                    'New draft from ${state.extra is String ? 'failed draft' : 'nothing'}',
                  ),
                ),
              ),
            ],
          ),
          GoRoute(
            path: '/invoices/:id',
            builder: (_, state) =>
                Text('Draft detail ${state.pathParameters['id']}'),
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
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 300)),
      );
      await tester.pumpAndSettle();
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 300)),
      );
      await tester.pumpAndSettle();
      return router;
    }

    testWidgets('AC1, AC4: opening the queue syncs; a synced draft shows its '
        'server record and reference, still "Draft – not issued", and opens '
        'the server draft for review', (tester) async {
      final draft = await tester.runAsync(
        () => _capture(store, _ctx(), DateTime.utc(2026, 12, 11, 2)),
      );
      await pump(tester);
      expect(server.syncs, hasLength(1));
      final record = server.recordFor(draft!.operationUuid);
      expect(
        find.bySemanticsLabel(
          RegExp(
            // RON-418: saved as a draft; no number is named.
            '^$draftNotIssued\\. OFF-.*Synced: server draft #$record\\. Saved as a draft',
          ),
        ),
        findsOneWidget,
      );
      expect(find.text('Nothing to sync'), findsOneWidget);
      await tester.tap(find.widgetWithText(OutlinedButton, 'Review draft'));
      await tester.pumpAndSettle();
      expect(find.text('Draft detail $record'), findsOneWidget);
    });

    testWidgets('AC5, AC6: a refused draft is failed with its reason and stays '
        'visible without the invoice grant; "Edit as new draft" starts a new '
        'operation from it', (tester) async {
      await tester.runAsync(
        () => _capture(store, _ctx(), DateTime.utc(2026, 12, 11, 2)),
      );
      server.status = 403;
      await pump(tester, access: _access(invoices: false));
      expect(find.text('You don’t have access'), findsNothing);
      expect(
        find.bySemanticsLabel(
          RegExp('^$draftNotIssued\\. OFF-.*Failed\\..*can’t create invoices'),
        ),
        findsOneWidget,
      );
      await tester.tap(
        find.widgetWithText(OutlinedButton, 'Edit as new draft'),
      );
      await tester.pumpAndSettle();
      expect(find.text('New draft from failed draft'), findsOneWidget);
      final rows = await tester.runAsync(() => store.list(_ctx()));
      expect(rows!.single.status, 'failed');
    });

    testWidgets('a2y: 320 px at 200 % text has no overflow, tap targets pass', (
      tester,
    ) async {
      await tester.runAsync(
        () => _capture(store, _ctx(), DateTime.utc(2026, 12, 11, 2)),
      );
      await pump(tester, size: const Size(320, 4000), textScale: 2);
      expect(tester.takeException(), isNull);
      final handle = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
    });
  });
}

class _Server implements HttpClientAdapter {
  final syncs = <RequestOptions>[];
  final created = <String, String>{};
  int status = 200;
  int lose = 0;
  bool offline = false;
  bool workspaceChanged = false;

  /// Per mutationId: an HTTP status, or -1 for a timeout.
  Map<String, int> answers = {};

  String recordFor(String uuid) => created[uuid]!;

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
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (!options.uri.path.endsWith('/offline/sync')) {
      return _json({'records': []});
    }
    if (offline) {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.connectionError,
      );
    }
    syncs.add(options);
    if (workspaceChanged) {
      return _json({
        'success': false,
        'error': {
          'code': 'FORBIDDEN',
          'message': 'Workspace changed. Reload before continuing.',
        },
      }, status: 403);
    }
    final body = options.data as Map;
    final uuid = body['mutationId'] as String;
    final answer = answers[uuid] ?? status;
    if (answer == -1) {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.receiveTimeout,
      );
    }
    if (answer != 200) {
      return _json({
        'success': false,
        'error': {'code': 'REFUSED', 'message': 'anything'},
      }, status: answer);
    }
    // The server records the operation once, then answers the same.
    final record = created.putIfAbsent(uuid, () => '${100 + created.length}');
    if (lose > 0) {
      lose--;
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.receiveTimeout,
      );
    }
    return _json({
      'mutationId': uuid,
      'kind': 'sales-draft',
      'recordId': record,
      'referenceNo': 'R-$record',
      'syncedAt': '2026-12-11T03:00:00.000Z',
      'offlineReference': body['offlineReference'],
    });
  }

  @override
  void close({bool force = false}) {}
}
