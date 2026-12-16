// OFF-4. On-device proof of unsynced offline drafts at sign-out and user
// change (PRD D3) against a running sandbox (FND-2). Not part of
// `flutter test`. The test blocks every request in the app while it captures
// (the emulator's airplane mode can't be switched from inside a test). Start
// `pnpm --filter @repo/e2e-web sandbox` (no seed needed), push the
// credentials file, then:
//
//   flutter test integration_test/offline_sign_out_test.dart -d <device> \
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
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');

typedef _Entry = ({String method, Uri uri, int? status, String outcome});

/// Stands in for airplane mode: while [blocked], every request fails as if
/// there were no connection, and is counted.
class _Airplane extends Interceptor {
  bool blocked = false;
  int attempts = 0;

  @override
  void onRequest(RequestOptions o, RequestInterceptorHandler handler) {
    if (!blocked) return handler.next(o);
    attempts++;
    handler.reject(
      DioException(requestOptions: o, type: DioExceptionType.connectionError),
    );
  }
}

final _airplane = _Airplane();

class _NetworkLog extends Interceptor {
  /// The `mutationId` of each offline sync sent, in order.
  final syncIds = <String>[];

  final entries = <_Entry>[];

  /// Requests sent, answered or not (for a failure message).
  final sent = <String>[];

  @override
  void onRequest(RequestOptions o, RequestInterceptorHandler handler) {
    if (o.uri.path.endsWith('/offline/sync') && o.data is Map) {
      syncIds.add('${(o.data as Map)['mutationId']}');
    }
    sent.add('${o.method} ${o.uri.path}?${o.uri.query}');
    handler.next(o);
  }

  void _add(RequestOptions o, int? status, String outcome) => entries.add((
    method: o.method,
    uri: o.uri,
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

  _NetworkLog? lastNetwork;
  late _NetworkLog network;

  // The device network log for the record: method, path and status (no
  // query string, body or header, P14).
  tearDown(() {
    for (final e in lastNetwork?.entries ?? const <_Entry>[]) {
      // ignore: avoid_print
      print('NET ${e.method} ${e.uri.path} ${e.status ?? '-'} ${e.outcome}');
    }
    lastNetwork = null;
  });

  Future<ApiClient> launch(WidgetTester tester, {bool wipe = true}) async {
    if (wipe) {
      await const FlutterSecureStorage().deleteAll();
      // Like a clean install: no encrypted database left without its key.
      final root = await appCacheRoot();
      if (await root.exists()) await root.delete(recursive: true);
    }
    final storage = SecureStorageService();
    final client = await createApiClient(storage);
    network = _NetworkLog();
    lastNetwork = network;
    client.dio.interceptors.insert(0, network);
    client.dio.interceptors.insert(0, _airplane);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final store = WorkspaceCacheStore(
      root: appCacheRoot,
      keys: storage,
      currentGeneration: () => client.contextGenerationInterceptor.generation,
    );
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sharedPreferencesProvider.overrideWithValue(prefs),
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
          workspaceCacheStoreProvider.overrideWithValue(store),
          workspacePurgeProvider.overrideWithValue(
            WorkspacePurge(store, storage),
          ),
        ],
        child: const App(),
      ),
    );
    await tester.pumpAndSettle(const Duration(seconds: 1));
    return client;
  }

  ProviderContainer app(WidgetTester tester) =>
      ProviderScope.containerOf(tester.element(find.byType(App)));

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
          .map((e) => '${e.method} ${e.uri.path} ${e.status ?? e.outcome}')
          .join('\n');
      fail(
        'Waited for $finder. On screen: $shown\n'
        'access: ${app(tester).read(accessProvider)}\n'
        'sent: ${network.sent.join('\n')}\nNetwork:\n$calls',
      );
    }
  }

  /// Signs in through the screen and waits for the server's answer; tries
  /// once more only after a real 429 (the sign-in limit).
  Future<void> signIn(WidgetTester tester, String who) async {
    final account = role(who);
    for (var attempt = 0; attempt < 2; attempt++) {
      // Right after a sign-out the button shows its spinner until the
      // server's answer.
      await until(tester, find.text('Sign in'));
      final before = network.entries.length;
      Iterable<_Entry> answers() => network.entries
          .skip(before)
          .where((e) => e.uri.path.endsWith('/auth/sign-in/email'));
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Email'),
        account['email'] as String,
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Password'),
        account['password'] as String,
      );
      await tester.tap(find.text('Sign in'));
      for (var i = 0; i < 240 && answers().isEmpty; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      if (answers().where((e) => e.status == 429).isEmpty) return;
      await Future<void>.delayed(signInRetryDelay(null));
    }
  }

  void expectCleanNetwork([bool Function(_Entry)? allowed]) {
    final failures = network.entries.where(
      (e) =>
          (e.outcome != 'ok' || (e.status ?? 0) >= 400) &&
          !(e.uri.path.endsWith('/auth/sign-in/email') && e.status == 429) &&
          !(allowed?.call(e) ?? false),
    );
    expect(failures.toList(), isEmpty, reason: 'unexpected failed requests');
  }

  /// Prepares online and saves the customers (OFF-1, OFF-2).
  Future<GoRouter> prepare(WidgetTester tester) async {
    final router = GoRouter.of(tester.element(find.byType(NavigationBar)));
    router.go('/more/offline-queue/prepare');
    await until(
      tester,
      find.widgetWithText(FilledButton, 'Prepare for offline'),
    );
    // Enabled only once access and setup readiness are known (P11).
    await until(
      tester,
      find
          .ancestor(
            of: find.text('Prepare for offline'),
            matching: find.byWidgetPredicate(
              (w) => w is FilledButton && w.onPressed != null,
            ),
          )
          .hitTestable(),
    );
    // The queue page below has its own "Prepare for offline": tap the one on
    // top.
    await tester.tap(
      find.widgetWithText(FilledButton, 'Prepare for offline').hitTestable(),
    );
    await until(tester, find.text('Offline capture is ready.'));
    router.go('/more/offline-queue');
    await until(tester, find.byType(InvoiceRegisterScreen)); // RON-417
    final container = app(tester);
    for (var i = 0; i < 40; i++) {
      if ((await container.read(offlineCustomersProvider.future)).isNotEmpty) {
        break;
      }
      container.invalidate(offlineCustomersProvider);
      await tester.pump(const Duration(milliseconds: 250));
    }
    expect(await container.read(offlineCustomersProvider.future), isNotEmpty);
    await tester.pumpAndSettle();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(seconds: 2)),
    );
    await tester.pumpAndSettle();
    return router;
  }

  /// Captures one draft with every request blocked (OFF-2).
  Future<void> capture(
    WidgetTester tester,
    GoRouter router,
    String text,
  ) async {
    _airplane.blocked = true;
    // From the queue: going to the same location again would do nothing.
    router.go('/more/offline-queue');
    await until(tester, find.byType(InvoiceRegisterScreen)); // RON-417
    router.go('/more/offline-queue/new');
    await until(tester, find.byKey(const ValueKey('line-0-description')));
    await tester.enterText(
      find.byKey(const ValueKey('line-0-description')),
      text,
    );
    await tester.enterText(find.byKey(const ValueKey('line-0-quantity')), '1');
    await tester.enterText(
      find.byKey(const ValueKey('line-0-unit-price')),
      '100.00',
    );
    // RON-419: every line needs a tax treatment, chosen once here.
    final tax = find.byKey(const ValueKey('invoice-tax'));
    await tester.ensureVisible(tax);
    await tester.pumpAndSettle();
    await tester.tap(tax);
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('VATable').last);
    await tester.pumpAndSettle();
    // The editor is a lazy list: on the iPhone simulator the real keyboard
    // resizes it, so the keyboard goes first, then the button is scrolled
    // to and tapped while it is built (REL-4).
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pumpAndSettle();
    final save = find.text('Save on this device');
    await tester.scrollUntilVisible(
      save,
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(save);
    await until(tester, find.text('Saved offline'));
    // Capture times differ by at least a millisecond.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 20)),
    );
  }

  GoRouter routerOf(WidgetTester tester) =>
      GoRouter.of(tester.element(find.byType(NavigationBar)));

  /// Into a workspace after sign-in (a firm or company chooser, if shown).
  Future<void> intoWorkspace(WidgetTester tester) async {
    await until(
      tester,
      find.byWidgetPredicate(
        (w) =>
            w is NavigationBar ||
            (w is Text && (w.data == 'Continue' || w.data == 'Your firm')),
      ),
    );
    if (find.text('Your firm').evaluate().isNotEmpty) {
      await tester.tap(find.text('Your firm'));
      await until(
        tester,
        find.byWidgetPredicate(
          (w) => w is NavigationBar || (w is Text && w.data == 'Continue'),
        ),
      );
    }
    if (find.text('Continue').evaluate().isNotEmpty) {
      await tester.tap(find.text('Continue'));
    }
    await until(tester, find.byType(NavigationBar));
    await tester.pumpAndSettle();
  }

  /// Taps "Sign out" at the end of More, as a user does.
  Future<void> tapSignOut(WidgetTester tester) async {
    routerOf(tester).go('/more');
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('Sign out'),
      300,
      scrollable: find.byType(Scrollable).last,
    );
    await tester.tap(find.text('Sign out'));
    await tester.pumpAndSettle();
  }

  Future<String?> userKey() async {
    final keys = await const FlutterSecureStorage().readAll();
    return keys.keys.where((k) => k.startsWith('local_db_key.')).firstOrNull;
  }

  Iterable<_Entry> syncs() =>
      network.entries.where((e) => e.uri.path.endsWith('/offline/sync'));

  testWidgets(
    'AC1-AC3: "Keep for me" keeps A\'s draft encrypted for A; B (same '
    'phone, same company) sees and sends none of it; A signs back in and it '
    'syncs; "Discard" (confirmed twice) deletes the drafts',
    (tester) async {
      _airplane.blocked = false;
      await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.text('Sales movement')); // RON-423
      await tester.pumpAndSettle();
      final container = app(tester);
      final userA = container.read(currentWorkspaceProvider)!.userId;
      final store = container.read(workspaceCacheStoreProvider);
      var router = await prepare(tester);
      await capture(tester, router, 'OFF-4 kept');
      _airplane.blocked = false;
      final kept =
          (await container
                  .read(offlineDraftStoreProvider)
                  .toSync(
                    CacheContext.of(container.read(currentWorkspaceProvider)!),
                  ))
              .single;

      // AC1: sign-out asks, with the count; keep is the default.
      await tapSignOut(tester);
      expect(find.text('Unsynced offline drafts'), findsOneWidget);
      expect(find.textContaining('1 offline draft '), findsOneWidget);
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Keep for me'),
            )
            .autofocus,
        isTrue,
      );
      await tester.tap(find.text('Keep for me'));
      await until(tester, find.widgetWithText(TextFormField, 'Email'));
      expect(
        await (await store.databaseFile(cacheEnvironment, userA)).exists(),
        isTrue,
        reason: "A's encrypted database stays",
      );
      final keyA = await userKey();
      expect(keyA, isNotNull, reason: "A's database key stays");

      // AC2: user B on the same phone.
      await signIn(tester, 'business-admin');
      await intoWorkspace(tester);
      final userB = app(tester).read(currentWorkspaceProvider)!.userId;
      expect(userB, isNot(userA));
      routerOf(tester).go('/more/offline-queue');
      await until(tester, find.byType(InvoiceRegisterScreen)); // RON-417
      await tester.pumpAndSettle();
      expect(find.text(draftNotIssued), findsNothing);
      expect(find.textContaining('OFF-4 kept'), findsNothing);
      expect(syncs(), isEmpty, reason: "B's queue sends nothing of A's");
      expect(
        await store.unsyncedDrafts(cacheEnvironment, userB),
        0,
        reason: "B's own database holds no draft",
      );
      // B has no draft: sign-out asks nothing and removes B's data.
      await tapSignOut(tester);
      expect(find.text('Unsynced offline drafts'), findsNothing);
      await until(tester, find.widgetWithText(TextFormField, 'Email'));
      expect(
        await (await store.databaseFile(cacheEnvironment, userB)).exists(),
        isFalse,
      );
      expect(await userKey(), keyA, reason: "only A's key is left");

      // AC3: A signs back in; the draft reappears and syncs once the session
      // and workspace are resolved (sync on opening the queue).
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      await tester.pumpAndSettle();
      routerOf(tester).go('/more/offline-queue');
      // RON-417: in the Invoices tab a synced draft leaves the group.
      await until(tester, find.byType(InvoiceRegisterScreen));
      for (var i = 0; i < 80 && syncs().isEmpty; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      expect(network.syncIds, [kept.operationUuid]);
      expect(syncs().map((e) => e.status), [200]);

      // AC1, discard: a new draft, then "Discard" confirmed twice.
      router = await prepare(tester);
      await capture(tester, router, 'OFF-4 discarded');
      _airplane.blocked = false;
      await tapSignOut(tester);
      expect(find.textContaining('1 offline draft '), findsOneWidget);
      await tester.tap(find.text('Discard…'));
      await tester.pumpAndSettle();
      expect(find.text('Discard 1 offline draft?'), findsOneWidget);
      await tester.tap(find.text('Discard drafts'));
      await until(tester, find.widgetWithText(TextFormField, 'Email'));
      expect(
        await (await store.databaseFile(cacheEnvironment, userA)).exists(),
        isFalse,
      );
      expect(await userKey(), isNull);
      expect(syncs(), hasLength(1), reason: 'the discarded draft never left');
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 8)),
  );
}
