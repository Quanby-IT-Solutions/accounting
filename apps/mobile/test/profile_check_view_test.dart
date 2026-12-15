import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/shared/widgets/profile_check_view.dart';

Widget _host(Widget child, {bool reduced = false, double textScale = 1}) =>
    MaterialApp(
      theme: FlexThemeConfig.light(FlexThemeConfig.defaultColorScheme),
      home: MediaQuery(
        data: MediaQueryData(
          size: const Size(360, 640),
          disableAnimations: reduced,
          textScaler: TextScaler.linear(textScale),
        ),
        child: Scaffold(body: Center(child: child)),
      ),
    );

void main() {
  testWidgets('shows the web\'s words and moves', (tester) async {
    await tester.pumpWidget(_host(const ProfileCheckView()));
    expect(find.text('Checking your profile'), findsOneWidget);
    expect(
      find.text('Preparing your workspace and setup status.'),
      findsOneWidget,
    );
    await tester.pump(const Duration(milliseconds: 400));
    expect(tester.takeException(), isNull);
  });

  testWidgets('reduce motion shows the same view, still', (tester) async {
    await tester.pumpWidget(_host(const ProfileCheckView(), reduced: true));
    expect(find.text('Checking your profile'), findsOneWidget);
    // Nothing animates, so the tree settles.
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('fits 360x640 at 200 % text', (tester) async {
    await tester.pumpWidget(_host(const ProfileCheckView(), textScale: 2));
    await tester.pump(const Duration(milliseconds: 200));
    expect(tester.takeException(), isNull);
  });

  testWidgets('the overlay covers the page and blocks taps', (tester) async {
    var taps = 0;
    await tester.pumpWidget(
      MaterialApp(
        theme: FlexThemeConfig.light(FlexThemeConfig.defaultColorScheme),
        home: Scaffold(
          body: Stack(
            children: [
              Center(
                child: ElevatedButton(
                  onPressed: () => taps++,
                  child: const Text('Sign in'),
                ),
              ),
              const ProfileCheckOverlay(),
            ],
          ),
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.text('Checking your profile'), findsOneWidget);
    await tester.tap(find.text('Sign in'), warnIfMissed: false);
    expect(taps, 0);
  });
}
