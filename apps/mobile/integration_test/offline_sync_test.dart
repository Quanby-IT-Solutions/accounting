// OFF-3. On-device proof of syncing offline drafts and reviewing the
// outcomes against a running sandbox (FND-2). Not part of `flutter test`. The test blocks every request
// in the app while it captures and restarts (the emulator's airplane mode
// can't be switched from inside a test). Start
// `pnpm --filter @repo/e2e-web sandbox` (no seed needed), push the
// credentials file, then:
//
//   flutter test integration_test/offline_draft_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device> \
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
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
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

const _invoiceGrants = {
  '/accounting/sales-invoice',
  '/accounting/sales-invoice-official-receipt',
};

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

  /// The business administrator, to set branch staff's page grants.
  Future<(Dio, Options)> administrator() async {
    final dio = Dio(
      BaseOptions(
        baseUrl: _baseUrl,
        headers: {'Origin': Uri.parse(_baseUrl).origin},
        validateStatus: (_) => true,
      ),
    );
    final who = role('business-admin');
    Future<Response<dynamic>> signIn() => dio.post<dynamic>(
      ApiConstants.signIn,
      data: {'email': who['email'], 'password': who['password']},
    );
    var response = await signIn();
    if (response.statusCode == 429) {
      final wait =
          int.tryParse(response.headers.value('x-retry-after') ?? '') ?? 60;
      await Future<void>.delayed(Duration(seconds: wait + 1));
      response = await signIn();
    }
    expect(response.statusCode, 200);
    final cookie = response.headers['set-cookie']!
        .firstWhere((v) => v.startsWith('quanby-accounting.session_token='))
        .split(';')
        .first;
    return (
      dio,
      Options(headers: {'Cookie': cookie}, validateStatus: (_) => true),
    );
  }

  /// Runs [body] with branch staff's grants set by [change], then restores
  /// them exactly.
  Future<void> withStaffRoutes(
    Set<String> Function(Set<String> original) change,
    Future<void> Function() body,
  ) async {
    final (admin, asAdmin) = await administrator();
    final users = (await admin.get<dynamic>(
      '${ApiConstants.versionedUrl}/users',
      options: asAdmin,
    )).data;
    final list =
        (users is Map
                ? (users['data'] ?? users['users'] ?? users['items'])
                : users)
            as List;
    final staff = list.cast<Map<String, dynamic>>().firstWhere(
      (u) => u['email'] == role('branch-staff')['email'],
    );
    final original = (staff['allowedRoutes'] as List).cast<String>().toSet();
    Future<void> set(Set<String> routes) async {
      final patched = await admin.patch<dynamic>(
        '${ApiConstants.versionedUrl}/users/${staff['id']}',
        data: {'allowedRoutes': routes.toList()},
        options: asAdmin,
      );
      expect(patched.statusCode, 200, reason: '${patched.data}');
    }

    await set(change(original));
    try {
      await body();
    } finally {
      await set(original);
      await admin.post<dynamic>(
        ApiConstants.signOut,
        data: const {},
        options: asAdmin,
      );
    }
  }

  /// Prepares online and saves the customers (OFF-1, OFF-2).
  Future<GoRouter> prepare(WidgetTester tester) async {
    final router = GoRouter.of(tester.element(find.byType(NavigationBar)));
    router.go('/more/offline-queue/prepare');
    await until(
      tester,
      find.widgetWithText(FilledButton, 'Prepare for offline'),
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Prepare for offline'));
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
    final save = find.widgetWithText(FilledButton, 'Save on this device');
    await tester.ensureVisible(save);
    await tester.pumpAndSettle();
    await tester.tap(save);
    await until(tester, find.text('Saved offline'));
    // Capture times differ by at least a millisecond.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 20)),
    );
  }

  testWidgets(
    'AC1, AC4: back online, opening the queue sends each draft once with its '
    'original UUID and payload in capture order; each shows its server draft '
    'and reference, still a draft, and opens the server draft for review',
    (tester) async {
      _airplane.blocked = false;
      final client = await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.text('Sales movement')); // RON-423
      await tester.pumpAndSettle();
      final router = await prepare(tester);
      await capture(tester, router, 'OFF-3 first');
      await capture(tester, router, 'OFF-3 second');
      expect(network.syncIds, isEmpty);

      final container = app(tester);
      final workspace = container.read(currentWorkspaceProvider)!;
      final captured = await container
          .read(offlineDraftStoreProvider)
          .toSync(CacheContext.of(workspace));
      expect(captured, hasLength(2));

      // Back online: "Sync now" (manual; the AC6 test proves sync on open).
      _airplane.blocked = false;
      router.go('/more/offline-queue');
      await until(tester, find.text('Sync now (2)'));
      await tester.tap(find.text('Sync now (2)'));
      // RON-417: synced drafts leave the group.
      final group = find.text('Waiting to sync');
      for (var i = 0; i < 160 && group.evaluate().isNotEmpty; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      expect(group, findsNothing);
      expect(network.syncIds, captured.map((d) => d.operationUuid).toList());
      final posts = network.entries.where(
        (e) => e.uri.path.endsWith('/offline/sync'),
      );
      expect(posts.map((e) => '${e.method} ${e.status}'), [
        'POST 200',
        'POST 200',
      ]);

      final rows = await container
          .read(offlineDraftStoreProvider)
          .list(CacheContext.of(workspace));
      expect(rows.map((r) => r.status).toSet(), {'synced'});
      for (final row in rows) {
        expect(row.serverRecordId, isNotNull);
        final invoice = await client.dio.get<dynamic>(
          '${ApiConstants.salesInvoices}/${row.serverRecordId}',
        );
        expect((invoice.data as Map)['status'], 'draft');
        expect(find.text(row.offReference), findsNothing); // RON-417
      }
      expect(find.text(draftNotIssued), findsNothing); // RON-417

      router.go('/invoices/${rows.first.serverRecordId}'); // RON-417
      // The server draft's detail (owner decision): still a draft.
      await until(tester, find.text('Invoice: Draft'));
      expectCleanNetwork();
      // Sign out, as a user would: the purge removes this user's database
      // and its key together (the next test starts clean).
      await container.read(authStateProvider.notifier).signOut();
      await until(tester, find.widgetWithText(TextFormField, 'Email'));
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 7)),
  );

  testWidgets(
    'AC6: with the invoice grants removed after capture, sync gets 403 '
    '(audited) and the draft stays failed and visible for review',
    (tester) async {
      _airplane.blocked = false;
      await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.text('Sales movement')); // RON-423
      await tester.pumpAndSettle();
      final router = await prepare(tester);
      await capture(tester, router, 'OFF-3 denied');
      _airplane.blocked = false;
      await withStaffRoutes(
        (original) => {...original}..removeAll(_invoiceGrants),
        () async {
          // Reopen the app (session kept): the workspace is resolved again,
          // as on resume, then the queue syncs on open.
          await tester.pumpWidget(const SizedBox());
          await tester.pumpAndSettle();
          await launch(tester, wipe: false);
          // The grant change ended the session: sign in again, the same
          // user (the drafts are kept; only sign-out purges).
          final email = find.widgetWithText(TextFormField, 'Email');
          for (var i = 0; i < 40 && email.evaluate().isEmpty; i++) {
            if (find.byType(NavigationBar).evaluate().isNotEmpty) break;
            await tester.pump(const Duration(milliseconds: 250));
          }
          if (email.evaluate().isNotEmpty) await signIn(tester, 'branch-staff');
          await until(tester, find.byType(NavigationBar));
          await tester.pumpAndSettle();
          GoRouter.of(
            tester.element(find.byType(NavigationBar)),
          ).go('/more/offline-queue');
          await until(tester, find.textContaining('can’t create invoices'));
          final container = app(tester);
          final rows = await container
              .read(offlineDraftStoreProvider)
              .list(CacheContext.of(container.read(currentWorkspaceProvider)!));
          expect(rows.single.status, 'failed');
          expect(find.text(draftNotIssued), findsOneWidget);
          expect(
            find.widgetWithText(OutlinedButton, 'Edit as new draft'),
            findsOneWidget,
          );
          expect(
            network.entries
                .where((e) => e.uri.path.endsWith('/offline/sync'))
                .map((e) => e.status),
            [403],
          );
          expectCleanNetwork(
            (e) =>
                (e.uri.path.endsWith('/offline/sync') ||
                    e.uri.path.endsWith('/invoice-reports') ||
                    // The grants are gone: the queue's customer refresh and
                    // setup readiness are refused too, as they should be.
                    e.uri.path.endsWith('/workspace-data/customers') ||
                    e.uri.path.endsWith('/setup/state')) &&
                e.status == 403,
          );
        },
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 6)),
  );
}
