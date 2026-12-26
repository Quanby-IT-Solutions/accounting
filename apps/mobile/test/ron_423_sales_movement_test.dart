// RON-423: the dashboard's "Sales movement" section, the web's figures from
// the same answer (`analytics.daily`, `analytics.topCustomers`), worked out
// in whole cents.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_summary.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/data/sales_movement.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/widgets/sales_movement_section.dart';
import 'package:mobile/shared/widgets/cards/unified_kpi_card.dart';

import 'support/dashboard_harness.dart';

const _empty = 'No posted sales match the selected period and filters.';

final _themes = {
  'light': FlexThemeConfig.light(AppColorScheme.brand),
  'dark': FlexThemeConfig.dark(AppColorScheme.brand),
};

BusinessDate _d(String iso) => BusinessDate.tryParse(iso)!;

ReportDay _day(String iso, String net, [int count = 1]) => ReportDay(
  date: _d(iso),
  netInvoiced: net,
  appliedPayments: '0.00',
  issuedCount: count,
);

Map<String, Object?> _wire(String iso, String net, [int count = 1]) => {
  'issueDate': iso,
  'netInvoiced': net,
  'appliedPayments': '0.00',
  'issuedCount': count,
};

Map<String, Object?> _customer(String? name, String net, int count) => {
  'customerName': name,
  'netInvoiced': net,
  'issuedCount': count,
};

/// Last 12 months at the harness clock: Dec 11, 2025 to Dec 10, 2026.
Map<String, Object?> _analytics({
  List<Map<String, Object?>>? daily,
  Object? customers = const <Object?>[],
}) => {
  'appliedPayments': '949.25',
  'fullySettledCount': 1,
  'openBalanceCount': 1,
  'daily':
      daily ??
      [
        _wire('2025-12-15', '50.00'),
        _wire('2026-10-05', '200.00', 2),
        _wire('2026-11-03', '400.00'),
        _wire('2026-11-25', '100.00'),
        _wire('2026-12-02', '449.50', 3),
        _wire('2026-12-09', '50.00'),
      ],
  'topCustomers': ?customers,
};

Map<String, Object?> _body(Object? analytics) => {
  'generatedAt': '2026-12-09T23:47:00.000Z',
  'totals': reportTotals,
  'analytics': analytics,
  'rows': <Object?>[],
  'rowLimit': 100,
  'truncated': false,
};

void main() {
  group('cents', () {
    test('whole-number cents, exact beyond a double', () {
      expect(moneyCents('0.00'), BigInt.zero);
      expect(moneyCents('1249.50'), BigInt.from(124950));
      expect(moneyCents('7'), BigInt.from(700));
      expect(moneyCents('-1.5'), BigInt.from(-150));
      expect(
        centsMoney(moneyCents('12345678901234567890.12')),
        '₱12,345,678,901,234,567,890.12',
      );
      expect(centsMoney(BigInt.from(5)), '₱0.05');
      expect(centsMoney(BigInt.from(-5)), '-₱0.05');
    });

    test('the axis writes amounts short, as the web does', () {
      for (final (cents, text) in [
        (0, '₱0.00'),
        (99999, '₱999.99'),
        (100000, '₱1K'),
        (123456, '₱1.2K'),
        (99999900, '₱1M'),
        (125000000, '₱1.3M'),
        (1234567800000, '₱12.3B'),
      ]) {
        expect(axisMoney(BigInt.from(cents)), text, reason: '$cents');
      }
    });

    test('a change is in tenths of a percent, cut; none without a base', () {
      BigInt b(int v) => BigInt.from(v);
      expect(salesChange(b(1125), b(1000)), 125);
      expect(salesChange(b(1000), b(3000)), -666);
      expect(salesChange(b(1000), b(1000)), 0);
      expect(salesChange(b(1000), b(0)), isNull);
      expect(tenthsLabel(125), '12.5');
      expect(tenthsLabel(-666), '66.6');
      expect(tenthsLabel(12340), '1,234');
    });

    test('a share of sales has one decimal, rounded as the web rounds it', () {
      BigInt b(int v) => BigInt.from(v);
      expect(shareLabel(b(1), b(3)), '33.3');
      expect(shareLabel(b(2), b(3)), '66.7');
      expect(shareLabel(b(1), b(2)), '50');
      expect(shareLabel(b(5), b(0)), '0');
    });

    test('no money is turned into a floating-point number', () {
      for (final path in [
        'lib/features/dashboard/data/sales_movement.dart',
        'lib/features/dashboard/presentation/widgets/sales_movement_section.dart',
      ]) {
        expect(
          RegExp(
            r'double\.(try)?[pP]arse|num\.(try)?[pP]arse|toDouble\(\)',
          ).hasMatch(File(path).readAsStringSync()),
          isFalse,
          reason: path,
        );
      }
    });
  });

  group('buckets', () {
    List<String> ranges(String from, String to) => [
      for (final b in salesBuckets(_d(from), _d(to), const []))
        '${b.from} ${b.to}',
    ];

    test('days to 16, weeks from the first day to 112, then months', () {
      expect(ranges('2026-12-01', '2026-12-16'), hasLength(16));
      expect(salesUnit(_d('2026-12-01'), _d('2026-12-16')), SalesUnit.day);
      expect(ranges('2026-12-01', '2026-12-17'), [
        '2026-12-01 2026-12-07',
        '2026-12-08 2026-12-14',
        '2026-12-15 2026-12-17',
      ]);
      expect(ranges('2026-01-01', '2026-04-22'), hasLength(16));
      expect(salesUnit(_d('2026-01-01'), _d('2026-04-22')), SalesUnit.week);
      expect(salesUnit(_d('2026-01-01'), _d('2026-04-23')), SalesUnit.month);
      final year = ranges('2025-12-11', '2026-12-10');
      expect(year, hasLength(13));
      expect(year.first, '2025-12-11 2025-12-31');
      expect(year[2], '2026-02-01 2026-02-28');
      expect(year.last, '2026-12-01 2026-12-10');
    });

    test('each adds its own days in cents; days outside are left out', () {
      final buckets = salesBuckets(_d('2026-12-01'), _d('2026-12-17'), [
        _day('2026-11-30', '999.00', 9),
        _day('2026-12-01', '0.10', 2),
        _day('2026-12-07', '0.20'),
        _day('2026-12-17', '1.00'),
      ]);
      expect([for (final b in buckets) b.net.toInt()], [30, 0, 100]);
      expect([for (final b in buckets) b.issued], [3, 0, 1]);
    });

    test('a part is never compared with a whole', () {
      final months = SalesMovement(
        _d('2025-12-11'),
        _d('2026-12-10'),
        const [],
      );
      expect(months.previous(0), isNull);
      expect(months.previous(1), isNull, reason: 'Dec 2025 is a part');
      expect(months.previous(2), months.buckets[1]);
      expect(months.previous(12), isNull, reason: 'Dec 2026 is a part');
      expect(months.label(months.buckets.first), 'Dec 2025 (part)');
      expect(months.label(months.buckets[1]), 'Jan 2026');
      expect(months.label(months.buckets.last), 'Dec 2026 (so far)');

      final weeks = SalesMovement(_d('2026-12-01'), _d('2026-12-17'), const []);
      expect(weeks.previous(1), weeks.buckets.first);
      expect(weeks.previous(2), isNull, reason: 'three days of a week');
      final days = SalesMovement(_d('2026-12-01'), _d('2026-12-02'), const []);
      expect(days.previous(1), days.buckets.first);
    });
  });

  group('this month against the same days last month', () {
    (String, int, String?) month(
      String from,
      String to, [
      List<ReportDay> daily = const [],
    ]) {
      final m = monthToDateSales(_d(from), _d(to), daily);
      final before = m.before;
      return (
        m.from.toIso(),
        m.net.toInt(),
        before == null ? null : '${before.from} ${before.to} ${before.net}',
      );
    }

    test('the same days, a short month and a whole month', () {
      final daily = [
        _day('2026-11-03', '400.00'),
        _day('2026-11-11', '100.00'),
        _day('2026-12-02', '449.50'),
      ];
      expect(month('2025-12-11', '2026-12-10', daily), (
        '2026-12-01',
        44950,
        '2026-11-01 2026-11-10 40000',
      ));
      // Mar 30 has no match in February: all of it.
      expect(month('2025-04-01', '2026-03-30').$3, '2026-02-01 2026-02-28 0');
      // A finished February against all of January.
      expect(month('2025-04-01', '2026-02-28').$3, '2026-01-01 2026-01-31 0');
      expect(month('2025-04-01', '2026-01-05').$3, '2025-12-01 2025-12-05 0');
    });

    test('without all of last month’s days there is no comparison', () {
      expect(month('2026-11-02', '2026-12-10').$3, isNull);
      expect(month('2026-11-01', '2026-12-10').$3, isNotNull);
      // A period that starts inside the month starts there.
      expect(month('2026-12-05', '2026-12-10'), ('2026-12-05', 0, null));
    });
  });

  group('the top customers in the answer', () {
    test('kept as sent; an older server sends none', () {
      final report = parseDashboardReport(
        _body(
          _analytics(
            customers: [
              _customer('ACME', '900.00', 3),
              _customer(null, '1.00', 1),
            ],
          ),
        ),
      );
      final customers = report.analytics!.topCustomers!;
      expect(customers.first.name, 'ACME');
      expect(customers.first.netInvoiced, '900.00');
      expect(customers.first.issuedCount, 3);
      expect(customers.last.name, isNull);
      expect(
        parseDashboardReport(
          _body(_analytics(customers: null)),
        ).analytics!.topCustomers,
        isNull,
      );
    });

    test('anything else makes the whole report "failed"', () {
      for (final bad in <Object?>[
        'x',
        ['ACME'],
        [_customer('ACME', '1e3', 1)],
        [_customer('ACME', '1.00', 0)],
        [
          {..._customer('ACME', '1.00', 1), 'customerName': 5},
        ],
        [for (var i = 0; i < 6; i++) _customer('C$i', '1.00', 1)],
      ]) {
        expect(
          () => parseDashboardReport(_body(_analytics(customers: bad))),
          throwsA(isA<MalformedReport>()),
          reason: '$bad',
        );
      }
    });
  });

  group('screen', () {
    late ReportServer server;
    late Directory dir;

    setUp(() {
      server = ReportServer()
        ..analytics = _analytics(
          customers: [
            _customer('ACME Trading', '833.00', 3),
            _customer(null, '416.50', 1),
          ],
        );
      dir = Directory.systemTemp.createTempSync('ron-423');
    });
    tearDown(() => dir.deleteSync(recursive: true));

    final section = find.byType(SalesMovementSection);
    Finder inside(String text) => find.descendant(
      of: section,
      matching: find.text(text, findRichText: true),
    );

    Future<ProviderContainer> pump(
      WidgetTester tester, {
      Size size = const Size(390, 4000),
      double scale = 1,
      ThemeData? theme,
      (String, String)? period,
    }) => pumpDashboard(
      tester,
      server,
      exportDir: dir,
      size: size,
      textScale: scale,
      theme: theme ?? _themes['light'],
      period: period,
    );

    testWidgets('one section under the cards; the four old ones are gone', (
      tester,
    ) async {
      await pump(tester);
      expect(inside('Sales movement'), findsOneWidget);
      expect(
        inside(
          'Posted invoices, after credits · Dec 11, 2025 – Dec 10, 2026 · '
          'North Branch',
        ),
        findsOneWidget,
      );
      expect(
        tester.getTopLeft(section).dy,
        greaterThan(tester.getRect(find.byType(DashboardSummary)).bottom),
      );
      for (final old in [
        'Amounts',
        'Invoice counts',
        'Payment summary',
        'Matching invoices',
      ]) {
        expect(find.text(old), findsNothing, reason: old);
      }
      expect(server.overviews, hasLength(1), reason: 'the same answer');
    });

    testWidgets('four figures, as the web works them out', (tester) async {
      await pump(tester);
      final figures = find.byType(UnifiedKpiCard);
      Finder figure(String text) => find.descendant(
        of: figures,
        matching: find.text(text, findRichText: true),
      );
      // Dec 1 – 10 is 499.50 against Nov 1 – 10's 400.00.
      for (final text in [
        'Dec 1 – 10, 2026',
        '₱499.50',
        '▲ Up 24.8% vs Nov 1 – 10, 2026',
        'Average posted invoice',
        '₱624.75',
        'From 2 posted invoices',
        'Best day',
        '₱449.50',
        'Dec 2, 2026',
        'Posted credits',
        '₱250.50',
        'Taken off ₱1,500.00 originally invoiced',
      ]) {
        expect(figure(text), findsOneWidget, reason: text);
      }
    });

    testWidgets('a fall, no change, no base and no comparison', (tester) async {
      server.analytics = _analytics(
        daily: [_wire('2026-11-03', '400.00'), _wire('2026-12-02', '300.00')],
      );
      final c = await pump(tester);
      expect(inside('▼ Down 25% vs Nov 1 – 10, 2026'), findsOneWidget);
      server.analytics = _analytics(
        daily: [_wire('2026-11-03', '400.00'), _wire('2026-12-02', '400.00')],
      );
      c.invalidate(dashboardReportProvider);
      await tester.pumpAndSettle();
      expect(inside('No change from Nov 1 – 10, 2026'), findsOneWidget);
      server.analytics = _analytics(daily: [_wire('2026-12-02', '400.00')]);
      c.invalidate(dashboardReportProvider);
      await tester.pumpAndSettle();
      expect(inside('No sales in Nov 1 – 10, 2026'), findsOneWidget);
      c
          .read(dashboardFiltersProvider.notifier)
          .setPeriod(_d('2026-12-01'), _d('2026-12-10'));
      await tester.pumpAndSettle();
      expect(inside('Sales in the latest month shown'), findsOneWidget);
    });

    testWidgets('by month: it opens on the latest sales; a tap reads another '
        'bar, with its change only against a whole month', (tester) async {
      await pump(tester);
      expect(inside('Net sales by month'), findsOneWidget);
      final reading = find.byKey(const ValueKey('sales-reading'));
      Finder read(String text) => find.descendant(
        of: reading,
        matching: find.text(text, findRichText: true),
      );
      expect(read('Dec 2026 (so far)'), findsOneWidget);
      expect(read('₱499.50'), findsOneWidget);
      expect(read('4 posted invoices'), findsOneWidget);
      expect(
        find.descendant(of: reading, matching: find.textContaining('vs')),
        findsNothing,
      );

      await tester.tap(find.byKey(const ValueKey('sales-bar-2026-11-01')));
      await tester.pumpAndSettle();
      expect(read('Nov 2026'), findsOneWidget);
      expect(read('₱500.00'), findsOneWidget);
      expect(read('▲ Up 150% vs Oct 2026'), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('sales-bar-2026-01-01')));
      await tester.pumpAndSettle();
      expect(read('Jan 2026'), findsOneWidget);
      expect(read('₱0.00'), findsOneWidget);
      expect(read('0 posted invoices'), findsOneWidget);
      expect(server.overviews, hasLength(1));
    });

    testWidgets('by day and by week', (tester) async {
      final c = await pump(tester, period: decemberSoFar);
      expect(inside('Net sales by day'), findsOneWidget);
      expect(inside('▼ Down 100% vs the day before'), findsNothing);
      await tester.tap(find.byKey(const ValueKey('sales-bar-2026-12-03')));
      await tester.pumpAndSettle();
      expect(inside('▼ Down 100% vs the day before'), findsOneWidget);
      c
          .read(dashboardFiltersProvider.notifier)
          .setPeriod(_d('2026-11-19'), _d('2026-12-10'));
      await tester.pumpAndSettle();
      expect(inside('Net sales by week'), findsOneWidget);
    });

    testWidgets('View as a table shows the same figures, newest first', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pump(tester);
      expect(find.byKey(const ValueKey('sales-table')), findsNothing);
      await tester.tap(find.text('View as a table'));
      await tester.pumpAndSettle();
      final table = find.byKey(const ValueKey('sales-table'));
      for (final row in [
        'Dec 2026 (so far), 4 posted invoices, net sales ₱499.50, '
            'no change shown',
        'Nov 2026, 2 posted invoices, net sales ₱500.00, change +150%',
        'Oct 2026, 2 posted invoices, net sales ₱200.00, no change shown',
        'Dec 2025 (part), 1 posted invoice, net sales ₱50.00, '
            'no change shown',
      ]) {
        expect(
          find.descendant(of: table, matching: find.bySemanticsLabel(row)),
          findsOneWidget,
          reason: row,
        );
      }
      double top(String text) => tester
          .getTopLeft(find.descendant(of: table, matching: find.text(text)))
          .dy;
      expect(top('Dec 2026 (so far)'), lessThan(top('Nov 2026')));
      await tester.tap(find.text('View as a table'));
      await tester.pumpAndSettle();
      expect(table, findsNothing);
      semantics.dispose();
    });

    testWidgets('top customers with sales, invoices and share', (tester) async {
      final semantics = tester.ensureSemantics();
      final c = await pump(tester);
      expect(inside('Top customers'), findsOneWidget);
      expect(inside('ACME Trading'), findsOneWidget);
      expect(inside('₱833.00'), findsOneWidget);
      expect(inside('3 posted · 66.7% of sales'), findsOneWidget);
      expect(inside('Customer not recorded'), findsOneWidget);
      expect(
        find.bySemanticsLabel(
          'ACME Trading, ₱833.00, 3 posted, 66.7% of sales',
        ),
        findsOneWidget,
      );
      // An older server sends none: the card is not shown.
      server.analytics = _analytics(customers: null);
      c.invalidate(dashboardReportProvider);
      await tester.pumpAndSettle();
      expect(find.text('Top customers'), findsNothing);
      expect(inside('Net sales by month'), findsOneWidget);
      semantics.dispose();
    });

    testWidgets('no sales: the web’s words, and a dash for what is not '
        'there', (tester) async {
      server
        ..analytics = _analytics(daily: [])
        ..totals = {
          for (final key in reportTotals.keys)
            key: reportTotals[key] is int ? 0 : '0.00',
        };
      await pump(tester);
      expect(inside(_empty), findsWidgets);
      expect(inside('No sales yet'), findsOneWidget);
      expect(inside('From 0 posted invoices'), findsOneWidget);
      expect(inside('View as a table'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('no analytics (an older server): the average and the credits '
        'only', (tester) async {
      server.analytics = null;
      await pump(tester);
      expect(inside('Average posted invoice'), findsOneWidget);
      expect(inside('Posted credits'), findsOneWidget);
      expect(inside('Best day'), findsNothing);
      expect(find.textContaining('Net sales by'), findsNothing);
    });

    testWidgets('a refresh keeps the figures and the picked bar; a failed or '
        'offline one drops them', (tester) async {
      final c = await pump(tester);
      await tester.tap(find.byKey(const ValueKey('sales-bar-2026-11-01')));
      await tester.pumpAndSettle();
      c.invalidate(dashboardReportProvider);
      await tester.pump();
      expect(c.read(dashboardReportProvider).isLoading, isTrue);
      expect(inside('₱449.50'), findsOneWidget);
      await tester.pumpAndSettle();
      expect(inside('▲ Up 150% vs Oct 2026'), findsOneWidget);

      server.analytics = {..._analytics(), 'daily': 'broken'};
      c.invalidate(dashboardReportProvider);
      await tester.pumpAndSettle();
      expect(find.textContaining('₱', findRichText: true), findsNothing);
      expect(find.byType(UnifiedKpiCard), findsNothing);
      // The search stays, so it can be changed.
      expect(find.byType(TextField), findsOneWidget);
    });

    testWidgets('ESP own billing: its figures are not shown while the right '
        'to them is read again', (tester) async {
      final c = await pump(tester);
      c.read(dashboardFiltersProvider.notifier).setOwnBillingOnly(true);
      await tester.pumpAndSettle();
      expect(inside('₱449.50'), findsOneWidget);
      c.invalidate(dashboardReportProvider);
      await tester.pump();
      expect(c.read(dashboardReportProvider).isLoading, isTrue);
      // The summary cards above are never filtered, so only the section.
      expect(
        find.descendant(
          of: section,
          matching: find.textContaining('₱', findRichText: true),
        ),
        findsNothing,
      );
      await tester.pumpAndSettle();
      expect(inside('₱449.50'), findsOneWidget);
    });

    testWidgets('a screen reader steps through the bars', (tester) async {
      final semantics = tester.ensureSemantics();
      await pump(tester);
      final chart = find.semantics.byLabel('Net sales by month, 13 months');
      expect(chart, findsOne);
      var data = chart.evaluate().single.getSemanticsData();
      expect(data.value, 'Dec 2026 (so far), net sales ₱499.50, 4 posted');
      expect(data.hasAction(SemanticsAction.increase), isFalse);
      tester.semantics.performAction(chart, SemanticsAction.decrease);
      await tester.pumpAndSettle();
      data = chart.evaluate().single.getSemanticsData();
      expect(data.value, 'Nov 2026, net sales ₱500.00, 2 posted');
      expect(inside('▲ Up 150% vs Oct 2026'), findsOneWidget);
      // The arrow is for the eye only.
      expect(
        find.bySemanticsLabel(RegExp(r'\nUp 150% vs Oct 2026$')),
        findsOneWidget,
      );
      semantics.dispose();
    });

    for (final theme in _themes.entries) {
      for (final (size, scale) in const [
        (Size(360, 640), 1.0),
        (Size(360, 640), 2.0),
        (Size(600, 960), 1.0),
        (Size(800, 1280), 1.0),
        (Size(1280, 800), 1.0),
      ]) {
        testWidgets('${theme.key} ${size.width.toInt()}x'
            '${size.height.toInt()} at ${(scale * 100).toInt()} %: nothing '
            'overflows, targets are labelled and 48 dp', (tester) async {
          final semantics = tester.ensureSemantics();
          server.totals = {
            ...reportTotals,
            'issuedCount': 12345,
            'originalInvoiced': '123456789012.25',
            'credits': '23456789012.25',
            'netInvoiced': '100000000000.00',
          };
          server.analytics = _analytics(
            daily: [
              _wire('2026-11-03', '1.00'),
              _wire('2026-12-02', '99999999999.00', 12344),
            ],
            customers: [
              _customer(
                'A very long customer name Incorporated Holdings of Makati',
                '99999999999.00',
                12344,
              ),
              _customer('B', '1.00', 1),
            ],
          );
          await pump(tester, size: size, scale: scale, theme: theme.value);
          expect(tester.takeException(), isNull);
          for (final text in ['Net sales by month', 'View as a table']) {
            await tester.ensureVisible(find.text(text));
            await tester.pumpAndSettle();
            await expectLater(
              tester,
              meetsGuideline(androidTapTargetGuideline),
            );
            await expectLater(
              tester,
              meetsGuideline(labeledTapTargetGuideline),
            );
            await expectLater(tester, meetsGuideline(textContrastGuideline));
          }
          await tester.tap(find.text('View as a table'));
          await tester.pumpAndSettle();
          await tester.ensureVisible(find.text('Top customers'));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          semantics.dispose();
        });
      }
    }
  });
}
