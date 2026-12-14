// OFF-6. On-device proof of offline numbers and reconciliation in the
// server's branch scope (M26, G04) against a running sandbox (FND-2). Not part
// of `flutter test`. Start `pnpm --filter @repo/e2e-web sandbox`, push the
// credentials file, run
// `node apps/mobile/integration_test/support/offline_reconciliation_seed.mjs`
// (sandbox only), then:
//
//   flutter test integration_test/offline_reconciliation_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device> \
//     <the seed's dart-defines>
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
import 'package:mobile/features/offline/data/offline_reconciliation.dart';
import 'package:mobile/features/offline/presentation/offline_reconciliation_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _ownFinal = String.fromEnvironment('OFF6_OWN_FINAL');
const _otherFinal = String.fromEnvironment('OFF6_OTHER_FINAL');
const _ownNotice = int.fromEnvironment('OFF6_OWN_NOTICE');
const _otherNotice = int.fromEnvironment('OFF6_OTHER_NOTICE');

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
      _ownNotice == 0 ||
      _otherNotice == 0;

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
    network = _NetworkLog();
    client.dio.interceptors.insert(0, network);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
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

  /// The reconciliation the app loaded (rows may sit below the fold).
  OfflineReconciliation? loaded(WidgetTester tester) =>
      ProviderScope.containerOf(
        tester.element(find.byType(App)),
      ).read(offlineReconciliationReadProvider).value;

  GoRouter router(WidgetTester tester) =>
      GoRouter.of(tester.element(find.byType(NavigationBar)));

  List<String> buttonLabels(WidgetTester tester) => [
    for (final text in tester.widgetList<Text>(
      find.descendant(
        // The screen only: the shell's own workspace bar has "Switch".
        of: find.descendant(
          of: find.byType(OfflineReconciliationScreen),
          matching: find.byWidgetPredicate((w) => w is ButtonStyleButton),
        ),
        matching: find.byType(Text),
      ),
    ))
      text.data ?? '',
  ];

  void expectCleanNetwork([bool Function(_Entry)? allowed]) {
    final failures = network.entries.where(
      (e) =>
          (e.outcome != 'ok' || (e.status ?? 0) >= 400) &&
          !(e.path.endsWith('/auth/sign-in/email') && e.status == 429) &&
          !(allowed?.call(e) ?? false),
    );
    expect(failures.toList(), isEmpty, reason: 'unexpected failed requests');
  }

  /// Every action OFF-6 forbids.
  final forbidden = RegExp(
    r'reserve|finali[sz]e|renumber',
    caseSensitive: false,
  );

  testWidgets(
    'assigned-branch staff see only their branch; serials unchanged, no '
    'reserve, finalize or renumber; another branch\'s notice is not found '
    '(AC1-AC3)',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      router(tester).go(reconciliationPath);
      await until(tester, find.textContaining('Your assigned branch only'));
      await until(tester, find.textContaining('Offline invoice mappings'));
      final data = loaded(tester)!;
      final serials = data.mappings.map((m) => m.finalNumber).toList();
      expect(serials, contains(_ownFinal));
      expect(serials, isNot(contains(_otherFinal)));
      expect(data.notices.map((n) => n.id), contains(_ownNotice));
      expect(data.notices.map((n) => n.id), isNot(contains(_otherNotice)));
      expect(network.to('/einvoice/offline-reconciliation').single.status, 200);
      expect(network.to('/einvoice/offline-blocks').single.status, 200);
      expect(buttonLabels(tester).where(forbidden.hasMatch), isEmpty);

      router(tester).go('$reconciliationPath/notices/$_ownNotice');
      await until(tester, find.text('Print'));
      expect(find.text(_ownFinal), findsWidgets);
      expect(
        network
            .to('/einvoice/offline-sync-notices/$_ownNotice/pdf')
            .single
            .status,
        200,
      );

      router(tester).go('$reconciliationPath/notices/$_otherNotice');
      await until(tester, find.text('Notice not found'));
      expect(
        network
            .to('/einvoice/offline-sync-notices/$_otherNotice/pdf')
            .single
            .status,
        404,
      );
      expectCleanNetwork(
        (e) => e.path.endsWith('/$_otherNotice/pdf') && e.status == 404,
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'the administrator sees the company, as before OFF-6 (AC1)',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'business-admin');
      await until(tester, find.text('All branches'));
      await tester.tap(find.text('All branches'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Continue'));
      await until(tester, find.byType(NavigationBar));
      router(tester).go(reconciliationPath);
      await until(tester, find.textContaining('Company-wide'));
      await until(tester, find.textContaining('Offline invoice mappings'));
      final serials = loaded(tester)!.mappings.map((m) => m.finalNumber);
      expect(serials, containsAll([_ownFinal, _otherFinal]));
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'without downtime.numbers.view or downtime.reconciliation.view: denied, '
    'and the server refuses with 403 (audited) (AC4)',
    (tester) async {
      // The business administrator takes the grants away (sandbox only).
      final admin = Dio(
        BaseOptions(
          baseUrl: _baseUrl,
          headers: {'Origin': Uri.parse(_baseUrl).origin},
          validateStatus: (_) => true,
        ),
      );
      final adminAccount = role('business-admin');
      Future<Response<dynamic>> adminSignIn() => admin.post<dynamic>(
        ApiConstants.signIn,
        data: {
          'email': adminAccount['email'],
          'password': adminAccount['password'],
        },
      );
      var signedIn = await adminSignIn();
      if (signedIn.statusCode == 429) {
        await Future<void>.delayed(signInRetryDelay(signedIn.headers));
        signedIn = await adminSignIn();
      }
      expect(signedIn.statusCode, 200);
      final cookie = signedIn.headers['set-cookie']!
          .firstWhere((v) => v.startsWith('quanby-accounting.session_token='))
          .split(';')
          .first;
      final asAdmin = Options(
        headers: {'Cookie': cookie},
        validateStatus: (_) => true,
      );
      final list = (await admin.get<dynamic>(
        '${ApiConstants.versionedUrl}/users',
        options: asAdmin,
      )).data;
      final users =
          (list is Map
                  ? (list['data'] ?? list['users'] ?? list['items'])
                  : list)
              as List;
      final staff = users.cast<Map<String, dynamic>>().firstWhere(
        (u) => u['email'] == role('branch-staff')['email'],
      );
      final original = (staff['allowedRoutes'] as List).cast<String>();
      const removed = {
        '/accounting/sales-invoice',
        '/accounting/sales-invoice-official-receipt',
        '/accounting/offline-reconciliation',
        '/accounting/offline-official-numbers',
      };
      final patched = await admin.patch<dynamic>(
        '${ApiConstants.versionedUrl}/users/${staff['id']}',
        data: {
          'allowedRoutes': original.where((r) => !removed.contains(r)).toList(),
        },
        options: asAdmin,
      );
      expect(patched.statusCode, 200);

      try {
        await launch(tester);
        await signIn(tester, 'branch-staff');
        await until(tester, find.byType(NavigationBar));
        router(tester).go(reconciliationPath);
        await until(tester, find.text('You don’t have access'));
        for (
          var i = 0;
          i < 40 && network.to('/einvoice/offline-reconciliation').isEmpty;
          i++
        ) {
          await tester.pump(const Duration(milliseconds: 250));
        }
        expect(
          network.to('/einvoice/offline-reconciliation').single.status,
          403,
        );
        expect(find.text(_ownFinal), findsNothing);
        // The dashboard staff land on is refused too (its report needs the
        // removed invoice grant): deliberate, like the history's own 403.
        expectCleanNetwork(
          (e) =>
              e.status == 403 &&
              (e.path.endsWith('/einvoice/offline-reconciliation') ||
                  e.path.endsWith('/invoice-reports')),
        );
      } finally {
        await admin.patch<dynamic>(
          '${ApiConstants.versionedUrl}/users/${staff['id']}',
          data: {'allowedRoutes': original},
          options: asAdmin,
        );
      }
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
