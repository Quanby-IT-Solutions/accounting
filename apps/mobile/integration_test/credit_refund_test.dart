// CRD-5. On-device proof of requesting a refund linked to a posted credit
// memo against a running sandbox (FND-2). Not part of `flutter test`. Start
// `pnpm --filter @repo/e2e-web sandbox`, seed it with
// `node apps/mobile/integration_test/support/credit_refund_seed.mjs` (it
// prints the CRD5_* dart-defines), push the credentials file, then:
//
//   flutter test integration_test/credit_refund_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device> \
//     <the CRD5_* defines>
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
import 'package:mobile/features/credits/presentation/screens/refund_request_screen.dart';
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
const _paidId = int.fromEnvironment('CRD5_PAID_ID');
const _paidMemo = int.fromEnvironment('CRD5_PAID_MEMO');
const _paidMax = String.fromEnvironment('CRD5_PAID_MAX');
const _paidOutstanding = String.fromEnvironment('CRD5_PAID_OUTSTANDING');
const _unpaidId = int.fromEnvironment('CRD5_UNPAID_ID');
const _unpaidMemo = int.fromEnvironment('CRD5_UNPAID_MEMO');
const _unpaidOutstanding = String.fromEnvironment('CRD5_UNPAID_OUTSTANDING');
const _invoiceId = _paidId;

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
    if (o.method == 'POST' && o.uri.path.endsWith('/invoice-credits/refunds')) {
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

  Future<void> tapVisible(WidgetTester tester, Finder target) async {
    await until(tester, target);
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await until(tester, target);
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  testWidgets(
    'AC1-AC4: on the paid invoice the posted memo offers a refund whose '
    'maximum is the server\'s; the request is saved first and sent once; on '
    'the unpaid invoice there is nothing to refund and the outstanding '
    'carries the credit',
    (tester) async {
      final client = await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      // Let the post-sign-in landing finish first, or it replaces the route.
      await until(tester, find.text('Invoice dashboard'));
      await tester.pumpAndSettle();
      final router = GoRouter.of(tester.element(find.byType(NavigationBar)));

      router.go('/credit-memos/invoices/$_paidId/memos/$_paidMemo');
      await tapVisible(
        tester,
        find.widgetWithText(OutlinedButton, 'Request refund'),
      );
      await until(
        tester,
        find.bySemanticsLabel('Maximum refund ${formatMoney(_paidMax)}'),
      );
      expect(
        find.bySemanticsLabel(
          'Invoice outstanding ${formatMoney(_paidOutstanding)}',
        ),
        findsOneWidget,
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Refund amount'),
        _paidMax,
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Reason'),
        'CRD-5 device refund',
      );
      await tester.pump();
      await tapVisible(
        tester,
        find.widgetWithText(FilledButton, 'Request refund'),
      );
      await until(tester, find.text(refundRequestedMessage));

      final posts = network.entries.where(
        (e) =>
            e.method == 'POST' &&
            e.uri.path.endsWith('/invoice-credits/refunds'),
      );
      expect(posts.map((e) => e.status), [200]);
      final key = network.creditKeys.single;
      final container = app(tester);
      final record = (await container
          .read(operationRecordStoreProvider)
          .find(
            CacheContext.of(container.read(currentWorkspaceProvider)!),
            key,
          ))!;
      expect(record.kind, 'credit.refundRequest');
      expect(record.state, OperationState.confirmed.name);
      final payload = OperationRecordStore.payloadOf(record);
      expect(payload['requestId'], key);
      expect(payload['salesInvoiceId'], _paidId);
      final refunds =
          (await client.dio.get<dynamic>(
                '${ApiConstants.invoiceCredits}/refunds',
                queryParameters: {'salesInvoiceId': '$_paidId'},
              )).data
              as List<dynamic>;
      final created = refunds.cast<Map<String, dynamic>>().single;
      expect('${created['id']}', record.serverRecordId);
      expect(created['refundAmount'], _paidMax);
      expect(created['postingStatus'], 'unposted');

      // The unpaid invoice: no tender, so nothing to refund.
      router.go('/credit-memos/invoices/$_unpaidId/refund?memo=$_unpaidMemo');
      await until(tester, find.bySemanticsLabel('Maximum refund ₱0.00'));
      expect(
        find.bySemanticsLabel(
          'Invoice outstanding ${formatMoney(_unpaidOutstanding)}',
        ),
        findsOneWidget,
      );
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 5)),
  );

  testWidgets(
    'AC5: without the invoice grants (credit.refund.manage), the form shows '
    'denied, and a forced request gets 403 (audited on the server)',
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
          ).go('/credit-memos/invoices/$_unpaidId/refund?memo=$_unpaidMemo');
          await until(tester, find.text('You don’t have access'));
          final key = newIdempotencyKey();
          final forced = await client.dio.post<dynamic>(
            '${ApiConstants.invoiceCredits}/refunds',
            data: {
              'requestId': key,
              'salesInvoiceId': _unpaidId,
              'linkedReturnRef': 'forced',
              'refundMethod': 'cash',
              'refundAmount': 1,
              'refundReason': 'CRD-5 forced',
            },
            options: Options(
              headers: {'Idempotency-Key': key},
              validateStatus: (_) => true,
            ),
          );
          expect(forced.statusCode, 403);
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
