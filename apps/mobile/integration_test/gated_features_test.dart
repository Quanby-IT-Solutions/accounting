// REL-1 (guide §8, P15). On-device network capture: signed in as the
// business administrator (All branches) and as assigned-branch staff, the
// app opens every destination it shows, and not one request is a gated
// operation (`test/gated_operations.dart`); no screen offers a gated action.
// Not part of `flutter test`. Start `pnpm --filter @repo/e2e-web sandbox`,
// push the credentials file, then:
//
//   flutter test integration_test/gated_features_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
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
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../test/gated_operations.dart';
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

  tearDownAll(() async => const FlutterSecureStorage().deleteAll());

  late _NetworkLog network;

  // The device network log for the record: method, path and status only.
  tearDown(() {
    for (final e in network.entries) {
      // ignore: avoid_print
      print('NET ${e.method} ${e.path} ${e.status ?? '-'} ${e.outcome}');
    }
  });

  Future<void> launch(WidgetTester tester) async {
    await const FlutterSecureStorage().deleteAll();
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

  /// Words that would offer a gated action on screen.
  final gatedOffer = RegExp(
    r'Submit to BIR|BIR submission|Export JSON|Reserve (official )?numbers?|'
    r'Reserve block|CWT correction|Subscription|Second approver|'
    r'Stock movement|Record payment|Record collection',
    caseSensitive: false,
  );

  /// Opens every destination the signed-in account is shown, waiting for
  /// each screen's reads; returns the paths opened.
  Future<List<String>> walk(WidgetTester tester) async {
    final container = ProviderScope.containerOf(
      tester.element(find.byType(App)),
    );
    final access = container.read(accessProvider).value!;
    final opened = <String>[];
    for (final destination in shellDestinations) {
      if (!destination.visible(access)) continue;
      router(tester).go(destination.path);
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      opened.add(destination.path);
      final offers = find
          .byType(Text)
          .evaluate()
          .map((e) => (e.widget as Text).data ?? '')
          .where(gatedOffer.hasMatch)
          .toList();
      expect(offers, isEmpty, reason: destination.path);
    }
    return opened;
  }

  void expectNoGatedCall() {
    final gated = [
      for (final e in network.entries)
        if (gatedOperationFor(e.method, e.path) case final op?)
          '${e.method} ${e.path} (${op.procedure})',
    ];
    expect(gated, isEmpty, reason: 'gated operations were called');
    // ignore: avoid_print
    print('GATED 0 of ${network.entries.length} requests');
    for (final e in network.entries) {
      if (e.outcome != 'ok' || (e.status ?? 0) >= 400) {
        // ignore: avoid_print
        print('NON2XX ${e.method} ${e.path} ${e.status ?? e.outcome}');
      }
    }
  }

  for (final who in ['business-admin', 'branch-staff']) {
    testWidgets(
      '$who: every destination opens with zero calls to a gated operation '
      '(AC1, AC2)',
      (tester) async {
        await launch(tester);
        await signIn(tester, who);
        if (who == 'business-admin') {
          await until(tester, find.text('All branches'));
          await tester.tap(find.text('All branches'));
          await tester.pumpAndSettle();
          await tester.tap(find.text('Continue'));
        }
        await until(tester, find.byType(NavigationBar));
        final opened = await walk(tester);
        // ignore: avoid_print
        print('OPENED ${opened.length}: ${opened.join(' ')}');
        // Every destination this account is shown (9 for staff, 16 for the
        // administrator in the sandbox).
        expect(opened, isNotEmpty);
        expectNoGatedCall();
      },
      skip: skip,
      timeout: const Timeout(Duration(minutes: 6)),
    );
  }
}
