// RON-401: the tax preset preview is the web's compact table: every code on
// one phone screen, read as one row, with nothing cut at large text.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/setup/data/tax_settings.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

import 'support/setup_wizard_harness.dart';

Map<String, Object?> _saved(String code, String status) => {
  'id': code,
  'code': code,
  'name': code,
  'taxType': 'VATable',
  'rate': '0.0000',
  'status': status,
};

Future<void> _pump(
  WidgetTester tester, {
  Size size = const Size(392, 800),
  double scale = 1,
  bool dark = false,
  List<TaxPresetRow> rows = vatTaxPreset,
}) => pumpSetup(
  tester,
  SetupServer()
    ..taxes = [_saved('VATEX', 'Archived'), _saved('OOS', 'For Review')],
  size: size,
  scale: scale,
  dark: dark,
  screen: TaxPresetScreen(
    rows: rows,
    title: 'Standard tax configurations',
    description:
        'Add five common invoice tax treatments. Review which treatments '
        'apply to your registered business.',
    enabled: true,
  ),
);

void main() {
  setUpAll(loadAppFonts);

  testWidgets('a phone shows all five codes without scrolling', (tester) async {
    await _pump(tester);
    expect(find.text('Company preset · 5 tax codes'), findsOneWidget);
    expect(find.text('Standard tax configurations'), findsOneWidget);
    for (final head in ['Code', 'Name and details', 'Saved status']) {
      expect(find.text(head), findsOneWidget);
    }
    final apply = tester.getRect(find.byType(FilledButton));
    for (final row in vatTaxPreset) {
      expect(find.text(row.code), findsOneWidget);
      expect(
        tester.getRect(find.text(row.detail)).bottom,
        lessThan(apply.top),
        reason: row.code,
      );
    }
    // The status sits on the code's own line, at the right.
    final code = tester.getRect(find.text('VAT12'));
    final status = tester.getRect(find.text('Will add').first);
    expect(status.center.dy, closeTo(code.center.dy, 2));
    expect(status.left, greaterThan(code.right));
  });

  testWidgets('no % icon, no card in a card, the web’s words', (tester) async {
    await _pump(tester);
    expect(find.byIcon(Icons.percent), findsNothing);
    expect(find.byType(FormSection), findsNothing);
    expect(find.text('Will add'), findsNWidgets(3));
    expect(find.text('Already saved · Archived'), findsOneWidget);
    expect(find.text('Already saved · For Review'), findsOneWidget);
  });

  testWidgets('a screen reader hears a code as one item', (tester) async {
    final semantics = tester.ensureSemantics();
    await _pump(tester);
    expect(
      find.bySemanticsLabel(
        RegExp(r'^VAT12\s+VAT 12%\s+VATable · 12%\s+Will add$'),
      ),
      findsOneWidget,
    );
    semantics.dispose();
  });

  testWidgets('large text stacks a row', (tester) async {
    await _pump(tester, size: const Size(360, 640), scale: 2);
    expect(find.text('Saved status'), findsNothing);
    await tester.scrollUntilVisible(find.text('VAT12'), 100);
    final code = tester.getRect(find.text('VAT12'));
    final name = tester.getRect(find.text('VAT 12%'));
    expect(name.top, greaterThanOrEqualTo(code.bottom));
    expect(name.left, code.left);
  });

  for (final size in const [Size(360, 640), Size(800, 1280)]) {
    for (final scale in const [1.0, 1.3, 2.0]) {
      for (final dark in const [false, true]) {
        testWidgets('fits $size at ${scale}x, dark $dark', (tester) async {
          for (final rows in const [vatTaxPreset, nonVatTaxPreset]) {
            await _pump(
              tester,
              size: size,
              scale: scale,
              dark: dark,
              rows: rows,
            );
            expect(tester.takeException(), isNull);
            await scrollToEnd(tester);
          }
        });
      }
    }
  }
}
