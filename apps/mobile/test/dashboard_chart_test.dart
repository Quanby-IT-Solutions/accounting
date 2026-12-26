// DSH-3: the dashboard's daily chart. Every figure is the server's string;
// the phone only scales bar heights.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/shared/widgets/cards/daily_bar_chart.dart';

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
