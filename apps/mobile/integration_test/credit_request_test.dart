// CRD-2. On-device proof of requesting a credit memo for an issued invoice
// line against a running sandbox (FND-2). Not part of `flutter test`. Start
// `pnpm --filter @repo/e2e-web sandbox`, seed it with
// `node apps/mobile/integration_test/support/credit_request_seed.mjs` (it
// prints the CRD2_* dart-defines), push the credentials file, then:
//
//   flutter test integration_test/credit_request_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device> \
//     <the CRD2_* defines>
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
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/credits/presentation/screens/credit_request_screen.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _invoiceId = int.fromEnvironment('CRD2_INVOICE_ID');
const _invoiceNo = String.fromEnvironment('CRD2_INVOICE_NO');
const _remainingValue = String.fromEnvironment('CRD2_REMAINING_VALUE');
const _remainingVat = String.fromEnvironment('CRD2_REMAINING_VAT');

const _invoiceGrants = {
  '/accounting/sales-invoice',
  '/accounting/sales-invoice-official-receipt',
};

typedef _Entry = ({String method, Uri uri, int? status, String outcome});

class _NetworkLog extends Interceptor {
  final entries = <_Entry>[];

  /// Requests sent, answered or not (for a failure message).
  final sent = <String>[];

  /// The `Idempotency-Key` of each credit request sent (not a secret).
  final creditKeys = <String>[];

  @override
  void onRequest(RequestOptions o, RequestInterceptorHandler handler) {
    sent.add('${o.method} ${o.uri.path}');
    if (o.method == 'POST' && o.uri.path.endsWith('/invoice-credits')) {
      creditKeys.add('${o.extra[idempotencyKeyExtra]}');
    }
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

  Iterable<_Entry> creditPosts() => network.entries.where(
    (e) => e.method == 'POST' && e.uri.path.endsWith('/invoice-credits/issue'),
  );

  Future<List<dynamic>> memos(ApiClient client) async =>
      (await client.dio.get<dynamic>(
            ApiConstants.invoiceCredits,
            queryParameters: {'salesInvoiceId': '$_invoiceId'},
          )).data
          as List<dynamic>;

  testWidgets(
    'AC1-AC4: branch staff see the line\'s remaining values net of the '
    'pending credit, a price reduction offers no quantity or restock, the '
    'credit memo is saved first, created and posted once with its UUID, and '
    'an over-credit is refused with no second memo',
    (tester) async {
      final client = await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      GoRouter.of(
        tester.element(find.byType(NavigationBar)),
      ).go('/credit-memos/invoices/$_invoiceId/request');
      // RON-406: the web's form.
      await until(tester, find.textContaining('Remaining quantity'));

      // AC1: fresh from the server, net of the pending price reduction.
      expect(
        find.bySemanticsLabel('Original invoice, $_invoiceNo'),
        findsOneWidget,
      );
      expect(
        find.text(
          'Remaining quantity 2; remaining credit '
          '${formatMoney(_remainingValue)}.',
        ),
        findsOneWidget,
      );
      expect(
        find.textContaining(
          'VAT in this credit: ${formatMoney(_remainingVat)}',
        ),
        findsNothing, // the default is one of the two items
      );
      final reads = network.entries.map((e) => e.uri.path).toList();
      expect(
        reads,
        containsAll([
          '/api/v1/sales-invoice-official-receipt/invoices/$_invoiceId',
          '/api/v1/invoice-credits',
          '/api/v1/invoice-credits/refunds',
          '/api/v1/invoice-credits/source',
        ]),
      );

      // AC2: a price reduction has no quantity and no restock.
      Future<void> type(CreditKind from, CreditKind to) async {
        await tester.tap(find.text(from.label).first);
        await tester.pumpAndSettle();
        await tester.tap(find.text(to.label).last);
        await tester.pumpAndSettle();
      }

      const restock = 'Restore returned goods to stock';
      await type(CreditKind.quantityReturn, CreditKind.priceReduction);
      expect(find.widgetWithText(TextField, 'Quantity returned'), findsNothing);
      expect(find.text(restock), findsNothing);
      await type(CreditKind.priceReduction, CreditKind.quantityReturn);
      expect(find.text(restock), findsOneWidget);

      // AC3: one return of one item, ₱100.00.
      await tester.enterText(
        find.widgetWithText(TextField, 'Credit amount (including any VAT)'),
        '100.00',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Reason'),
        'CRD-2 device return',
      );
      await tester.pump();
      final request = find.widgetWithText(
        FilledButton,
        'Create & Post Credit Memo',
      ); // RON-406
      // The form is a lazy list: scroll the button into being first.
      await tester.scrollUntilVisible(
        request,
        200,
        scrollable: find
            .descendant(
              of: find.byType(CreditRequestScreen),
              matching: find.byType(Scrollable),
            )
            .first,
      );
      await tester.pumpAndSettle();
      await tester.tap(request);
      await until(tester, find.textContaining('was created and posted.'));
      expect(creditPosts().map((e) => e.status), [200]);
      final key = network.creditKeys.single;
      final container = app(tester);
      final record = (await container
          .read(operationRecordStoreProvider)
          .find(
            CacheContext.of(container.read(currentWorkspaceProvider)!),
            key,
          ))!;
      expect(record.state, OperationState.confirmed.name);
      expect(record.kind, 'credit.issue');
      final payload = OperationRecordStore.payloadOf(record);
      expect(payload['requestId'], key);
      expect(payload, containsPair('memoKind', 'quantity_return'));
      expect(payload, containsPair('quantityReturned', 1));
      expect(payload, containsPair('returnAmount', 100));
      expect(payload, containsPair('restock', false)); // RON-406
      final created = (await memos(
        client,
      )).where((m) => '${m['id']}' == record.serverRecordId);
      expect(created.single['approvalStatus'], 'posted'); // RON-406
      expect(created.single['returnAmount'], '100.00');

      // AC4: forced through the app's own client, nothing new is written:
      // the same request answers the same memo.
      final before = (await memos(client)).length;
      Future<int?> force(Map<String, Object?> body, String key) async =>
          (await client.dio.post<dynamic>(
            '${ApiConstants.invoiceCredits}/issue',
            data: body,
            options: Options(
              headers: {'Idempotency-Key': key},
              validateStatus: (_) => true,
            ),
          )).statusCode;
      expect(await force(payload, key), 200);
      // Over-credit: more than the line's remaining value.
      const over = '22222222-2222-4222-8222-222222222222';
      final overStatus = await force({
        ...payload,
        'requestId': over,
        'memoKind': 'price_reduction',
        'quantityReturned': 0,
        'restock': false,
        'returnAmount': 999999,
      }, over);
      expect(overStatus, 400);
      expect((await memos(client)).length, before);

      expectCleanNetwork(
        (e) =>
            e.method == 'POST' &&
            e.uri.path.endsWith('/invoice-credits/issue') &&
            e.status == 400,
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 5)),
  );

  testWidgets(
    'AC5: without the invoice grants (credit.memo.request), the form shows '
    'denied and asks nothing, and a forced request gets 403 (audited on the '
    'server)',
    (tester) async {
      await withStaffRoutes(
        (original) =>
            ({...original}..removeAll(_invoiceGrants))
              ..add('/accounting/credit-memo'),
        () async {
          final client = await launch(tester);
          await signIn(tester, 'branch-staff');
          await until(tester, find.byType(NavigationBar));
          GoRouter.of(
            tester.element(find.byType(NavigationBar)),
          ).go('/credit-memos/invoices/$_invoiceId/request');
          await until(tester, find.text('You don’t have access'));
          expect(
            network.entries.where(
              (e) => e.uri.path.contains('/invoice-credits'),
            ),
            isEmpty,
          );
          const key = '11111111-1111-4111-8111-111111111111';
          final forced = await client.dio.post<dynamic>(
            '${ApiConstants.invoiceCredits}/issue',
            data: {
              'requestId': key,
              'salesInvoiceId': _invoiceId,
              'salesInvoiceLineId': 1,
              'memoKind': 'price_reduction',
              'quantityReturned': 0,
              'returnAmount': 1,
              'returnReason': 'CRD-2 forced',
              'itemCondition': 'good',
              'restock': false,
            },
            options: Options(
              headers: {'Idempotency-Key': key},
              validateStatus: (_) => true,
            ),
          );
          expect(forced.statusCode, 403);
          expect('${forced.data}', isNot(contains('returnNo')));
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
