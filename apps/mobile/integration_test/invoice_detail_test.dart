// INV-2. On-device proof of invoice detail and saved PDF versions against a
// running sandbox (FND-2). Not part of `flutter test`. Start
// `pnpm --filter @repo/e2e-web sandbox`, seed it with
// `node apps/mobile/integration_test/support/documents_seed.mjs` (which also
// applies `register_seed.sql`), then:
//
//   flutter test integration_test/invoice_detail_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device>
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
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
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _tag = 'INV1DEV';

// Saved versions from documents_seed.mjs, with their SHA-256.
const _issued = '6f1b6a8e-1d2c-4a5b-9c3d-000000000001';
const _issuedSha =
    'e4a795f136d2d42ff94b45c84adf4ccd793f42b45f48a8f70526e07ae5ec1821';
const _foreign = '6f1b6a8e-1d2c-4a5b-9c3d-000000000005';

typedef _Entry = ({String method, Uri uri, int? status, String outcome});

class _NetworkLog extends Interceptor {
  final entries = <_Entry>[];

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

  Iterable<_Entry> get contents =>
      entries.where((e) => e.uri.path.endsWith('/content'));
}

/// No network: every request fails to connect.
class _Radio extends Interceptor {
  bool off = false;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    if (!off) return handler.next(options);
    handler.reject(
      DioException.connectionError(requestOptions: options, reason: 'offline'),
      true,
    );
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
  late _Radio radio;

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
    radio = _Radio();
    client.dio.interceptors
      ..insert(0, network)
      ..add(radio);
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

  Future<void> until(WidgetTester tester, Finder finder) async {
    for (var i = 0; i < 160 && finder.evaluate().isEmpty; i++) {
      await tester.pump(const Duration(milliseconds: 250));
      // Lists build lazily: after the first seconds, scroll down to look.
      final lists = find.byWidgetPredicate(
        (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
      );
      if (i > 8 && i.isEven && lists.evaluate().isNotEmpty) {
        await tester.drag(lists.last, const Offset(0, -300));
      }
    }
    await tester.pumpAndSettle();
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
      final c = ProviderScope.containerOf(tester.element(find.byType(App)));
      final where = GoRouter.of(
        tester.element(find.byType(Scaffold).last),
      ).state.uri;
      fail(
        'Waited for $finder. On screen: $shown\nAt: $where\n'
        'access: ${c.read(accessProvider)}\nNetwork:\n$calls',
      );
    }
  }

  ProviderContainer app(WidgetTester tester) =>
      ProviderScope.containerOf(tester.element(find.byType(App)));

  /// Signs in through the screen and waits for the server's answer, however
  /// long a cold first launch takes; tries once more only after a real 429
  /// (the sign-in limit), never because the screen was still settling.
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
      final limited = answers().where((e) => e.status == 429);
      if (limited.isEmpty) return;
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

  /// A plain client signed in as the business administrator.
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

  Future<void> openInvoices(WidgetTester tester) async {
    await tester.tap(
      find.descendant(
        of: find.byType(NavigationBar),
        matching: find.text('Invoices'),
      ),
    );
    await until(tester, find.text('Source'));
  }

  Future<void> search(WidgetTester tester, String text) async {
    await tester.enterText(find.widgetWithText(TextField, 'Search'), text);
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await tester.pumpAndSettle();
  }

  /// The seeded invoices by number, as the business administrator sees them.
  Future<Map<String, int>> seededIds() async {
    final (admin, asAdmin) = await administrator();
    try {
      final listed = await admin.get<dynamic>(
        ApiConstants.salesInvoices,
        queryParameters: {'limit': '100', 'search': _tag},
        options: asAdmin,
      );
      expect(listed.statusCode, 200);
      return {
        for (final row in (listed.data as List).cast<Map<String, dynamic>>())
          '${row['transactionNo']}'.replaceFirst('T-$_tag-', ''):
              row['id'] as int,
      };
    } finally {
      await admin.post<dynamic>(
        ApiConstants.signOut,
        data: const {},
        options: asAdmin,
      );
    }
  }

  /// The bytes the web viewer gets: the same endpoint, from a plain client.
  Future<Uint8List> webBytes(String documentId) async {
    final (admin, asAdmin) = await administrator();
    try {
      final response = await admin.get<List<int>>(
        '${ApiConstants.documents}/$documentId/content',
        options: asAdmin.copyWith(responseType: ResponseType.bytes),
      );
      expect(response.statusCode, 200);
      return Uint8List.fromList(response.data!);
    } finally {
      await admin.post<dynamic>(
        ApiConstants.signOut,
        data: const {},
        options: asAdmin,
      );
    }
  }

  testWidgets(
    'AC1-AC3: branch staff open an invoice from the register: saved facts '
    'from salesInvoices.get, versions from the archive with their own '
    'document status; a ready version shows the exact archived bytes (the '
    'same as the web gets), every page, with share and print',
    (tester) async {
      final web = await webBytes(_issued);
      expect(sha256.convert(web).toString(), _issuedSha);
      final ids = await seededIds();

      await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      await openInvoices(tester);
      await search(tester, _tag);
      await until(tester, find.text('0000770001'));
      // Fully in view first: a row at the bottom edge sits under the
      // navigation bar, and a tap there would switch tabs.
      await tester.ensureVisible(find.text('0000770001'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('0000770001'));
      await until(tester, find.text('Issued (original)'));

      final detail = network.entries.firstWhere(
        (e) => e.uri.path.endsWith('/invoices/${ids['E']}'),
      );
      expect(detail.status, 200);
      final listed = network.entries.firstWhere(
        (e) => e.uri.path.endsWith('/accounting/documents'),
      );
      expect(listed.uri.queryParameters, {'invoiceId': '${ids['E']}'});
      expect(listed.status, 200);
      expect(find.textContaining('0000770001'), findsWidgets);
      expect(find.text('Invoice: Posted'), findsOneWidget);
      expect(find.text('Updated copy with QR'), findsOneWidget);
      expect(find.text('Document: PDF ready'), findsNWidgets(2));

      await tester.tap(find.text('Issued (original)'));
      await until(tester, find.bySemanticsLabel(RegExp(r'^Page 1 of 3$')));
      final shown = app(tester).read(savedPdfProvider(_issued)).value!;
      expect(shown.fromCache, isFalse);
      expect(sha256.convert(shown.bytes).toString(), _issuedSha);
      expect(shown.bytes, web, reason: 'byte for byte what the web gets');
      expect(network.contents.single.status, 200);
      expect(find.byTooltip('Share or save'), findsOneWidget);
      expect(find.byTooltip('Print'), findsOneWidget);
      // Kept in this workspace's PDF directory (WSP-2).
      expect(
        Directory((await appCacheRoot()).path)
            .listSync(recursive: true)
            .whereType<File>()
            .any((f) => f.path.endsWith('$_issued.pdf')),
        isTrue,
      );

      // AC3: a pending and a failed version, each a document status.
      final router = GoRouter.of(tester.element(find.byType(Scaffold).last));
      router.go('/invoices/${ids['M']}');
      await until(tester, find.text('Document: PDF being prepared'));
      expect(find.text('Invoice: Posted'), findsOneWidget);
      router.go('/invoices/${ids['H']}');
      await until(tester, find.text('Document: PDF preparation failed'));
      expect(
        find.textContaining('Preparing its PDF failed and will be retried'),
        findsOneWidget,
      );
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'AC4: another branch’s saved PDF by an old link: the archive refuses it, '
    'the app shows denied and renders nothing',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      final ids = await seededIds();
      GoRouter.of(
        tester.element(find.byType(NavigationBar)),
      ).go('/invoices/${ids['O']}/documents/$_foreign');
      await until(tester, find.text('You don’t have access'));
      final refused = network.contents.single;
      expect(refused.status, anyOf(403, 404));
      expect(find.byTooltip('Print'), findsNothing);
      expect(app(tester).read(savedPdfProvider(_foreign)).hasValue, isFalse);
      expectCleanNetwork(
        (e) => e.uri.path.endsWith('/content') && e.status == refused.status,
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'AC5: a long draft: no saved versions; its preview is the server render, '
    'labelled DRAFT – NOT ISSUED, every page shown',
    (tester) async {
      final ids = await seededIds();
      await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      GoRouter.of(
        tester.element(find.byType(NavigationBar)),
      ).go('/invoices/${ids['D']}');
      await until(tester, find.text('Preview draft PDF'));
      expect(find.text('Saved PDF versions'), findsNothing);
      await tester.tap(find.text('Preview draft PDF'));
      await until(tester, find.text(draftNotIssued));
      final preview = network.entries.lastWhere(
        (e) => e.uri.path.endsWith('/accounting/invoice-pdf'),
      );
      expect(preview.method, 'POST');
      expect(preview.status, 201, reason: 'Nest answers a POST with 201');
      // Every page: the viewer reports the total once all are rendered.
      final pages = find.bySemanticsLabel(RegExp(r'^Page 1 of (\d+)$'));
      await until(tester, pages);
      final label = tester.getSemantics(pages).label;
      final total = int.parse(RegExp(r'of (\d+)').firstMatch(label)!.group(1)!);
      expect(total, greaterThan(1), reason: '60 lines run over pages');
      final list = find
          .byWidgetPredicate(
            (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
          )
          .last;
      final last = find.bySemanticsLabel('Page $total of $total');
      for (var k = 0; k < 60 && last.evaluate().isEmpty; k++) {
        await tester.drag(list, const Offset(0, -400));
        await tester.pumpAndSettle();
      }
      expect(last, findsOneWidget);
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'AC6: without invoice.register.view, forcing the content URL is refused '
    'with 403 (audited on the server) and the app shows only denied',
    (tester) async {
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
      final staffEmail = role('branch-staff')['email'];
      final staff = list.cast<Map<String, dynamic>>().firstWhere(
        (u) => u['email'] == staffEmail,
      );
      final original = (staff['allowedRoutes'] as List).cast<String>();
      const removed = {
        '/accounting/sales-invoice',
        '/accounting/sales-invoice-official-receipt',
        '/accounting/credit-memo',
      };
      final patched = await admin.patch<dynamic>(
        '${ApiConstants.versionedUrl}/users/${staff['id']}',
        data: {
          'allowedRoutes': original.where((r) => !removed.contains(r)).toList(),
        },
        options: asAdmin,
      );
      expect(patched.statusCode, 200, reason: '${patched.data}');
      try {
        final client = await launch(tester);
        await signIn(tester, 'branch-staff');
        await until(tester, find.byType(NavigationBar));
        // Forced: the content URL, through the app's own client.
        final forced = await client.dio.get<List<int>>(
          '${ApiConstants.documents}/$_issued/content',
          options: Options(
            responseType: ResponseType.bytes,
            validateStatus: (_) => true,
          ),
        );
        expect(forced.statusCode, 403);
        expect(
          utf8.decode(forced.data!, allowMalformed: true),
          isNot(startsWith('%PDF-')),
        );
        // The screen does not even ask, and shows denied.
        GoRouter.of(
          tester.element(find.byType(NavigationBar)),
        ).go('/invoices/1/documents/$_issued');
        await until(tester, find.text('You don’t have access'));
        expect(find.byTooltip('Print'), findsNothing);
        expectCleanNetwork(
          (e) =>
              (e.uri.path.endsWith('/content') ||
                  e.uri.path.endsWith('/invoice-reports')) &&
              e.status == 403,
        );
      } finally {
        final restored = await admin.patch<dynamic>(
          '${ApiConstants.versionedUrl}/users/${staff['id']}',
          data: {'allowedRoutes': original},
          options: asAdmin,
        );
        expect(restored.statusCode, 200);
        await admin.post<dynamic>(
          ApiConstants.signOut,
          data: const {},
          options: asAdmin,
        );
      }
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
