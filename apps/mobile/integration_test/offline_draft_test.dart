// OFF-2. On-device proof of capturing an offline draft against a running
// sandbox (FND-2). Not part of `flutter test`. The test blocks every request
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
  final entries = <_Entry>[];

  /// Requests sent, answered or not (for a failure message).
  final sent = <String>[];

  @override
  void onRequest(RequestOptions o, RequestInterceptorHandler handler) {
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
    if (wipe) await const FlutterSecureStorage().deleteAll();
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

  testWidgets(
    'AC1, AC2, AC4: prepared online, a draft is captured with no network: '
    'the offline_draft row (UUID, OFF reference, hash, capture time) is in '
    'the encrypted database before the screen confirms; after an app '
    'restart with no network it is still there with the same reference; it '
    'reads "Draft – not issued"',
    (tester) async {
      _airplane.blocked = false;
      await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.text('Sales movement')); // RON-423
      await tester.pumpAndSettle();
      final router = GoRouter.of(tester.element(find.byType(NavigationBar)));

      // Online: prepare, then open the queue so the customers are saved.
      router.go('/more/offline-queue/prepare');
      await until(
        tester,
        find.widgetWithText(FilledButton, 'Prepare for offline'),
      );
      await tester.tap(
        find.widgetWithText(FilledButton, 'Prepare for offline'),
      );
      await until(tester, find.text('Offline capture is ready.'));
      router.go('/more/offline-queue');
      await until(tester, find.byType(InvoiceRegisterScreen)); // RON-417
      final container = app(tester);
      for (var i = 0; i < 40; i++) {
        if ((await container.read(
          offlineCustomersProvider.future,
        )).isNotEmpty) {
          break;
        }
        container.invalidate(offlineCustomersProvider);
        await tester.pump(const Duration(milliseconds: 250));
      }
      expect(await container.read(offlineCustomersProvider.future), isNotEmpty);

      // Let the queue page's own requests (setup readiness) finish first.
      await tester.pumpAndSettle();
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(seconds: 2)),
      );
      await tester.pumpAndSettle();
      // No network from here.
      _airplane.blocked = true;
      final before = network.entries.length;
      router.go('/more/offline-queue/new');
      await until(tester, find.byKey(const ValueKey('line-0-description')));
      await tester.enterText(
        find.byKey(const ValueKey('line-0-description')),
        'OFF-2 device item',
      );
      await tester.enterText(
        find.byKey(const ValueKey('line-0-quantity')),
        '2',
      );
      await tester.enterText(
        find.byKey(const ValueKey('line-0-unit-price')),
        '150.00',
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
      final workspace = container.read(currentWorkspaceProvider)!;
      final rows = await container
          .read(offlineDraftStoreProvider)
          .list(CacheContext.of(workspace));
      final row = rows.single;
      expect(row.status, 'captured');
      expect(
        row.offReference,
        formatOfflineReference(row.createdAt, row.operationUuid),
      );
      expect(row.payloadHash, isNotEmpty);
      expect(find.textContaining(row.offReference), findsOneWidget);
      expect(find.text(draftNotIssued), findsOneWidget);
      // Capture asked the server for nothing.
      expect(network.entries.length, before);
      expect(_airplane.attempts, 0);
      final reference = row.offReference;

      // Restart with no network: the app is opened again (secure storage and
      // files kept). The session check can't answer offline (P01: retry),
      // so the draft is read from the reopened encrypted database.
      await tester.pumpWidget(const SizedBox());
      await tester.pumpAndSettle();
      await launch(tester, wipe: false);
      final store = app(tester).read(offlineDraftStoreProvider);
      final again = await store.list(CacheContext.of(workspace));
      expect(again.map((r) => r.offReference), [reference]);

      // The network is back: the queue lists the same draft.
      _airplane.blocked = false;
      await tester.pumpWidget(const SizedBox());
      await tester.pumpAndSettle();
      await launch(tester, wipe: false);
      await until(tester, find.byType(NavigationBar));
      await tester.pumpAndSettle();
      GoRouter.of(
        tester.element(find.byType(NavigationBar)),
      ).go('/more/offline-queue');
      await until(tester, find.textContaining(reference));
      expect(find.text(draftNotIssued), findsOneWidget);
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 6)),
  );

  testWidgets(
    'AC5: without invoice.draft.write capture is refused locally, and the '
    'server rejects a forced sync of an offline draft with 403 (audited)',
    (tester) async {
      _airplane.blocked = false;
      await withStaffRoutes(
        (original) => {...original}..removeAll(_invoiceGrants),
        () async {
          final client = await launch(tester);
          await signIn(tester, 'branch-staff');
          await until(tester, find.byType(NavigationBar));
          await tester.pumpAndSettle();
          GoRouter.of(
            tester.element(find.byType(NavigationBar)),
          ).go('/more/offline-queue/new');
          await until(tester, find.textContaining('Offline capture is off'));
          expect(
            find.widgetWithText(FilledButton, 'Save on this device'),
            findsNothing,
          );
          final workspace = app(tester).read(currentWorkspaceProvider)!;
          final createdAt = canonicalInstant(DateTime.now());
          final uuid = newOperationUuid();
          final forced = await client.dio.post<dynamic>(
            '${ApiConstants.versionedUrl}/offline/sync',
            data: {
              'companyId': workspace.companyId,
              'mutationId': uuid,
              'kind': 'sales-draft',
              'createdAt': createdAt,
              'offlineReference': formatOfflineReference(createdAt, uuid),
              'payload': offlinePayload(
                companyId: workspace.companyId,
                branchId: workspace.branchId!,
                customerId: 1,
                capturedAt: DateTime.parse(createdAt),
                lines: const [
                  OfflineLine(
                    description: 'forced',
                    quantity: '1',
                    unitPrice: '1.00',
                  ),
                ],
              ),
            },
            options: Options(validateStatus: (_) => true),
          );
          expect(forced.statusCode, 403);
          expectCleanNetwork(
            (e) =>
                (e.uri.path.endsWith('/offline/sync') ||
                    e.uri.path.endsWith('/invoice-reports')) &&
                e.status == 403,
          );
        },
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
