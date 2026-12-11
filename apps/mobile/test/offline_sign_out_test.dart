// OFF-4: unsynced offline drafts at sign-out and user change (PRD D3).
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

String get _env => cacheEnvironment;

SessionModel _session(String userId) => SessionModel.fromAuthResponse({
  'session': {'token': 't', 'userId': userId},
  'user': {'id': userId, 'name': 'User $userId', 'email': '$userId@x.test'},
});

Workspace _workspace(String userId) => Workspace(
  userId: userId,
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

CacheContext _ctx(String userId) => CacheContext.of(_workspace(userId));

Access _access() {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', '/accounting/sales-invoice'},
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

class _Repository implements AuthRepository {
  _Repository(this.session);
  SessionModel? session;
  int signOuts = 0;

  @override
  Future<SessionModel?> getSession() async => session;

  @override
  Future<void> signOut() async {
    signOuts++;
    session = null;
  }

  @override
  Future<void> clearRevokedSession() async => session = null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Answers every offline sync with 200 and counts them.
class _Server implements HttpClientAdapter {
  final syncs = <Map<String, dynamic>>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final body = (options.data as Map).cast<String, dynamic>();
    syncs.add(body);
    return ResponseBody.fromString(
      jsonEncode({
        'mutationId': body['mutationId'],
        'recordId': '${syncs.length}',
        'referenceNo': 'R-${syncs.length}',
      }),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  late Directory root;
  late SecureStorageService keys;
  late WorkspaceCacheStore store;
  late WorkspacePurge purge;
  late OfflineDraftStore drafts;

  WorkspaceCacheStore newStore() => WorkspaceCacheStore(
    root: () async => root,
    keys: keys,
    currentGeneration: () => 0,
    requireCipher: false,
  );

  setUp(() async {
    root = await Directory.systemTemp.createTemp('off4-');
    FlutterSecureStorage.setMockInitialValues({});
    keys = SecureStorageService();
    store = newStore();
    purge = WorkspacePurge(store, keys);
    drafts = OfflineDraftStore(
      database: (c) => store.databaseFor(c.env, c.userId),
    );
  });
  tearDown(() async {
    await store.close();
    if (await root.exists()) await root.delete(recursive: true);
  });

  Future<OfflineDraft> capture(String userId, [String text = 'Coffee']) {
    final uuid = newOperationUuid();
    final at = DateTime.now().toUtc();
    final createdAt = canonicalInstant(at);
    return drafts.capture(
      _ctx(userId),
      operationUuid: uuid,
      offReference: formatOfflineReference(createdAt, uuid),
      capturedAt: DateTime.parse(createdAt),
      payloadJson: canonicalJson(
        offlinePayload(
          companyId: 'north',
          branchId: 1,
          customerId: 7,
          capturedAt: at,
          lines: [
            OfflineLine(description: text, quantity: '1', unitPrice: '1.00'),
          ],
        ),
      ),
    );
  }

  /// Everything else a user leaves on the phone: a cached row, a pending
  /// write record, a preparation lease and a cached PDF.
  Future<File> cacheEverything(String userId) async {
    final ctx = _ctx(userId);
    await store.write(ctx, 'invoices', {'rows': 1});
    final db = await store.databaseFor(_env, userId);
    await db
        .into(db.operationRecords)
        .insert(
          OperationRecordsCompanion.insert(
            operationUuid: newOperationUuid(),
            kind: 'credit.request',
            contextJson: '{}',
            payloadJson: '{}',
            payloadHash: 'h',
            state: 'unknown',
            replaySafe: true,
            createdAt: DateTime.now(),
          ),
        );
    await db
        .into(db.preparedSnapshots)
        .insert(
          PreparedSnapshotsCompanion.insert(
            env: _env,
            userId: userId,
            companyId: 'north',
            branchId: '1',
            revision: 1,
            leaseExpiresAt: DateTime.now().add(const Duration(hours: 8)),
            snapshotJson: '{}',
          ),
        );
    final pdf = File('${(await store.pdfDirectory(ctx)).path}/a.pdf');
    await pdf.writeAsString('%PDF');
    return pdf;
  }

  ProviderContainer authContainer(_Repository repository) {
    final c = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(repository),
        workspaceCacheStoreProvider.overrideWithValue(store),
        workspacePurgeProvider.overrideWithValue(purge),
      ],
    );
    addTearDown(c.dispose);
    return c;
  }

  ProviderContainer syncContainer(String userId, _Server server) {
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: _env))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        accessProvider.overrideWith((ref) async => _access()),
        currentWorkspaceProvider.overrideWithValue(_workspace(userId)),
        authStateProvider.overrideWith(() => _SignedIn(userId)),
        offlineDraftStoreProvider.overrideWithValue(drafts),
      ],
    );
    addTearDown(c.dispose);
    c.listen(offlineSyncProvider, (_, _) {});
    return c;
  }

  Future<List<String>> localKeys() async => [
    for (final k in (await const FlutterSecureStorage().readAll()).keys)
      if (k.startsWith('local_db_key.')) k,
  ];

  group('AC1: sign-out with unsynced drafts', () {
    test('"Keep for me" (the default) keeps only the drafts, encrypted with '
        'their key; the cache, write records, lease and PDFs go', () async {
      final kept = await capture('a');
      final pdf = await cacheEverything('a');
      final repository = _Repository(_session('a'));
      final c = authContainer(repository);
      await c.read(authStateProvider.future);

      await c.read(authStateProvider.notifier).signOut();

      expect(repository.signOuts, 1);
      expect(c.read(authStateProvider).value, isNull);
      expect(await store.databaseFile(_env, 'a').then((f) => f.exists()), true);
      expect(await localKeys(), hasLength(1), reason: 'the key stays');
      expect(await store.read(_ctx('a'), 'invoices'), isNull);
      expect(pdf.existsSync(), isFalse);
      final db = await store.databaseFor(_env, 'a');
      expect(await db.select(db.operationRecords).get(), isEmpty);
      expect(await db.select(db.preparedSnapshots).get(), isEmpty);
      final rows = await drafts.list(_ctx('a'));
      expect(rows.single.operationUuid, kept.operationUuid);
      expect(rows.single.payloadJson, kept.payloadJson);
      expect(await purge.hasPending, isFalse);
    });

    test(
      '"Discard" removes the drafts with the database and its key',
      () async {
        await capture('a');
        final c = authContainer(_Repository(_session('a')));
        await c.read(authStateProvider.future);

        await c.read(authStateProvider.notifier).signOut(discardDrafts: true);

        expect(
          await store.databaseFile(_env, 'a').then((f) => f.exists()),
          false,
        );
        expect(await localKeys(), isEmpty);
      },
    );

    test('with no unsynced draft (only synced ones), sign-out purges '
        'everything as before', () async {
      final d = await capture('a');
      await drafts.settle(_ctx('a'), d.id, 'synced', serverRecordId: '9');
      expect(await store.unsyncedDrafts(_env, 'a'), 0);
      final c = authContainer(_Repository(_session('a')));
      await c.read(authStateProvider.future);
      await c.read(authStateProvider.notifier).signOut();
      expect(
        await store.databaseFile(_env, 'a').then((f) => f.exists()),
        false,
      );
      expect(await localKeys(), isEmpty);
    });

    test('clearing the session keeps the database keys and an unfinished '
        'purge, and removes every credential', () async {
      await keys.setSessionToken('secret');
      await keys.writeValue('local_db_key.abc', 'k');
      await purge.recordUserPurge('x', env: _env);
      await keys.clearSessionData();
      final left = await const FlutterSecureStorage().readAll();
      expect(left.keys.toSet(), {
        'local_db_key.abc',
        'workspace_purge.pending',
      });
    });

    test('a revoked session keeps the drafts too (RF-1, PRD D3)', () async {
      await capture('a');
      final c = authContainer(_Repository(_session('a')));
      await c.read(authStateProvider.future);
      await c.read(authStateProvider.notifier).handleRevoked();
      expect(await drafts.list(_ctx('a')), hasLength(1));
    });
  });

  group('AC2, AC3: user change', () {
    test("B never sees or syncs A's kept drafts; A sees them again and they "
        'sync', () async {
      final a1 = await capture('a', 'first');
      final a2 = await capture('a', 'second');
      await purge.purgeUserKeepingDrafts('a', env: _env);

      // B signs in on the same phone: their own database, no draft.
      final server = _Server();
      expect(await drafts.list(_ctx('b')), isEmpty);
      expect(await drafts.toSync(_ctx('b')), isEmpty);
      expect(await store.unsyncedDrafts(_env, 'b'), 0);
      await syncContainer('b', server).read(offlineSyncProvider.notifier).run();
      expect(server.syncs, isEmpty, reason: "B's sync sends nothing of A's");
      // Even a context naming A, opened while B's session is the one signed
      // in, sends nothing (session user != workspace user).
      final forged = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: _env))..httpClientAdapter = server,
          ),
          currentWorkspaceProvider.overrideWithValue(_workspace('a')),
          authStateProvider.overrideWith(() => _SignedIn('b')),
          offlineDraftStoreProvider.overrideWithValue(drafts),
        ],
      );
      addTearDown(forged.dispose);
      forged.listen(offlineSyncProvider, (_, _) {});
      await forged.read(offlineSyncProvider.notifier).run();
      expect(server.syncs, isEmpty);
      await purge.purgeUser('b', env: _env);

      // A signs back in: the drafts reappear and sync, in capture order.
      final rows = await drafts.list(_ctx('a'));
      expect(rows.map((r) => r.operationUuid).toSet(), {
        a1.operationUuid,
        a2.operationUuid,
      });
      await syncContainer('a', server).read(offlineSyncProvider.notifier).run();
      expect(server.syncs.map((s) => s['mutationId']), [
        a1.operationUuid,
        a2.operationUuid,
      ]);
      expect((await drafts.list(_ctx('a'))).map((r) => r.status).toSet(), {
        'synced',
      });
    });
  });

  group('AC4: interrupted sign-out', () {
    test('a sign-out killed half-way finishes at the next start keeping the '
        'drafts; none is ever reported synced', () async {
      final d = await capture('a');
      final left = await capture('a', 'mid-sync');
      await drafts.settle(_ctx('a'), left.id, 'syncing');
      await cacheEverything('a');
      // The job is recorded, then the app dies before it runs.
      await purge.recordUserPurge('a', env: _env, keepDrafts: true);
      await store.close();

      store = newStore();
      purge = WorkspacePurge(store, keys);
      drafts = OfflineDraftStore(
        database: (c) => store.databaseFor(c.env, c.userId),
      );
      await purge.completePending();

      expect(await purge.hasPending, isFalse);
      expect(await store.read(_ctx('a'), 'invoices'), isNull);
      final rows = {for (final r in await drafts.list(_ctx('a'))) r.id: r};
      expect(rows[d.id]!.status, 'captured');
      // Its sync was cut off: no answer, so unconfirmed and sent again.
      expect(rows[left.id]!.status, 'unconfirmed');
      expect(rows.values.where((r) => r.status == 'synced'), isEmpty);
      expect(rows.values.where((r) => r.serverRecordId != null), isEmpty);
      expect(offlineStatusLabel(rows[left.id]!.status), 'Unconfirmed');
      expect(
        (await drafts.toSync(_ctx('a'))).map((r) => r.id),
        containsAll([d.id, left.id]),
      );
    });

    test('a draft a killed sync left "syncing" is sent again on the next '
        'sync (no answer was ever confirmed)', () async {
      final d = await capture('a');
      await drafts.settle(_ctx('a'), d.id, 'syncing');
      final server = _Server();
      await syncContainer('a', server).read(offlineSyncProvider.notifier).run();
      expect(server.syncs.single['mutationId'], d.operationUuid);
    });
  });

  group('sign-out dialog (AC1, accessibility)', () {
    late _Recorder recorder;

    Future<void> pumpButton(
      WidgetTester tester, {
      required int unsynced,
      double textScale = 1,
      Size size = const Size(400, 800),
    }) async {
      recorder = _Recorder(unsynced: unsynced);
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authStateProvider.overrideWith(() => recorder),
            workspaceCacheStoreProvider.overrideWithValue(
              _CountingStore(unsynced, root),
            ),
          ],
          child: MediaQuery(
            data: MediaQueryData(
              size: size,
              textScaler: TextScaler.linear(textScale),
            ),
            child: MaterialApp(
              home: Consumer(
                builder: (context, ref, _) => Scaffold(
                  body: Center(
                    child: TextButton(
                      onPressed: () => signOutWithDraftCheck(context, ref),
                      child: const Text('Sign out'),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('no unsynced draft: signs out with no question', (
      tester,
    ) async {
      await pumpButton(tester, unsynced: 0);
      await tester.tap(find.text('Sign out'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(recorder.calls, [false]);
    });

    testWidgets('shows the count; "Keep for me" is the default and keeps', (
      tester,
    ) async {
      await pumpButton(tester, unsynced: 2);
      await tester.tap(find.text('Sign out'));
      await tester.pumpAndSettle();
      expect(find.textContaining('2 offline drafts'), findsOneWidget);
      final keep = tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, 'Keep for me'),
      );
      expect(keep.autofocus, isTrue, reason: 'the default action');
      // Enter on the focused default keeps.
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();
      expect(recorder.calls, [false]);
    });

    testWidgets('"Discard" needs a second confirmation; "Go back" signs out '
        'nobody and discards nothing', (tester) async {
      await pumpButton(tester, unsynced: 1);
      await tester.tap(find.text('Sign out'));
      await tester.pumpAndSettle();
      expect(find.textContaining('1 offline draft '), findsOneWidget);
      await tester.tap(find.text('Discard…'));
      await tester.pumpAndSettle();
      expect(find.text('Discard 1 offline draft?'), findsOneWidget);
      expect(find.textContaining('can’t be recovered'), findsOneWidget);
      expect(recorder.calls, isEmpty, reason: 'not yet');
      await tester.tap(find.text('Go back'));
      await tester.pumpAndSettle();
      expect(recorder.calls, isEmpty);
      expect(find.byType(AlertDialog), findsNothing);

      await tester.tap(find.text('Sign out'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Discard…'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Discard drafts'));
      await tester.pumpAndSettle();
      expect(recorder.calls, [true]);
    });

    testWidgets('Cancel keeps the session', (tester) async {
      await pumpButton(tester, unsynced: 3);
      await tester.tap(find.text('Sign out'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(recorder.calls, isEmpty);
    });

    testWidgets('accessible: labelled buttons, tap targets, no overflow at '
        '320 px with 200 % text', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpButton(
        tester,
        unsynced: 2,
        textScale: 2,
        size: const Size(320, 640),
      );
      await tester.tap(find.text('Sign out'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      for (final label in ['Cancel', 'Discard…', 'Keep for me']) {
        expect(find.bySemanticsLabel(label), findsOneWidget);
      }
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await tester.tap(find.text('Discard…'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      handle.dispose();
    });
  });
}

class _SignedIn extends AuthState {
  _SignedIn(this.userId);
  final String userId;

  @override
  Future<SessionModel?> build() async => _session(userId);
}

/// Records each sign-out's `discardDrafts`.
class _Recorder extends AuthState {
  _Recorder({required this.unsynced});
  final int unsynced;
  final calls = <bool>[];

  @override
  Future<SessionModel?> build() async => _session('a');

  @override
  Future<void> signOut({bool discardDrafts = false}) async =>
      calls.add(discardDrafts);
}

/// A cache store that only answers the unsynced count.
class _CountingStore extends WorkspaceCacheStore {
  _CountingStore(this.count, Directory root)
    : super(
        root: () async => root,
        keys: SecureStorageService(),
        currentGeneration: () => 0,
        requireCipher: false,
      );
  final int count;

  @override
  Future<int> unsyncedDrafts(String env, String userId) async => count;
}
