// OFF-5. On-device proof of the read-only manual invoice history (M25)
// against a running sandbox (FND-2). Not part of `flutter test`. Start
// `pnpm --filter @repo/e2e-web sandbox`, push the credentials file, run
// `node apps/mobile/integration_test/support/manual_history_seed.mjs` (sandbox
// only), then:
//
//   flutter test integration_test/manual_invoice_history_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device> \
//     <the seed's dart-defines>
//
// Print opens the system print dialog, so it is proven by the widget tests
// only (test/manual_invoice_history_test.dart).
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
import 'package:mobile/features/offline/presentation/manual_invoice_history_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _paperId = int.fromEnvironment('OFF5_PAPER_ID');
const _paperSerial = String.fromEnvironment('OFF5_PAPER_SERIAL');
const _legacySerial = String.fromEnvironment('OFF5_LEGACY_SERIAL');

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

/// Every action label M25 forbids on a manual record.
final _forbidden = RegExp(
  r'issue|post\b|posting|credit|buyer|refund|share link|email',
  caseSensitive: false,
);

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final skip =
      _baseUrl.isEmpty ||
      credentialsPath.isEmpty ||
      _paperId == 0 ||
      _legacySerial.isEmpty;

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

  /// The route key of the loaded record with [serial] (the tile's target).
  String Function(String) keyFinder(WidgetTester tester) => (serial) {
    final container = ProviderScope.containerOf(
      tester.element(find.byType(App)),
    );
    final history = container.read(manualInvoiceHistoryProvider).value!;
    return [
      ...history.paperRegister,
      ...history.legacy,
    ].firstWhere((r) => r.serial == serial).key;
  };

  GoRouter router(WidgetTester tester) =>
      GoRouter.of(tester.element(find.byType(NavigationBar)));

  List<String> buttonLabels(WidgetTester tester) => [
    for (final text in tester.widgetList<Text>(
      find.descendant(
        // The record screen only: the shell's own workspace bar has "Switch".
        of: find.descendant(
          of: find.byType(ManualInvoiceDetailScreen),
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

  testWidgets(
    'All branches: both kinds with their own identity, no action on a '
    'record, and the source-record copy labelled as a copy (AC1-AC3)',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'business-admin');
      await until(tester, find.text('All branches'));
      await tester.tap(find.text('All branches'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Continue'));
      await until(tester, find.byType(NavigationBar));

      router(tester).go(manualHistoryPath);
      await until(tester, find.text(_paperSerial));
      await until(tester, find.text(_legacySerial));
      expect(find.textContaining('Paper register record #$_paperId'), findsOne);
      expect(find.textContaining('Legacy manual invoice, INV-OFF5'), findsOne);
      expect(network.to('/einvoice/manual-invoices').single.status, 200);
      expect(network.to('/einvoice/downtime-invoices').single.status, 200);

      final recordKey = keyFinder(tester);
      // AC2: the legacy record has no action at all.
      router(tester).go('$manualHistoryPath/${recordKey(_legacySerial)}');
      await until(tester, find.text('Legacy manual invoice'));
      expect(buttonLabels(tester), isEmpty);
      router(tester).go(manualHistoryPath);
      await until(tester, find.text(_paperSerial));

      // AC2 + AC3: the paper record offers only its copy.
      router(tester).go('$manualHistoryPath/${recordKey(_paperSerial)}');
      await until(tester, find.text('Paper register record #$_paperId'));
      expect(buttonLabels(tester), ['Open source-record copy']);
      for (final label in buttonLabels(tester)) {
        expect(
          _forbidden.hasMatch(label.replaceAll('source-record', '')),
          isFalse,
        );
      }
      await tester.tap(find.text('Open source-record copy'));
      await until(tester, find.text(paperCopyLabel));
      final copy = network.to(
        '/einvoice/downtime-paper-invoices/$_paperId/copy',
      );
      expect(copy.single.status, 200);
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'a concrete branch: only its legacy rows; the paper register is never '
    'asked for, and a forced copy is refused by the server (AC1, AC3)',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      router(tester).go(manualHistoryPath);
      await until(tester, find.text(_legacySerial));
      expect(find.text(_paperSerial), findsNothing);
      expect(network.to('/einvoice/downtime-invoices'), isEmpty);

      router(tester).go('$manualHistoryPath/paper-$_paperId/copy');
      await until(
        tester,
        find.textContaining('available only from All branches'),
      );
      expect(find.text(paperCopyLabel), findsNothing);
      final copy = network.to(
        '/einvoice/downtime-paper-invoices/$_paperId/copy',
      );
      expect(copy.single.status, 403);
      expectCleanNetwork(
        (e) => e.path.endsWith('/$_paperId/copy') && e.status == 403,
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'without downtime.manual.view: denied, and the server refuses with 403 '
    '(audited) (AC4)',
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
        '/accounting/manual-invoices',
        '/accounting/reports/invoices-issued-during-downtime',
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
        router(tester).go(manualHistoryPath);
        await until(tester, find.text('You don’t have access'));
        for (
          var i = 0;
          i < 40 && network.to('/einvoice/manual-invoices').isEmpty;
          i++
        ) {
          await tester.pump(const Duration(milliseconds: 250));
        }
        expect(network.to('/einvoice/manual-invoices').single.status, 403);
        expect(find.text(_legacySerial), findsNothing);
        // The dashboard staff land on is refused too (its report needs the
        // removed invoice grant): deliberate, like the history's own 403.
        expectCleanNetwork(
          (e) =>
              e.status == 403 &&
              (e.path.endsWith('/einvoice/manual-invoices') ||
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
