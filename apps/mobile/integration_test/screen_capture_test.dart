// UIUX-P4: a capture tool, not an assertion test. It opens every screen the
// REL-2 sweep opens (plus the collection screens) and sends a PNG of each, in
// light and dark, at 360x640 and at the device's own size, to a receiver on
// the developer's machine. Used for the before and after pictures in
// docs/verification/uiux-p4.md. It runs against a sandbox (FND-2) with the
// REL-2 seeds and the COL-2 seed, and is skipped without CAPTURE_URL:
//
//   flutter test integration_test/screen_capture_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device> \
//     --dart-define=CAPTURE_URL=http://10.0.2.2:8765/<run name> <defines>
//
// The receiver only has to store the body of `POST <CAPTURE_URL>/<name>.png`.
// ignore_for_file: use_build_context_synchronously
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile/app.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/theme/theme_provider.dart';
import 'package:mobile/features/auth/presentation/screens/change_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/two_factor_screen.dart';
import 'package:mobile/features/delivery/presentation/invoice_scan_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _captureUrl = String.fromEnvironment('CAPTURE_URL');
const _refundInvoice = int.fromEnvironment('CRD6_POST_INVOICE');
const _refund = int.fromEnvironment('CRD6_POST_REFUND');
const _paper = int.fromEnvironment('OFF5_PAPER_ID');
const _notice = int.fromEnvironment('OFF6_OWN_NOTICE');
const _collectionInvoice = int.fromEnvironment('COL2_INVOICE_ID');
const _collectionPayment = int.fromEnvironment('COL2_PAYMENT_ID');

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  final skip =
      _baseUrl.isEmpty ||
      credentialsPath.isEmpty ||
      _captureUrl.isEmpty ||
      _refundInvoice == 0 ||
      _paper == 0 ||
      _notice == 0;

  Map<String, dynamic> credentials() =>
      jsonDecode(File(credentialsPath).readAsStringSync())
          as Map<String, dynamic>;

  Map<String, dynamic> role(String name) => (credentials()['accounts'] as List)
      .cast<Map<String, dynamic>>()
      .firstWhere((item) => item['role'] == name);

  tearDownAll(() async => const FlutterSecureStorage().deleteAll());

  final boundary = GlobalKey();
  final sent = <String>[];

  Future<void> launch(WidgetTester tester, {bool offline = false}) async {
    await const FlutterSecureStorage().deleteAll();
    final storage = SecureStorageService();
    final client = await createApiClient(storage);
    final store = WorkspaceCacheStore(
      root: appCacheRoot,
      keys: storage,
      currentGeneration: () => client.contextGenerationInterceptor.generation,
    );
    if (offline) {
      client.dio.interceptors.insert(
        0,
        InterceptorsWrapper(
          onRequest: (options, handler) => handler.reject(
            DioException(
              requestOptions: options,
              type: DioExceptionType.connectionError,
            ),
          ),
        ),
      );
    }
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(
      RepaintBoundary(
        key: boundary,
        child: ProviderScope(
          overrides: [
            qrCameraProvider.overrideWithValue((context, onCode, onDenied) {
              WidgetsBinding.instance.addPostFrameCallback((_) => onDenied());
              return const ColoredBox(color: Colors.black);
            }),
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
      ),
    );
    await tester.pumpAndSettle(const Duration(seconds: 1));
  }

  Future<void> settle(WidgetTester tester, [int steps = 12]) async {
    for (var i = 0; i < steps; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
  }

  Future<void> until(WidgetTester tester, Finder finder) async {
    for (var i = 0; i < 160 && finder.evaluate().isEmpty; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
    await tester.pump();
    expect(finder, findsWidgets);
    await tester.pump(const Duration(milliseconds: 600));
  }

  void smallScreen(WidgetTester tester) {
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = const Size(720, 1280);
    tester.view.padding = FakeViewPadding.zero;
    tester.view.viewPadding = FakeViewPadding.zero;
    tester.view.viewInsets = FakeViewPadding.zero;
  }

  /// One PNG of what is on screen, sent to the receiver as [name].
  Future<void> send(WidgetTester tester, String name) async {
    final render =
        boundary.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    await tester.runAsync(() async {
      final image = await render.toImage(pixelRatio: 2);
      final data = await image.toByteData(format: ui.ImageByteFormat.png);
      image.dispose();
      final client = HttpClient();
      try {
        final request = await client.postUrl(
          Uri.parse('$_captureUrl/$name.png'),
        );
        final bytes = data!.buffer.asUint8List();
        request.contentLength = bytes.length;
        request.add(bytes);
        await (await request.close()).drain<void>();
      } finally {
        client.close();
      }
    });
    sent.add(name);
  }

  /// The screen on view in light and dark, small and at the device's size.
  Future<void> shots(WidgetTester tester, String name) async {
    final theme = ProviderScope.containerOf(
      tester.element(find.byType(App)),
    ).read(themeControllerProvider.notifier);
    await settle(tester);
    for (final mode in [ThemeMode.light, ThemeMode.dark]) {
      await theme.setThemeMode(mode);
      for (final small in [true, false]) {
        if (small) {
          smallScreen(tester);
        } else {
          tester.view.reset();
        }
        await settle(tester, 3);
        await send(tester, '$name.${mode.name}.${small ? 'small' : 'large'}');
      }
    }
    await theme.setThemeMode(ThemeMode.light);
    await settle(tester, 2);
    tester.takeException();
  }

  GoRouter appRouter(WidgetTester tester) =>
      GoRouter.of(tester.element(find.byType(Navigator).first));

  String slug(String location) => location
      .split('?')
      .first
      .replaceAll(RegExp(r'^/'), '')
      .replaceAll(RegExp(r'[0-9]+'), 'n')
      .replaceAll(RegExp(r'[^a-z0-9]+'), '-');

  Future<void> visit(
    WidgetTester tester,
    String who,
    String location, [
    String? name,
  ]) async {
    appRouter(tester).go(location);
    await shots(tester, '$who.${name ?? slug(location)}');
  }

  Future<Object?> read(
    WidgetTester tester,
    String url, [
    Map<String, Object?>? query,
  ]) async => (await ProviderScope.containerOf(
    tester.element(find.byType(App)),
  ).read(dioProvider).get<Object?>(url, queryParameters: query)).data;

  Future<void> signInDirect(
    WidgetTester tester,
    Map<String, dynamic> account,
  ) async {
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Email'),
      account['email'] as String,
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Password'),
      account['password'] as String,
    );
    await tester.tap(find.text('Sign in'));
    await tester.pump();
  }

  tearDownAll(() {
    // ignore: avoid_print
    print('CAPTURED ${sent.length}');
  });

  testWidgets(
    'signed out: sign-in, registration, password recovery, the buyer view',
    (tester) async {
      addTearDown(tester.view.reset);
      await launch(tester);
      await until(tester, find.text('Sign in'));
      await shots(tester, 'out.login');
      for (final location in [
        '/register',
        '/forgot-password',
        '/reset-password?token=p4-not-a-token',
      ]) {
        await visit(tester, 'out', location);
      }
      await visit(
        tester,
        'out',
        '/buyer-invoice/p4-not-a-real-buyer-token-0000',
        'buyer-invoice-expired',
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 10)),
  );

  testWidgets(
    'startup without a connection',
    (tester) async {
      addTearDown(tester.view.reset);
      await launch(tester, offline: true);
      await until(tester, find.text('Could not check your session'));
      await shots(tester, 'out.startup');
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 5)),
  );

  testWidgets(
    'two-factor',
    (tester) async {
      addTearDown(tester.view.reset);
      await launch(tester);
      await until(tester, find.text('Sign in'));
      await signInDirect(
        tester,
        credentials()['twoFactorAccount'] as Map<String, dynamic>,
      );
      await until(tester, find.byType(TwoFactorScreen));
      await shots(tester, 'out.two-factor');
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 5)),
  );

  testWidgets(
    'a required password change',
    (tester) async {
      addTearDown(tester.view.reset);
      await launch(tester);
      await until(tester, find.text('Sign in'));
      await signInDirect(
        tester,
        credentials()['passwordChangeAccount'] as Map<String, dynamic>,
      );
      await until(tester, find.byType(ChangePasswordScreen));
      await shots(tester, 'out.change-password');
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 5)),
  );

  testWidgets(
    'the business administrator in All branches',
    (tester) async {
      addTearDown(tester.view.reset);
      await launch(tester);
      await until(tester, find.text('Sign in'));
      final account = role('business-admin');
      await signInThroughScreen(
        tester,
        email: account['email'] as String,
        password: account['password'] as String,
      );
      await until(tester, find.text('All branches'));
      await shots(tester, 'admin.workspace');
      await tester.ensureVisible(find.text('All branches'));
      await tester.tap(find.text('All branches'));
      await tester.pumpAndSettle();
      final go = find.text('Continue');
      await tester.ensureVisible(go);
      await tester.tap(go);
      await until(tester, find.byType(NavigationBar));
      for (final location in [
        '/dashboard',
        '/more',
        '/more/company-profile',
        '/more/invoice-setup',
        '/more/tax-settings',
        '/more/branch-numbering',
        '/more/terminals',
        '/more/customers',
        '/more/products-services',
        '/more/user-management',
        '/more/downtime-records',
        '/more/downtime-records/paper-$_paper',
        '/more/reconciliation',
        '/more/downtime-report',
        '/more/downtime-report/record',
        '/more/account',
        '/more/account/security',
        '/more/account/delete',
      ]) {
        await visit(tester, 'admin', location);
      }
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 40)),
  );

  testWidgets(
    'assigned-branch staff: invoices, credits, collections and offline',
    (tester) async {
      addTearDown(tester.view.reset);
      await launch(tester);
      await until(tester, find.text('Sign in'));
      final account = role('branch-staff');
      await signInThroughScreen(
        tester,
        email: account['email'] as String,
        password: account['password'] as String,
      );
      await until(tester, find.byType(NavigationBar));
      Future<List<Map<String, dynamic>>> rows(Map<String, Object?> q) async =>
          ((await read(tester, ApiConstants.salesInvoices, {
                    'limit': 50,
                    'offset': 0,
                    ...q,
                  }))
                  as List<dynamic>)
              .cast<Map<String, dynamic>>();
      final draft = (await rows({'status': 'draft'})).first['id'];
      final issued = (await rows({
        'search': '0000770001',
      })).firstWhere((r) => r['invoiceNo'] == '0000770001')['id'];
      final documents =
          ((await read(tester, ApiConstants.documents, {'invoiceId': '$issued'})
                      as Map<String, dynamic>)['documents']
                  as List<dynamic>)
              .cast<Map<String, dynamic>>();
      final memos =
          ((await read(tester, ApiConstants.invoiceCredits, {
                    'salesInvoiceId': '$_refundInvoice',
                  }))
                  as List<dynamic>)
              .cast<Map<String, dynamic>>();
      final memo = memos.first['id'];
      final document = documents.first['id'];
      final credit = '/credit-memos/invoices/$_refundInvoice';
      final charge = '/invoices/$_collectionInvoice';
      for (final (location, name) in [
        ('/dashboard', 'dashboard'),
        ('/invoices', 'invoices'),
        ('/invoices/new', 'invoice-new'),
        ('/invoices/historical/new', 'invoice-historical-new'),
        ('/invoices/$draft', 'invoice-draft'),
        ('/invoices/$draft/edit', 'invoice-draft-edit'),
        ('/invoices/$issued', 'invoice-issued'),
        ('/invoices/$issued/documents/$document', 'invoice-pdf'),
        if (_collectionInvoice != 0) ...[
          (charge, 'invoice-charge'),
          ('$charge/collect', 'collect'),
          ('$charge/receipts', 'receipts'),
          if (_collectionPayment != 0)
            ('$charge/receipts/$_collectionPayment', 'receipt'),
        ],
        ('/credit-memos', 'credit-memos'),
        (credit, 'credit-invoice'),
        ('$credit/memos/$memo', 'credit-memo'),
        ('/credit-memos/memos/$memo', 'credit-memo-document'), // RON-407
        ('$credit/request', 'credit-request'),
        ('/credit-memos/new', 'credit-new'), // RON-406
        ('$credit/refund?memo=$memo', 'refund-request'),
        ('$credit/refunds/$_refund', 'refund'),
        ('/more', 'more'),
        ('/more/offline-queue', 'offline-queue'),
        ('/more/offline-queue/prepare', 'offline-prepare'),
        ('/more/offline-queue/new', 'offline-draft-new'),
        ('/more/reconciliation/notices/$_notice', 'reconciliation-notice'),
        ('/invoices/scan', 'invoice-scan'),
      ]) {
        await visit(tester, 'staff', location, name);
      }
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 40)),
  );
}
