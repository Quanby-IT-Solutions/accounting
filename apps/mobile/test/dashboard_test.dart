// DSH-1: dashboard totals with filters, and the decimal and Manila date kit.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/screens/dashboard_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

import 'support/dashboard_harness.dart' show filteredReports;

void main() {
  group('money from decimal strings (P05)', () {
    test('digit for digit, grouped, two decimals at least', () {
      expect(formatMoney('0.00'), '₱0.00');
      expect(formatMoney('1234567.50'), '₱1,234,567.50');
      expect(formatMoney('1234567.5'), '₱1,234,567.50');
      expect(formatMoney('999'), '₱999.00');
      expect(formatMoney('1000.00'), '₱1,000.00');
      expect(formatMoney('007.10'), '₱7.10');
      expect(formatMoney('0.105'), '₱0.105', reason: 'no rounding');
      expect(formatMoney('-12.00'), '-₱12.00');
      expect(formatMoney('-0.00'), '₱0.00');
    });

    test('beyond double precision, still exact', () {
      // A double would print 12345678901234567000.
      expect(
        formatMoney('12345678901234567890.12'),
        '₱12,345,678,901,234,567,890.12',
      );
      expect(formatMoney('0.10'), '₱0.10');
      expect(formatMoney('0.30'), '₱0.30');
    });

    test('anything else is refused, never guessed', () {
      for (final bad in [
        '',
        'abc',
        '1e5',
        '12.3.4',
        '1,000.00',
        'NaN',
        '.5',
        '5.',
      ]) {
        expect(() => formatMoney(bad), throwsFormatException, reason: bad);
      }
    });

    test('counts are grouped', () {
      expect(formatCount(0), '0');
      expect(formatCount(1234567), '1,234,567');
    });

    test('the dashboard never turns money into a number', () {
      for (final path in [
        'lib/core/format/money.dart',
        'lib/features/dashboard/data/dashboard_report.dart',
        'lib/features/dashboard/presentation/providers/dashboard_provider.dart',
        'lib/features/dashboard/presentation/screens/dashboard_screen.dart',
        'lib/features/dashboard/presentation/widgets/dashboard_summary.dart',
      ]) {
        final source = File(path).readAsStringSync();
        expect(
          RegExp(
            r'double\.(try)?[pP]arse|num\.(try)?[pP]arse|toDouble\(\)',
          ).hasMatch(source),
          isFalse,
          reason: path,
        );
      }
    });
  });

  group('business dates are Asia/Manila (P06)', () {
    test('today in Manila from the instant, not the phone zone', () {
      expect(
        BusinessDate.todayInManila(DateTime.utc(2026, 12, 9, 16, 0)).toIso(),
        '2026-12-10',
        reason: 'midnight in Manila is 16:00 UTC',
      );
      expect(
        BusinessDate.todayInManila(DateTime.utc(2026, 12, 9, 15, 59)).toIso(),
        '2026-12-09',
      );
      // The same instant as a local time gives the same answer.
      final instant = DateTime.utc(2026, 12, 31, 17);
      expect(
        BusinessDate.todayInManila(instant.toLocal()).toIso(),
        BusinessDate.todayInManila(instant).toIso(),
      );
      expect(BusinessDate.todayInManila(instant).toIso(), '2027-01-01');
    });

    test('only real calendar dates', () {
      expect(BusinessDate.tryParse('2024-02-29')?.toIso(), '2024-02-29');
      expect(BusinessDate.tryParse('2025-02-29'), isNull);
      expect(BusinessDate.tryParse('2026-13-01'), isNull);
      expect(BusinessDate.tryParse('2026-1-01'), isNull);
      expect(BusinessDate.tryParse('2026-12-10')!.label, 'Dec 10, 2026');
    });

    test('periods are 1 to 366 days', () {
      BusinessDate d(String s) => BusinessDate.tryParse(s)!;
      expect(reportPeriodError(d('2026-12-10'), d('2026-12-10')), isNull);
      expect(
        reportPeriodError(d('2025-12-11'), d('2026-12-11')),
        isNull,
        reason: '366',
      );
      expect(
        reportPeriodError(d('2025-12-10'), d('2026-12-11')),
        contains('367 days'),
      );
      expect(
        reportPeriodError(d('2026-12-10'), d('2026-12-09')),
        contains('before'),
      );
    });

    test('generatedAt is shown as Manila time', () {
      expect(
        formatManilaInstant(DateTime.utc(2026, 12, 9, 23, 47)),
        'Dec 10, 2026, 7:47 AM',
      );
      expect(
        formatManilaInstant(DateTime.utc(2026, 12, 10, 4)),
        'Dec 10, 2026, 12:00 PM',
      );
    });
  });

  test('filters become the report query', () {
    final filters = ReportFilters.monthToDate(
      DateTime.utc(2026, 12, 9, 16, 30),
    );
    expect(filters.toQuery(), {'from': '2026-12-01', 'to': '2026-12-10'});
    expect(
      filters
          .copyWith(
            branchId: () => 2,
            status: () => ReportStatus.partiallyPaid,
            delivery: () => ReportDelivery.notSent,
            search: '  ACME 0001 ',
          )
          .toQuery(),
      {
        'from': '2026-12-01',
        'to': '2026-12-10',
        'branchId': '2',
        'status': 'partially_paid',
        'deliveryStatus': 'not_sent',
        'search': 'ACME 0001',
      },
    );
  });

  group('screen', () {
    late _Server server;
    late Dio dio;

    setUp(() {
      server = _Server();
      dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
        ..httpClientAdapter = server;
    });

    Workspace workspace({int? branchId = 1}) => Workspace(
      userId: 'u1',
      companyId: 'north',
      companyName: 'North Trading Demo',
      branchId: branchId,
      branchName: branchId == null ? 'All branches' : 'North Branch',
      canSwitchCompany: false,
      canSwitchBranch: branchId == null,
    );

    Access access({bool dashboard = true}) {
      final facts = AccessFacts(
        allowedRoutes: {
          if (dashboard) '/dashboard',
          '/accounting/sales-invoice',
        },
        isReadOnlyWorkspace: false,
        isFirmAdmin: false,
        isAdmin: true,
        workspaceRole: null,
        isClientWorkspace: false,
        hasWorkspace: true,
        concreteBranch: true,
      );
      return Access(facts, computeCapabilities(facts));
    }

    Future<ProviderContainer> pump(
      WidgetTester tester, {
      Workspace? ws,
      Access? grants,
      Size size = const Size(800, 2400),
      double textScale = 1,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(dio),
          accessProvider.overrideWith((ref) async => grants ?? access()),
          _workspace.overrideWith(() => _Ws(ws ?? workspace())),
          currentWorkspaceProvider.overrideWith((ref) => ref.watch(_workspace)),
          dashboardClockProvider.overrideWithValue(
            () => DateTime.utc(2026, 12, 10, 2),
          ),
        ],
      );
      addTearDown(c.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp(
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: TextScaler.linear(textScale)),
              child: child!,
            ),
            home: const Scaffold(body: DashboardScreen()),
          ),
        ),
      );
      await tester.pumpAndSettle();
      return c;
    }

    testWidgets('AC1: totals and counts come from invoiceReports.overview, '
        'shown from the decimal strings', (tester) async {
      server.totals = {..._totals, 'netInvoiced': '12345678901234567890.12'};
      await pump(tester);
      expect(server.reports, hasLength(1));
      expect(server.reports.single.queryParameters, {
        'from': '2025-12-11', // RON-412
        'to': '2026-12-10',
      });
      expect(find.text('₱12,345,678,901,234,567,890.12'), findsOneWidget);
      // RON-423: the original amount is the credits' caption.
      expect(
        find.text('Taken off ₱1,500.00 originally invoiced'),
        findsOneWidget,
      );
      expect(find.text('₱250.50'), findsOneWidget); // credits
      expect(find.text('₱300.25'), findsOneWidget); // outstanding
      // RON-423: tender refunds and the record count are in the CSV only.
      expect(find.text('₱10.00'), findsNothing);
    });

    testWidgets('AC1: each filter is sent to the server', (tester) async {
      final c = await pump(tester);
      final filters = c.read(dashboardFiltersProvider.notifier);
      filters.setStatus(ReportStatus.posted);
      await tester.pumpAndSettle();
      filters.setDelivery(ReportDelivery.failed);
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextField, 'Search'), 'ACME');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      expect(server.reports.last.queryParameters, {
        'from': '2025-12-11', // RON-412
        'to': '2026-12-10',
        'status': 'posted',
        'deliveryStatus': 'failed',
        'search': 'ACME',
      });
    });

    testWidgets('AC2: a period over 366 days is blocked before the server, '
        'through the date picker', (tester) async {
      await pump(tester);
      final before = server.reports.length;
      await tester.tap(find.bySemanticsLabel(RegExp('^Report period')));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Switch to input'));
      await tester.pumpAndSettle();
      // Typed dates, as a keyboard user would.
      final dates = find.descendant(
        of: find.byType(Dialog),
        matching: find.byType(TextField),
      );
      await tester.enterText(dates.at(0), '12/01/2024');
      await tester.enterText(dates.at(1), '12/10/2026');
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();
      expect(server.reports.length, before, reason: 'no request was sent');
      expect(
        find.textContaining('Choose a period of 1 to 366 days'),
        findsOneWidget,
      );
      // RON-412
      expect(find.text('Dec 11, 2025 – Dec 10, 2026'), findsOneWidget);
    });

    testWidgets('AC2: an end before the start is blocked too', (tester) async {
      final c = await pump(tester);
      final before = server.reports.length;
      final error = c
          .read(dashboardFiltersProvider.notifier)
          .setPeriod(
            BusinessDate.tryParse('2026-12-10')!,
            BusinessDate.tryParse('2026-12-01')!,
          );
      await tester.pumpAndSettle();
      expect(error, contains('before'));
      expect(server.reports.length, before);
    });

    testWidgets('AC2: a valid period is asked for', (tester) async {
      final c = await pump(tester);
      c
          .read(dashboardFiltersProvider.notifier)
          .setPeriod(
            BusinessDate.tryParse('2025-12-11')!,
            BusinessDate.tryParse('2026-12-11')!,
          );
      await tester.pumpAndSettle();
      expect(server.reports.last.queryParameters['from'], '2025-12-11');
    });

    for (final (status, title) in [
      (403, 'You don’t have access'),
      (409, 'Something went wrong'),
      (500, 'Something went wrong'),
    ]) {
      testWidgets('AC3: $status shows its state with no financial numbers', (
        tester,
      ) async {
        server.status = status;
        await pump(tester);
        expect(find.text(title), findsOneWidget);
        expect(find.textContaining('₱'), findsNothing);
      });
    }

    testWidgets('AC3: no answer is offline, with no numbers', (tester) async {
      server.offline = true;
      await pump(tester);
      expect(find.text('You’re offline'), findsOneWidget);
      expect(find.textContaining('₱'), findsNothing);
    });

    testWidgets('AC3: a malformed amount is failed, never shown', (
      tester,
    ) async {
      server.totals = {..._totals, 'credits': '1.5e3'};
      await pump(tester);
      expect(find.text('Something went wrong'), findsOneWidget);
      expect(find.textContaining('₱'), findsNothing);
    });

    testWidgets('AC3: a refresh that is refused drops the earlier numbers', (
      tester,
    ) async {
      final c = await pump(tester);
      expect(find.textContaining('₱1,500.00'), findsOneWidget); // RON-423
      server.status = 403;
      c.invalidate(dashboardReportProvider);
      await tester.pumpAndSettle();
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(find.textContaining('₱'), findsNothing);
      // Retry once allowed brings live numbers back.
      server.status = 200;
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.textContaining('₱1,500.00'), findsOneWidget); // RON-423
    });

    testWidgets('AC4: All branches covers the company and says reporting; '
        'a branch narrows it', (tester) async {
      final c = await pump(tester, ws: workspace(branchId: null));
      final scope = find.textContaining('· All branches (reporting)');
      expect(scope, findsOneWidget);
      expect(
        server.reports.last.queryParameters.containsKey('branchId'),
        isFalse,
      );
      c.read(dashboardFiltersProvider.notifier).setBranch(2);
      await tester.pumpAndSettle();
      expect(
        filteredReports(server.reports).last.queryParameters['branchId'],
        '2',
      );
      expect(scope, findsNothing);
      // The branch list came from the server's branch directory.
      expect(server.paths, contains('/api/v1/branch-workspaces'));
    });

    testWidgets('AC4: a branch workspace reports that branch only', (
      tester,
    ) async {
      await pump(tester);
      expect(
        server.reports.last.queryParameters.containsKey('branchId'),
        isFalse,
      );
      expect(find.textContaining('All branches'), findsNothing);
      expect(find.textContaining('· North Branch'), findsOneWidget);
      expect(server.paths, isNot(contains('/api/v1/branch-workspaces')));
    });

    testWidgets('AC5: without dashboard.report.view a deep link shows denied; '
        'the server is still asked, and its numbers are never shown', (
      tester,
    ) async {
      await pump(tester, grants: access(dashboard: false));
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(
        server.reports,
        hasLength(1),
        reason: 'the server decides and audits',
      );
      // Even though this stub answered 200 with totals.
      expect(find.textContaining('₱'), findsNothing);
      expect(find.byType(TextField), findsNothing, reason: 'no filters');
    });

    testWidgets(
      'accessible: labelled fields, announced amounts, no overflow at '
      '320 px with 200 % text',
      (tester) async {
        final semantics = tester.ensureSemantics();
        await pump(tester, size: const Size(320, 4000), textScale: 2);
        expect(tester.takeException(), isNull);
        expect(
          find.semantics.byLabel(
            'Sales, ₱1,239.50, Last 12 months, after credits',
          ),
          findsOne,
        );
        expect(
          find.semantics.byLabel('To collect, ₱300.25, Unpaid, last 12 months'),
          findsOne,
        );
        expect(
          find.semantics.byLabel(RegExp(r'^Report period, Dec 11, 2025')),
          findsOne,
        );
        // T2: the status, email and branch filters are in the filter sheet.
        expect(find.text('Search'), findsWidgets, reason: 'Search');
        await tester.tap(find.byTooltip('Filters'));
        await tester.pumpAndSettle();
        for (final label in ['Invoice status', 'Email status', 'Branch']) {
          expect(find.text(label), findsWidgets, reason: label);
        }
        await tester.tap(find.byTooltip('Close'));
        await tester.pumpAndSettle();
        // Keyboard: Tab reaches the period field and the search field.
        var reachedSearch = false;
        for (var i = 0; i < 30 && !reachedSearch; i++) {
          await tester.sendKeyEvent(LogicalKeyboardKey.tab);
          await tester.pump();
          final focused = FocusManager.instance.primaryFocus?.context;
          reachedSearch =
              focused != null &&
              find
                  .ancestor(
                    of: find.byElementPredicate((e) => identical(e, focused)),
                    matching: find.widgetWithText(TextField, 'Search'),
                  )
                  .evaluate()
                  .isNotEmpty;
        }
        expect(reachedSearch, isTrue, reason: 'Tab reaches the search field');
        semantics.dispose();
      },
    );

    testWidgets('nothing is cached: a new workspace starts from the last 12 '
        'months (RON-412) and asks the server again', (tester) async {
      final c = await pump(tester);
      c.read(dashboardFiltersProvider.notifier)
        ..setStatus(ReportStatus.draft)
        ..setPeriod(
          BusinessDate.tryParse('2026-12-01')!,
          BusinessDate.tryParse('2026-12-10')!,
        );
      await tester.pumpAndSettle();
      final asked = server.reports.length;
      // A switch (or a resume that rebinds it): a new workspace generation.
      c.read(_workspace.notifier).set(workspace().rebound(1));
      await tester.pumpAndSettle();
      expect(server.reports.length, greaterThan(asked));
      expect(
        server.reports.last.queryParameters.containsKey('status'),
        isFalse,
      );
      expect(server.reports.last.queryParameters['from'], '2025-12-11');
      expect(server.reports.last.queryParameters['to'], '2026-12-10');
      for (final path in [
        'lib/features/dashboard/data/dashboard_report.dart',
        'lib/features/dashboard/presentation/providers/dashboard_provider.dart',
        'lib/features/dashboard/presentation/screens/dashboard_screen.dart',
        'lib/features/dashboard/presentation/widgets/dashboard_summary.dart',
      ]) {
        final source = File(path).readAsStringSync();
        expect(source, isNot(contains('WorkspaceCacheStore')), reason: path);
        expect(source, isNot(contains('SharedPreferences')), reason: path);
      }
    });
  });
}

final _workspace = NotifierProvider<_Ws, Workspace>(
  () => throw UnimplementedError('overridden per test'),
);

class _Ws extends Notifier<Workspace> {
  _Ws(this._initial);

  final Workspace _initial;

  @override
  Workspace build() => _initial;

  void set(Workspace next) => state = next;
}

const _totals = {
  'recordCount': 1204,
  'issuedCount': 1100,
  'draftCount': 80,
  'voidedCount': 14,
  'cancelledCount': 10,
  'originalInvoiced': '1500.00',
  'credits': '250.50',
  'netInvoiced': '1239.50',
  'outstanding': '300.25',
  'tenderRefunds': '10.00',
};

class _Server implements HttpClientAdapter {
  final reports = <Uri>[];
  final paths = <String>[];
  int status = 200;
  bool offline = false;
  Map<String, Object?> totals = _totals;

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    paths.add(options.uri.path);
    if (options.uri.path.endsWith('/branch-workspaces')) {
      return _json({
        'companyId': 'north',
        'isAdmin': true,
        'assignedBranchId': null,
        'branches': [
          {
            'id': 1,
            'name': 'Head Office',
            'code': '00000',
            'isHeadOffice': true,
          },
          {
            'id': 2,
            'name': 'North Branch',
            'code': '00001',
            'isHeadOffice': false,
          },
        ],
      });
    }
    reports.add(options.uri);
    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    if (status != 200) return _json({'message': 'refused'}, status: status);
    return _json({
      'generatedAt': '2026-12-09T23:47:00.000Z',
      'totals': totals,
      'rows': [],
      'rowLimit': 100,
      'truncated': false,
    });
  }

  @override
  void close({bool force = false}) {}
}
