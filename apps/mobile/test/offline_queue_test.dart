// Offline, "same as web" (owner decision, 2026-12-14): the app opens from the
// last confirmed session, saves the web queues wait on the phone and sync,
// and forms open from the encrypted cache.
import 'dart:convert';
import 'dart:io';

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_editor_screen.dart';
import 'package:mobile/features/offline/presentation/offline_status.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/offline_session.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_sync_host.dart';
import 'package:mobile/features/offline/presentation/queued_writes_section.dart';
import 'package:mobile/features/setup/presentation/screens/customers_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/connection_monitor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_cookie_storage.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

SessionModel _session({DateTime? expiresAt}) => SessionModel(
  session: SessionData(token: 'secret-token', expiresAt: expiresAt),
  user: SessionModel.fromAuthResponse({
    'token': 'x',
    'user': {'id': 'u1', 'name': 'Staff', 'email': 's@x.test'},
  }).user,
);

const _facts = AccessFacts(
  allowedRoutes: {'/dashboard', '/accounting/customers'},
  isReadOnlyWorkspace: false,
  isFirmAdmin: false,
  isAdmin: true,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

const _uuidA = '3f2b8c1a-9d4e-4a6b-8c2d-1e5f7a9b0c3d';
const _uuidB = '7a1c2d3e-4f50-4b61-9c72-83a4b5c6d7e8';
const _post1 = '11111111-4f50-4b61-9c72-83a4b5c6d7e8';
const _post2 = '22222222-4f50-4b61-9c72-83a4b5c6d7e8';

QueuedWrite _write(String key, {String branch = '1'}) => QueuedWrite(
  key: key,
  operation: WriteOperation.customerSave.id,
  label: 'Customer',
  title: 'Buyer',
  method: 'POST',
  path: '/workspace-data/customers',
  body: const {'name': 'Buyer', 'mode': 'create'},
  companyId: 'north',
  branch: branch,
  status: QueuedStatus.waiting,
);

/// Answers every request with [answer]; a `null` answer is no connection.
class _Server implements HttpClientAdapter {
  _Server(this.answer);

  (int, Object?)? Function(RequestOptions options) answer;
  final requests = <RequestOptions>[];
  DioExceptionType failure = DioExceptionType.connectionError;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final reply = answer(options);
    if (reply == null) {
      throw DioException(requestOptions: options, type: failure);
    }
    return ResponseBody.fromString(
      jsonEncode(reply.$2),
      reply.$1,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// The headers the app sends, without a session.
Dio _dio(_Server server, {List<Interceptor> extra = const []}) => Dio()
  ..httpClientAdapter = server
  ..interceptors.addAll([
    WorkspaceInterceptor()..bind(
      const WorkspaceHeaders(userId: 'u1', companyId: 'north', branch: '1'),
    ),
    IdempotencyInterceptor(),
    ...extra,
  ]);

String _url(String path) => '${ApiConstants.versionedUrl}$path';

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

class _SignedIn extends AuthState {
  @override
  Future<SessionModel?> build() async => _session();

  @override
  Future<bool> revalidateSession() async => true;
}

ProviderContainer _container(_Server server, {bool workspace = true}) {
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(_dio(server)),
      workspaceInterceptorProvider.overrideWithValue(WorkspaceInterceptor()),
      offlineStorageProvider.overrideWithValue(SecureStorageService()),
      cookieJarProvider.overrideWithValue(
        PersistCookieJar(storage: SecureCookieStorage()),
      ),
      if (workspace) currentWorkspaceProvider.overrideWithValue(_workspace),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    connectionMonitor.value = null;
  });

  group('kept session', () {
    test('keeps no token and is read back for the same user only', () async {
      final storage = SecureStorageService();
      final store = OfflineSessionStore(storage);
      await store.save(
        session: _session(),
        workspace: _workspace,
        facts: _facts,
      );

      final text = await storage.readValue(OfflineSessionStore.key);
      expect(text, isNot(contains('secret-token')));
      final kept = await store.read(userId: 'u1');
      expect(kept!.workspace!.companyId, 'north');
      expect(await store.read(userId: 'u2'), isNull);
    });

    test('ends with the 24 hour lease or the session expiry', () async {
      var now = DateTime.utc(2026, 12, 14, 8);
      final store = OfflineSessionStore(
        SecureStorageService(),
        clock: () => now,
      );
      await store.save(
        session: _session(expiresAt: now.add(const Duration(hours: 2))),
        workspace: _workspace,
        facts: _facts,
      );
      expect(await store.read(), isNotNull);
      now = now.add(const Duration(hours: 3));
      expect(await store.read(), isNull);

      await store.save(
        session: _session(),
        workspace: _workspace,
        facts: _facts,
      );
      now = now.add(const Duration(hours: 25));
      expect(await store.read(), isNull);
    });

    test('opens the app when the session check gets no answer', () async {
      final container = _container(_Server((_) => null));
      await container
          .read(offlineSessionStoreProvider)
          .save(session: _session(), workspace: _workspace, facts: _facts);

      final session = await container.read(authStateProvider.future);
      expect(session!.user.id, 'u1');

      final access = await container.read(accessProvider.future);
      expect(access!.grant('/accounting/customers'), isTrue);
    });

    test('opens the kept company and branch with no answer', () async {
      final container = _container(_Server((_) => null), workspace: false);
      await container
          .read(offlineSessionStoreProvider)
          .save(session: _session(), workspace: _workspace, facts: _facts);
      await container.read(authStateProvider.future);

      container.listen(workspaceControllerProvider, (_, _) {});
      final step = await container.read(workspaceControllerProvider.future);

      expect(step, isA<WorkspaceReady>());
      final opened = (step as WorkspaceReady).workspace;
      expect(opened.companyId, 'north');
      expect(opened.branchId, 1);
    });

    test('is not used when the server answers signed out', () async {
      final container = _container(_Server((_) => (401, {})));
      await container
          .read(offlineSessionStoreProvider)
          .save(session: _session(), workspace: _workspace, facts: _facts);

      expect(await container.read(authStateProvider.future), isNull);
      expect(await container.read(offlineSessionStoreProvider).read(), isNull);
    });
  });

  group('the queue', () {
    late QueuedWriteStore store;
    late _Server server;
    late Dio dio;

    setUp(() {
      store = QueuedWriteStore(SecureStorageService());
      server = _Server((_) => null);
      dio = _dio(
        server,
        extra: [OfflineQueueInterceptor(store, pausedOffline: () => false)],
      );
    });

    Future<Object?> send(
      WriteOperation operation,
      Map<String, Object?> body, {
      String path = '/workspace-data/customers',
    }) async {
      try {
        await sendWrite(
          operation,
          (options) =>
              dio.post<Object?>(_url(path), data: body, options: options),
          key: _uuidA,
        );
        return null;
      } on DioException catch (error) {
        return error.error;
      }
    }

    Future<List<QueuedWrite>> kept() => store.all(cacheEnvironment, 'u1');

    test('keeps a save that never left the phone', () async {
      final error = await send(WriteOperation.customerSave, {'name': 'Ana'});

      expect(error, isA<QueuedOffline>());
      final item = (await kept()).single;
      expect(item.title, 'Ana');
      expect(item.key, _uuidA);
      expect(item.branch, '1');
      expect(item.path, '/workspace-data/customers');
    });

    test('never keeps posting, money, email or a password', () async {
      for (final (operation, body) in [
        (WriteOperation.invoicePost, <String, Object?>{'id': 1}),
        (WriteOperation.invoiceCreate, <String, Object?>{'a': 1}),
        (WriteOperation.collectionRecord, <String, Object?>{'a': 1}),
        (WriteOperation.creditMemoRequest, <String, Object?>{'a': 1}),
        (WriteOperation.creditRefundPost, <String, Object?>{'a': 1}),
        (WriteOperation.invoiceEmail, <String, Object?>{'id': 1}),
        (WriteOperation.userCreate, <String, Object?>{'password': 'p'}),
        (WriteOperation.userUpdate, <String, Object?>{'password': 'p'}),
        (WriteOperation.accountUploadImage, <String, Object?>{'a': 1}),
        (WriteOperation.catalogSave, <String, Object?>{'quickCreate': true}),
      ]) {
        final error = await send(operation, body);
        expect(error, isNot(isA<QueuedOffline>()), reason: operation.id);
      }
      expect(await kept(), isEmpty);
    });

    test('does not keep a save whose answer may have been lost', () async {
      server.failure = DioExceptionType.receiveTimeout;
      final error = await send(WriteOperation.customerSave, {'name': 'Ana'});
      expect(error, isNot(isA<QueuedOffline>()));
      expect(await kept(), isEmpty);
    });

    test('a newer company profile replaces the waiting one', () async {
      for (final name in ['First', 'Second']) {
        await send(WriteOperation.setupSaveCompany, {
          'name': name,
        }, path: '/setup/save-step');
      }
      expect((await kept()).map((w) => w.title), ['Second']);
    });

    test('survives sign-out and is cleared by discard', () async {
      await store.add('env', 'u1', _write(_uuidA));
      await SecureStorageService().clearSessionData();
      expect(await store.count('env', 'u1'), 1);
      expect(await store.count('env', 'u2'), 0);
      await store.clear('env', 'u1');
      expect(await store.count('env', 'u1'), 0);
    });
  });

  group('sync', () {
    Future<QueuedWriteStore> queue(
      ProviderContainer container,
      List<QueuedWrite> items,
    ) async {
      final store = container.read(queuedWriteStoreProvider);
      for (final item in items) {
        await store.add(cacheEnvironment, 'u1', item);
      }
      return store;
    }

    test('sends each with its own key, this branch only', () async {
      final server = _Server((_) => (200, {'ok': true}));
      final container = _container(server);
      final store = await queue(container, [
        _write(_uuidA),
        _write(_uuidB, branch: '2'),
      ]);

      await container.read(queuedWriteSyncProvider.notifier).run();

      final sent = server.requests.single;
      expect(sent.headers['Idempotency-Key'], _uuidA);
      expect(sent.method, 'POST');
      expect(sent.path, _url('/workspace-data/customers'));
      expect(sent.data, {'name': 'Buyer', 'mode': 'create'});
      final left = await store.all(cacheEnvironment, 'u1');
      expect(left.map((w) => w.key), [_uuidB]);
    });

    test('waits when nothing was sent, and stops the run', () async {
      final server = _Server((_) => null);
      final container = _container(server);
      final store = await queue(container, [_write(_uuidA), _write(_uuidB)]);

      await container.read(queuedWriteSyncProvider.notifier).run();

      expect(server.requests, hasLength(1));
      final left = await store.all(cacheEnvironment, 'u1');
      expect(left.map((w) => w.status), [
        QueuedStatus.waiting,
        QueuedStatus.waiting,
      ]);
    });

    test('never resends on its own after a lost answer', () async {
      final server = _Server((_) => null)
        ..failure = DioExceptionType.receiveTimeout;
      final container = _container(server);
      final store = await queue(container, [_write(_uuidA)]);
      final sync = container.read(queuedWriteSyncProvider.notifier);

      await sync.run();
      await sync.run();

      expect(server.requests, hasLength(1));
      final left = await store.all(cacheEnvironment, 'u1');
      expect(left.single.status, QueuedStatus.check);
    });

    test('marks a refused save failed', () async {
      final container = _container(
        _Server((_) => (409, {'message': 'Customer number is taken.'})),
      );
      final store = await queue(container, [_write(_uuidA)]);

      await container.read(queuedWriteSyncProvider.notifier).run();

      final left = await store.all(cacheEnvironment, 'u1');
      expect(left.single.status, QueuedStatus.failed);
    });
  });

  // Owner, 2026-12-17: invoices posted offline get their numbers in the order
  // they were posted.
  group('posts made offline', () {
    late LocalDatabase db;
    late OfflineDraftStore drafts;
    late _Server server;
    late ProviderContainer container;
    late QueuedWriteStore store;
    final context = CacheContext.of(_workspace);

    setUp(() {
      db = LocalDatabase(NativeDatabase.memory());
      addTearDown(db.close);
      drafts = OfflineDraftStore(database: (_) async => db);
      server = _Server((_) => (200, {'ok': true}));
      container = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(_dio(server)),
          offlineStorageProvider.overrideWithValue(SecureStorageService()),
          currentWorkspaceProvider.overrideWithValue(_workspace),
          offlineDraftStoreProvider.overrideWithValue(drafts),
        ],
      );
      addTearDown(container.dispose);
      store = container.read(queuedWriteStoreProvider);
    });

    QueuedWrite post(
      String key,
      String path, {
      QueuedStatus status = QueuedStatus.waiting,
    }) => QueuedWrite(
      key: key,
      operation: WriteOperation.invoicePost.id,
      label: 'l',
      title: key,
      method: 'POST',
      path: path,
      body: const {},
      companyId: 'north',
      branch: '1',
      status: status,
    );

    Future<void> add(List<QueuedWrite> items) async {
      for (final item in items) {
        await store.add(cacheEnvironment, 'u1', item);
      }
    }

    Future<OfflineDraft> capture(String uuid) => drafts.capture(
      context,
      operationUuid: uuid,
      offReference: 'OFF-$uuid',
      capturedAt: DateTime.utc(2026, 12, 17, 2),
      payloadJson: '{}',
    );

    Future<void> run() =>
        container.read(queuedWriteSyncProvider.notifier).run();
    Future<List<QueuedWrite>> left() => store.all(cacheEnvironment, 'u1');
    List<String> sent() => [
      for (final r in server.requests)
        r.path.substring(
          _url('/sales-invoice-official-receipt/invoices').length,
        ),
    ];

    test('go in the order they were posted, not captured', () async {
      final first = await capture(_uuidA);
      final second = await capture(_uuidB);
      await add([
        post(_post2, queuedDraftPostPath(_uuidB)),
        post(_post1, queuedDraftPostPath(_uuidA)),
      ]);
      await drafts.settle(context, first.id, 'synced', serverRecordId: '11');
      await drafts.settle(context, second.id, 'synced', serverRecordId: '12');

      await run();

      expect(sent(), ['/12/post', '/11/post']);
      expect(server.requests.first.headers['Idempotency-Key'], _post2);
      expect(await left(), isEmpty);
    });

    test('wait for an earlier one whose draft has not synced', () async {
      final first = await capture(_uuidA);
      await add([
        post(_post1, queuedDraftPostPath(_uuidA)),
        post(_post2, queuedPostPath(12)),
        _write('c1'),
      ]);

      await run();
      // Only the customer: a later post never takes the earlier number.
      expect(server.requests.single.path, _url('/workspace-data/customers'));
      expect((await left()).map((w) => w.status), [
        QueuedStatus.waiting,
        QueuedStatus.waiting,
      ]);

      server.requests.clear();
      await drafts.settle(context, first.id, 'synced', serverRecordId: '11');
      await run();
      expect(sent(), ['/11/post', '/12/post']);
    });

    test('a lost answer holds the later ones and is sent again with the same '
        'key', () async {
      await add([
        post(_post1, queuedPostPath(11)),
        post(_post2, queuedPostPath(12)),
      ]);
      server
        ..answer = ((_) => null)
        ..failure = DioExceptionType.receiveTimeout;
      await run();
      expect(sent(), ['/11/post']);
      expect((await left()).first.status, QueuedStatus.check);

      server.answer = (_) => (200, {'ok': true});
      await run();
      expect(sent(), ['/11/post', '/11/post', '/12/post']);
      expect(server.requests[1].headers['Idempotency-Key'], _post1);
      expect(await left(), isEmpty);
    });

    test('one past the last allowed number fails with the reason', () async {
      server.answer = (r) => r.path.endsWith('/post')
          ? (400, {'message': 'The branch invoice series is exhausted.'})
          : (404, {});
      await add([post(_post1, queuedPostPath(11))]);
      await run();
      final failed = (await left()).single;
      expect(failed.status, QueuedStatus.failed);
      expect(
        failed.message,
        startsWith('Not posted: The branch invoice series is exhausted.'),
      );
    });

    test('one left sending by a closed app is sent again', () async {
      await add([
        post(_post1, queuedPostPath(11), status: QueuedStatus.sending),
      ]);
      await run();
      expect(sent(), ['/11/post']);
      expect(await left(), isEmpty);
    });

    test(
      'a refused one says it is still a draft and the next goes on',
      () async {
        server.answer = (r) =>
            r.path.endsWith('/11/post') ? (400, {}) : (200, {'ok': true});
        await add([
          post(_post1, queuedPostPath(11)),
          post(_post2, queuedPostPath(12)),
        ]);
        await run();
        expect(sent(), ['/11/post', '/12/post']);
        final item = (await left()).single;
        expect(item.status, QueuedStatus.failed);
        expect(item.message, contains('still a draft'));
        await run();
        expect(sent(), hasLength(2), reason: 'not sent again on its own');
      },
    );

    test('one whose draft or edit was refused is never sent', () async {
      final draft = await capture(_uuidA);
      await drafts.settle(context, draft.id, 'failed');
      const record = '/sales-invoice-official-receipt/invoices/12';
      await add([
        QueuedWrite(
          key: 'edit',
          operation: WriteOperation.invoiceUpdate.id,
          label: 'l',
          title: 't',
          method: 'PATCH',
          path: record,
          body: const {},
          companyId: 'north',
          branch: '1',
          status: QueuedStatus.failed,
        ),
        post(_post1, queuedDraftPostPath(_uuidA)),
        post(_post2, queuedPostPath(12)),
      ]);
      await run();
      expect(server.requests, isEmpty);
      expect((await left()).map((w) => w.status).toSet(), {
        QueuedStatus.failed,
      });
    });
  });

  group('cached reads', () {
    late Directory root;
    late WorkspaceCacheStore cache;
    late _Server server;
    late Dio dio;

    setUp(() async {
      root = await Directory.systemTemp.createTemp('offline-read-');
      cache = WorkspaceCacheStore(
        root: () async => root,
        keys: SecureStorageService(),
        currentGeneration: () => 0,
        requireCipher: false,
      );
      server = _Server((_) => (200, {'records': <Object?>[]}));
      dio = _dio(
        server,
        extra: [OfflineReadInterceptor(cache, generation: () => 0)],
      );
    });

    tearDown(() async {
      await cache.close();
      if (await root.exists()) await root.delete(recursive: true);
    });

    Future<void> written() async {
      for (var i = 0; i < 100; i++) {
        if (await cache.rowCount(cacheEnvironment, 'u1') > 0) return;
        await Future<void>.delayed(const Duration(milliseconds: 20));
      }
    }

    test('a list opens with no connection, but not after a refusal', () async {
      final url = _url('/workspace-data/customers');
      await dio.get<Object?>(url);
      await written();

      server.answer = (_) => null;
      final offline = await dio.get<Object?>(url);
      expect(offline.data, {'records': <Object?>[]});

      server.answer = (_) => (403, {'message': 'No.'});
      await expectLater(dio.get<Object?>(url), throwsA(isA<DioException>()));
    });

    test('invoices are never kept', () async {
      final url = _url('/sales-invoice-official-receipt/invoices');
      await dio.get<Object?>(url);
      server.answer = (_) => null;
      await expectLater(dio.get<Object?>(url), throwsA(isA<DioException>()));
    });
  });

  group('screens', () {
    Access access(Set<String> routes) {
      final facts = AccessFacts(
        allowedRoutes: routes,
        isReadOnlyWorkspace: false,
        isFirmAdmin: false,
        isAdmin: true,
        workspaceRole: null,
        isClientWorkspace: false,
        hasWorkspace: true,
        concreteBranch: true,
      );
      return Access(facts, computeCapabilities(facts));
    }

    testWidgets('adding a customer with no connection queues it', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(800, 3000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final store = QueuedWriteStore(SecureStorageService());
      final server = _Server(
        (o) => o.method == 'GET' ? (200, {'records': <Object?>[]}) : null,
      );
      final container = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            _dio(
              server,
              extra: [
                OfflineQueueInterceptor(store, pausedOffline: () => false),
              ],
            ),
          ),
          accessProvider.overrideWith(
            (ref) async => access({'/accounting/customers'}),
          ),
          resumeRevalidationProvider.overrideWith(_Idle.new),
          currentWorkspaceProvider.overrideWithValue(_workspace),
        ],
      );
      addTearDown(container.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: const MaterialApp(home: Scaffold(body: CustomersScreen())),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Add customer'));
      await tester.pumpAndSettle();
      for (final (label, value) in [
        ('Customer number', 'CUST-9'),
        ('Customer name', 'New Buyer'),
        ('TIN', '111-222-333-00000'),
        ('Email', 'new@example.com'),
        ('Phone', '0917'),
        ('Address', 'Legazpi City'),
      ]) {
        await tester.enterText(
          find.widgetWithText(TextFormField, label),
          value,
        );
      }
      await tester.tap(find.widgetWithText(FilledButton, 'Add customer'));
      await tester.pumpAndSettle();

      expect(find.text(queuedMessage), findsOneWidget);
      final item = (await store.all(cacheEnvironment, 'u1')).single;
      expect(item.title, 'New Buyer');
    });

    testWidgets('the host sends what waits when the connection returns, and '
        'the list shows it without the invoice grant', (tester) async {
      var online = false;
      final server = _Server((_) => online ? (200, {'ok': true}) : null);
      final container = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(_dio(server)),
          workspaceInterceptorProvider.overrideWithValue(
            WorkspaceInterceptor(),
          ),
          offlineStorageProvider.overrideWithValue(SecureStorageService()),
          authStateProvider.overrideWith(_SignedIn.new),
          accessProvider.overrideWith((ref) async => access({'/dashboard'})),
          resumeRevalidationProvider.overrideWith(_Idle.new),
          currentWorkspaceProvider.overrideWithValue(_workspace),
        ],
      );
      addTearDown(container.dispose);
      await container
          .read(queuedWriteStoreProvider)
          .add(cacheEnvironment, 'u1', _write(_uuidA));
      connectionMonitor.value = false;

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: const MaterialApp(
            home: OfflineSyncHost(child: Scaffold(body: QueuedWritesSection())),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(server.requests, isEmpty);
      expect(find.text(queuedMessage), findsOneWidget);

      online = true;
      connectionMonitor.value = true;
      await tester.pumpAndSettle();

      expect(server.requests, hasLength(1));
      expect(find.text(queuedMessage), findsNothing);
    });
  });

  group('offline invoice', () {
    Access invoicing() {
      const facts = AccessFacts(
        allowedRoutes: {'/dashboard', '/accounting/sales-invoice'},
        isReadOnlyWorkspace: false,
        isFirmAdmin: false,
        isAdmin: true,
        workspaceRole: null,
        isClientWorkspace: false,
        hasWorkspace: true,
        concreteBranch: true,
      );
      return Access(facts, computeCapabilities(facts));
    }

    testWidgets('New invoice with no connection captures a draft, which is '
        'sent once with its key when the connection returns', (tester) async {
      tester.view.physicalSize = const Size(800, 3000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final db = LocalDatabase(NativeDatabase.memory());
      addTearDown(db.close);
      final drafts = OfflineDraftStore(database: (_) async => db);
      var online = false;
      final server = _Server((o) {
        if (!online) return null;
        if (o.path.endsWith('/offline/sync')) {
          final body = o.data as Map;
          return (
            200,
            {
              'mutationId': body['mutationId'],
              'recordId': '41',
              'referenceNo': 'DRAFT-41',
            },
          );
        }
        return (403, {'message': 'Not in this test.'});
      });
      final container = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(_dio(server)),
          offlineStorageProvider.overrideWithValue(SecureStorageService()),
          authStateProvider.overrideWith(_SignedIn.new),
          accessProvider.overrideWith((ref) async => invoicing()),
          resumeRevalidationProvider.overrideWith(_Idle.new),
          currentWorkspaceProvider.overrideWithValue(_workspace),
          offlineDraftStoreProvider.overrideWithValue(drafts),
          preparedSnapshotStoreProvider.overrideWithValue(
            PreparedSnapshotStore(database: (_) async => db),
          ),
          offlineCaptureReadyProvider.overrideWithValue(true),
          offlineCustomersProvider.overrideWith(
            (ref) async => const [
              OfflineCustomer(id: 7, name: 'Walk-in', walkIn: true),
            ],
          ),
        ],
      );
      addTearDown(container.dispose);
      connectionMonitor.value = false;

      Widget app(Widget child) => UncontrolledProviderScope(
        container: container,
        child: MaterialApp(home: child),
      );
      await tester.pumpWidget(app(const Scaffold(body: InvoiceEditorScreen())));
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
      await tester.tap(
        find.widgetWithText(FilledButton, 'Save on this device'),
      );
      await tester.pumpAndSettle();
      expect(find.text('Saved offline'), findsOneWidget);
      final draft = (await db.select(db.offlineDrafts).get()).single;
      expect(server.requests, isEmpty);

      await tester.pumpWidget(app(const OfflineSyncHost(child: Scaffold())));
      await tester.pumpAndSettle();
      online = true;
      connectionMonitor.value = true;
      await tester.pumpAndSettle();
      connectionMonitor.value = false;
      connectionMonitor.value = true;
      await tester.pumpAndSettle();

      final sent = server.requests.where(
        (r) => r.path.endsWith('/offline/sync'),
      );
      expect(sent, hasLength(1));
      expect(sent.single.headers['Idempotency-Key'], draft.operationUuid);
      final after = (await db.select(db.offlineDrafts).get()).single;
      expect(after.status, 'synced');
    });

    testWidgets('unfinished setup does not block the queue, and no manual '
        'prepare is offered while the app prepares by itself', (tester) async {
      final container = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(_dio(_Server((_) => null))),
          accessProvider.overrideWith((ref) async => invoicing()),
          resumeRevalidationProvider.overrideWith(_Idle.new),
          currentWorkspaceProvider.overrideWithValue(_workspace),
          offlineCaptureReadyProvider.overrideWithValue(true),
          offlineLeaseProvider.overrideWith(
            (ref) async => const LeaseCheck(null),
          ),
          offlineDraftsProvider.overrideWith((ref) async => const []),
          offlineCustomersRefreshProvider.overrideWith((ref) async {}),
        ],
      );
      addTearDown(container.dispose);
      container.read(autoPreparationProvider.notifier).set(AutoPreparation.on);
      final queue = shellDestinations.firstWhere(
        (d) => d.id == 'offline-queue',
      );
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(home: Scaffold(body: OfflineQueueScreen(queue))),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Prepare for offline'), findsNothing);
      expect(find.text('Prepare this phone first.'), findsNothing);
      expect(find.textContaining('setup is not finished'), findsNothing);
      expect(find.text('New offline draft'), findsOneWidget);
    });
  });
}
