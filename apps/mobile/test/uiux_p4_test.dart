// UIUX-P4: the polish pass. One group per foundation or shared widget it
// changed: motion and page transitions (P6), status pills (P1), fact rows
// (P1, P5), row tiles (P1), the state view (P4, P6), the hero card and the
// result message (P1, P5), with the reduce-motion path of each.
import 'dart:math' as math;

import 'package:animations/animations.dart';
import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_page_transitions.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/shared/widgets/cards/hero_summary_card.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

final _light = FlexThemeConfig.light(AppColorScheme.brand);
final _dark = FlexThemeConfig.dark(AppColorScheme.brand);

double _luminance(Color c) {
  double channel(double v) =>
      v <= 0.03928 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

double _contrast(Color a, Color b) {
  final la = _luminance(a);
  final lb = _luminance(b);
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

Widget _app(
  Widget child, {
  ThemeData? theme,
  bool reduceMotion = false,
  double textScale = 1,
}) => MaterialApp(
  theme: theme ?? _light,
  builder: (context, inner) => MediaQuery(
    data: MediaQuery.of(context).copyWith(
      disableAnimations: reduceMotion,
      textScaler: TextScaler.linear(textScale),
    ),
    child: inner!,
  ),
  home: Scaffold(body: child),
);

void main() {
  group('motion (P6)', () {
    test('nothing is longer than 300 ms, and the curves are Material’s', () {
      expect(AppMotion.durationFast.inMilliseconds, 150);
      expect(AppMotion.durationStandard.inMilliseconds, 250);
      expect(AppMotion.durationPage.inMilliseconds, 300);
      expect(AppMotion.standard, const Cubic(0.2, 0, 0, 1));
      expect(AppMotion.decelerate, const Cubic(0, 0, 0, 1));
      expect(AppMotion.accelerate, const Cubic(0.3, 0, 1, 1));
    });

    testWidgets('reduced motion turns every duration to zero', (tester) async {
      late Duration normal;
      late Duration reduced;
      await tester.pumpWidget(
        _app(
          Builder(
            builder: (context) {
              normal = AppMotion.of(context, AppMotion.durationPage);
              return const SizedBox();
            },
          ),
        ),
      );
      await tester.pumpWidget(
        _app(
          Builder(
            builder: (context) {
              reduced = AppMotion.of(context, AppMotion.durationPage);
              expect(AppMotion.reduced(context), isTrue);
              return const SizedBox();
            },
          ),
          reduceMotion: true,
        ),
      );
      expect(normal, AppMotion.durationPage);
      expect(reduced, Duration.zero);
    });

    Future<void> push(WidgetTester tester, {required bool reduce}) async {
      final navigator = GlobalKey<NavigatorState>();
      await tester.pumpWidget(
        MaterialApp(
          navigatorKey: navigator,
          theme: _light.copyWith(platform: TargetPlatform.android),
          builder: (context, inner) => MediaQuery(
            data: MediaQuery.of(context).copyWith(disableAnimations: reduce),
            child: inner!,
          ),
          home: const Scaffold(body: Text('list')),
        ),
      );
      navigator.currentState!.push(
        MaterialPageRoute<void>(
          builder: (_) => const Scaffold(body: Text('detail')),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
    }

    testWidgets('a screen opens along the shared axis on Android', (
      tester,
    ) async {
      await push(tester, reduce: false);
      expect(find.byType(SharedAxisTransition), findsWidgets);
      await tester.pumpAndSettle();
      expect(find.text('detail'), findsOneWidget);
    });

    testWidgets('with reduced motion a screen opens with no transition', (
      tester,
    ) async {
      await push(tester, reduce: true);
      expect(find.byType(SharedAxisTransition), findsNothing);
      expect(find.byType(CupertinoPageTransition), findsNothing);
      await tester.pumpAndSettle();
      expect(find.text('detail'), findsOneWidget);
    });

    testWidgets('the transition paints no fill between a row and its surface', (
      tester,
    ) async {
      // As in the shell: the surface is above the navigator, and a pushed
      // screen puts a tappable row straight on it.
      final navigator = GlobalKey<NavigatorState>();
      await tester.pumpWidget(
        MaterialApp(
          navigatorKey: navigator,
          theme: _light.copyWith(platform: TargetPlatform.android),
          builder: (context, inner) => Material(child: inner),
          home: const Text('list'),
        ),
      );
      navigator.currentState!.push(
        MaterialPageRoute<void>(
          builder: (_) => ListTile(title: const Text('row'), onTap: () {}),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(tester.takeException(), isNull);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('row'), findsOneWidget);
    });

    test('iOS keeps its own push, so the swipe back still works', () {
      final builders = AppPageTransitions.theme.builders;
      expect(builders.keys, containsAll(TargetPlatform.values));
      expect(_light.pageTransitionsTheme, AppPageTransitions.theme);
      expect(_dark.pageTransitionsTheme, AppPageTransitions.theme);
    });

    testWidgets('tabs fade through, and don’t with reduced motion', (
      tester,
    ) async {
      for (final reduce in [false, true]) {
        await tester.pumpWidget(
          _app(
            Builder(
              builder: (context) => AppPageTransitions.fadeThrough(
                context,
                const AlwaysStoppedAnimation(0.5),
                const AlwaysStoppedAnimation(0),
                const Text('tab'),
              ),
            ),
            reduceMotion: reduce,
          ),
        );
        expect(
          find.byType(FadeThroughTransition),
          reduce ? findsNothing : findsOneWidget,
        );
        expect(find.text('tab'), findsOneWidget);
      }
    });
  });

  group('status pill (P1)', () {
    testWidgets('every status tone has a word and its own icon', (
      tester,
    ) async {
      final icons = <IconData>{};
      for (final tone in StatusTone.values) {
        await tester.pumpWidget(_app(StatusPill('Posted', tone: tone)));
        expect(find.text('Posted'), findsOneWidget);
        final icon = statusIconFor(tone);
        if (tone == StatusTone.tag) {
          // A tag is a label, not a status.
          expect(icon, isNull);
          expect(find.byType(Icon), findsNothing);
        } else {
          expect(find.byIcon(icon!), findsOneWidget, reason: tone.name);
          icons.add(icon);
        }
      }
      // No two statuses share an icon: the shape alone tells them apart.
      expect(icons, hasLength(StatusTone.values.length - 1));
    });

    testWidgets('the icon is decoration: a reader hears the word once', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await tester.pumpWidget(_app(const Center(child: StatusPill('Paid'))));
      expect(find.bySemanticsLabel('Paid'), findsOneWidget);
      semantics.dispose();
    });

    testWidgets('it fits at 200 % text in a narrow column', (tester) async {
      await tester.pumpWidget(
        _app(
          const Center(
            child: SizedBox(width: 120, child: StatusPill('Partially paid')),
          ),
          textScale: 2,
        ),
      );
      expect(tester.takeException(), isNull);
    });
  });

  group('fact row (P1, P5)', () {
    testWidgets('the value sits at the right edge, in tabular figures', (
      tester,
    ) async {
      await tester.pumpWidget(
        _app(
          const Padding(
            padding: EdgeInsets.all(16),
            child: Column(
              children: [
                FactRow('Gross', '₱1,120.00'),
                FactRow('VAT', '₱120.00'),
              ],
            ),
          ),
        ),
      );
      final first = tester.getTopRight(find.text('₱1,120.00')).dx;
      final second = tester.getTopRight(find.text('₱120.00')).dx;
      final edge = tester.getTopRight(find.byType(Column).first).dx;
      expect(first, moreOrLessEquals(edge, epsilon: 0.5));
      expect(second, moreOrLessEquals(edge, epsilon: 0.5));
      final value = tester.widget<Text>(find.text('₱120.00'));
      expect(value.textAlign, TextAlign.end);
      expect(value.style!.fontFeatures, [const FontFeature.tabularFigures()]);
    });

    testWidgets('label and value are one node for a screen reader', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await tester.pumpWidget(_app(const FactRow('Balance', '₱720.00')));
      expect(find.bySemanticsLabel('Balance, ₱720.00'), findsOneWidget);
      semantics.dispose();
    });

    testWidgets('a status value is a pill with its icon, at the right', (
      tester,
    ) async {
      await tester.pumpWidget(
        _app(
          const Padding(
            padding: EdgeInsets.all(16),
            child: FactRow('Status', 'Posted', status: true),
          ),
        ),
      );
      expect(find.byType(StatusPill), findsOneWidget);
      expect(find.byIcon(statusIconFor(StatusTone.info)!), findsOneWidget);
      final pill = tester.getTopRight(find.byType(StatusPill)).dx;
      final row = tester.getTopRight(find.byType(FactRow)).dx;
      expect(pill, moreOrLessEquals(row, epsilon: 0.5));
    });

    testWidgets('long text wraps without overflow at 320 px and 200 %', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        _app(
          const FactRow(
            'Withholding on the invoice',
            'North Trading Demo Sample Buyer Incorporated',
          ),
          textScale: 2,
        ),
      );
      expect(tester.takeException(), isNull);
    });
  });

  group('row tile (P1)', () {
    Widget row(String title) => Center(
      child: SizedBox(
        // Wide enough for the test font, where every glyph is a square.
        width: 460,
        child: EntityRowTile(
          icon: Icons.receipt_long_outlined,
          title: title,
          subtitle: 'Dec 13, 2026 · North Trading Demo Sample Buyer',
          thirdLine: '00001 · North Branch',
          amount: '1120.00',
          amountPrefix: 'Total ',
          status: 'Partially paid',
        ),
      ),
    );

    testWidgets('a long invoice number is shown whole', (tester) async {
      const number = 'SI-B001-000000000003';
      await tester.pumpWidget(_app(row(number)));
      final title = tester.renderObject<RenderParagraph>(find.text(number));
      expect(title.didExceedMaxLines, isFalse);
      // The amount and status moved under it, to the right edge.
      expect(
        tester.getTopLeft(find.byType(StatusPill)).dy,
        greaterThan(tester.getBottomLeft(find.text(number)).dy - 1),
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('a short name keeps the amount beside it', (tester) async {
      await tester.pumpWidget(_app(row('000001')));
      expect(
        tester.getTopLeft(find.byType(StatusPill)).dx,
        greaterThan(tester.getTopRight(find.text('000001')).dx),
      );
      expect(
        tester.getCenter(find.textContaining('1,120', findRichText: true)).dy,
        lessThan(tester.getBottomLeft(find.text('00001 · North Branch')).dy),
      );
    });

    testWidgets('at 200 % text everything stacks, with no overflow', (
      tester,
    ) async {
      await tester.pumpWidget(_app(row('SI-B001-000000000003'), textScale: 2));
      expect(tester.takeException(), isNull);
    });
  });

  group('state view (P4, P6)', () {
    testWidgets('every state has its icon tile, title and message', (
      tester,
    ) async {
      for (final state in ViewState.values) {
        if (state == ViewState.loading) continue;
        await tester.pumpWidget(_app(StateView(state)));
        final copy = StateView.defaults(state);
        expect(find.byIcon(copy.icon), findsOneWidget, reason: state.name);
        expect(find.text(copy.title), findsOneWidget);
        expect(find.text(copy.message), findsOneWidget);
        await tester.pumpAndSettle();
      }
    });

    testWidgets('the icon settles in once; with reduced motion it is there', (
      tester,
    ) async {
      await tester.pumpWidget(_app(const StateView(ViewState.failed)));
      expect(find.byType(TweenAnimationBuilder<double>), findsOneWidget);
      await tester.pumpAndSettle();
      await tester.pumpWidget(
        _app(const StateView(ViewState.failed), reduceMotion: true),
      );
      expect(find.byType(TweenAnimationBuilder<double>), findsNothing);
      expect(find.byIcon(Icons.error_outline), findsOneWidget);
    });

    testWidgets('Retry is offered, at 48 or more', (tester) async {
      var retried = 0;
      await tester.pumpWidget(
        _app(StateView(ViewState.offline, onRetry: () => retried++)),
      );
      await tester.pumpAndSettle();
      expect(tester.getSize(find.text('Retry')).height, lessThan(48));
      expect(
        tester.getSize(find.widgetWithText(FilledButton, 'Retry')).height,
        greaterThanOrEqualTo(48),
      );
      await tester.tap(find.text('Retry'));
      expect(retried, 1);
    });
  });

  group('hero card and result message (P1, P5)', () {
    testWidgets('the amount is the loudest thing; the action is quiet', (
      tester,
    ) async {
      for (final theme in [_light, _dark]) {
        await tester.pumpWidget(
          _app(
            HeroSummaryCard(
              kicker: 'Net invoiced',
              amount: '11520.00',
              actionLabel: 'Export CSV',
              actionIcon: Icons.ios_share,
              onAction: () {},
            ),
            theme: theme,
          ),
        );
        // The theme change itself animates; judge the settled colours.
        await tester.pumpAndSettle();
        final colors = theme.colorScheme;
        final button = tester.widget<FilledButton>(
          find.widgetWithText(FilledButton, 'Export CSV'),
        );
        final fill = button.style!.backgroundColor!.resolve({})!;
        final text = button.style!.foregroundColor!.resolve({})!;
        // UX-AUDIT (PR #48 theme): the dark brand hero is the deep forest, so
        // the card and ink come from the theme, not primary/onPrimary.
        final (card, ink) = BrandColors.hero(colors);
        expect(text, ink);
        // The fill is a wash of the card's own colour, not a second surface.
        final shown = Color.alphaBlend(fill, card);
        expect(_contrast(text, shown), greaterThanOrEqualTo(4.5));
        expect(
          tester
              .getSize(find.widgetWithText(FilledButton, 'Export CSV'))
              .height,
          greaterThanOrEqualTo(48),
        );
      }
    });

    test('the result message reads on its surface in both themes', () {
      for (final theme in [_light, _dark]) {
        final colors = theme.colorScheme;
        final bar = theme.snackBarTheme;
        expect(bar.behavior, SnackBarBehavior.floating);
        expect(bar.backgroundColor, colors.inverseSurface);
        expect(bar.contentTextStyle!.color, colors.onInverseSurface);
        expect(
          _contrast(colors.onInverseSurface, colors.inverseSurface),
          greaterThanOrEqualTo(4.5),
        );
        expect(
          _contrast(colors.inversePrimary, colors.inverseSurface),
          greaterThanOrEqualTo(4.5),
        );
      }
    });

    test('a dialog’s title is the heading face, on its surface', () {
      for (final theme in [_light, _dark]) {
        final dialog = theme.dialogTheme;
        // UX-AUDIT: dark dialogs sit on surfaceContainerHigh.
        final surface = theme.brightness == Brightness.dark
            ? theme.colorScheme.surfaceContainerHigh
            : theme.colorScheme.surface;
        expect(dialog.backgroundColor, surface);
        expect(dialog.titleTextStyle!.fontFamily, 'Parkinsans');
        expect(dialog.titleTextStyle!.fontWeight, FontWeight.w700);
        expect(
          _contrast(dialog.contentTextStyle!.color!, surface),
          greaterThanOrEqualTo(4.5),
        );
      }
    });
  });
}
