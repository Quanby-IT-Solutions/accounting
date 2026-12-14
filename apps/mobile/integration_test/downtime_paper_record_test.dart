// OFF-8. On-device proof of recording a paper original in the downtime
// register (M27, F7) against a running sandbox (FND-2). Not part of
// `flutter test`. Start `pnpm --filter @repo/e2e-web sandbox`, push the
// credentials file, then:
//
//   flutter test integration_test/downtime_paper_record_test.dart -d <device> \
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
import 'package:mobile/features/offline/data/downtime_paper_record.dart';
import 'package:mobile/features/offline/data/downtime_report.dart';
import 'package:mobile/features/offline/presentation/downtime_paper_record_screen.dart';
import 'package:mobile/features/offline/presentation/downtime_report_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');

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
  final skip = _baseUrl.isEmpty || credentialsPath.isEmpty;
  final tag = DateTime.now().millisecondsSinceEpoch
      .toRadixString(36)
      .toUpperCase();
  final serial = 'PB8-$tag';
  final deniedSerial = 'PB8D-$tag';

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

  DowntimeReport? loaded(WidgetTester tester) => ProviderScope.containerOf(
    tester.element(find.byType(App)),
  ).read(downtimeReportProvider).value;

  GoRouter router(WidgetTester tester) =>
      GoRouter.of(tester.element(find.byType(NavigationBar)));

  void expectCleanNetwork([bool Function(_Entry)? allowed]) {
    final failures = network.entries.where(
      (e) =>
          (e.outcome != 'ok' || (e.status ?? 0) >= 400) &&
          !(e.path.endsWith('/auth/sign-in/email') && e.status == 429) &&
          !(allowed?.call(e) ?? false),
    );
    expect(failures.toList(), isEmpty, reason: 'unexpected failed requests');
  }

  Future<void> enter(WidgetTester tester, String label, String text) async {
    final field = find.widgetWithText(TextField, label);
    await tester.ensureVisible(field);
    await tester.enterText(field, text);
    await tester.pump();
  }

  /// Fills the form: the serial, today as the printed date (picked, never
  /// defaulted), no time (date-only), and the amounts.
  Future<void> fill(
    WidgetTester tester, {
    String vatable = '100.00',
    String vat = '12.00',
    String? number,
  }) async {
    await enter(tester, 'Booklet serial', number ?? serial);
    final date = find.bySemanticsLabel(RegExp('^Printed date'));
    await tester.ensureVisible(date);
    await tester.tap(date);
    await tester.pumpAndSettle();
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    await enter(tester, 'VATable amount', vatable);
    await enter(tester, 'VAT', vat);
    await enter(tester, 'Customer name (optional)', 'OFF8 device buyer');
  }

  Future<void> recordAndConfirm(WidgetTester tester) async {
    final button = find.widgetWithText(FilledButton, 'Record paper invoice');
    await tester.ensureVisible(button);
    await tester.tap(button);
    await until(tester, find.text('Record this paper invoice?'));
    await tester.tap(find.text('Record'));
    await tester.pump();
  }

  testWidgets(
    'the administrator records a paper original: date-only evidence, one row '
    'in the report; changed facts for the serial are a conflict (AC1-AC3)',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'business-admin');
      await until(tester, find.text('All branches'));
      await tester.tap(find.text('All branches'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Continue'));
      await until(tester, find.byType(NavigationBar));
      router(tester).go(downtimeReportPath);
      await until(tester, find.text('Record paper invoice'));
      await tester.ensureVisible(find.text('Record paper invoice'));
      await tester.tap(find.text('Record paper invoice'));
      await until(tester, find.text('Record a paper invoice'));
      await fill(tester);
      await recordAndConfirm(tester);
      await until(tester, find.text('Paper invoice recorded'));
      final post = network.to('/einvoice/downtime-paper-invoices').single;
      expect(post.method, 'POST');
      expect(post.status, 200);

      // Back on the report: the record is one date-only row.
      await tester.tap(find.text('Back to the downtime report'));
      await until(tester, find.textContaining('Company-wide'));
      for (var i = 0; i < 160 && loaded(tester) == null; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      final rows = loaded(
        tester,
      )!.rows.where((r) => r.provisionalNumber == serial);
      expect(rows, hasLength(1));
      expect(rows.single.dateOnly, isTrue);
      expect(rows.single.total, '112.00');

      // The same serial with different amounts: the server keeps the first.
      router(tester).go(downtimePaperRecordPath);
      await until(tester, find.text('Record a paper invoice'));
      await fill(tester, vatable: '200.00', vat: '24.00');
      await recordAndConfirm(tester);
      await until(tester, find.text(PaperRecordFailure.conflict.message));
      expect(
        network.to('/einvoice/downtime-paper-invoices').map((e) => e.status),
        [200, 409],
      );
      expectCleanNetwork(
        (e) =>
            e.status == 409 &&
            e.path.endsWith('/einvoice/downtime-paper-invoices'),
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'without downtime.paper.record the form is denied, and a forced save '
    'gets 403 from the server (audited); nothing is recorded (AC4)',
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
        router(tester).go(downtimePaperRecordPath);
        await until(tester, find.text('You don’t have access'));
        expect(find.text('Record paper invoice'), findsNothing);
        // Forced through the app's own repository and Dio (its session and
        // workspace headers): the server decides and audits.
        final container = ProviderScope.containerOf(
          tester.element(find.byType(App)),
        );
        final today = DateTime.now().toUtc().add(const Duration(hours: 8));
        Object? refusal;
        try {
          await container.read(downtimePaperRecordRepositoryProvider).record({
            'bookletSerial': deniedSerial,
            'issuedDate': today.toIso8601String().substring(0, 10),
            'vatable': '100.00',
            'vat': '12.00',
          }, newIdempotencyKey());
        } on DioException catch (error) {
          refusal = error.response?.statusCode;
        }
        expect(refusal, 403);
        expect(
          network.to('/einvoice/downtime-paper-invoices').single.status,
          403,
        );
        // Deliberate too: the dashboard staff land on (its report needs the
        // removed invoice grant), and the downtime report under the form,
        // which still asks the server without its key (OFF-7).
        expectCleanNetwork(
          (e) =>
              e.status == 403 &&
              (e.path.endsWith('/einvoice/downtime-paper-invoices') ||
                  e.path.endsWith('/einvoice/downtime-invoices') ||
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
