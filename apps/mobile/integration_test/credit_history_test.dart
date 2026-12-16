// CRD-1. On-device proof of browsing credit memos and refunds against a
// running sandbox (FND-2). Not part of `flutter test`. Start
// `pnpm --filter @repo/e2e-web sandbox`, seed it with
// `node apps/mobile/integration_test/support/credits_seed.mjs` (it prints
// the CRD1_* dart-defines), push the credentials file, then:
//
//   flutter test integration_test/credit_history_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device> \
//     <the CRD1_* defines>
import 'dart:async';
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
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/screens/invoice_credits_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _invoiceId = int.fromEnvironment('CRD1_INVOICE_ID');
const _invoiceNo = String.fromEnvironment('CRD1_INVOICE_NO');
const _posted = String.fromEnvironment('CRD1_POSTED');
const _pending = String.fromEnvironment('CRD1_PENDING');
const _refund = String.fromEnvironment('CRD1_REFUND');

const _invoiceGrants = {
  '/accounting/sales-invoice',
  '/accounting/sales-invoice-official-receipt',
};

typedef _Entry = ({String method, Uri uri, int? status, String outcome});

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

/// Holds, or fails to connect, the refund history (AC2): the device's own
/// way to see the writes paused while a history loads or after it failed.
class _RefundGate extends Interceptor {
  Completer<void>? hold;
  bool fail = false;

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    if (!options.uri.path.endsWith('/invoice-credits/refunds')) {
      return handler.next(options);
    }
    await hold?.future;
    if (fail) {
      // A server failure (not "offline", which the shell also offers to
      // retry): only the history's own Retry answers it.
      return handler.reject(
        DioException.badResponse(
          statusCode: 503,
          requestOptions: options,
          response: Response<dynamic>(requestOptions: options, statusCode: 503),
        ),
        true,
      );
    }
    handler.next(options);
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
  late _RefundGate gate;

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
    gate = _RefundGate();
    client.dio.interceptors
      ..insert(0, network)
      ..add(gate);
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
        'sources: ${app(tester).read(creditSourceInvoicesProvider)}\n'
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

  // On the invoice's credit screen: the tab beneath has its own "Request
  // credit memo".
  FilledButton button(WidgetTester tester, String label) =>
      tester.widget<FilledButton>(
        find.ancestor(
          of: find.descendant(
            of: find.byType(InvoiceCreditsScreen),
            matching: find.text(label),
          ),
          matching: find.byType(FilledButton),
        ),
      );

  testWidgets(
    'AC1-AC3: branch staff with the invoice grant (no Credit Memo view '
    'grant needed) open the tab, pick the issued invoice, and see both '
    'histories with status and source invoice number; writes wait for both '
    'histories; the posted memo opens its PDF, the pending one has none',
    (tester) async {
      await withStaffRoutes(
        // The invoice grant, and write on Credit Memo for the write buttons.
        (original) =>
            {...original, '/accounting/sales-invoice'}
              ..add('/accounting/credit-memo'),
        () async {
          await launch(tester);
          await signIn(tester, 'branch-staff');
          // The first tab has finished loading: a tap sooner can be lost
          // while the app lands on it after sign-in.
          await until(tester, find.text('Matching invoices'));
          await tester.pumpAndSettle();
          await tester.tap(
            find.descendant(
              of: find.byType(NavigationBar),
              matching: find.text('Credit Memos'),
            ),
          );
          await until(tester, find.text('Search invoices'));
          await tester.enterText(
            find.widgetWithText(TextField, 'Search invoices'),
            _invoiceNo,
          );
          await tester.testTextInput.receiveAction(TextInputAction.search);
          await until(tester, find.text('Invoice $_invoiceNo'));
          final sources = network.entries.lastWhere(
            (e) =>
                e.uri.path.endsWith('/sales-invoice-official-receipt/invoices'),
          );
          expect(sources.uri.queryParameters['source'], 'electronic');

          // AC2: the refund history held → writes paused, with the reason.
          gate.hold = Completer<void>();
          await tester.ensureVisible(find.text('Invoice $_invoiceNo'));
          await tester.pumpAndSettle();
          await tester.tap(find.text('Invoice $_invoiceNo'));
          await until(tester, find.text(historyLoadingReason));
          expect(
            button(tester, 'New credit memo').onPressed,
            isNull,
          ); // RON-415
          expect(button(tester, 'Record refund').onPressed, isNull);
          expect(find.text(historyLoadingReason), findsNWidgets(2));
          // ... then failed → still paused, with the failure shown.
          gate.fail = true;
          gate.hold!.complete();
          await until(tester, find.text(historyFailedReason));
          expect(
            button(tester, 'New credit memo').onPressed,
            isNull,
          ); // RON-415
          expect(button(tester, 'Record refund').onPressed, isNull);
          // ... and once both load, the writes are available.
          gate
            ..fail = false
            ..hold = null;
          // In view first: a control under the navigation bar would switch
          // tabs instead.
          await tester.ensureVisible(find.text('Retry'));
          await tester.pumpAndSettle();
          await tester.tap(find.text('Retry'));
          await until(tester, find.textContaining('$_refund · '));
          expect(
            button(tester, 'New credit memo').onPressed,
            isNotNull,
          ); // RON-415
          expect(button(tester, 'Record refund').onPressed, isNotNull);

          // AC1: both histories from the server, for this invoice.
          for (final path in ['/invoice-credits', '/invoice-credits/refunds']) {
            final read = network.entries.lastWhere(
              (e) => e.uri.path.endsWith(path) && e.status != null,
            );
            expect(read.status, 200, reason: path);
            expect(read.uri.queryParameters, {'salesInvoiceId': '$_invoiceId'});
          }
          expect(find.text('$_posted · Posted'), findsOneWidget);
          expect(find.text('$_pending · Pending'), findsOneWidget);
          expect(
            find.textContaining('Source invoice $_invoiceNo'),
            findsNWidgets(3),
          );
          expect(find.textContaining('for $_posted'), findsOneWidget);

          // AC3: the pending memo has no PDF and asks for none.
          await tester.ensureVisible(find.text('$_pending · Pending'));
          await tester.pumpAndSettle();
          await tester.tap(find.text('$_pending · Pending'));
          await until(tester, find.textContaining('has no PDF'));
          expect(find.text('Open credit memo PDF'), findsNothing);
          GoRouter.of(tester.element(find.byType(NavigationBar))).pop();
          await until(tester, find.text('$_posted · Posted'));

          // AC3: the posted memo's PDF from creditMemoPdf, every page.
          await tester.ensureVisible(find.text('$_posted · Posted'));
          await tester.pumpAndSettle();
          await tester.tap(find.text('$_posted · Posted'));
          await until(tester, find.text('Open credit memo PDF'));
          await tester.ensureVisible(find.text('Open credit memo PDF'));
          await tester.pumpAndSettle();
          await tester.tap(find.text('Open credit memo PDF'));
          await until(
            tester,
            find.bySemanticsLabel(RegExp(r'^Page 1 of \d+$')),
          );
          final pdf = network.entries.where(
            (e) => RegExp(r'/invoice-credits/\d+/pdf$').hasMatch(e.uri.path),
          );
          expect(pdf.single.status, 200);
          final memo = app(tester)
              .read(invoiceCreditMemosProvider(_invoiceId))
              .value!
              .firstWhere((m) => m.returnNo == _posted);
          expect(
            pdf.single.uri.path,
            endsWith('/invoice-credits/${memo.id}/pdf'),
          );
          final bytes = app(tester).read(creditMemoPdfProvider(memo.id)).value!;
          expect(utf8.decode(bytes.bytes.sublist(0, 5)), '%PDF-');
          expect(find.byTooltip('Share or save'), findsOneWidget);
          expect(find.byTooltip('Print'), findsOneWidget);

          // Only the deliberate, held-off refund read failed.
          expectCleanNetwork(
            (e) =>
                e.uri.path.endsWith('/invoice-credits/refunds') &&
                e.status == 503,
          );
        },
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 5)),
  );

  testWidgets(
    'AC4: without the invoice grants (credit.memo.view), the tab is gone, '
    'an old link shows denied, and forcing the reads gets 403 (audited on '
    'the server)',
    (tester) async {
      await withStaffRoutes(
        // The Credit Memo grant alone opens nothing.
        (original) =>
            ({...original}..removeAll(_invoiceGrants))
              ..add('/accounting/credit-memo'),
        () async {
          final client = await launch(tester);
          await signIn(tester, 'branch-staff');
          await until(tester, find.byType(NavigationBar));
          expect(
            find.descendant(
              of: find.byType(NavigationBar),
              matching: find.text('Credit Memos'),
            ),
            findsNothing,
          );
          GoRouter.of(
            tester.element(find.byType(NavigationBar)),
          ).go('/credit-memos/invoices/$_invoiceId');
          await until(tester, find.text('You don’t have access'));
          expect(find.textContaining('$_posted · '), findsNothing);
          // The screen asked nothing.
          expect(
            network.entries.where(
              (e) => e.uri.path.contains('/invoice-credits'),
            ),
            isEmpty,
          );

          // Forced through the app's own client: each read refused.
          final memo = await client.dio.get<dynamic>(
            ApiConstants.invoiceCredits,
            queryParameters: {'salesInvoiceId': '$_invoiceId'},
            options: Options(validateStatus: (_) => true),
          );
          final refunds = await client.dio.get<dynamic>(
            '${ApiConstants.invoiceCredits}/refunds',
            queryParameters: {'salesInvoiceId': '$_invoiceId'},
            options: Options(validateStatus: (_) => true),
          );
          final pdf = await client.dio.get<dynamic>(
            '${ApiConstants.invoiceCredits}/1/pdf',
            options: Options(validateStatus: (_) => true),
          );
          for (final r in [memo, refunds, pdf]) {
            expect(r.statusCode, 403, reason: r.requestOptions.uri.path);
            expect('${r.data}', isNot(contains('returnNo')));
            expect('${r.data}', isNot(contains('base64')));
          }
          expectCleanNetwork(
            (e) =>
                (e.uri.path.contains('/invoice-credits') ||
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
