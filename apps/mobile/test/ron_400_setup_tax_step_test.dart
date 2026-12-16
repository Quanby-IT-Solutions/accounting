// RON-400: setup's bottom bar holds only Previous, Skip and the save button,
// and the Tax step puts each button beside what it belongs to, as on the web.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

import 'support/setup_wizard_harness.dart';

Map<String, Object?> _tax(String id, String code, {String status = 'Active'}) =>
    {
      'id': id,
      'referenceNo': 'TAX-$id',
      'code': code,
      'name': '$code name',
      'taxType': 'VATable',
      'rate': '12.0000',
      'effectiveFrom': '2026-01-01',
      'effectiveTo': '',
      'isDefault': 'No',
      'discountVatRule': '',
      'taxNotes': '',
      'status': status,
    };

SetupServer _server({bool codes = true}) => SetupServer()
  ..company = {
    'id': 'c1',
    'legalName': 'Example Corp.',
    'businessTaxRegime': 'VAT registered',
  }
  ..taxes = [
    if (codes) ...[_tax('1', 'VAT12'), _tax('2', 'OLD', status: 'Archived')],
  ];

const _preset = ValueKey('tax-preset');
final _previous = find.widgetWithText(TextButton, 'Previous');
final _skip = find.widgetWithText(TextButton, 'Skip for now');
final _save = find.widgetWithText(FilledButton, 'Save and Continue');
final _add = find.widgetWithText(OutlinedButton, 'Add Tax Code');

Future<void> _openTax(
  WidgetTester tester,
  SetupServer server, {
  Size size = const Size(1000, 1400),
  double scale = 1,
  bool dark = false,
}) async {
  await pumpSetup(tester, server, size: size, scale: scale, dark: dark);
  await tapText(tester, 'Skip for now');
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('a usual phone has the bar in one row', (tester) async {
    await _openTax(tester, _server(), size: const Size(392, 800));
    expect(tester.getCenter(_skip).dy, closeTo(tester.getCenter(_save).dy, 1));
  });
  testWidgets('the bar is one row where it fits; only the save is filled', (
    tester,
  ) async {
    await _openTax(tester, _server());
    final y = tester.getCenter(_save).dy;
    expect(tester.getCenter(_previous).dy, closeTo(y, 1));
    expect(tester.getCenter(_skip).dy, closeTo(y, 1));
    expect(
      tester.getCenter(_previous).dx,
      lessThan(tester.getCenter(_skip).dx),
    );
    expect(find.byType(FilledButton), findsOneWidget);
  });

  testWidgets('without room the save takes its own row, as wide as the cards', (
    tester,
  ) async {
    await _openTax(tester, _server(), size: const Size(340, 1400));
    final save = tester.getRect(_save);
    expect(tester.getRect(_previous).top, greaterThanOrEqualTo(save.bottom));
    expect(tester.getCenter(_skip).dy, tester.getCenter(_previous).dy);
    final card = tester.getRect(find.byType(GroupedListCard));
    expect(save.left, card.left);
    expect(save.right, card.right);
  });

  testWidgets('the Tax step, top to bottom, with no second bar', (
    tester,
  ) async {
    await _openTax(tester, _server());
    var last = 0.0;
    for (final finder in [
      find.text('Tax Configuration'),
      find.text(
        'Configure tax treatments, rates and effective dates used by invoice '
        'items.',
      ),
      find.text('Standard tax configurations'),
      find.byKey(_preset),
      find.text('Current Tax Code Records'),
      find.text('VAT12 · VAT12 name'),
    ]) {
      expect(finder, findsOneWidget);
      final top = tester.getTopLeft(finder).dy;
      expect(top, greaterThan(last));
      last = top;
    }
    // Every saved code is listed with its status, as in the web's setup.
    expect(find.text('OLD · OLD name'), findsOneWidget);
    expect(find.text('Show archived'), findsNothing);
    expect(find.text('Add tax code'), findsNothing);
    expect(
      tester.getCenter(_add).dx,
      greaterThan(tester.getCenter(find.text('Current Tax Code Records')).dx),
    );
    expect(
      tester.getRect(_add).top,
      lessThan(tester.getRect(find.text('VAT12 · VAT12 name')).top),
    );
    await tapText(tester, 'Add Tax Code');
    expect(find.byType(TaxFormScreen), findsOneWidget);
  });

  testWidgets('with no codes there is one Add Tax Code', (tester) async {
    await _openTax(tester, _server(codes: false));
    expect(find.text('Add Tax Code'), findsOneWidget);
    expect(find.text('No records yet.'), findsOneWidget);
  });

  testWidgets('the preset’s result stays in its card', (tester) async {
    final server = _server(codes: false);
    await _openTax(tester, server);
    expect(
      find.descendant(
        of: find.byKey(_preset),
        matching: find.text('Preview preset'),
      ),
      findsOneWidget,
    );
    await tester.tap(find.byKey(_preset));
    await tester.pumpAndSettle();
    server
      ..next['/setup/initialize-records'] = (200, {'ok': true, 'added': 5})
      ..taxes = [
        for (final (i, code) in const [
          'VAT12',
          'VATEX',
          'ZERO',
          'NONVAT',
          'OOS',
        ].indexed)
          _tax('$i', code),
      ];
    await tapText(tester, 'Apply preset to my company');
    final message = find.textContaining('5 new tax codes saved.');
    expect(message, findsOneWidget);
    expect(find.byType(SnackBar), findsNothing);
    await tester.pump(const Duration(seconds: 30));
    expect(message, findsOneWidget);
  });

  testWidgets('outside setup the page keeps its own Add tax code', (
    tester,
  ) async {
    await pumpSetup(
      tester,
      _server(),
      screen: const TaxSettingsScreen(),
      size: const Size(400, 1400),
    );
    expect(find.widgetWithText(FilledButton, 'Add tax code'), findsOneWidget);
    expect(find.text('Show archived'), findsOneWidget);
    expect(_add, findsNothing);
  });

  for (final (size, scale) in const [
    (Size(360, 640), 2.0),
    (Size(360, 640), 1.0),
    (Size(800, 1280), 1.0),
  ]) {
    for (final dark in [false, true]) {
      testWidgets('fits $size at ${scale}x, dark $dark', (tester) async {
        final semantics = tester.ensureSemantics();
        await _openTax(tester, _server(), size: size, scale: scale, dark: dark);
        expect(tester.takeException(), isNull);
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        await scrollToEnd(tester);
        await tapText(tester, 'Skip for now');
        expect(tester.takeException(), isNull);
        expect(find.text('Skip and open invoices'), findsOneWidget);
        semantics.dispose();
      });
    }
  }
}
