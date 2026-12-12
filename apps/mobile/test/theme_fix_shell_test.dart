// BRAND-1 fix: the header's top gap, the floating pill without an outer bar,
// and the bottom clearance of what runs under the pill.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/navigation/shell/floating_pill_nav.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

Widget _app(Widget home, {EdgeInsets padding = EdgeInsets.zero}) => MaterialApp(
  theme: FlexThemeConfig.light(AppColorScheme.brand),
  builder: (context, child) => MediaQuery(
    data: MediaQuery.of(context).copyWith(padding: padding),
    child: child!,
  ),
  home: home,
);

void main() {
  group('header top gap', () {
    for (final scale in [1.0, 2.0]) {
      testWidgets('12 dp under the status bar at ${scale}x, 320 px', (
        tester,
      ) async {
        tester.view.physicalSize = const Size(320, 640);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        late double toolbar;
        await tester.pumpWidget(
          _app(
            MediaQuery.withClampedTextScaling(
              minScaleFactor: scale,
              maxScaleFactor: scale,
              child: Builder(
                builder: (context) {
                  toolbar = AppCompactHeader.toolbarHeightFor(context);
                  return Scaffold(
                    appBar: AppCompactHeader(
                      tabRoot: false,
                      title: 'Customers',
                      showBack: false,
                      refreshing: false,
                      toolbarHeight: toolbar,
                    ),
                  );
                },
              ),
            ),
            padding: const EdgeInsets.only(top: 24),
          ),
        );

        expect(tester.takeException(), isNull);
        expect(AppCompactHeader.topGap, 12);
        final bar = tester.getRect(find.byType(AppBar));
        // The bar paints to the screen edge and is tall enough for the gap.
        expect(bar.top, 0);
        expect(bar.height, 24 + 12 + toolbar + 4);
        // The toolbar's content starts 12 dp below the inset.
        final middle = tester.getRect(find.byType(NavigationToolbar));
        expect(middle.top, 24 + 12);
        expect(middle.height, toolbar);
      });
    }
  });

  group('floating pill', () {
    testWidgets('paints only the pill: nothing full-width behind it', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        _app(
          Scaffold(
            extendBody: true,
            body: const SizedBox.expand(),
            bottomNavigationBar: FloatingPillBottomNav(
              items: const [
                (path: '/a', label: 'A', icon: Icons.home),
                (path: '/b', label: 'B', icon: Icons.list),
              ],
              selectedIndex: 0,
              onSelected: (_) {},
            ),
          ),
        ),
      );

      final nav = find.byType(FloatingPillBottomNav);
      final outer = tester.getRect(nav);
      final pill = tester.getRect(find.byType(NavigationBar));
      expect(pill.left, AppLayout.navSideMargin);
      expect(outer.width - pill.width, 2 * AppLayout.navSideMargin);
      // Every filled box inside the slot is the pill's size, never the
      // slot's.
      for (final box in tester.widgetList<DecoratedBox>(
        find.descendant(of: nav, matching: find.byType(DecoratedBox)),
      )) {
        expect(
          tester.getSize(find.byWidget(box)).width,
          lessThanOrEqualTo(pill.width),
        );
      }
      for (final material in tester.widgetList<Material>(
        find.descendant(of: nav, matching: find.byType(Material)),
      )) {
        expect(
          material.type == MaterialType.transparency ||
              material.color == null ||
              material.color!.a == 0 ||
              tester.getSize(find.byWidget(material)).width <= pill.width,
          isTrue,
        );
      }
    });

    testWidgets('a pinned footer clears the pill once, not twice', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      late double inList;
      late double atRest;
      Widget layout(List<Widget> actions, void Function(double) read) => _app(
        Scaffold(
          body: ActionFooterLayout(
            actions: actions,
            builder: (context, inline) {
              read(AppLayout.scrollPadding(context, EdgeInsets.zero).bottom);
              return ListView(children: inline);
            },
          ),
        ),
        padding: const EdgeInsets.only(bottom: 90),
      );

      await tester.pumpWidget(layout(const [], (v) => atRest = v));
      expect(atRest, 90);
      await tester.pumpWidget(layout(const [Text('Save')], (v) => inList = v));
      expect(inList, 0);
      expect(tester.getRect(find.text('Save')).bottom, lessThan(844 - 90));
    });
  });
}
