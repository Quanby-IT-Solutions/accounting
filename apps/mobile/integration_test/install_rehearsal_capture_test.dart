// REL-3, phase 1 of the device rehearsal (guide §11). Runs on build N (the
// release before the upgrade): branch staff sign in, the register is cached,
// and one offline draft is captured in the encrypted local database. The
// data is left on the device for `install_rehearsal_test.dart` (phase 2, on
// build N+1 installed over this one). Not part of `flutter test`:
//
//   flutter test integration_test/install_rehearsal_capture_test.dart \
//     -d <device> --dart-define=API_BASE_URL=... \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device>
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
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');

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

  testWidgets(
    'version N: sign in, cache the register, capture an offline draft',
    (tester) async {
      await launch(tester, wipe: true);
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      router(tester).go('/invoices');
      for (var i = 0; i < 20; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      final container = ProviderScope.containerOf(
        tester.element(find.byType(App)),
      );
      final workspace = container.read(currentWorkspaceProvider)!;
      final context = CacheContext.of(workspace);
      final tag = DateTime.now().millisecondsSinceEpoch.toRadixString(36);
      final draft = await container
          .read(offlineDraftStoreProvider)
          .capture(
            context,
            operationUuid:
                'a1b2c3d4-0000-4000-8000-${tag.padLeft(12, '0').substring(0, 12)}',
            offReference: 'OFF-REL3-$tag',
            capturedAt: DateTime.now(),
            payloadJson: jsonEncode({
              'lines': [
                {
                  'description': 'REL-3 upgrade draft',
                  'quantity': '1',
                  'unitPrice': '112.00',
                },
              ],
            }),
          );
      expect(
        await container.read(offlineDraftStoreProvider).unsynced(context),
        greaterThanOrEqualTo(1),
      );
      final store = container.read(workspaceCacheStoreProvider);
      final cached =
          await (await store.databaseFor(context.env, context.userId))
              .select(
                (await store.databaseFor(
                  context.env,
                  context.userId,
                )).cacheEntries,
              )
              .get();
      // ignore: avoid_print
      print(
        'REL3 draft=${draft.offReference} env=${context.env} '
        'user=${context.userId} cacheRows=${cached.length}',
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 5)),
  );
}
