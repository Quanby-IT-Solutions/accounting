// DSH-3: the dashboard's daily chart. Every figure is the server's string;
// the phone only scales bar heights.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/shared/widgets/cards/composition_bar.dart';
import 'package:mobile/shared/widgets/cards/daily_bar_chart.dart';
import 'package:mobile/shared/widgets/cards/hero_summary_card.dart';

import 'support/dashboard_harness.dart';

Map<String, Object?> _day(String date, String net, String paid, int count) => {
  'issueDate': date,
  'netInvoiced': net,
  'appliedPayments': paid,
  'issuedCount': count,
};

Map<String, Object?> _analytics([List<Map<String, Object?>>? daily]) => {
  'appliedPayments': '10800.00',
  'fullySettledCount': 2,
  'openBalanceCount': 1,
  'daily':
      daily ??
      [
        _day('2026-12-03', '11520.00', '6000.00', 3),
        _day('2026-12-09', '1200.00', '1200.00', 3),
        _day('2026-12-10', '0.00', '0.00', 1),
      ],
};

Map<String, Object?> _body({Object? analytics, bool withAnalytics = true}) => {
  'generatedAt': '2026-12-09T23:47:00.000Z',
  'totals': reportTotals,
  if (withAnalytics) 'analytics': analytics,
  'rows': <Object?>[],
  'rowLimit': 100,
  'truncated': false,
};

BusinessDate _date(String iso) => BusinessDate.tryParse(iso)!;

Finder _bar(String iso) => find.byKey(ValueKey('daily-bar-$iso'));

/// The drawn height of the bar of [iso].
double _barHeight(WidgetTester tester, String iso) => tester
    .getSize(find.descendant(of: _bar(iso), matching: find.byType(Container)))
    .height;

Future<void> _pumpChart(
  WidgetTester tester, {
  required String from,
  required String to,
  List<DailyBar> bars = const [],
  double width = 288,
  double textScale = 1,
  bool reduced = false,
  bool settle = true,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      home: MediaQuery(
        data: MediaQueryData(
          textScaler: TextScaler.linear(textScale),
          disableAnimations: reduced,
        ),
        child: Scaffold(
          body: Center(
            child: SizedBox(
              width: width,
              child: DailyBarChart(
                from: _date(from),
                to: _date(to),
                bars: bars,
                onSelected: (_) {},
              ),
            ),
          ),
        ),
      ),
    ),
  );
  if (settle) await tester.pumpAndSettle();
}

void main() {
  group('parsing analytics', () {
    test('present: counts, days and every amount kept as the string sent', () {
      final report = parseDashboardReport(
        _body(
          analytics: _analytics([
            _day('2026-12-09', '0001200.5', '1200.500', 3),
            _day('2026-12-03', '11520.00', '6000.00', 1),
          ]),
        ),
      );
      final analytics = report.analytics!;
      expect(analytics.appliedPayments, '10800.00');
      expect(analytics.fullySettledCount, 2);
      expect(analytics.openBalanceCount, 1);
      // In date order, whatever order the server used.
      expect(analytics.daily.map((d) => d.date.toIso()), [
        '2026-12-03',
        '2026-12-09',
      ]);
      expect(analytics.daily.last.netInvoiced, '0001200.5');
      expect(analytics.daily.last.netInvoiced, isA<String>());
      expect(analytics.daily.last.appliedPayments, '1200.500');
      expect(analytics.daily.last.issuedCount, 3);
    });

    test('absent or null: no analytics, the report still parses', () {
      expect(
        parseDashboardReport(_body(withAnalytics: false)).analytics,
        isNull,
      );
      expect(parseDashboardReport(_body()).analytics, isNull);
    });

    test('an empty daily list is analytics with no days', () {
      final report = parseDashboardReport(_body(analytics: _analytics([])));
      expect(report.analytics!.daily, isEmpty);
    });

    test('malformed: the whole report is refused', () {
      final bad = <Object?>[
        'nope',
        <Object?>[],
        {..._analytics(), 'appliedPayments': 10800},
        {..._analytics(), 'appliedPayments': '10,800.00'},
        {..._analytics(), 'fullySettledCount': -1},
        {..._analytics(), 'openBalanceCount': '1'},
        {..._analytics(), 'daily': 'none'},
        {..._analytics()}..remove('daily'),
        _analytics([_day('2026-12-32', '1.00', '1.00', 1)]),
        _analytics([_day('12/09/2026', '1.00', '1.00', 1)]),
        _analytics([_day('2026-12-09', '1.00', '1.00', 0)]),
        _analytics([
          {..._day('2026-12-09', '1.00', '1.00', 1), 'netInvoiced': 1.0},
        ]),
        _analytics([_day('2026-12-09', '1.00', 'abc', 1)]),
        // The same day twice.
        _analytics([
          _day('2026-12-09', '1.00', '1.00', 1),
          _day('2026-12-09', '2.00', '1.00', 1),
        ]),
        // More days than a period can hold.
        _analytics([
          for (var i = 0; i < 367; i++)
            _day(
              BusinessDate.fromPicked(
                DateTime.utc(2025, 1, 1).add(Duration(days: i)),
              ).toIso(),
              '1.00',
              '1.00',
              1,
            ),
        ]),
        {
          ..._analytics(),
          'daily': ['2026-12-09'],
        },
      ];
      for (final analytics in bad) {
        expect(
          () => parseDashboardReport(_body(analytics: analytics)),
          throwsA(isA<MalformedReport>()),
          reason: '$analytics',
        );
      }
    });
  });

  group('bar heights', () {
    test('whole-number thousandths of the tallest; none, zero and negative '
        'are flat', () {
      expect(
        DailyBarChart.heights([
          '11520.00',
          '5760.00',
          null,
          '0.00',
          '-5.00',
          '2880',
          'abc',
        ]),
        [1000, 500, 0, 0, 0, 250, 0],
      );
      expect(DailyBarChart.heights(['0.00', null]), [0, 0]);
      expect(DailyBarChart.heights([]), isEmpty);
    });

    test('exact beyond what a double holds', () {
      expect(
        DailyBarChart.heights([
          '900000000000000000000.02',
          '900000000000000000000.01',
          '450000000000000000000.01',
        ]),
        [1000, 999, 500],
      );
    });

    testWidgets('drawn: the tallest is the full height, a zero day and a '
        'day with nothing are stubs', (tester) async {
      await _pumpChart(
        tester,
        from: '2026-12-01',
        to: '2026-12-10',
        bars: [
          DailyBar(date: _date('2026-12-03'), amount: '11520.00', count: 3),
          DailyBar(date: _date('2026-12-04'), amount: '5760.00', count: 1),
          DailyBar(date: _date('2026-12-10'), amount: '0.00', count: 1),
        ],
      );
      expect(_barHeight(tester, '2026-12-03'), DailyBarChart.barsHeight);
      expect(_barHeight(tester, '2026-12-04'), DailyBarChart.barsHeight / 2);
      expect(_barHeight(tester, '2026-12-10'), DailyBarChart.stubHeight);
      // Ten days, ten bars: seven are stubs for days with nothing issued.
      final bars = find.descendant(
        of: find.byType(DailyBarChart),
        matching: find.byType(Container),
      );
      expect(bars, findsNWidgets(10));
      expect(
        tester
            .widgetList<Container>(bars)
            .where((c) => tester.getSize(find.byWidget(c)).height == 2),
        hasLength(8),
      );
      // The one figure shown is the tallest day's own string.
      expect(find.text('₱11,520.00'), findsOneWidget);
      // Bar width: 60 % of the slot, at most 20.
      expect(DailyBarChart.barWidth(28.8), closeTo(17.28, 0.001));
      expect(DailyBarChart.barWidth(100), 20);
      expect(DailyBarChart.barWidth(3), 2);
    });
  });

  group('x labels', () {
    test('which days are labelled', () {
      expect(DailyBarChart.labelIndexes(5), [0, 1, 2, 3, 4]);
      expect(DailyBarChart.labelIndexes(7), [0, 1, 2, 3, 4, 5, 6]);
      expect(DailyBarChart.labelIndexes(13), [0, 7, 12]);
      expect(DailyBarChart.labelIndexes(31), [0, 7, 14, 21, 30]);
      expect(DailyBarChart.labelIndexes(90), [0, 89]);
      expect(DailyBarChart.labelIndexes(1), [0]);
      // Large text keeps the first and the last.
      expect(DailyBarChart.labelIndexes(5, largeText: true), [0, 4]);
      expect(DailyBarChart.labelIndexes(13, largeText: true), [0, 12]);
    });

    testWidgets('13 days: first, the 8th, last', (tester) async {
      await _pumpChart(tester, from: '2026-12-01', to: '2026-12-13');
      for (final label in ['Dec 1', '8', 'Dec 13']) {
        expect(find.text(label), findsOneWidget);
      }
      expect(find.text('Dec 8'), findsNothing);
    });

    testWidgets('5 days across a month end name the new month', (tester) async {
      await _pumpChart(tester, from: '2026-11-29', to: '2026-12-03');
      for (final label in ['Nov 29', '30', 'Dec 1', '2', 'Dec 3']) {
        expect(find.text(label), findsOneWidget);
      }
    });

    testWidgets('13 days at 200 % text: first and last only', (tester) async {
      await _pumpChart(
        tester,
        from: '2026-12-01',
        to: '2026-12-13',
        textScale: 2,
      );
      expect(find.text('Dec 1'), findsOneWidget);
      expect(find.text('Dec 13'), findsOneWidget);
      expect(find.text('8'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('90 days fit as thin bars; a year shows the last days that '
        'fit and says so', (tester) async {
      await _pumpChart(tester, from: '2026-09-13', to: '2026-12-11');
      expect(find.text('Sep 13'), findsOneWidget);
      expect(find.text('Dec 11'), findsOneWidget);
      expect(find.textContaining('Showing the last'), findsNothing);
      expect(tester.takeException(), isNull);

      expect(DailyBarChart.visibleDays(90, 288), 90);
      expect(DailyBarChart.visibleDays(366, 288), 96);
      await _pumpChart(
        tester,
        from: '2026-01-01',
        to: '2026-12-10',
        bars: [
          // Outside the days shown: not drawn, not counted.
          DailyBar(date: _date('2026-02-01'), amount: '999999.00', count: 9),
          DailyBar(date: _date('2026-12-09'), amount: '1200.00', count: 3),
        ],
      );
      expect(
        find.text('Showing the last 96 days of this period'),
        findsOneWidget,
      );
      expect(find.text('Sep 6'), findsOneWidget);
      expect(find.text('Dec 10'), findsOneWidget);
      expect(find.text('₱1,200.00'), findsOneWidget);
      expect(find.textContaining('999,999'), findsNothing);
      expect(tester.takeException(), isNull);
    });
  });

  group('on the dashboard', () {
    late ReportServer server;
    late Directory dir;

    setUp(() {
      server = ReportServer()..analytics = _analytics();
      dir = Directory.systemTemp.createTempSync('dashboard-chart');
    });
    tearDown(() => dir.deleteSync(recursive: true));

    testWidgets('no analytics: no chart, the hero as before', (tester) async {
      server.analytics = null;
      await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        period: decemberSoFar, // RON-412
      );
      expect(find.byType(DailyBarChart), findsNothing);
      expect(find.textContaining('Collected'), findsNothing);
      expect(find.byType(CompositionBar), findsOneWidget);
      expect(find.text('Original invoiced less posted credits.'), findsOne);
    });

    testWidgets('the chart sits in the hero: figure, chart, summary, '
        'composition bar', (tester) async {
      await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        period: decemberSoFar, // RON-412
      );
      final hero = find.byType(HeroSummaryCard);
      final chart = find.byType(DailyBarChart);
      expect(find.descendant(of: hero, matching: chart), findsOneWidget);
      double top(Finder f) => tester.getTopLeft(f).dy;
      final summary = find.text(
        'Collected ₱10,800.00 · 2 settled · 1 with a balance',
      );
      final order = [
        top(find.text('Net invoiced')),
        top(find.text('Original invoiced less posted credits.')),
        top(chart),
        top(summary),
        top(find.byType(CompositionBar)),
        top(find.text('North Branch')),
        top(find.text('Export CSV')),
      ];
      expect(order, [...order]..sort());
      // The period of the filters: Dec 1 to Dec 10 (the harness clock).
      // RON-423: the sales chart below has its own dates.
      Finder inHero(String text) =>
          find.descendant(of: hero, matching: find.text(text));
      expect(inHero('Dec 1'), findsOneWidget);
      expect(inHero('Dec 10'), findsOneWidget);
      // One request: the chart is the same answer as the totals.
      expect(server.overviews, hasLength(1));
    });

    testWidgets('tap a bar: the hero shows that day in the server\'s '
        'strings; tap again or "Show period total" restores the period', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        period: decemberSoFar, // RON-412
      );
      expect(find.semantics.byLabel('Net invoiced, ₱1,249.50'), findsOne);
      expect(find.text('Show period total'), findsNothing);

      await tester.tap(_bar('2026-12-09'));
      await tester.pumpAndSettle();
      expect(
        find.text('Dec 9 · 3 invoices issued · ₱1,200.00 collected'),
        findsOneWidget,
      );
      expect(
        find.semantics.byLabel(
          'Net invoiced on Dec 9, ₱1,200.00, 3 invoices issued, '
          '₱1,200.00 collected',
        ),
        findsOne,
      );
      expect(find.semantics.byLabel('Net invoiced, ₱1,249.50'), findsNothing);
      expect(find.text('Original invoiced less posted credits.'), findsNothing);
      // The period's summary stays, and nothing was asked again.
      expect(find.textContaining('Collected ₱10,800.00'), findsOneWidget);
      expect(server.overviews, hasLength(1));

      // Another day, with one invoice.
      await tester.tap(_bar('2026-12-10'));
      await tester.pumpAndSettle();
      expect(
        find.text('Dec 10 · 1 invoice issued · ₱0.00 collected'),
        findsOneWidget,
      );

      // The same bar again: back to the period.
      await tester.tap(_bar('2026-12-10'));
      await tester.pumpAndSettle();
      expect(find.semantics.byLabel('Net invoiced, ₱1,249.50'), findsOne);
      expect(find.text('Original invoiced less posted credits.'), findsOne);
      expect(find.text('Show period total'), findsNothing);

      await tester.tap(_bar('2026-12-03'));
      await tester.pumpAndSettle();
      expect(
        find.text('Dec 3 · 3 invoices issued · ₱6,000.00 collected'),
        findsOneWidget,
      );
      final back = find.widgetWithText(TextButton, 'Show period total');
      expect(tester.getSize(back).height, greaterThanOrEqualTo(48));
      expect(tester.getSize(back).width, greaterThanOrEqualTo(48));
      await tester.tap(back);
      await tester.pumpAndSettle();
      expect(find.semantics.byLabel('Net invoiced, ₱1,249.50'), findsOne);
      expect(find.text('Show period total'), findsNothing);
      semantics.dispose();
    });

    testWidgets('a day with nothing issued cannot be picked; a drag picks '
        'the days it crosses', (tester) async {
      await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        period: decemberSoFar, // RON-412
      );
      final plot = tester.getRect(find.byType(DailyBarChart));
      final slot = plot.width / 10;
      Offset at(int day) =>
          Offset(plot.left + slot * (day - 0.5), plot.top + 60);
      await tester.tapAt(at(5));
      await tester.pumpAndSettle();
      expect(find.text('Show period total'), findsNothing);
      expect(find.text('Original invoiced less posted credits.'), findsOne);

      final gesture = await tester.startGesture(at(2));
      await gesture.moveTo(at(3) + const Offset(-30, 0));
      await gesture.moveTo(at(3));
      await tester.pumpAndSettle();
      expect(find.textContaining('Dec 3 · 3 invoices issued'), findsOneWidget);
      await gesture.moveTo(at(9));
      await gesture.up();
      await tester.pumpAndSettle();
      expect(find.textContaining('Dec 9 · 3 invoices issued'), findsOneWidget);
    });

    testWidgets('a new answer drops the picked day', (tester) async {
      final c = await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        period: decemberSoFar, // RON-412
      );
      await tester.tap(_bar('2026-12-09'));
      await tester.pumpAndSettle();
      expect(find.text('Show period total'), findsOneWidget);
      c
          .read(dashboardFiltersProvider.notifier)
          .setPeriod(_date('2026-12-01'), _date('2026-12-09'));
      await tester.pumpAndSettle();
      expect(server.overviews, hasLength(2));
      expect(find.text('Show period total'), findsNothing);
      expect(find.text('Original invoiced less posted credits.'), findsOne);
      expect(
        find.descendant(
          of: find.byType(HeroSummaryCard), // RON-423
          matching: find.text('Dec 9'),
        ),
        findsOneWidget,
      );
    });

    testWidgets('semantics: one labelled chart, a node per day with '
        'invoices, stepping through days', (tester) async {
      final semantics = tester.ensureSemantics();
      await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        period: decemberSoFar, // RON-412
      );
      final chart = find.semantics.byLabel(
        'Net invoiced by day, Dec 1 to Dec 10, 2026. 3 days with invoices.',
      );
      expect(chart, findsOne);
      for (final label in [
        'Dec 3, ₱11,520.00, 3 invoices',
        'Dec 9, ₱1,200.00, 3 invoices',
        'Dec 10, ₱0.00, 1 invoice',
      ]) {
        expect(
          find.semantics.descendant(
            of: chart,
            matching: find.semantics.byLabel(label),
          ),
          findsOne,
        );
      }
      // Days with nothing issued are left out, and so are the axis labels.
      expect(find.semantics.byLabel(RegExp(r'^Dec 1$')), findsNothing);
      expect(
        find.semantics.descendant(
          of: chart, // RON-423
          matching: find.semantics.byLabel(RegExp(r'^Dec \d+, ')),
        ),
        findsExactly(3),
      );

      // The chart is one control: period total, then each day in order.
      var data = chart.evaluate().single.getSemanticsData();
      expect(data.value, 'Period total');
      expect(data.increasedValue, 'Dec 3, ₱11,520.00, 3 invoices');
      void act(SemanticsAction action) =>
          tester.semantics.performAction(chart, action);
      act(SemanticsAction.increase);
      await tester.pumpAndSettle();
      expect(find.textContaining('Dec 3 · 3 invoices issued'), findsOneWidget);
      data = chart.evaluate().single.getSemanticsData();
      expect(data.value, 'Dec 3, ₱11,520.00, 3 invoices');
      expect(data.decreasedValue, 'Period total');
      // The hero announces the day it now shows.
      expect(
        find.semantics
            .byLabel(RegExp(r'^Net invoiced on Dec 3, ₱11,520\.00, '))
            .evaluate()
            .single
            .getSemanticsData()
            .flagsCollection
            .isLiveRegion,
        isTrue,
      );
      act(SemanticsAction.decrease);
      await tester.pumpAndSettle();
      expect(find.semantics.byLabel('Net invoiced, ₱1,249.50'), findsOne);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      semantics.dispose();
    });

    testWidgets('phone width: a bar narrower than 48 dp is read, not a tap '
        'target; the chart still steps and taps', (tester) async {
      final semantics = tester.ensureSemantics();
      await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        period: decemberSoFar, // RON-412
        size: const Size(360, 2400),
      );
      final bar = find.semantics.byLabel('Dec 9, ₱1,200.00, 3 invoices');
      expect(bar, findsOne);
      expect(
        bar.evaluate().single.getSemanticsData().hasAction(SemanticsAction.tap),
        isFalse,
      );
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      // The whole height of the plot is the day's touch area.
      expect(
        tester.getSize(_bar('2026-12-09')).height,
        greaterThanOrEqualTo(48),
      );
      await tester.tap(_bar('2026-12-09'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Dec 9 · 3 invoices issued'), findsOneWidget);
      expect(
        bar.evaluate().single.getSemanticsData().flagsCollection.isSelected,
        isNot(isNull),
      );
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      semantics.dispose();
    });

    testWidgets('no days: the baseline, the labels and the words', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      server.analytics = {
        'appliedPayments': '0.00',
        'fullySettledCount': 0,
        'openBalanceCount': 0,
        'daily': <Object?>[],
      };
      await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        period: decemberSoFar, // RON-412
      );
      expect(find.byType(DailyBarChart), findsOneWidget);
      expect(find.text('No invoices issued in this period'), findsOneWidget);
      expect(find.text('Dec 1'), findsOneWidget);
      expect(find.text('Dec 10'), findsOneWidget);
      expect(
        find.text('Collected ₱0.00 · 0 settled · 0 with a balance'),
        findsOneWidget,
      );
      expect(
        find.semantics.byLabel(
          'Net invoiced by day, Dec 1 to Dec 10, 2026. '
          'No invoices issued in this period.',
        ),
        findsOne,
      );
      expect(find.semantics.byLabel('Net invoiced, ₱1,249.50'), findsOne);
      semantics.dispose();
    });

    testWidgets('a failed reload shows no bars from the earlier answer', (
      tester,
    ) async {
      final c = await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        period: decemberSoFar, // RON-412
      );
      expect(find.byType(DailyBarChart), findsOneWidget);
      server.analytics = {..._analytics(), 'daily': 'broken'};
      c.invalidate(dashboardReportProvider);
      await tester.pumpAndSettle();
      expect(find.byType(DailyBarChart), findsNothing);
      expect(find.textContaining('₱'), findsNothing);
    });

    for (final entry in {
      'light': FlexThemeConfig.light(AppColorScheme.brand),
      'dark': FlexThemeConfig.dark(AppColorScheme.brand),
    }.entries) {
      testWidgets('${entry.key}: 360x640 at 200 % text, no overflow, with '
          'and without a day picked', (tester) async {
        server.analytics = _analytics([
          _day('2026-12-03', '123456789012.25', '123456789012.25', 1234),
          _day('2026-12-09', '1200.00', '1200.00', 3),
        ]);
        await pumpDashboard(
          tester,
          server,
          exportDir: dir,
          period: decemberSoFar, // RON-412
          size: const Size(360, 640),
          textScale: 2,
          theme: entry.value,
        );
        expect(tester.takeException(), isNull);
        final scrollable = find.byType(Scrollable).first;
        await tester.scrollUntilVisible(
          _bar('2026-12-03'),
          100,
          scrollable: scrollable,
        );
        // The plot keeps its height at large text.
        expect(_barHeight(tester, '2026-12-03'), DailyBarChart.barsHeight);
        await tester.tap(_bar('2026-12-03'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(
          find.textContaining('Dec 3 · 1,234 invoices issued'),
          findsOneWidget,
        );
        final back = find.text('Show period total');
        await tester.scrollUntilVisible(back, 100, scrollable: scrollable);
        expect(tester.takeException(), isNull);
        await tester.tap(back);
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(back, findsNothing);
      });
    }
  });

  group('motion', () {
    final bars = [
      DailyBar(date: _date('2026-12-03'), amount: '11520.00', count: 3),
    ];

    testWidgets('bars grow in once, within 300 ms', (tester) async {
      await _pumpChart(
        tester,
        from: '2026-12-01',
        to: '2026-12-10',
        bars: bars,
        settle: false,
      );
      expect(_barHeight(tester, '2026-12-03'), DailyBarChart.stubHeight);
      await tester.pump(const Duration(milliseconds: 300));
      expect(_barHeight(tester, '2026-12-03'), DailyBarChart.barsHeight);
      expect(tester.binding.hasScheduledFrame, isFalse);
    });

    testWidgets('reduced motion: full height on the first frame, nothing '
        'animating', (tester) async {
      await _pumpChart(
        tester,
        from: '2026-12-01',
        to: '2026-12-10',
        bars: bars,
        reduced: true,
        settle: false,
      );
      expect(_barHeight(tester, '2026-12-03'), DailyBarChart.barsHeight);
      expect(tester.binding.transientCallbackCount, 0);
      expect(
        find.descendant(
          of: find.byType(DailyBarChart),
          matching: find.byType(TweenAnimationBuilder<double>),
        ),
        findsNothing,
      );
    });
  });
}
