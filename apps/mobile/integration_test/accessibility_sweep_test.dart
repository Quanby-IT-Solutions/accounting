// REL-2 (guide §9 stage F, §10 "Native safety"). On-device sweep of every
// screen on a 360x640 view at 200 % text: no overflow or other framework
// error, every tap target at least 48x48 and labelled, every part reachable
// by scrolling, focus (Tab) in visual order, and no overflow with the
// keyboard up. Runs against a sandbox (FND-2) seeded with:
//
//   node apps/mobile/integration_test/support/documents_seed.mjs
//   node apps/mobile/integration_test/support/refund_decision_seed.mjs
//   node apps/mobile/integration_test/support/manual_history_seed.mjs
//   node apps/mobile/integration_test/support/offline_reconciliation_seed.mjs
//
// then (zsh: `${=DEFINES}` for the seeds' output):
//
//   flutter test integration_test/accessibility_sweep_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device> <defines>
// ignore_for_file: use_build_context_synchronously
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile/app.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _refundInvoice = int.fromEnvironment('CRD6_POST_INVOICE');
const _refund = int.fromEnvironment('CRD6_POST_REFUND');
const _paper = int.fromEnvironment('OFF5_PAPER_ID');
const _notice = int.fromEnvironment('OFF6_OWN_NOTICE');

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
  final skip =
      _baseUrl.isEmpty ||
      credentialsPath.isEmpty ||
      _refundInvoice == 0 ||
      _paper == 0 ||
      _notice == 0;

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

  final violations = <String>[];
  final audited = <String>[];

  /// The 360x640 view at 200 % text, with no system insets.
  void smallScreen(WidgetTester tester) {
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = const Size(720, 1280);
    tester.view.padding = FakeViewPadding.zero;
    tester.view.viewPadding = FakeViewPadding.zero;
    tester.view.viewInsets = FakeViewPadding.zero;
    tester.platformDispatcher.textScaleFactorTestValue = 2;
  }

  void resetScreen(WidgetTester tester) {
    tester.view.reset();
    tester.platformDispatcher.clearTextScaleFactorTestValue();
  }

  Future<void> settle(WidgetTester tester, [int steps = 12]) async {
    for (var i = 0; i < steps; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
  }

  final reported = <FlutterErrorDetails>[];

  /// Records framework errors with the widget that caused them, then lets
  /// the test binding see them as usual.
  void captureErrors() {
    final original = FlutterError.onError;
    FlutterError.onError = (details) {
      reported.add(details);
      original?.call(details);
    };
    addTearDown(() => FlutterError.onError = original);
  }

  void error(WidgetTester tester, String where) {
    final error = tester.takeException();
    if (error != null) {
      final source = reported.isEmpty
          ? ''
          : ' at ${RegExp(r'lib/[^ :]+\.dart:\d+').firstMatch('${reported.last}')?.group(0) ?? '?'}';
      violations.add('$where: ${'$error'.split('\n').first}$source');
    }
    reported.clear();
  }

  Future<void> guidelines(WidgetTester tester, String where) async {
    for (final (name, guideline) in [
      ('tap target', androidTapTargetGuideline),
      ('label', labeledTapTargetGuideline),
    ]) {
      final result = await guideline.evaluate(tester);
      if (!result.passed) {
        violations.add(
          '$where: $name: '
          '${(result.reason ?? '').split('\n').where((l) => l.trim().isNotEmpty).take(4).join(' / ')}',
        );
      }
    }
  }

  /// The largest vertical scrollable on screen (the page body).
  ScrollableState? body(WidgetTester tester) {
    ScrollableState? best;
    var area = 0.0;
    for (final element in find.byType(Scrollable).evaluate()) {
      final state = (element as StatefulElement).state as ScrollableState;
      if (state.position.axis != Axis.vertical) continue;
      final box = element.renderObject as RenderBox?;
      if (box == null || !box.hasSize) continue;
      final a = box.size.width * box.size.height;
      if (a > area) {
        area = a;
        best = state;
      }
    }
    return best;
  }

  /// Tab order: within one scrollable, the next stop is never above the last
  /// one unless it is on the same row (reading order).
  Future<void> focusOrder(WidgetTester tester, String where) async {
    // As the Navigator does for a new page: focus starts in the top
    // route's scope, never in a route covered by it.
    final pages = find.byType(Scaffold);
    if (pages.evaluate().isEmpty) return;
    FocusScope.of(tester.element(pages.last)).requestFocus();
    await tester.pump();
    final seen = <FocusNode>{};
    final last = <ScrollableState?, Rect>{};
    for (var i = 0; i < 30; i++) {
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pump(const Duration(milliseconds: 120));
      final node = FocusManager.instance.primaryFocus;
      final context = node?.context;
      if (node == null || context == null || !seen.add(node)) break;
      final box = context.findRenderObject();
      if (box is! RenderBox || !box.hasSize || !box.attached) continue;
      final scrollable = Scrollable.maybeOf(context);
      final offset = scrollable == null ? 0.0 : scrollable.position.pixels;
      final rect = (box.localToGlobal(Offset.zero) & box.size).translate(
        0,
        offset,
      );
      final previous = last[scrollable];
      if (previous != null &&
          rect.bottom <= previous.top + 1 &&
          !(rect.top < previous.bottom && rect.bottom > previous.top)) {
        violations.add(
          '$where: focus moved up from y=${previous.top.round()} to '
          'y=${rect.top.round()} (${context.widget.runtimeType})',
        );
      }
      last[scrollable] = rect;
    }
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pump();
  }

  /// Audits the screen on view: at the top and at each step down to the end
  /// of the page, then the focus order and the keyboard.
  Future<void> audit(WidgetTester tester, String where) async {
    await settle(tester);
    error(tester, where);
    await guidelines(tester, where);
    final page = body(tester);
    if (page != null) {
      for (var step = 0; step < 15; step++) {
        final position = page.position;
        if (position.pixels >= position.maxScrollExtent - 1) break;
        position.jumpTo(
          (position.pixels + position.viewportDimension * 0.8).clamp(
            0,
            position.maxScrollExtent,
          ),
        );
        await settle(tester, 2);
        error(tester, '$where (scrolled)');
        await guidelines(tester, '$where (scrolled ${step + 1})');
      }
      page.position.jumpTo(0);
      await settle(tester, 2);
    }
    await focusOrder(tester, where);
    error(tester, '$where (focus)');
    // The keyboard takes 300 of the 640 points.
    tester.view.viewInsets = const FakeViewPadding(bottom: 600);
    await settle(tester, 2);
    error(tester, '$where (keyboard)');
    tester.view.viewInsets = FakeViewPadding.zero;
    await settle(tester, 2);
    audited.add(where);
  }

  GoRouter appRouter(WidgetTester tester) =>
      GoRouter.of(tester.element(find.byType(Navigator).first));

  Future<void> visit(WidgetTester tester, String location) async {
    appRouter(tester).go(location);
    await audit(tester, location);
  }

  Dio dioOf(WidgetTester tester) => ProviderScope.containerOf(
    tester.element(find.byType(App)),
  ).read(dioProvider);

  Future<Object?> read(
    WidgetTester tester,
    String url, [
    Map<String, Object?>? query,
  ]) async =>
      (await dioOf(tester).get<Object?>(url, queryParameters: query)).data;

  tearDownAll(() {
    // ignore: avoid_print
    print('AUDITED ${audited.length}: ${audited.join(' ')}');
    for (final v in violations) {
      // ignore: avoid_print
      print('VIOLATION $v');
    }
  });

  testWidgets(
    'signed out: sign-in, registration, password recovery and the buyer view',
    (tester) async {
      await launch(tester);
      captureErrors();
      smallScreen(tester);
      addTearDown(() => resetScreen(tester));
      await until(tester, find.text('Sign in'));
      await audit(tester, '/login');
      for (final location in [
        '/register',
        '/forgot-password',
        '/reset-password?token=rel2-not-a-token',
        '/buyer-invoice/rel2-not-a-real-buyer-token-000',
      ]) {
        appRouter(tester).go(location);
        await audit(tester, location.split('?').first);
      }
      expect(violations, isEmpty);
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 10)),
  );

  testWidgets(
    'the business administrator in All branches: every setup, report and '
    'account screen',
    (tester) async {
      await launch(tester);
      captureErrors();
      await signIn(tester, 'business-admin');
      await until(tester, find.text('All branches'));
      smallScreen(tester);
      addTearDown(() => resetScreen(tester));
      await audit(tester, '/workspace');
      // The choice itself is made at the normal size.
      resetScreen(tester);
      await settle(tester, 4);
      await tester.ensureVisible(find.text('All branches'));
      await tester.tap(find.text('All branches'));
      await tester.pumpAndSettle();
      final go = find.text('Continue');
      await tester.ensureVisible(go);
      await tester.tap(go);
      await until(tester, find.byType(NavigationBar));
      smallScreen(tester);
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
        '/more/offline-queue',
        '/more/offline-queue/prepare',
        '/more/downtime-records',
        '/more/downtime-records/paper-$_paper',
        '/more/downtime-records/paper-$_paper/copy',
        '/more/reconciliation',
        '/more/downtime-report',
        '/more/downtime-report/record',
        '/more/account',
        '/more/account/security',
        '/more/account/delete',
      ]) {
        await visit(tester, location);
      }
      expect(violations, isEmpty);
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 30)),
  );

  testWidgets(
    'assigned-branch staff: invoices, documents, credits, refunds and '
    'offline screens',
    (tester) async {
      await launch(tester);
      captureErrors();
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      smallScreen(tester);
      addTearDown(() => resetScreen(tester));
      // Records from the seeds, found through the app's own session.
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
      final documents = await read(tester, ApiConstants.documents, {
        'invoiceId': '$issued',
      });
      final documentList =
          (documents as Map<String, dynamic>)['documents'] as List<dynamic>;
      final document = (documentList.first as Map<String, dynamic>)['id'];
      final memos =
          await read(tester, ApiConstants.invoiceCredits, {
                'salesInvoiceId': '$_refundInvoice',
              })
              as List<dynamic>;
      final memo = (memos.first as Map<String, dynamic>)['id'];
      for (final location in [
        '/dashboard',
        '/invoices',
        '/invoices/new',
        '/invoices/historical/new',
        '/invoices/$draft',
        '/invoices/$draft/edit',
        '/invoices/$draft/draft-pdf',
        '/invoices/$issued',
        '/invoices/$issued/documents/$document',
        '/credit-memos',
        '/credit-memos/invoices/$_refundInvoice',
        '/credit-memos/invoices/$_refundInvoice/memos/$memo',
        '/credit-memos/memos/$memo/pdf',
        '/credit-memos/invoices/$_refundInvoice/request',
        '/credit-memos/invoices/$_refundInvoice/refund?memo=$memo',
        '/credit-memos/invoices/$_refundInvoice/refunds/$_refund',
        '/more/offline-queue',
        '/more/offline-queue/prepare',
        '/more/offline-queue/new',
        '/more/reconciliation/notices/$_notice',
      ]) {
        await visit(tester, location);
      }
      expect(violations, isEmpty);
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 30)),
  );
}
