// COL-2. On-device proof of a charge invoice's payments and receipts against
// a running sandbox (FND-2). Not part of `flutter test`. Start
// `pnpm --filter @repo/e2e-web sandbox`, seed it with
// `node apps/mobile/integration_test/support/collection_history_seed.mjs`
// (it prints the COL2_* dart-defines), push the credentials file, then:
//
//   flutter test integration_test/collection_history_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device> \
//     <the COL2_* defines>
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
import 'package:mobile/core/format/money.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _invoiceId = int.fromEnvironment('COL2_INVOICE_ID');
const _paymentId = int.fromEnvironment('COL2_PAYMENT_ID');
const _balanceAfter = String.fromEnvironment('COL2_BALANCE_AFTER');

typedef _Entry = ({String method, Uri uri, int? status, String outcome});

class _NetworkLog extends Interceptor {
  final entries = <_Entry>[];

  /// Requests sent, answered or not (for a failure message).
  final sent = <String>[];

  @override
  void onRequest(RequestOptions o, RequestInterceptorHandler handler) {
    sent.add('${o.method} ${o.uri.path}');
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
  final skip = _baseUrl.isEmpty || credentialsPath.isEmpty || _invoiceId == 0;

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

  Future<ApiClient> launch(WidgetTester tester) async {
    await const FlutterSecureStorage().deleteAll();
    final storage = SecureStorageService();
    final client = await createApiClient(storage);
    network = _NetworkLog();
    lastNetwork = network;
    client.dio.interceptors.insert(0, network);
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

  Future<void> tapVisible(WidgetTester tester, Finder target) async {
    await until(tester, target);
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await until(tester, target);
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  testWidgets(
    'AC1-AC3: branch staff opens the charge invoice\'s payments and '
    'receipts; the payment lists with its balance after; its receipt shows '
    'the server\'s facts and the saved PDF as a document status, with no '
    'way to pay again',
    (tester) async {
      final client = await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      // Let the post-sign-in landing finish first, or it replaces the route.
      await until(tester, find.text('Invoice dashboard'));
      await tester.pumpAndSettle();
      final router = GoRouter.of(tester.element(find.byType(NavigationBar)));

      router.go('/invoices/$_invoiceId');
      await until(tester, find.textContaining('Saved PDF versions'));
      // Below the PDFs and facts, in a lazily built list: scroll to it.
      await tester.scrollUntilVisible(
        find.widgetWithText(TextButton, 'Payments and receipts'),
        300,
        scrollable: find
            .descendant(
              of: find.byType(RefreshIndicator),
              matching: find.byType(Scrollable),
            )
            .first,
      );
      await tapVisible(
        tester,
        find.widgetWithText(TextButton, 'Payments and receipts'),
      );
      final row = find.bySemanticsLabel(
        RegExp(
          'Payment 1, .*, Cash, applied ₱400\\.00, balance after '
          '${RegExp.escape(formatMoney(_balanceAfter))}',
        ),
      );
      await until(tester, row);
      await tester.tap(row);
      await until(
        tester,
        find.bySemanticsLabel('Balance after ${formatMoney(_balanceAfter)}'),
      );
      expect(find.bySemanticsLabel('Applied ₱400.00'), findsOneWidget);
      // The saved receipt PDF: ready, or a document status only.
      await until(tester, find.text('Saved receipt PDF'));
      for (
        var i = 0;
        i < 80 &&
            find.text('Loading the saved receipt PDF…').evaluate().isNotEmpty;
        i++
      ) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      final status = find.bySemanticsLabel(
        RegExp(
          '^Receipt PDF .*(PDF ready|PDF being prepared|'
          'PDF preparation failed)',
        ),
      );
      final none = find.textContaining('No receipt PDF is saved yet');
      expect(
        status.evaluate().isNotEmpty || none.evaluate().isNotEmpty,
        isTrue,
      );
      expect(find.textContaining('Collect payment'), findsNothing);
      final open = find.widgetWithText(TextButton, 'Open');
      if (open.evaluate().isNotEmpty) {
        await tester.tap(open.first);
        await tester.pumpAndSettle(const Duration(seconds: 2));
      }
      final paths = network.entries
          .where((e) => e.method == 'GET')
          .map((e) => e.uri.path)
          .toList();
      expect(paths, contains('/api/v1/payments'));
      expect(paths, contains('/api/v1/payments/$_paymentId'));
      expect(paths, contains('/api/v1/accounting/documents'));
      expectCleanNetwork();
      client.dio.close();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
