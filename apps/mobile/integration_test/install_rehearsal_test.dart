// REL-3, phases 2 and 3 of the device rehearsal (guide §11, M20). Not part
// of `flutter test`. REL3_PHASE selects the phase:
//
// - `upgrade`: run on build N+1 installed over build N after
//   `install_rehearsal_capture_test.dart` (no uninstall in between). The
//   install guard sees an upgrade; the session, the encrypted database, its
//   cache rows and the captured draft are intact.
// - `reinstall`: run after an uninstall. Nothing of the earlier install is
//   readable (the guard wipes what the iOS Keychain kept); signing in shows
//   the server's data, no drafts (a new phone), and creates no terminal or
//   series.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile/app.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/install_guard.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _phase = String.fromEnvironment('REL3_PHASE');
const _draft = String.fromEnvironment('REL3_DRAFT');
const _env = String.fromEnvironment('REL3_ENV');
const _user = String.fromEnvironment('REL3_USER');

/// `off`: the reinstall phase checks only the device (no sandbox needed).
const _server = String.fromEnvironment('REL3_SERVER', defaultValue: 'on');

typedef _Entry = ({String method, String path, int? status, String outcome});

class _NetworkLog extends Interceptor {
  final entries = <_Entry>[];

  void _add(RequestOptions o, int? status, String outcome) => entries.add((
    method: o.method,
    path: o.uri.path,
    status: status,
    outcome: outcome,
  ));

  @override
  void onResponse(Response<dynamic> r, ResponseInterceptorHandler handler) {
    _add(r.requestOptions, r.statusCode, 'ok');
    handler.next(r);
  }

  @override
  void onError(DioException e, ErrorInterceptorHandler handler) {
    _add(e.requestOptions, e.response?.statusCode, e.type.name);
    handler.next(e);
  }

  Iterable<_Entry> to(String suffix) =>
      entries.where((e) => e.path.endsWith(suffix));
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final skip = _baseUrl.isEmpty || credentialsPath.isEmpty;

  Map<String, dynamic> role(String name) =>
      ((jsonDecode(File(credentialsPath).readAsStringSync())
                  as Map<String, dynamic>)['accounts']
              as List)
          .cast<Map<String, dynamic>>()
          .firstWhere((item) => item['role'] == name);

  // No tearDownAll wipe: a rehearsal leaves its data for the next phase.

  var network = _NetworkLog();

  // The device network log for the record: method, path and status only.
  tearDown(() {
    for (final e in network.entries) {
      // ignore: avoid_print
      print('NET ${e.method} ${e.path} ${e.status ?? '-'} ${e.outcome}');
    }
  });

  Future<void> launch(WidgetTester tester, {bool wipe = false}) async {
    if (wipe) await const FlutterSecureStorage().deleteAll();
    final storage = SecureStorageService();
    final client = await createApiClient(storage);
    // As main.dart: the operation_record lives in the workspace store.
    final store = WorkspaceCacheStore(
      root: appCacheRoot,
      keys: storage,
      currentGeneration: () => client.contextGenerationInterceptor.generation,
    );
    network = _NetworkLog();
    client.dio.interceptors.insert(0, network);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sharedPreferencesProvider.overrideWithValue(prefs),
          workspaceCacheStoreProvider.overrideWithValue(store),
          workspacePurgeProvider.overrideWithValue(
            WorkspacePurge(store, storage),
          ),
          secureStorageProvider.overrideWithValue(storage),
          dioProvider.overrideWithValue(client.dio),
          cookieJarProvider.overrideWithValue(client.cookieJar),
          workspaceInterceptorProvider.overrideWithValue(
            client.workspaceInterceptor,
          ),
          contextGenerationInterceptorProvider.overrideWithValue(
            client.contextGenerationInterceptor,
          ),
          sessionInterceptorProvider.overrideWithValue(
            client.sessionInterceptor,
          ),
        ],
        child: const App(),
      ),
    );
    await tester.pumpAndSettle(const Duration(seconds: 1));
  }

  Future<void> until(WidgetTester tester, Finder finder) async {
    for (var i = 0; i < 160 && finder.evaluate().isEmpty; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
    await tester.pump();
    if (finder.evaluate().isEmpty) {
      final shown = find
          .byType(Text)
          .evaluate()
          .map((e) => (e.widget as Text).data)
          .whereType<String>()
          .join(' | ');
      final calls = network.entries
          .map((e) => '${e.method} ${e.path} ${e.status ?? e.outcome}')
          .join('\n');
      fail('Waited for $finder. On screen: $shown\nNetwork:\n$calls');
    }
    // Let a page transition finish, so a tap is not absorbed by it.
    await tester.pump(const Duration(milliseconds: 600));
  }

  Future<void> signIn(WidgetTester tester, String who) async {
    await until(tester, find.text('Sign in'));
    final account = role(who);
    await signInThroughScreen(
      tester,
      email: account['email'] as String,
      password: account['password'] as String,
    );
  }

  GoRouter router(WidgetTester tester) =>
      GoRouter.of(tester.element(find.byType(NavigationBar)));

  Future<InstallStart> guard() async => InstallGuard(
    preferences: await SharedPreferences.getInstance(),
    clearSecureStorage: const FlutterSecureStorage().deleteAll,
    cacheRoot: appCacheRoot,
  ).run();

  testWidgets(
    'upgrade N to N+1: drafts and caches intact and encrypted; still '
    'signed in (AC1)',
    (tester) async {
      final start = await guard();
      // ignore: avoid_print
      print('REL3 guard=$start');
      expect(start, isNot(InstallStart.fresh));
      final storage = SecureStorageService();
      final store = WorkspaceCacheStore(
        root: appCacheRoot,
        keys: storage,
        currentGeneration: () => 0,
      );
      final db = await store.databaseFor(_env, _user);
      final drafts = await (db.select(
        db.offlineDrafts,
      )..where((t) => t.offReference.equals(_draft))).get();
      expect(drafts, hasLength(1), reason: 'the draft from build N');
      expect(drafts.single.status, 'captured');
      expect(await db.select(db.cacheEntries).get(), isNotEmpty);
      expect(await db.customSelect('PRAGMA cipher_version').get(), isNotEmpty);
      final version = await db.customSelect('PRAGMA user_version').getSingle();
      expect(version.read<int>('user_version'), db.schemaVersion);
      final file = await store.databaseFile(_env, _user);
      await store.close();
      final bytes = await file.readAsBytes();
      expect(String.fromCharCodes(bytes.take(15)), isNot('SQLite format 3'));
      expect(
        utf8
            .decode(bytes, allowMalformed: true)
            .contains('REL-3 upgrade draft'),
        isFalse,
      );
      // ignore: avoid_print
      print(
        'REL3 upgrade draft=${drafts.single.offReference} '
        'status=${drafts.single.status} schema=${db.schemaVersion}',
      );

      // The app itself starts signed in: the session survived the upgrade.
      await launch(tester);
      await until(tester, find.byType(NavigationBar));
      expect(find.text('Sign in'), findsNothing);
    },
    skip: skip || _phase != 'upgrade',
    timeout: const Timeout(Duration(minutes: 5)),
  );

  testWidgets(
    'seed-keychain: what a signed-in install keeps in secure storage (the '
    'iOS Keychain outlives an uninstall)',
    (tester) async {
      final storage = SecureStorageService();
      await storage.setCookie('quanby-accounting.session_token=rel3-old-user');
      await storage.writeValue('local_db_key.rel3', 'f' * 64);
      await storage.writeValue('workspace_purge.pending', '{}');
      final kept = await const FlutterSecureStorage().readAll();
      // ignore: avoid_print
      print('REL3 seeded keys=${kept.length}');
      expect(kept.length, greaterThanOrEqualTo(3));
    },
    skip: _phase != 'seed-keychain',
  );

  testWidgets(
    'reinstall or a new phone: nothing of the earlier install is readable; '
    'sign-in shows the server data, no drafts, and creates no terminal or '
    'series (AC2, AC3)',
    (tester) async {
      final leftover = await const FlutterSecureStorage().readAll();
      final start = await guard();
      // ignore: avoid_print
      print(
        'REL3 reinstall leftoverKeys=${leftover.length} guard=$start '
        'platform=${Platform.operatingSystem}',
      );
      expect(start, InstallStart.fresh);
      expect(await const FlutterSecureStorage().readAll(), isEmpty);
      expect(
        Directory(
          '${(await appCacheRoot()).path}/workspace-cache',
        ).existsSync(),
        isFalse,
      );

      if (_server == 'off') return;
      await launch(tester);
      await until(tester, find.text('Sign in'));
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      router(tester).go('/invoices');
      await until(tester, find.textContaining('0000770001'));
      final container = ProviderScope.containerOf(
        tester.element(find.byType(App)),
      );
      final context = CacheContext.of(
        container.read(currentWorkspaceProvider)!,
      );
      expect(
        await container.read(offlineDraftStoreProvider).unsynced(context),
        0,
        reason: 'unsynced drafts stay on the old phone',
      );
      final writes = network.entries.where(
        (e) =>
            e.method != 'GET' &&
            (e.path.contains('pos-terminals') ||
                e.path.contains('branch-series') ||
                e.path.endsWith('/einvoice/branches')),
      );
      expect(writes, isEmpty, reason: 'no terminal or series is created');
      expect(
        network.entries.where(
          (e) =>
              (e.outcome != 'ok' || (e.status ?? 0) >= 400) &&
              !(e.path.endsWith('/auth/sign-in/email') && e.status == 429),
        ),
        isEmpty,
      );
    },
    skip: (skip && _server != 'off') || _phase != 'reinstall',
    timeout: const Timeout(Duration(minutes: 5)),
  );
}
