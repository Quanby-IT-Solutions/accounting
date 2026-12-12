// INV-1. On-device proof of the invoice register against a running sandbox
// (FND-2). Not part of `flutter test`. Start `pnpm --filter @repo/e2e-web
// sandbox`, seed its harness database with `support/register_seed.sql`
// (see that file), then:
//
//   flutter test integration_test/invoice_register_test.dart -d <device> \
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
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _tag = 'INV1DEV';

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

  Iterable<_Entry> get lists => entries.where(
    (e) => e.uri.path.endsWith('/sales-invoice-official-receipt/invoices'),
  );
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

  late _NetworkLog network;
  late _Radio radio;

  Future<ApiClient> launch(WidgetTester tester) async {
    await const FlutterSecureStorage().deleteAll();
    final storage = SecureStorageService();
    final client = await createApiClient(storage);
    network = _NetworkLog();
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

  /// Scrolls the register's rows (the scroll view holding the invoice
  /// cards) until [text] is built, with plain pumps so it cannot hang.
  Future<void> revealRow(
    WidgetTester tester,
    String text, {
    bool up = false,
  }) async {
    final rows = find
        .ancestor(
          of: find.byType(Card).first,
          matching: find.byType(Scrollable),
        )
        .first;
    for (var i = 0; i < 30 && find.text(text).evaluate().isEmpty; i++) {
      await tester.drag(rows, Offset(0, up ? 150 : -150));
      await tester.pump(const Duration(milliseconds: 300));
    }
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text(text), findsOneWidget, reason: '$text is in the register');
  }

  Future<void> until(WidgetTester tester, Finder finder) async {
    for (var i = 0; i < 160 && finder.evaluate().isEmpty; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
    await tester.pumpAndSettle();
    if (finder.evaluate().isEmpty) {
      final shown = find
          .byType(Text)
          .evaluate()
          .map((e) => (e.widget as Text).data)
          .whereType<String>()
          .join(' | ');
      fail('Waited for $finder. On screen: $shown');
    }
  }

  ProviderContainer app(WidgetTester tester) =>
      ProviderScope.containerOf(tester.element(find.byType(App)));

  Future<void> signIn(WidgetTester tester, String who) {
    final account = role(who);
    return signInThroughScreen(
      tester,
      email: account['email'] as String,
      password: account['password'] as String,
    );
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
    // The register is open: its filter sheet button is there (Status and
    // Source moved into the sheet, UIUX-P1).
    await until(tester, find.byTooltip('Filters'));
  }

  Future<void> search(WidgetTester tester, String text) async {
    await tester.enterText(find.widgetWithText(TextField, 'Search'), text);
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await tester.pumpAndSettle();
  }

  testWidgets(
    'AC1-AC3: branch staff browse the register: paged rows from the server, '
    'numbers as strings, every source labelled, filters applied by the '
    'server, actions only on the issued electronic row; the first page is '
    'cached and shown offline',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      await openInvoices(tester);
      final first = network.lists.first;
      expect(first.status, 200);
      expect(first.uri.queryParameters, {'limit': '25', 'offset': '0'});

      await search(tester, _tag);
      // The search keeps the keyboard up on a real device; with it the list
      // is short and (iPhone simulator) the filter bar scrolls on its own.
      // Close it, then bring the issued row into view (REL-4).
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.pumpAndSettle();
      await until(tester, find.byType(Card));
      await revealRow(tester, '0000770001');
      expect(network.lists.last.uri.queryParameters['search'], _tag);
      expect(network.lists.last.status, 200);
      // Leading zeros kept; amounts as sent; each source labelled.
      expect(find.text('0000770001'), findsOneWidget);
      expect(find.textContaining('Balance ₱200.25'), findsOneWidget);
      // Every source is labelled on its row (the list builds rows lazily,
      // so each is scrolled to).
      final list = find
          .byWidgetPredicate(
            (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
          )
          .first;
      for (final label in [
        'Electronic',
        'Draft',
        'Historical import',
        'Paper (manual)',
      ]) {
        final shown = find.descendant(
          of: find.byType(Card),
          matching: find.text(label),
        );
        for (var k = 0; k < 30 && shown.evaluate().isEmpty; k++) {
          await tester.drag(list, const Offset(0, -150));
          await tester.pumpAndSettle();
        }
        expect(shown, findsWidgets, reason: label);
      }
      expect(
        app(tester)
            .read(invoiceRegisterProvider)
            .value!
            .rows
            .map((r) => r.source)
            .toSet(),
        InvoiceSource.values.toSet(),
      );
      // Back to the issued row, which may have scrolled out of view.
      await revealRow(tester, '0000770001', up: true);
      // Another branch's invoice is not in staff's register.
      expect(find.text('0000770005'), findsNothing);
      // Only the issued electronic row has actions.
      expect(find.byType(PopupMenuButton<RowAction>), findsOneWidget);
      expect(find.byTooltip('Actions for invoice 0000770001'), findsOneWidget);

      // Source filter: applied by the server.
      final filters = app(tester).read(invoiceRegisterFiltersProvider.notifier);
      filters.set(
        app(tester)
            .read(invoiceRegisterFiltersProvider)
            .copyWith(source: () => InvoiceSource.historical),
      );
      await until(tester, find.text('0000770003'));
      expect(network.lists.last.uri.queryParameters['source'], 'historical');
      expect(network.lists.last.status, 200);
      expect(find.text('0000770001'), findsNothing);
      expect(find.text('INV1DEV Old Buyer'), findsNothing); // in the row line
      expect(find.textContaining('INV1DEV Old Buyer'), findsOneWidget);

      // Offline: the cached first page for these filters, marked.
      radio.off = true;
      app(tester).invalidate(invoiceRegisterProvider);
      app(tester).invalidate(cachedRegisterPageProvider);
      await until(tester, find.textContaining('You’re offline. Showing'));
      expect(find.text('0000770003'), findsOneWidget);
      expect(find.byType(PopupMenuButton<RowAction>), findsNothing);
      radio.off = false;
      expectCleanNetwork((e) => e.outcome == 'connectionError');
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'AC4: an old link to another branch’s invoice: the server refuses it, '
    'the app shows the denied state',
    (tester) async {
      final (admin, asAdmin) = await administrator();
      final listed = await admin.get<dynamic>(
        ApiConstants.salesInvoices,
        queryParameters: {'limit': '100', 'search': _tag},
        options: asAdmin,
      );
      expect(listed.statusCode, 200);
      final foreign = (listed.data as List)
          .cast<Map<String, dynamic>>()
          .firstWhere((row) => row['invoiceNo'] == '0000770005');
      final own = (listed.data as List).cast<Map<String, dynamic>>().firstWhere(
        (row) => row['invoiceNo'] == '0000770001',
      );
      await admin.post<dynamic>(
        ApiConstants.signOut,
        data: const {},
        options: asAdmin,
      );

      await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      final router = GoRouter.of(tester.element(find.byType(NavigationBar)));
      router.go('/invoices/${own['id']}');
      await until(tester, find.text('Invoice 0000770001'));
      router.go('/invoices/${foreign['id']}');
      await until(tester, find.text('You don’t have access'));
      final refused = network.entries.lastWhere(
        (e) => e.uri.path.endsWith('/invoices/${foreign['id']}'),
      );
      expect(refused.status, anyOf(403, 404));
      expect(find.text('Invoice 0000770005'), findsNothing);
      expectCleanNetwork(
        (e) =>
            e.uri.path.endsWith('/invoices/${foreign['id']}') &&
            e.status == refused.status,
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'AC5: without invoice.register.view the register is refused by the '
    'server with 403 (audited) and only the denied state shows',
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
        await launch(tester);
        await signIn(tester, 'branch-staff');
        await until(tester, find.byType(NavigationBar));
        expect(
          find.descendant(
            of: find.byType(NavigationBar),
            matching: find.text('Invoices'),
          ),
          findsNothing,
          reason: 'no invoice.register.view',
        );
        GoRouter.of(tester.element(find.byType(NavigationBar))).go('/invoices');
        await until(tester, find.text('You don’t have access'));
        for (var i = 0; i < 40 && network.lists.isEmpty; i++) {
          await tester.pump(const Duration(milliseconds: 250));
        }
        expect(network.lists, isNotEmpty, reason: 'the server was asked');
        expect(network.lists.last.status, 403);
        expect(find.text('0000770001'), findsNothing);
        // The dashboard it lands on is refused too (its report needs the
        // same Invoice grant, DSH-1).
        expectCleanNetwork(
          (e) =>
              (e.uri.path.endsWith(
                    '/sales-invoice-official-receipt/invoices',
                  ) ||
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
