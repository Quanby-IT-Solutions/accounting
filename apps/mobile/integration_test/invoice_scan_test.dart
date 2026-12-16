// DLV-3. On-device proof of scanning a printed invoice QR against a running
// sandbox (FND-2). Not part of `flutter test`. The emulator camera can't be
// pointed at a printed QR from a test, so the camera view is replaced by one
// that hands over the decoded text; everything after it is real (server
// lookup, routing, the public buyer view, the audit). Start
// `pnpm --filter @repo/e2e-web sandbox`, seed it with
// `node apps/mobile/integration_test/support/invoice_scan_seed.mjs` (it
// prints the DLV3_* dart-defines), push the credentials file, then:
//
//   flutter test integration_test/invoice_scan_test.dart -d <device> \
//     --dart-define=APP_LINK_HOSTS=invoices.example.test \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device> \
//     <the DLV3_* defines>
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
import 'package:mobile/features/delivery/presentation/invoice_scan_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _invoiceId = int.fromEnvironment('DLV3_INVOICE_ID');
const _invoiceNo = String.fromEnvironment('DLV3_INVOICE_NO');
const _foreignId = int.fromEnvironment('DLV3_FOREIGN_ID');
const _linkHost = String.fromEnvironment('APP_LINK_HOSTS');
String _qr(String path, {String host = _linkHost}) => 'https://$host$path';

const _invoiceGrants = {
  '/accounting/sales-invoice',
  '/accounting/sales-invoice-official-receipt',
};

typedef _Entry = ({String method, Uri uri, int? status, String outcome});

/// The path without a buyer token (P14).
Uri _masked(Uri uri) => uri.replace(
  path: uri.path.replaceAll(
    RegExp(r'/einvoice/buyer/[A-Za-z0-9_-]+'),
    '/einvoice/buyer/TOKEN',
  ),
  query: '',
);

/// The camera stand-in: the test "scans" by calling [onCode].
class _Camera {
  bool denied = false;
  void Function(String code)? onCode;

  Widget build(
    BuildContext context,
    void Function(String code) onCode,
    VoidCallback onCameraDenied,
  ) {
    this.onCode = onCode;
    if (denied) {
      WidgetsBinding.instance.addPostFrameCallback((_) => onCameraDenied());
    }
    return const ColoredBox(color: Colors.black);
  }
}

final _camera = _Camera();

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
          qrCameraProvider.overrideWithValue(_camera.build),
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

  Future<void> scan(WidgetTester tester, String code) async {
    _camera.onCode!(code);
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
  }

  Future<GoRouter> openScanner(WidgetTester tester) async {
    final router = GoRouter.of(tester.element(find.byType(NavigationBar)));
    // Already on a scan result: Retry scans again (go to the same location
    // would do nothing).
    final onResult = [
      scanUnavailableMessage,
      scanUnsupportedMessage,
      scanDeniedMessage,
    ].any((message) => find.text(message).evaluate().isNotEmpty);
    if (onResult) {
      await tester.tap(find.text('Retry'));
    } else {
      router.go('/invoices/scan');
    }
    await until(tester, find.bySemanticsLabel(RegExp('^Camera view')));
    return router;
  }

  testWidgets(
    'AC1-AC4: a staff QR opens the invoice after the server checks it; '
    'another company\'s invoice and an altered ID disclose nothing; a buyer '
    'link opens the public view and another host is ignored; with the '
    'camera refused, number search still finds the invoice',
    (tester) async {
      final client = await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.text('Sales movement')); // RON-423
      await tester.pumpAndSettle();

      // AC1: the register's button opens the scanner.
      final router = GoRouter.of(tester.element(find.byType(NavigationBar)));
      router.go('/invoices');
      await until(tester, find.text('Scan invoice QR'));
      await tester.tap(find.text('Scan invoice QR'));
      await until(tester, find.bySemanticsLabel(RegExp('^Camera view')));
      await scan(tester, _qr('/accounting/sales-invoice/scan/$_invoiceId'));
      await until(tester, find.text('Invoice $_invoiceNo'));
      final lookups = network.entries
          .where((e) => e.uri.path.endsWith('/scan'))
          .map((e) => '${e.uri.path} ${e.status}');
      expect(lookups, [
        '/api/v1/sales-invoice-official-receipt/invoices/$_invoiceId/scan 200',
      ]);
      final lookupAt = network.entries.indexWhere(
        (e) => e.uri.path.endsWith('/$_invoiceId/scan'),
      );
      final detailAt = network.entries.indexWhere(
        (e) => e.uri.path.endsWith('/invoices/$_invoiceId'),
      );
      expect(detailAt, greaterThan(lookupAt));

      // AC2: another company's invoice, then an altered ID.
      for (final id in [_foreignId, _invoiceId + 100000]) {
        await openScanner(tester);
        await scan(tester, _qr('/accounting/sales-invoice/scan/$id'));
        await until(tester, find.text(scanUnavailableMessage));
        expect(find.textContaining('R-DLV3F'), findsNothing);
        expect(
          network.entries.where((e) => e.uri.path.endsWith('/invoices/$id')),
          isEmpty,
        );
      }

      // AC3: another host is ignored; a buyer link opens the public view.
      await openScanner(tester);
      final before = network.entries.length;
      await scan(
        tester,
        _qr(
          '/accounting/sales-invoice/scan/$_invoiceId',
          host: 'evil.example.com',
        ),
      );
      await until(tester, find.text(scanUnsupportedMessage));
      expect(network.entries.length, before);
      final made = await client.dio.post<dynamic>(
        ApiConstants.buyerLink,
        data: {'id': _invoiceId},
      );
      final token = Uri.parse(
        (made.data as Map)['buyerUrl'] as String,
      ).pathSegments.last;
      await tester.tap(find.text('Retry'));
      await until(tester, find.bySemanticsLabel(RegExp('^Camera view')));
      await scan(tester, _qr('/buyer-invoice/$token'));
      await until(tester, find.text('Invoice $_invoiceNo'));
      expect(find.byType(NavigationBar), findsNothing);
      expect(find.textContaining('Philippine time'), findsOneWidget);

      // AC4: the camera refused: number search still finds the invoice.
      _camera.denied = true;
      router.go('/invoices/scan');
      await until(tester, find.text(cameraDeniedMessage));
      await tester.enterText(
        find.widgetWithText(TextField, 'Invoice number'),
        _invoiceNo,
      );
      await tester.tap(find.byTooltip('Search invoices'));
      await until(tester, find.text(_invoiceNo));
      _camera.denied = false;
      expectCleanNetwork(
        (e) =>
            e.uri.path.endsWith('/scan') &&
            (e.status == 404 || e.status == 400),
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 6)),
  );

  testWidgets(
    'AC5: without invoice.register.view, a valid staff QR is refused by the '
    'server (403, audited) and the app shows denied',
    (tester) async {
      await withStaffRoutes(
        (original) => {...original}..removeAll(_invoiceGrants),
        () async {
          await launch(tester);
          await signIn(tester, 'branch-staff');
          await until(tester, find.byType(NavigationBar));
          await tester.pumpAndSettle();
          await openScanner(tester);
          await scan(tester, _qr('/accounting/sales-invoice/scan/$_invoiceId'));
          await until(tester, find.text(scanDeniedMessage));
          expect(find.textContaining(_invoiceNo), findsNothing);
          expect(
            network.entries
                .where((e) => e.uri.path.endsWith('/scan'))
                .map((e) => e.status),
            [403],
          );
          expectCleanNetwork(
            (e) =>
                (e.uri.path.endsWith('/scan') ||
                    e.uri.path.endsWith('/invoice-reports') ||
                    // INV-1 AC5: the register still asks, so the server audits.
                    e.uri.path.endsWith(
                      '/sales-invoice-official-receipt/invoices',
                    )) &&
                e.status == 403,
          );
        },
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
