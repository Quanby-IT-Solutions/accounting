// RON-376: the dashboard's top, on a phone and on tablets: the web's three
// summary cards and the quick period chips.
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_summary.dart';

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

  final summary = find.byType(DashboardSummary);
  Finder card(String text) =>
      find.descendant(of: summary, matching: find.text(text));

  group('periods', () {
    testWidgets('a chip applies its period and is marked', (tester) async {
      await pump(tester);
      bool selected(String label) => tester
          .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, label))
          .selected;
      expect(selected('Month to date'), isTrue);
      expect(selected('Last month'), isFalse);

      await tester.tap(find.text('Last month'));
      await tester.pumpAndSettle();
      final asked = filteredReports(server.overviews).last.queryParameters;
      expect(asked['from'], '2026-11-01');
      expect(asked['to'], '2026-11-30');
      expect(selected('Last month'), isTrue);
      expect(find.text('Nov 1, 2026 – Nov 30, 2026'), findsOneWidget);
    });
  });

  group('summary cards', () {
    testWidgets('three cards, each the server’s figure, read as one sentence', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pump(tester);
      for (final (label, value) in [
        ('Posted invoices', '2'),
        ('Sales', '₱1,249.50'),
        ('To collect', '₱300.25'),
      ]) {
        expect(card(label), findsOneWidget);
        expect(card(value), findsOneWidget);
      }
      for (final label in [
        'Posted invoices, 2, 2 no balance due, 1 with a balance',
        'Sales, ₱1,249.50, Last 12 months, after credits',
        'To collect, ₱300.25, Unpaid, last 12 months',
      ]) {
        expect(find.semantics.byLabel(label), findsOne);
      }
      // One under another on a phone.
      double top(String t) => tester.getTopLeft(card(t)).dy;
      expect(top('Sales'), greaterThan(top('Posted invoices')));
      expect(top('To collect'), greaterThan(top('Sales')));
      semantics.dispose();
    });

    testWidgets('an answer without analytics has no balance chips', (
      tester,
    ) async {
      server.analytics = null;
      await pump(tester);
      expect(card('Last 12 months'), findsOneWidget);
      expect(find.textContaining('no balance due'), findsNothing);
      expect(find.textContaining('with a balance'), findsNothing);
    });

    testWidgets('a failed reload shows dashes and no figure', (tester) async {
      final container = await pump(tester);
      server.totals = {...reportTotals, 'credits': 'broken'};
      container.invalidate(dashboardReportProvider);
      container.invalidate(dashboardGlanceProvider);
      await tester.pumpAndSettle();
      expect(card('—'), findsNWidgets(3));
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
      for (final name in ['dashboard_summary', 'sales_export']) {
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
        for (final label in ['Posted invoices', 'Sales', 'To collect'])
          // The card's own top: a long label wraps inside its card.
          tester
              .getTopLeft(
                find
                    .ancestor(of: card(label), matching: find.byType(Material))
                    .first,
              )
              .dy,
      };
      expect(tops, hasLength(1));
    }

    for (final size in const [
      Size(600, 960),
      Size(800, 1280),
      Size(1280, 800),
    ]) {
      testWidgets('${size.width.toInt()}: three cards in one row', (
        tester,
      ) async {
        await pump(tester, size: size);
        expectOneRow(tester);
      });
    }

    testWidgets('turning the tablet asks nothing again', (tester) async {
      await pump(tester, size: const Size(800, 1280));
      final asked = server.overviews.length;
      tester.view.physicalSize = const Size(1280, 800);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expectOneRow(tester);
      tester.view.physicalSize = const Size(800, 1280);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expectOneRow(tester);
      expect(server.overviews, hasLength(asked));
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
                .getSize(find.widgetWithText(OutlinedButton, 'Export CSV'))
                .height,
            greaterThanOrEqualTo(AppSizes.controlSmall),
          );
          semantics.dispose();
        });
      }
    }
  });
}
