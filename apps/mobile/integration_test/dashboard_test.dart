// DSH-1. On-device proof of the dashboard against a running sandbox (FND-2).
// Not part of `flutter test`. Start `pnpm --filter @repo/e2e-web sandbox`,
// then:
//
//   flutter test integration_test/dashboard_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device>
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile/app.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_summary.dart';
import 'package:mobile/features/dashboard/presentation/widgets/sales_export.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');

typedef _Entry = ({String method, Uri uri, int? status, String outcome});

/// The device test's network tab: every request and how it ended.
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

  Iterable<_Entry> get reports =>
      entries.where((e) => e.uri.path.endsWith('/invoice-reports'));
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

  Future<ApiClient> launch(WidgetTester tester) async {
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
    return client;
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

  /// Nothing failed except what [allowed] lets through.
  void expectCleanNetwork([bool Function(_Entry)? allowed]) {
    final failures = network.entries.where(
      (e) =>
          (e.outcome != 'ok' || (e.status ?? 0) >= 400) &&
          !(e.uri.path.endsWith('/auth/sign-in/email') && e.status == 429) &&
          !(allowed?.call(e) ?? false),
    );
    expect(failures.toList(), isEmpty, reason: 'unexpected failed requests');
  }

  final today = BusinessDate.todayInManila();

  /// The report is on screen: "Sales movement" has its answer.
  final loaded = find.byWidgetPredicate(
    (w) => w is SalesReportActions && w.report != null,
  );

  /// The report's own requests once it is filtered. The summary cards also
  /// ask for the plain last 12 months, which is left out here.
  Iterable<Uri> filtered() =>
      [for (final report in network.reports) report.uri].where(
        (uri) => !mapEquals(uri.queryParameters, {
          'from': BusinessDate.fromPicked(
            today.toUtcMidnight().subtract(const Duration(days: 364)),
          ).toIso(),
          'to': today.toIso(),
        }),
      );

  testWidgets(
    'AC1 + AC2: branch staff see the server totals for the last 12 months; '
    'each filter is sent; an invalid period is never sent',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'branch-staff');
      await until(tester, loaded);

      final first = network.reports.first;
      expect(first.status, 200);
      expect(first.uri.queryParameters, {
        'from': BusinessDate.fromPicked(
          today.toUtcMidnight().subtract(const Duration(days: 364)),
        ).toIso(), // RON-412
        'to': today.toIso(),
      });
      // Amounts are the server's decimal strings, shown as pesos.
      expect(find.textContaining('₱'), findsWidgets);

      final filters = app(tester).read(dashboardFiltersProvider.notifier);
      filters.setStatus(ReportStatus.posted);
      await until(tester, loaded);
      filters.setDelivery(ReportDelivery.notSent);
      await until(tester, loaded);
      await tester.enterText(
        find.widgetWithText(TextField, 'Search'),
        'zz-none',
      );
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await until(tester, loaded);
      expect(filtered().last.queryParameters, {
        'from': BusinessDate.fromPicked(
          today.toUtcMidnight().subtract(const Duration(days: 364)),
        ).toIso(), // RON-412
        'to': today.toIso(),
        'status': 'posted',
        'deliveryStatus': 'not_sent',
        'search': 'zz-none',
      });
      expect(network.reports.last.status, 200);

      // 366 days is asked for; 367 is refused on the device, never sent.
      BusinessDate back(int days) => BusinessDate.fromPicked(
        today.toUtcMidnight().subtract(Duration(days: days)),
      );
      var sent = filtered().length;
      expect(filters.setPeriod(back(365), today), isNull);
      await until(tester, loaded);
      expect(filtered().length, sent + 1);
      expect(filtered().last.queryParameters['from'], back(365).toIso());
      expect(network.reports.last.status, 200);
      sent = filtered().length;
      expect(
        filters.setPeriod(back(366), today),
        contains('Choose a period of 1 to 366 days'),
      );
      await tester.pumpAndSettle(const Duration(seconds: 1));
      expect(filtered().length, sent, reason: 'no request was sent');
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'AC4: All branches covers the company and says reporting; a branch '
    'narrows it',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'business-admin');
      await until(tester, find.text('All branches'));
      await tester.tap(find.text('All branches'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Continue'));
      await until(tester, loaded);

      final scope = find.textContaining('· All branches (reporting)');
      expect(scope, findsOneWidget);
      final companyWide = network.reports.last;
      expect(companyWide.status, 200);
      expect(companyWide.uri.queryParameters.containsKey('branchId'), isFalse);

      final branches = await app(tester).read(dashboardBranchesProvider.future);
      expect(branches, isNotNull);
      expect(branches!.length, greaterThan(1));
      app(
        tester,
      ).read(dashboardFiltersProvider.notifier).setBranch(branches.last.id);
      await until(tester, loaded);
      expect(
        filtered().last.queryParameters['branchId'],
        '${branches.last.id}',
      );
      expect(network.reports.last.status, 200);
      expect(scope, findsNothing);
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'AC5: without the grants, a deep link shows denied; the server refuses '
    'with 403 (audited) and no number is shown',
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
      var signedIn = await admin.post<dynamic>(
        ApiConstants.signIn,
        data: {
          'email': adminAccount['email'],
          'password': adminAccount['password'],
        },
      );
      if (signedIn.statusCode == 429) {
        final wait =
            int.tryParse(signedIn.headers.value('x-retry-after') ?? '') ?? 60;
        await Future<void>.delayed(Duration(seconds: wait + 1));
        signedIn = await admin.post<dynamic>(
          ApiConstants.signIn,
          data: {
            'email': adminAccount['email'],
            'password': adminAccount['password'],
          },
        );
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
      final staffEmail = role('branch-staff')['email'];
      final staff = users.cast<Map<String, dynamic>>().firstWhere(
        (u) => u['email'] == staffEmail,
      );
      final original = (staff['allowedRoutes'] as List).cast<String>();
      const removed = {
        '/dashboard',
        '/accounting/sales-invoice',
        '/accounting/sales-invoice-official-receipt',
        '/accounting/manual-invoices',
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
        // The server always includes /dashboard in route-access
        // (normalizeAllowedRoutes), so the tab stays; the report's own
        // grant, /accounting/sales-invoice, is what the server checks.
        // A deep link to the dashboard.
        GoRouter.of(
          tester.element(find.byType(NavigationBar)),
        ).go('/dashboard');
        await until(tester, find.text('You don’t have access'));
        for (var i = 0; i < 40 && network.reports.isEmpty; i++) {
          await tester.pump(const Duration(milliseconds: 250));
        }
        expect(network.reports, isNotEmpty, reason: 'the server was asked');
        expect(network.reports.last.status, 403);
        expect(find.textContaining('₱'), findsNothing);
        expect(find.byType(DashboardSummary), findsNothing);
        expectCleanNetwork(
          (e) => e.uri.path.endsWith('/invoice-reports') && e.status == 403,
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
