// OFF-7. On-device proof of the downtime report and its export in the
// server's branch scope (M27, G04) against a running sandbox (FND-2). Not part
// of `flutter test`. Start `pnpm --filter @repo/e2e-web sandbox`, push the
// credentials file, run
// `node apps/mobile/integration_test/support/downtime_report_seed.mjs`
// (sandbox only), then (zsh: `${=DEFINES}` to split the seed's output):
//
//   flutter test integration_test/downtime_report_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device> \
//     <the seed's dart-defines>
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile/app.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/offline/data/downtime_report.dart';
import 'package:mobile/features/offline/presentation/downtime_report_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _tag = String.fromEnvironment('OFF7_TAG');

/// Records what would reach the share sheet, so the run never blocks on
/// system UI. The export itself comes from the real server.
class _RecordingCsv extends CsvSharePlatform {
  final shared = <String>[];

  @override
  Future<bool> share(File file, String fileName, {Rect? origin}) async {
    shared.add(utf8.decode(file.readAsBytesSync()));
    return true;
  }
}

class _RecordingPdf extends PdfPlatform {
  final shared = <Uint8List>[];

  @override
  Future<void> share(Uint8List bytes, String filename) async =>
      shared.add(bytes);
}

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
  final skip = _baseUrl.isEmpty || credentialsPath.isEmpty || _tag.isEmpty;

  Map<String, dynamic> role(String name) =>
      ((jsonDecode(File(credentialsPath).readAsStringSync())
                  as Map<String, dynamic>)['accounts']
              as List)
          .cast<Map<String, dynamic>>()
          .firstWhere((item) => item['role'] == name);

  tearDownAll(() async => const FlutterSecureStorage().deleteAll());

  late _NetworkLog network;
  late _RecordingCsv csvShare;
  late _RecordingPdf pdfShare;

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
    // As main.dart: the export is written to the workspace cache (WSP-2).
    final store = WorkspaceCacheStore(
      root: appCacheRoot,
      keys: storage,
      currentGeneration: () => client.contextGenerationInterceptor.generation,
    );
    network = _NetworkLog();
    csvShare = _RecordingCsv();
    pdfShare = _RecordingPdf();
    client.dio.interceptors.insert(0, network);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sharedPreferencesProvider.overrideWithValue(prefs),
          csvSharePlatformProvider.overrideWithValue(csvShare),
          workspaceCacheStoreProvider.overrideWithValue(store),
          workspacePurgeProvider.overrideWithValue(
            WorkspacePurge(store, storage),
          ),
          pdfPlatformProvider.overrideWithValue(pdfShare),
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

  /// The report the app loaded (rows may sit below the fold).
  DowntimeReport? loaded(WidgetTester tester) => ProviderScope.containerOf(
    tester.element(find.byType(App)),
  ).read(downtimeReportProvider).value;

  List<String> serials(WidgetTester tester) =>
      loaded(tester)!.rows.map((r) => r.provisionalNumber).toList();

  Future<void> untilLoaded(WidgetTester tester) async {
    for (var i = 0; i < 160 && loaded(tester) == null; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
    expect(loaded(tester), isNotNull, reason: 'the report never loaded');
  }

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

  testWidgets(
    'assigned-branch staff: only their branch in the report and the CSV and '
    'PDF exports, which use the same filters (AC1-AC3)',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, find.byType(NavigationBar));
      router(tester).go(downtimeReportPath);
      await until(tester, find.textContaining('Your assigned branch only'));
      await untilLoaded(tester);
      final mine = serials(tester);
      expect(mine, containsAll(['OFF-OWN$_tag', 'MS-OWN$_tag']));
      expect(mine, isNot(contains('OFF-OTH$_tag')));
      expect(mine, isNot(contains('MS-OTH$_tag')));
      expect(mine, isNot(contains('PB-OFF7-$_tag')));
      expect(loaded(tester)!.totals.count, mine.length);
      final report = network.to('/einvoice/downtime-invoices').single;
      expect(report.status, 200);

      await tester.tap(find.text('Export CSV'));
      for (var i = 0; i < 80 && csvShare.shared.isEmpty; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      if (csvShare.shared.isEmpty) {
        final shown = find
            .byType(Text)
            .evaluate()
            .map((e) => (e.widget as Text).data)
            .whereType<String>()
            .join(' | ');
        fail('CSV was not shared. On screen: $shown');
      }
      expect(csvShare.shared, hasLength(1));
      expect(csvShare.shared.single, contains('OFF-OWN$_tag'));
      expect(csvShare.shared.single, isNot(contains('OFF-OTH$_tag')));
      expect(csvShare.shared.single, isNot(contains('PB-OFF7-$_tag')));
      await tester.tap(find.text('Export PDF'));
      for (var i = 0; i < 80 && pdfShare.shared.isEmpty; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      expect(pdfShare.shared, hasLength(1));
      final exports = network.to('/einvoice/downtime-invoices/export');
      expect(exports.map((e) => e.status), [200, 200]);
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'the administrator sees the company, paper register included, as before '
    'OFF-7 (AC1, AC3)',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'business-admin');
      await until(tester, find.text('All branches'));
      await tester.tap(find.text('All branches'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Continue'));
      await until(tester, find.byType(NavigationBar));
      router(tester).go(downtimeReportPath);
      await until(tester, find.textContaining('Company-wide'));
      await untilLoaded(tester);
      final all = serials(tester);
      expect(
        all,
        containsAll([
          'OFF-OWN$_tag',
          'OFF-OTH$_tag',
          'MS-OWN$_tag',
          'MS-OTH$_tag',
          'PB-OFF7-$_tag',
        ]),
      );
      // The paper record is one row, counted once.
      expect(all.where((s) => s == 'PB-OFF7-$_tag'), hasLength(1));
      final paper = loaded(
        tester,
      )!.rows.firstWhere((r) => r.provisionalNumber == 'PB-OFF7-$_tag');
      expect(paper.dateOnly, isTrue);
      expect(loaded(tester)!.totals.count, all.length);
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'without downtime.report.view: denied, and the server refuses with 403 '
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
        router(tester).go(downtimeReportPath);
        await until(tester, find.text('You don’t have access'));
        for (
          var i = 0;
          i < 40 && network.to('/einvoice/downtime-invoices').isEmpty;
          i++
        ) {
          await tester.pump(const Duration(milliseconds: 250));
        }
        expect(network.to('/einvoice/downtime-invoices').single.status, 403);
        expect(find.text('OFF-OWN$_tag'), findsNothing);
        // The dashboard staff land on is refused too (its report needs the
        // removed invoice grant): deliberate, like the history's own 403.
        expectCleanNetwork(
          (e) =>
              e.status == 403 &&
              (e.path.endsWith('/einvoice/downtime-invoices') ||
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
