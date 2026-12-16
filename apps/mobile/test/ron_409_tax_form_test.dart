// RON-409: the tax code form asks for the treatment first; the rate and the
// name follow it, as on the web.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/setup/data/tax_settings.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';

import 'support/setup_wizard_harness.dart';

const _exempt = 'Exempt sales (no VAT / percentage tax)';

TaxConfiguration _saved([Map<String, Object?> changes = const {}]) =>
    TaxConfiguration({
      'id': '1',
      'referenceNo': 'TAX-1',
      'code': 'VAT12',
      'name': 'VAT 12%',
      'taxType': 'VATable',
      'rate': '12.0000',
      'effectiveFrom': '2026-01-01',
      'effectiveTo': '',
      'isDefault': 'No',
      'discountVatRule': '',
      'taxNotes': '',
      'status': 'Active',
      ...changes,
    });

Finder _field(String label) => find.widgetWithText(TextFormField, label);
Finder _select(String label) =>
    find.widgetWithText(DropdownButtonFormField<String>, label);
TextFormField _widget(WidgetTester tester, String label) =>
    tester.widget<TextFormField>(_field(label));
String _text(WidgetTester tester, String label) =>
    _widget(tester, label).controller!.text;

Future<SetupServer> _open(
  WidgetTester tester, {
  TaxConfiguration? tax,
  String seller = 'vat',
  Size size = const Size(800, 2400),
  double scale = 1,
  bool dark = false,
}) async {
  final server = SetupServer();
  await pumpSetup(
    tester,
    server,
    size: size,
    scale: scale,
    dark: dark,
    // Pushed, as the list does, so a save has a page to go back to.
    screen: Builder(
      builder: (context) => TextButton(
        onPressed: () => Navigator.of(context).push(
          MaterialPageRoute<String>(
            builder: (_) =>
                TaxFormScreen(tax: tax, sellerVatRegistrationType: seller),
          ),
        ),
        child: const Text('open'),
      ),
    ),
  );
  await tapText(tester, 'open');
  return server;
}

Future<void> _choose(WidgetTester tester, String treatment) async {
  await tester.ensureVisible(_select('Treatment'));
  await tester.tap(_select('Treatment'));
  await tester.pumpAndSettle();
  await tester.tap(find.text(treatment).last);
  await tester.pumpAndSettle();
}

/// The button; the page's title can have the same words.
Future<void> _submit(WidgetTester tester, String label) async {
  await tester.tap(find.widgetWithText(FilledButton, label));
  await tester.pumpAndSettle();
}

Map<dynamic, dynamic> _created(SetupServer server) =>
    (server.of('POST', '/setup/save-step').single.data as Map)['draft'] as Map;

void main() {
  test('the web’s hints and standard names', () {
    String hint(String treatment, {bool nonVat = false}) =>
        taxTreatmentHint(treatment, nonVat: nonVat);
    expect(hint('VATable'), 'A regular sale with VAT.');
    expect(
      hint('VAT Exempt'),
      'The law exempts this sale from VAT, so no VAT is charged.',
    );
    expect(
      hint('VAT Exempt', nonVat: true),
      'The law exempts this sale, so no VAT or percentage tax applies.',
    );
    expect(
      hint('Zero Rated'),
      'VAT applies to this sale at 0%, such as a qualified export sale.',
    );
    expect(hint('Non-VAT'), 'No VAT is charged on this sale.');
    expect(
      hint('Non-VAT', nonVat: true),
      'The usual choice for a Non-VAT business. No VAT is charged; any '
      'percentage tax is filed separately.',
    );
    expect(
      hint('Out of Scope'),
      'This is outside sales tax, so no tax is charged.',
    );

    String name(String treatment, String rate, {bool nonVat = false}) =>
        standardTaxName(treatment, rate, nonVat: nonVat);
    expect(name('VATable', '12.0000'), 'VAT 12%');
    expect(name('VATable', '12.50'), 'VAT 12.5%');
    expect(name('Zero Rated', '0'), 'Zero Rated');
    expect(name('VAT Exempt', '0', nonVat: true), _exempt);
    expect(
      name('Non-VAT', '0', nonVat: true),
      'Non-VAT sales (percentage tax if applicable)',
    );
    for (final standard in ['', ' ', 'VAT 12%', 'VAT 7.5%', 'Out of Scope']) {
      expect(isStandardTaxName(standard), isTrue, reason: standard);
    }
    expect(isStandardTaxName('VAT twelve'), isFalse);
  });

  testWidgets('Treatment is first, with its help; Tax Name is not asked', (
    tester,
  ) async {
    await _open(tester);
    expect(
      find.text('Choose the treatment first. The rate is filled in for you.'),
      findsOneWidget,
    );
    expect(
      tester.getTopLeft(_select('Treatment')).dy,
      lessThan(tester.getTopLeft(_field('Tax Code')).dy),
    );
    expect(find.text('A regular sale with VAT.'), findsOneWidget);
    expect(
      find.text('A short code to find this tax in your list.'),
      findsOneWidget,
    );
    expect(_text(tester, 'Rate (%)'), '12');
    expect(find.text('The standard VAT rate is 12%.'), findsOneWidget);
    expect(find.text('Tax Name'), findsNothing);
    expect(find.text('Discount VAT Rule'), findsNothing);
  });

  testWidgets('the rate and the name follow the treatment', (tester) async {
    final server = await _open(tester);
    await _choose(tester, 'VAT Exempt');
    expect(_text(tester, 'Rate (%)'), '0');
    expect(_widget(tester, 'Rate (%)').enabled, isFalse);
    expect(find.text('Always 0 for this treatment.'), findsOneWidget);
    await _choose(tester, 'VATable');
    expect(_text(tester, 'Rate (%)'), '12');
    expect(_widget(tester, 'Rate (%)').enabled, isTrue);
    await _choose(tester, 'Zero Rated');
    await tester.enterText(_field('Tax Code'), 'ZR');
    await _submit(tester, 'Add tax code');
    final draft = _created(server);
    expect(draft['taxType'], 'Zero Rated');
    expect(draft['rate'], '0');
    expect(draft['name'], 'Zero Rated');
  });

  testWidgets('a new VAT code is named after its rate', (tester) async {
    final server = await _open(tester);
    await tester.enterText(_field('Tax Code'), 'VAT10');
    await tester.enterText(_field('Rate (%)'), '10');
    await _submit(tester, 'Add tax code');
    expect(_created(server)['name'], 'VAT 10%');
  });

  testWidgets('a VATable code at 0% is refused before sending', (tester) async {
    final server = await _open(tester);
    await tester.enterText(_field('Tax Code'), 'VAT0');
    await tester.enterText(_field('Rate (%)'), '0');
    await _submit(tester, 'Add tax code');
    expect(
      find.text('Enter the VAT rate. A VATable sale cannot use 0%.'),
      findsOneWidget,
    );
    expect(server.writes, isEmpty);
  });

  testWidgets('a custom name and a discount rule are kept and shown', (
    tester,
  ) async {
    final server = await _open(
      tester,
      tax: _saved({'name': 'House VAT', 'discountVatRule': 'Net of discount'}),
    );
    expect(_text(tester, 'Tax Name'), 'House VAT');
    expect(
      find.text(
        'Your own name for this code. Leave it blank to use the standard '
        'name.',
      ),
      findsOneWidget,
    );
    expect(_text(tester, 'Discount VAT Rule'), 'Net of discount');
    await _choose(tester, 'Out of Scope');
    expect(_text(tester, 'Tax Name'), 'House VAT');
    server.next['/setup/records/tax/1'] = (200, {'ok': true});
    await _submit(tester, 'Save tax code');
    final body = server.of('PATCH', '/records/tax/1').single.data as Map;
    expect(body['name'], 'House VAT');
    expect(body['discountVatRule'], 'Net of discount');
    expect(body['rate'], '0');
  });

  testWidgets('a cleared custom name goes back to the standard one', (
    tester,
  ) async {
    final server = await _open(tester, tax: _saved({'name': 'House VAT'}));
    await tester.enterText(_field('Tax Name'), '');
    await tester.pump();
    // It stays in place while it is edited.
    expect(_field('Tax Name'), findsOneWidget);
    server.next['/setup/records/tax/1'] = (200, {'ok': true});
    await _submit(tester, 'Save tax code');
    final body = server.of('PATCH', '/records/tax/1').single.data as Map;
    expect(body['name'], 'VAT 12%');
  });

  testWidgets('a saved rate that does not fit is corrected and can be saved', (
    tester,
  ) async {
    final server = await _open(
      tester,
      tax: _saved({
        'taxType': 'VAT Exempt',
        'name': 'VAT Exempt',
        'code': 'VATEX',
      }),
    );
    expect(_text(tester, 'Rate (%)'), '0');
    server.next['/setup/records/tax/1'] = (200, {'ok': true});
    await _submit(tester, 'Save tax code');
    final body = server.of('PATCH', '/records/tax/1').single.data as Map;
    expect(body['rate'], '0');
    expect(body['name'], 'VAT Exempt');
  });

  testWidgets('a Non-VAT company has its own words', (tester) async {
    final server = await _open(tester, seller: 'non_vat');
    expect(_text(tester, 'Invoice tax rate (%)'), '0');
    await tester.tap(_select('Treatment'));
    await tester.pumpAndSettle();
    final tops = [
      for (final option in ['Non-VAT', _exempt, 'Out of Scope'])
        tester.getTopLeft(find.text(option).last).dy,
    ];
    expect(tops, [...tops]..sort());
    await tester.tap(find.text(_exempt).last);
    await tester.pumpAndSettle();
    await tester.enterText(_field('Tax Code'), 'VATEX');
    await _submit(tester, 'Add tax code');
    final draft = _created(server);
    expect(draft['taxType'], 'VAT Exempt');
    expect(draft['name'], _exempt);
  });

  for (final (size, scale) in const [
    (Size(360, 640), 2.0),
    (Size(800, 1280), 1.0),
  ]) {
    for (final dark in [false, true]) {
      testWidgets('fits $size at ${scale}x, dark $dark', (tester) async {
        await _open(
          tester,
          tax: _saved({
            'taxType': 'VAT Exempt',
            'name': 'My exempt sales',
            'discountVatRule': 'Rule',
          }),
          seller: 'non_vat',
          size: size,
          scale: scale,
          dark: dark,
        );
        await scrollToEnd(tester);
      });
    }
  }
}
