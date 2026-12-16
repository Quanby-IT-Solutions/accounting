import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';

/// The loading screen's logo: the web's letter wave.
void main() {
  Future<void> pump(WidgetTester tester, {bool reduced = false}) =>
      tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: MediaQuery(
            data: MediaQueryData(disableAnimations: reduced),
            child: const Center(child: BrandLogo(width: 240, wave: true)),
          ),
        ),
      );

  final letters = find.descendant(
    of: find.byType(BrandLogo),
    matching: find.byType(Transform),
  );

  List<double> offsets(WidgetTester tester) => [
    for (final t in tester.widgetList<Transform>(letters))
      t.transform.getTranslation().y,
  ];

  testWidgets('the eleven letters rise one after the other', (tester) async {
    await pump(tester);
    expect(offsets(tester), List.filled(11, 0));

    // 18 % of 1.65 s: the first letter is at its top, the last has not moved.
    await tester.pump(const Duration(milliseconds: 297));
    final early = offsets(tester);
    expect(early.first, closeTo(-5 * 240 / 205.935, 0.05));
    expect(early[1], lessThan(0));
    expect(early.last, 0);

    // 750 ms later the wave has reached the last letter.
    await tester.pump(const Duration(milliseconds: 750));
    final late = offsets(tester);
    expect(late.first, 0);
    expect(late.last, closeTo(-5 * 240 / 205.935, 0.05));
  });

  testWidgets('reduced motion keeps the logo still', (tester) async {
    await pump(tester, reduced: true);
    expect(letters, findsNothing);
    expect(tester.hasRunningAnimations, isFalse);
  });

  testWidgets('it takes the same room as the still logo', (tester) async {
    await pump(tester);
    expect(
      tester.getSize(find.byType(BrandLogo)),
      BrandLogo.sizeFor(BrandLogoLayout.horizontal, width: 240),
    );
  });
}
