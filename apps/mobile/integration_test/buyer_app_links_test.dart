// DLV-4. On-device proof of the buyer and scan app links against a running
// sandbox (FND-2). Not part of `flutter test`. Start
// `pnpm --filter @repo/e2e-web sandbox`, seed it with
// `node apps/mobile/integration_test/support/buyer_app_links_seed.mjs` (it
// prints the DLV4_* dart-defines), push the credentials file, then:
//
//   flutter test integration_test/buyer_app_links_test.dart -d <device> \
//     --dart-define=APP_LINK_HOSTS=invoices.example.test \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device> \
//     <the DLV4_* defines>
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
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/delivery/data/public_buyer_invoice.dart';
import 'package:mobile/features/delivery/presentation/public_buyer_invoice_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _invoiceId = int.fromEnvironment('DLV4_INVOICE_ID');
const _invoiceNo = String.fromEnvironment('DLV4_INVOICE_NO');
const _linkHost = String.fromEnvironment('APP_LINK_HOSTS');

typedef _Entry = ({String method, Uri uri, int? status, String outcome});

/// The path without a buyer token (P14): the network log never holds one.
Uri _masked(Uri uri) => uri.replace(
  path: uri.path.replaceAll(
    RegExp(r'/einvoice/buyer/[A-Za-z0-9_-]+'),
    '/einvoice/buyer/TOKEN',
  ),
  query: '',
);

class _NetworkLog extends Interceptor {
  final entries = <_Entry>[];

  /// Requests sent, answered or not (for a failure message).
  final sent = <String>[];

  @override
  void onRequest(RequestOptions o, RequestInterceptorHandler handler) {
    sent.add('${o.method} ${_masked(o.uri).path}');
    handler.next(o);
  }

  void _add(RequestOptions o, int? status, String outcome) => entries.add((
    method: o.method,
    uri: _masked(o.uri),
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
  final skip =
      _baseUrl.isEmpty ||
      credentialsPath.isEmpty ||
      _invoiceId == 0 ||
      _linkHost.isEmpty;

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

  String externalLink(String path, {String host = _linkHost}) =>
      'https://$host$path';

  testWidgets(
    'AC1-AC3: a buyer link on the approved host opens the public view '
    '(publicInvoice and publicInvoicePdf, no session or workspace sent); a '
    'foreign token shows only the expired state; another host is ignored',
    (tester) async {
      final client = await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.text('Sales movement')); // RON-423
      await tester.pumpAndSettle();
      // The link is made in memory (never printed or logged), as DLV-1 does.
      final made = await client.dio.post<dynamic>(
        ApiConstants.buyerLink,
        data: {'id': _invoiceId},
      );
      final token = Uri.parse(
        (made.data as Map)['buyerUrl'] as String,
      ).pathSegments.last;
      expect(buyerTokenPattern.hasMatch(token), isTrue);

      // The public client logs too; it must send no cookie or workspace.
      final container = app(tester);
      final public = container.read(publicBuyerDioProvider);
      public.interceptors.add(network);
      final headersSent = <Map<String, dynamic>>[];
      public.interceptors.add(
        InterceptorsWrapper(
          onRequest: (o, h) {
            headersSent.add(o.headers);
            h.next(o);
          },
        ),
      );

      final router = GoRouter.of(tester.element(find.byType(NavigationBar)));
      router.go(externalLink('/buyer-invoice/$token'));
      await until(tester, find.text('Invoice $_invoiceNo'));
      await until(tester, find.bySemanticsLabel(RegExp(r'^Page 1')));
      expect(find.textContaining('Philippine time'), findsOneWidget);
      expect(find.byType(NavigationBar), findsNothing);
      expect(find.text('Create buyer link'), findsNothing);
      final buyerCalls = network.entries
          .where((e) => e.uri.path.contains('/einvoice/buyer/'))
          .map((e) => '${e.method} ${e.uri.path} ${e.status}');
      expect(buyerCalls, [
        'GET /api/v1/einvoice/buyer/TOKEN 200',
        'GET /api/v1/einvoice/buyer/TOKEN/pdf 200',
      ]);
      for (final headers in headersSent) {
        final keys = headers.keys.map((k) => k.toLowerCase()).toSet();
        expect(keys, isNot(contains('cookie')));
        expect(keys.where((k) => k.startsWith('x-workspace')), isEmpty);
      }

      // AC2: a foreign token: only the expired state.
      final foreign = List.filled(43, 'Q').join();
      router.go(externalLink('/buyer-invoice/$foreign'));
      await until(tester, find.text(expiredBuyerLinkMessage));
      expect(find.textContaining(_invoiceNo), findsNothing);
      expect(
        network.entries.where(
          (e) => e.uri.path.endsWith('/einvoice/buyer/TOKEN/pdf'),
        ),
        hasLength(1),
      );

      // AC3: another host (and another route) is ignored: the app stays put
      // and asks the server for nothing.
      final before = network.entries.length;
      router.go(
        externalLink('/buyer-invoice/$token', host: 'evil.example.com'),
      );
      await tester.pumpAndSettle();
      router.go(externalLink('/dashboard'));
      await tester.pumpAndSettle();
      expect(find.text(expiredBuyerLinkMessage), findsOneWidget);
      expect(network.entries.length, before);
      expectCleanNetwork(
        (e) => e.uri.path.endsWith('/einvoice/buyer/TOKEN') && e.status == 404,
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 5)),
  );

  testWidgets(
    'AC4: a scan link while signed out asks for sign-in, then opens that '
    'invoice only after the server answers for this account',
    (tester) async {
      await launch(tester);
      // The previous test's session may survive the relaunch: sign out
      // through the app first, so this starts signed out.
      final auth = find.widgetWithText(TextFormField, 'Email');
      for (var i = 0; i < 40 && auth.evaluate().isEmpty; i++) {
        if (app(tester).read(authStateProvider).value != null) {
          await app(tester).read(authStateProvider.notifier).signOut();
        }
        await tester.pump(const Duration(milliseconds: 250));
      }
      await until(tester, auth);
      final router = GoRouter.of(tester.element(find.byType(Navigator).first));
      router.go(externalLink('/accounting/sales-invoice/scan/$_invoiceId'));
      for (var i = 0; i < 8; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      // Signed out: the sign-in screen, and nothing about the invoice asked.
      await until(tester, find.widgetWithText(TextFormField, 'Email'));
      expect(
        router.routerDelegate.currentConfiguration.uri.queryParameters['from'],
        '/accounting/sales-invoice/scan/$_invoiceId',
      );
      expect(
        network.entries.where(
          (e) => e.uri.path.endsWith('/invoices/$_invoiceId'),
        ),
        isEmpty,
      );
      await signIn(tester, 'branch-staff');
      await until(tester, find.text('Invoice $_invoiceNo'));
      final detail = network.entries.where(
        (e) => e.uri.path.endsWith('/invoices/$_invoiceId'),
      );
      expect(detail.map((e) => e.status), contains(200));
      final signedIn = network.entries.indexWhere(
        (e) => e.uri.path.endsWith('/auth/sign-in/email') && e.status == 200,
      );
      final firstDetail = network.entries.indexWhere(
        (e) => e.uri.path.endsWith('/invoices/$_invoiceId'),
      );
      expect(firstDetail, greaterThan(signedIn));
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
