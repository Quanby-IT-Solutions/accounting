// RON-376: the dashboard as mockup 03 draws it. The hero card, the four
// metric cards and the period chips, on a phone and on tablets.
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/dashboard/data/payment_summary.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_hero.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_metrics.dart';
import 'package:mobile/shared/widgets/cards/daily_bar_chart.dart';
import 'package:mobile/shared/widgets/cards/hero_summary_card.dart';

import 'support/dashboard_harness.dart';

final _themes = {
  'light': FlexThemeConfig.light(AppColorScheme.brand),
  'dark': FlexThemeConfig.dark(AppColorScheme.brand),
};

const _windows = [
  (Size(360, 640), 1.0),
  (Size(360, 640), 2.0),
  (Size(600, 960), 1.0),
  (Size(800, 1280), 1.0),
  (Size(1280, 800), 1.0),
];

Map<String, Object?> _day(String date, String net, int count) => {
  'issueDate': date,
  'netInvoiced': net,
  'appliedPayments': net,
  'issuedCount': count,
};

Map<String, Object?> dashboardAnalytics() => {
  'appliedPayments': '10800.00',
  'fullySettledCount': 2,
  'openBalanceCount': 1,
  'daily': [
    _day('2026-12-01', '4200.00', 2),
    _day('2026-12-02', '7150.00', 1),
    _day('2026-12-04', '9000.00', 3),
    _day('2026-12-05', '11520.00', 4),
    _day('2026-12-07', '6400.00', 2),
    _day('2026-12-09', '8200.00', 3),
    _day('2026-12-10', '5600.00', 1),
  ],
};

double _luminance(Color c) {
  double channel(double v) =>
      v <= 0.04045 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

double _contrast(Color a, Color b) {
  final (la, lb) = (_luminance(a), _luminance(b));
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

BusinessDate _date(String iso) => BusinessDate.tryParse(iso)!;

void main() {
  late ReportServer server;
  late Directory dir;

  setUp(() {
    server = ReportServer()
      ..analytics = dashboardAnalytics()
      ..totals = {...reportTotals, 'draftCount': 7};
    dir = Directory.systemTemp.createTempSync('ron-376');
  });
  tearDown(() => dir.deleteSync(recursive: true));

  Future<ProviderContainer> pump(
    WidgetTester tester, {
    Size size = const Size(390, 3000),
    double scale = 1,
    ThemeData? theme,
    bool allBranches = false,
  }) => pumpDashboard(
    tester,
    server,
    exportDir: dir,
    size: size,
    textScale: scale,
    theme: theme ?? _themes['light'],
    workspace: allBranches ? testWorkspace(branchId: null) : null,
    period: decemberSoFar, // RON-412
  );

  final metrics = find.byType(DashboardMetrics);
  Finder metric(String text) =>
      find.descendant(of: metrics, matching: find.text(text));

  group('periods', () {
    test('the hero says which days it covers', () {
      for (final (from, to, label) in [
        ('2026-12-01', '2026-12-15', 'Dec 1 – 15'),
        ('2026-12-10', '2026-12-10', 'Dec 10'),
        ('2026-11-29', '2026-12-03', 'Nov 29 – Dec 3'),
        ('2026-12-30', '2027-01-02', 'Dec 30, 2026 – Jan 2, 2027'),
      ]) {
        expect(periodLabel(_date(from), _date(to)), label);
      }
    });

    test('Today and This week (from Monday) join the web’s periods', () {
      String all(String today) => [
        for (final p in periodChips(_date(today)))
          '${p.label} ${p.from} ${p.to}',
      ].join('; ');
      // A Thursday.
      expect(
        all('2026-12-10'),
        'Month to date 2026-12-01 2026-12-10; '
        'Today 2026-12-10 2026-12-10; '
        'This week 2026-12-07 2026-12-10; '
        'Last month 2026-11-01 2026-11-30; '
        'Last 90 days 2026-09-12 2026-12-10; '
        'Last 12 months 2025-12-11 2026-12-10', // RON-412
      );
      // A Monday, and a Sunday across a month end.
      expect(all('2026-12-07'), contains('This week 2026-12-07 2026-12-07'));
      expect(all('2026-11-01'), contains('This week 2026-10-26 2026-11-01'));
    });

    testWidgets('a chip applies its period; Custom opens the date picker and '
        'is marked when no chip matches', (tester) async {
      final container = await pump(tester);
      bool selected(String label) => tester
          .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, label))
          .selected;
      expect(selected('Month to date'), isTrue);
      expect(selected('Custom'), isFalse);

      await tester.tap(find.text('Today'));
      await tester.pumpAndSettle();
      expect(server.overviews.last.queryParameters['from'], '2026-12-10');
      expect(server.overviews.last.queryParameters['to'], '2026-12-10');
      expect(selected('Today'), isTrue);
      expect(find.text(' · Dec 10'), findsOneWidget);

      container
          .read(dashboardFiltersProvider.notifier)
          .setPeriod(_date('2026-12-02'), _date('2026-12-05'));
      await tester.pumpAndSettle();
      expect(selected('Custom'), isTrue);

      final asked = server.overviews.length;
      await tester.ensureVisible(find.text('Custom'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Custom'));
      await tester.pumpAndSettle();
      expect(find.byType(DateRangePickerDialog), findsOneWidget);
      expect(server.overviews, hasLength(asked), reason: 'nothing sent yet');
    });
  });

  group('hero and metrics', () {
    testWidgets('the figure, its period, the bars and Export are one card', (
      tester,
    ) async {
      await pump(tester);
      final hero = find.byType(HeroSummaryCard);
      for (final inside in [
        find.text('Net invoiced'),
        find.text(' · Dec 1 – 10'),
        find.byType(DailyBarChart),
        find.text('North Branch'),
        find.text('Generated 7:47 AM'),
        find.text('Export CSV'),
      ]) {
        expect(find.descendant(of: hero, matching: inside), findsOneWidget);
      }
      expect(
        tester.getRect(metrics).top,
        greaterThan(tester.getRect(hero).bottom),
      );
    });

    testWidgets('four cards, each the server’s figure with its caption, read '
        'as one sentence', (tester) async {
      final semantics = tester.ensureSemantics();
      await pump(tester);
      for (final (label, value, caption) in [
        ('Outstanding', '₱300.25', '1 invoice with a balance'),
        ('Collected', '₱10,800.00', '2 invoices settled'),
        ('Posted invoices', '2', 'Counted in net invoiced'), // RON-423
        ('Drafts', '7', 'Not issued yet'),
      ]) {
        expect(metric(label), findsOneWidget);
        expect(metric(value), findsOneWidget);
        expect(metric(caption), findsOneWidget);
        expect(find.semantics.byLabel('$label, $value'), findsOne);
      }
      // Two by two on a phone.
      double top(String t) => tester.getTopLeft(metric(t)).dy;
      expect(top('Outstanding'), top('Collected'));
      expect(top('Posted invoices'), top('Drafts')); // RON-423
      expect(top('Posted invoices'), greaterThan(top('Outstanding')));
      // Each figure once: the sections below don't repeat the cards.
      for (final once in [
        'Outstanding',
        'Collected',
        'Posted invoices', // RON-423
        'Posted credits',
        'Drafts',
      ]) {
        expect(find.text(once), findsOneWidget);
      }
      semantics.dispose();
    });

    testWidgets('an answer without analytics shows no Collected card', (
      tester,
    ) async {
      server.analytics = null;
      await pump(tester);
      expect(metric('Collected'), findsNothing);
      expect(metric('Outstanding'), findsOneWidget);
      expect(metric('Not yet paid'), findsOneWidget);
    });

    testWidgets('a failed reload shows no card and no figure', (tester) async {
      final container = await pump(tester);
      server.totals = {...reportTotals, 'credits': 'broken'};
      container.invalidate(dashboardReportProvider);
      await tester.pumpAndSettle();
      expect(metrics, findsNothing);
      expect(find.byType(HeroSummaryCard), findsNothing);
      expect(find.textContaining('₱'), findsNothing);
    });

    test('text and bars read on the whole gradient', () {
      for (final scheme in [BrandColors.light, BrandColors.dark]) {
        final on = BrandColors.onHero(scheme);
        for (final fill in BrandColors.heroGradient(scheme)) {
          for (final ink in [on.onSurface, on.onSurfaceVariant]) {
            expect(
              _contrast(Color.alphaBlend(ink, fill), fill),
              greaterThanOrEqualTo(4.5),
            );
          }
          expect(
            _contrast(BrandColors.heroBar(scheme), fill),
            greaterThanOrEqualTo(3),
          );
        }
      }
    });

    test('no money is turned into a floating-point number', () {
      for (final name in ['dashboard_hero', 'dashboard_metrics']) {
        final source = File(
          'lib/features/dashboard/presentation/widgets/$name.dart',
        ).readAsStringSync();
        expect(
          RegExp(
            r'double\.(try)?[pP]arse|num\.(try)?[pP]arse|toDouble\(\)',
          ).hasMatch(source),
          isFalse,
        );
      }
    });
  });

  group('windows', () {
    void expectOneRow(WidgetTester tester) {
      final tops = {
        for (final label in [
          'Outstanding',
          'Collected',
          'Posted invoices', // RON-423
          'Drafts',
        ])
          tester.getTopLeft(metric(label)).dy,
      };
      expect(tops, hasLength(1));
      expect(
        tops.single,
        greaterThan(tester.getRect(find.byType(HeroSummaryCard)).bottom),
      );
    }

    for (final size in const [Size(600, 960), Size(800, 1280)]) {
      testWidgets('medium, ${size.width.toInt()}: four cards in one row under '
          'the hero', (tester) async {
        await pump(tester, size: size);
        expectOneRow(tester);
      });
    }

    testWidgets('turning the tablet moves the cards and asks nothing again', (
      tester,
    ) async {
      await pump(tester, size: const Size(800, 1280));
      final asked = server.overviews.length;
      tester.view.physicalSize = const Size(1280, 800);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(
        tester.getRect(metrics).left,
        greaterThan(tester.getRect(find.byType(HeroSummaryCard)).right),
      );
      tester.view.physicalSize = const Size(800, 1280);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expectOneRow(tester);
      expect(server.overviews, hasLength(asked));
    });

    testWidgets('expanded: the hero beside the cards', (tester) async {
      await pump(tester, size: const Size(1280, 800));
      final hero = tester.getRect(find.byType(HeroSummaryCard));
      final cards = tester.getRect(metrics);
      expect(cards.top, hero.top);
      expect(cards.left, greaterThan(hero.right));
    });

    for (final theme in _themes.entries) {
      for (final (size, scale) in _windows) {
        testWidgets('${theme.key} ${size.width.toInt()}x'
            '${size.height.toInt()} at ${(scale * 100).toInt()} %: nothing '
            'overflows, targets are labelled and 48 dp', (tester) async {
          final semantics = tester.ensureSemantics();
          server.totals = {
            ...reportTotals,
            'netInvoiced': '123456789012.25',
            'outstanding': '123456789012.25',
            'draftCount': 1204,
          };
          await pump(
            tester,
            size: size,
            scale: scale,
            theme: theme.value,
            allBranches: true,
          );
          expect(tester.takeException(), isNull);
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          await tester.ensureVisible(find.text('Export CSV'));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          expect(
            tester
                .getSize(find.widgetWithText(FilledButton, 'Export CSV'))
                .height,
            greaterThanOrEqualTo(AppSizes.controlSmall),
          );
          semantics.dispose();
        });
      }
    }
  });
}
