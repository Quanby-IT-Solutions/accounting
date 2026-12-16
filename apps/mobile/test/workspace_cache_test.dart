// WSP-2: namespaced, encrypted workspace cache and its purge.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/data/branch_preference_store.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

const _env = 'http://10.0.2.2:3000/api';

CacheContext _ctx(
  String company, {
  String user = 'u1',
  String branch = '1',
  int generation = 0,
}) => CacheContext(
  env: _env,
  userId: user,
  companyId: company,
  branch: branch,
  generation: generation,
);

void main() {
  late Directory root;
  late SecureStorageService keys;
  late int generation;
  late WorkspaceCacheStore store;

  WorkspaceCacheStore newStore() => WorkspaceCacheStore(
    root: () async => root,
    keys: keys,
    currentGeneration: () => generation,
    // Host SQLite has no SQLCipher; the device test proves encryption.
    requireCipher: false,
  );

  setUp(() async {
    root = await Directory.systemTemp.createTemp('wsp2-');
    FlutterSecureStorage.setMockInitialValues({});
    keys = SecureStorageService();
    generation = 0;
    store = newStore();
  });

  tearDown(() async {
    await store.close();
    if (await root.exists()) await root.delete(recursive: true);
  });

  test('main.dart installs the real cache and finishes pending purges '
      'before runApp', () {
    final main = File('lib/main.dart').readAsStringSync();
    final pending = main.indexOf('await purge.completePending();');
    final runApp = main.indexOf('runApp(');
    expect(pending, greaterThan(0));
    expect(runApp, greaterThan(pending));
    expect(
      main,
      contains('workspaceCacheStoreProvider.overrideWithValue(cacheStore)'),
    );
    expect(main, contains('workspacePurgeProvider.overrideWithValue(purge)'));
  });

  group('schema (DOMAIN-MODEL cache_entry, migration 1)', () {
    test('cache_entry has exactly the documented columns', () async {
      final db = await store.databaseFor(_env, 'u1');
      final columns =
          (await db.customSelect('PRAGMA table_info(cache_entry)').get())
              .map((r) => r.read<String>('name'))
              .toList();
      final model = File('../../docs/DOMAIN-MODEL.md').readAsStringSync();
      final row = model
          .split('\n')
          .firstWhere((line) => line.startsWith('| `cache_entry` |'));
      final documented =
          RegExp(
                r'`([a-z_]+)\??`',
              ) // "(`all` allowed)" is a note on branch_id, not a column.
              .allMatches(
                row.split('|')[2].replaceAll(RegExp(r'\([^)]*\)'), ''),
              )
              .map((m) => m.group(1)!)
              .toList();
      expect(columns, documented);
      // OFF-1 and OFF-2: migrations 3 and 4 (approved by the user, Dec 11).
      // RON-339: migration 5 (offline_draft_event), a pin update mobile-rules.md approves.
      // RON-343: migration 6 (offline_number), a pin update mobile-rules.md approves.
      expect(db.schemaVersion, 8); // RON-359 (migration 8)
    });

    test('the key is a random 256-bit value kept in secure storage', () async {
      await store.write(_ctx('c1'), 'invoices', {'n': 1});
      final all = await const FlutterSecureStorage().readAll();
      final key = all.entries.singleWhere(
        (e) => e.key.startsWith('local_db_key.'),
      );
      expect(key.value, matches(RegExp(r'^[0-9a-f]{64}$')));
      final file = await store.databaseFile(_env, 'u1');
      expect(file.path, startsWith('${root.path}/workspace-cache/'));
      expect(await file.exists(), isTrue);
    });
  });

  group('namespacing (P03)', () {
    test(
      'rows are read only for the exact env, user, company and branch',
      () async {
        await store.write(_ctx('c1'), 'invoices', {'who': 'c1/1'});
        await store.write(_ctx('c1', branch: '2'), 'invoices', {'who': 'c1/2'});
        await store.write(_ctx('c1', branch: 'all'), 'invoices', {
          'who': 'c1/all',
        });
        await store.write(_ctx('c2'), 'invoices', {'who': 'c2/1'});
        await store.write(_ctx('c1', user: 'u2'), 'invoices', {'who': 'u2'});

        expect(await store.read(_ctx('c1'), 'invoices'), {'who': 'c1/1'});
        expect(await store.read(_ctx('c1', branch: '2'), 'invoices'), {
          'who': 'c1/2',
        });
        expect(await store.read(_ctx('c1', branch: 'all'), 'invoices'), {
          'who': 'c1/all',
        });
        expect(await store.read(_ctx('c2'), 'invoices'), {'who': 'c2/1'});
        expect(await store.read(_ctx('c3'), 'invoices'), isNull);
        // Another environment is another namespace.
        expect(
          await store.read(
            const CacheContext(
              env: 'https://other.example',
              userId: 'u1',
              companyId: 'c1',
              branch: '1',
              generation: 0,
            ),
            'invoices',
          ),
          isNull,
        );
        // Each user has a separate database file.
        expect(
          (await store.databaseFile(_env, 'u1')).path,
          isNot((await store.databaseFile(_env, 'u2')).path),
        );
      },
    );

    test('an expired entry reads as nothing', () async {
      await store.write(
        _ctx('c1'),
        'invoices',
        {'n': 1},
        expiresAt: DateTime.now().subtract(const Duration(seconds: 1)),
      );
      expect(await store.read(_ctx('c1'), 'invoices'), isNull);
    });

    test('a write from an earlier context generation is refused', () async {
      generation = 3;
      expect(
        await store.write(_ctx('c1', generation: 2), 'invoices', 1),
        isFalse,
      );
      expect(await store.read(_ctx('c1', generation: 3), 'invoices'), isNull);
      expect(
        await store.write(_ctx('c1', generation: 3), 'invoices', 1),
        isTrue,
      );
    });

    test('PDFs live in a directory per context', () async {
      final a = await store.pdfDirectory(_ctx('c1'));
      final b = await store.pdfDirectory(_ctx('c1', branch: '2'));
      final c = await store.pdfDirectory(_ctx('c1', user: 'u2'));
      expect({a.path, b.path, c.path}, hasLength(3));
    });
  });

  group('purge', () {
    test("a context purge removes only that context's rows and PDFs", () async {
      await store.write(_ctx('c1'), 'invoices', 1);
      await store.write(_ctx('c2'), 'invoices', 2);
      final pdf = File('${(await store.pdfDirectory(_ctx('c1'))).path}/a.pdf')
        ..writeAsStringSync('%PDF');
      final otherPdf = File(
        '${(await store.pdfDirectory(_ctx('c2'))).path}/b.pdf',
      )..writeAsStringSync('%PDF');

      await WorkspacePurge(store, keys).purgeContext(_ctx('c1'));

      expect(await store.read(_ctx('c1'), 'invoices'), isNull);
      expect(pdf.existsSync(), isFalse);
      expect(await store.read(_ctx('c2'), 'invoices'), 2);
      expect(otherPdf.existsSync(), isTrue);
    });

    test("a user purge removes the database, its key and every PDF", () async {
      await store.write(_ctx('c1'), 'invoices', 1);
      final pdf = File('${(await store.pdfDirectory(_ctx('c1'))).path}/a.pdf')
        ..writeAsStringSync('%PDF');
      await store.write(_ctx('c1', user: 'u2'), 'invoices', 2);

      await WorkspacePurge(store, keys).purgeUser('u1', env: _env);

      expect(await (await store.databaseFile(_env, 'u1')).exists(), isFalse);
      expect(pdf.existsSync(), isFalse);
      final all = await const FlutterSecureStorage().readAll();
      expect(
        all.keys.where((k) => k.startsWith('local_db_key.')),
        hasLength(1),
      );
      expect(await store.read(_ctx('c1', user: 'u2'), 'invoices'), 2);
      // A fresh database for the same user starts empty.
      expect(await store.read(_ctx('c1'), 'invoices'), isNull);
    });

    test('an interrupted purge is finished at the next start (AC4)', () async {
      await store.write(_ctx('c1'), 'invoices', 1);
      // Recorded, then the app was killed before it ran.
      await WorkspacePurge(store, keys).recordUserPurge('u1', env: _env);
      await store.close();

      // Next start: a new store and purge service, before any screen.
      store = newStore();
      final purge = WorkspacePurge(store, keys);
      expect(await purge.hasPending, isTrue);
      await purge.completePending();

      expect(await purge.hasPending, isFalse);
      expect(await (await store.databaseFile(_env, 'u1')).exists(), isFalse);
      expect(await store.read(_ctx('c1'), 'invoices'), isNull);
    });
  });

  group('wired into the app', () {
    late _StubAdapter adapter;
    late Dio dio;
    late WorkspaceInterceptor workspace;
    late ContextGenerationInterceptor contexts;

    setUp(() {
      workspace = WorkspaceInterceptor();
      contexts = ContextGenerationInterceptor();
      adapter = _StubAdapter();
      dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
        ..httpClientAdapter = adapter
        ..interceptors.add(workspace)
        ..interceptors.add(contexts);
      generation = 0;
      store = WorkspaceCacheStore(
        root: () async => root,
        keys: keys,
        currentGeneration: () => contexts.generation,
        requireCipher: false,
      );
    });

    ProviderContainer container({UserModel? user, AuthRepository? auth}) {
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(dio),
          workspaceInterceptorProvider.overrideWithValue(workspace),
          contextGenerationInterceptorProvider.overrideWithValue(contexts),
          branchPreferenceStoreProvider.overrideWithValue(
            BranchPreferenceStore.memory(),
          ),
          workspaceCacheStoreProvider.overrideWithValue(store),
          workspacePurgeProvider.overrideWithValue(WorkspacePurge(store, keys)),
          if (user != null) currentUserProvider.overrideWithValue(user),
          if (auth != null) authRepositoryProvider.overrideWithValue(auth),
        ],
      );
      addTearDown(c.dispose);
      return c;
    }

    Future<(ProviderContainer, Workspace)> readyInFirm() async {
      adapter.firm();
      final c = container(
        user: const UserModel(id: 'u1', name: 'U', email: 'u@x.test'),
      );
      expect(
        await c.read(workspaceControllerProvider.future),
        isA<ChooseCompany>(),
      );
      final controller = c.read(workspaceControllerProvider.notifier);
      await controller.chooseCompany('firm');
      controller.chooseBranch(1);
      return (c, c.read(currentWorkspaceProvider)!);
    }

    Future<void> cacheFor(Workspace ws, String marker) async {
      final ctx = CacheContext.of(ws, env: _env);
      expect(await store.write(ctx, 'invoices', {'marker': marker}), isTrue);
      File(
        '${(await store.pdfDirectory(ctx)).path}/doc.pdf',
      ).writeAsStringSync(marker);
    }

    Future<bool> pdfExists(Workspace ws) async {
      final dir = Directory(
        (await store.pdfDirectory(CacheContext.of(ws, env: _env))).path,
      );
      return File('${dir.path}/doc.pdf').existsSync();
    }

    test(
      'a seller switch purges the context left before the new one is ready',
      () async {
        final (c, firm) = await readyInFirm();
        await cacheFor(firm, 'firm');
        final outcome = await c
            .read(workspaceControllerProvider.notifier)
            .switchTo('client');
        expect(outcome, SwitchOutcome.chooseBranch);
        expect(
          await store.read(CacheContext.of(firm, env: _env), 'invoices'),
          isNull,
        );
        expect(await pdfExists(firm), isFalse);
      },
    );

    test('a branch switch purges the branch left', () async {
      final (c, firm) = await readyInFirm();
      await cacheFor(firm, 'branch 1');
      expect(
        await c
            .read(workspaceControllerProvider.notifier)
            .switchTo('firm', branchId: 2),
        SwitchOutcome.switched,
      );
      expect(
        await store.read(CacheContext.of(firm, env: _env), 'invoices'),
        isNull,
      );
    });

    test(
      'a refused switch keeps the cache of the context the app stays in',
      () async {
        adapter.refuseSwitch = true;
        final (c, firm) = await readyInFirm();
        await cacheFor(firm, 'firm');
        expect(
          await c.read(workspaceControllerProvider.notifier).switchTo('client'),
          SwitchOutcome.denied,
        );
        expect(await store.read(CacheContext.of(firm, env: _env), 'invoices'), {
          'marker': 'firm',
        });
      },
    );

    test(
      'losing server access to the workspace purges it before reselection',
      () async {
        final (c, firm) = await readyInFirm();
        await cacheFor(firm, 'firm');
        adapter.rejectWorkspace = true;
        await expectLater(
          dio.get<Object?>('/v1/invoices'),
          throwsA(isA<DioException>()),
        );
        adapter.rejectWorkspace = false;
        await c.read(workspaceControllerProvider.future);
        expect(
          await store.read(CacheContext.of(firm, env: _env), 'invoices'),
          isNull,
        );
        expect(await pdfExists(firm), isFalse);
      },
    );

    test('leaving the workspace to choose again purges it', () async {
      final (c, firm) = await readyInFirm();
      await cacheFor(firm, 'firm');
      c.read(workspaceControllerProvider.notifier).switchWorkspace();
      await c.read(workspaceControllerProvider.future);
      expect(
        await store.read(CacheContext.of(firm, env: _env), 'invoices'),
        isNull,
      );
    });

    test(
      'user A signs out, user B signs in: nothing of A is visible (AC3)',
      () async {
        final auth = _FakeAuth();
        adapter.firm();
        final c = container(auth: auth);
        auth.session = _session('a');
        expect((await c.read(authStateProvider.future))?.user.id, 'a');
        final controller = c.read(workspaceControllerProvider.notifier);
        await c.read(workspaceControllerProvider.future);
        await controller.chooseCompany('firm');
        controller.chooseBranch(1);
        final a = c.read(currentWorkspaceProvider)!;
        expect(a.userId, 'a');
        await cacheFor(a, 'A secret');
        final aFile = await store.databaseFile(_env, 'a');
        expect(await aFile.exists(), isTrue);

        await c.read(authStateProvider.notifier).signOut();
        // Cache: A's database, key and PDFs are gone.
        expect(await aFile.exists(), isFalse);
        expect(await pdfExists(a), isFalse);
        // In memory: no workspace and no user.
        expect(c.read(currentWorkspaceProvider), isNull);
        expect(c.read(currentUserProvider), isNull);

        auth.session = _session('b');
        await c
            .read(authStateProvider.notifier)
            .signIn(email: 'b@x.test', password: 'x');
        expect(c.read(currentUserProvider)?.id, 'b');
        await c.read(workspaceControllerProvider.future);
        await controller.chooseCompany('firm');
        controller.chooseBranch(1);
        final b = c.read(currentWorkspaceProvider)!;
        expect(b.userId, 'b');
        // B's view of the very same company and branch has nothing of A.
        expect(
          await store.read(CacheContext.of(b, env: _env), 'invoices'),
          isNull,
        );
        expect(await pdfExists(b), isFalse);
        // And A's context cannot be read back either.
        expect(
          await store.read(CacheContext.of(a, env: _env), 'invoices'),
          isNull,
        );
      },
    );

    test(
      'a sign-in first finishes a purge an earlier sign-out left pending',
      () async {
        final auth = _FakeAuth();
        final c = container(auth: auth);
        await store.write(_ctx('c1', user: 'a'), 'invoices', 1);
        await WorkspacePurge(store, keys).recordUserPurge('a', env: _env);
        auth.session = null;
        await c.read(authStateProvider.future);
        auth.session = _session('b');
        await c
            .read(authStateProvider.notifier)
            .signIn(email: 'b@x.test', password: 'x');
        expect(await WorkspacePurge(store, keys).hasPending, isFalse);
        expect(await (await store.databaseFile(_env, 'a')).exists(), isFalse);
      },
    );
  });
}

SessionModel _session(String id) => SessionModel.fromJson({
  'session': {
    'id': 's-$id',
    'token': 't',
    'userId': id,
    'expiresAt': '2099-01-01T00:00:00.000Z',
  },
  'user': {'id': id, 'name': id, 'email': '$id@x.test'},
});

class _FakeAuth implements AuthRepository {
  SessionModel? session;

  @override
  Future<SessionModel?> getSession() async => session;

  @override
  Future<SessionModel?> signIn({
    required String email,
    required String password,
  }) async => session;

  @override
  Future<void> signOut() async => session = null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _StubAdapter implements HttpClientAdapter {
  var _active = 'firm';
  bool refuseSwitch = false;
  bool rejectWorkspace = false;

  void firm() => _active = 'firm';

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  Map<String, dynamic> _company(String id, {bool home = false}) => {
    'id': id,
    'name': 'Company $id',
    'tradeName': null,
    'isHome': home,
    'isArchived': false,
    'canEnter': true,
    'invoiceCount': 0,
  };

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    if (path.endsWith('/client-workspaces')) {
      return _json({
        'canSelectClients': true,
        'homeCompanyId': 'firm',
        'activeCompanyId': null,
        'selectorPolicy': {
          'visible': true,
          'mode': 'firm_admin',
          'activeClientCount': 1,
        },
        'firm': {'id': 'firm', 'name': 'Firm', 'enabled': true},
        'workspaces': [_company('firm', home: true), _company('client')],
      });
    }
    if (path.endsWith('/client-workspaces/switch')) {
      if (refuseSwitch) {
        return _json({
          'message': 'You do not have access to this client workspace.',
        }, status: 403);
      }
      _active = (options.data as Map)['companyId'] as String;
      return _json({'companyId': _active});
    }
    if (path.endsWith('/branch-workspaces')) {
      return _json({
        'companyId': _active,
        'isAdmin': true,
        'assignedBranchId': null,
        'branches': [
          for (final id in _active == 'firm' ? [1, 2] : [5, 6])
            {
              'id': id,
              'name': 'B$id',
              'code': '0000$id',
              'isHeadOffice': id == 1 || id == 5,
            },
        ],
      });
    }
    if (rejectWorkspace) {
      return _json({
        'message': 'Workspace changed. Reload before continuing.',
      }, status: 403);
    }
    return _json({'ok': true});
  }

  @override
  void close({bool force = false}) {}
}
