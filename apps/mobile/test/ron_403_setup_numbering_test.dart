// RON-403: setup step 3 asks for the invoice numbers as the web does, and
// "Save and Open Invoices" saves them.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/features/setup/presentation/screens/invoice_setup_screen.dart';

import 'support/setup_wizard_harness.dart';

Finder _number(String key) => find.byKey(ValueKey('series-$key'));

Future<void> _type(WidgetTester tester, String key, String value) async {
  await tester.ensureVisible(_number(key));
  await tester.enterText(_number(key), value);
  await tester.pumpAndSettle();
}

String _typed(WidgetTester tester, String key) =>
    tester.widget<TextFormField>(_number(key)).controller!.text;

Future<void> _range(WidgetTester tester) async {
  await _type(tester, 'startNo', '000001');
  await _type(tester, 'endNo', '000500');
}

void main() {
  late SetupServer server;
  setUp(() => server = SetupServer());

  test('a new length resizes complete numbers only', () {
    expect(resizeSerial('000012', 6, 8), '00000012');
    expect(resizeSerial('00000012', 8, 6), '000012');
    expect(resizeSerial('12', 6, 8), '12');
    expect(resizeSerial('12345678', 8, 6), '12345678');
    expect(resizeSerial('', 6, 8), '');
  });

  testWidgets('setup shows only the three numbers, with the web’s words', (
    tester,
  ) async {
    await pumpSetup(tester, server);
    await openTemplateStep(tester);
    expect(find.text('Set up sales invoice numbering'), findsOneWidget);
    expect(
      find.text(
        'Enter the sales invoice range registered to your company. '
        '${serialGuide(6)}',
      ),
      findsOneWidget,
    );
    expect(
      find.text('First number in your registered range. 0 of 6 digits'),
      findsOneWidget,
    );
    for (final gone in [
      'Invoice footer details',
      'Branch invoice series',
      'Save branch series',
      'Open Branch & Numbering',
      'Prefix (optional)',
      'Client BIR references (optional)',
      'Save invoice numbering',
      'Current numbering',
    ]) {
      expect(find.text(gone), findsNothing, reason: gone);
    }
    expect(find.textContaining('Leading zeros are accepted'), findsNothing);
  });

  testWidgets('the main button saves the numbers, the template, then ends', (
    tester,
  ) async {
    await pumpSetup(tester, server);
    await openTemplateStep(tester);
    await _range(tester);
    expect(_typed(tester, 'nextNo'), '000001');
    expect(
      find.text('Your invoices will be numbered 000001 to 000500.'),
      findsOneWidget,
    );
    await tapText(tester, 'Save and Open Invoices');
    await tapText(tester, 'Save');
    expect(server.writes.skip(2), [
      'POST document-series',
      'PUT c1',
      'POST finish-onboarding',
    ]);
    final post = server.of('POST', '/document-series').single;
    expect(post.data, {
      'documentType': 'sales_invoice',
      'documentTitle': 'Sales Invoice',
      'startNo': 1,
      'nextNo': 1,
      'endNo': 500,
      'prefix': '',
      'isPrimary': true,
    });
    expect(post.headers['Idempotency-Key'], isA<String>());
    expect(find.text('invoices'), findsOneWidget);
  });

  testWidgets('a wrong range stays on the page with the reason on its field', (
    tester,
  ) async {
    await pumpSetup(tester, server, size: const Size(400, 900));
    await openTemplateStep(tester);
    await tester.scrollUntilVisible(
      _number('endNo'),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await _type(tester, 'startNo', '000009');
    await _type(tester, 'endNo', '1');
    // The fields are far off screen when the button is pressed.
    await tester.drag(find.byType(ListView).first, const Offset(0, 4000));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save and Open Invoices'));
    await tester.pumpAndSettle();
    expect(server.writes, hasLength(2));
    expect(server.finished, isFalse);
    final reason = find.text(
      'Last allowed number must have exactly 6 digits. You typed 1. To use 1, '
      'type 000001.',
    );
    expect(reason, findsOneWidget);
    expect(
      find.descendant(of: _number('endNo'), matching: reason),
      findsOneWidget,
    );
    expect(reason.hitTestable(), findsOneWidget);
  });

  testWidgets('empty numbers are left for later', (tester) async {
    await pumpSetup(tester, server);
    await openTemplateStep(tester);
    await tapText(tester, 'Save and Open Invoices');
    await tapText(tester, 'Save');
    expect(server.writes.skip(2), ['PUT c1', 'POST finish-onboarding']);
  });

  testWidgets('a saved template still saves typed numbers', (tester) async {
    server
      ..template = {...server.template, 'id': 7}
      ..saved.add('template');
    await pumpSetup(tester, server);
    await openTemplateStep(tester);
    await _range(tester);
    await tapText(tester, 'Save and Open Invoices');
    expect(server.writes.skip(2), [
      'POST document-series',
      'POST finish-onboarding',
    ]);
  });

  testWidgets('a new length is saved first, and the template only once', (
    tester,
  ) async {
    await pumpSetup(tester, server);
    await openTemplateStep(tester);
    await _range(tester);
    await tester.tap(find.byKey(const ValueKey('digits 6')));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('8 digits').last);
    await tester.pumpAndSettle();
    expect(_typed(tester, 'endNo'), '00000500');
    expect(find.textContaining('8 of 8 digits'), findsNWidgets(3));
    await tapText(tester, 'Save and Open Invoices');
    await tapText(tester, 'Save');
    expect(server.writes.skip(2), [
      'PUT c1',
      'POST document-series',
      'POST finish-onboarding',
    ]);
  });

  testWidgets('a range is not created again when the template save fails', (
    tester,
  ) async {
    await pumpSetup(tester, server);
    await openTemplateStep(tester);
    await _range(tester);
    server.next['/receipt-template/c1'] = (500, {'message': 'down'});
    await tapText(tester, 'Save and Open Invoices');
    await tapText(tester, 'Save');
    expect(server.finished, isFalse);
    expect(find.text('Invoice numbering is saved'), findsOneWidget);
    expect(
      find.text('Numbers 000001 to 000500. Next unused number: 000001.'),
      findsOneWidget,
    );
    await tapText(tester, 'Save and Open Invoices');
    await tapText(tester, 'Save');
    expect(server.of('POST', '/document-series'), hasLength(1));
    expect(server.finished, isTrue);
  });

  testWidgets('typed numbers survive another title and ask before leaving', (
    tester,
  ) async {
    final container = await pumpSetup(tester, server);
    await openTemplateStep(tester);
    await _range(tester);
    expect(container.read(unsavedChangesProvider), isNotEmpty);
    for (final (from, to) in [
      ('Sales Invoice', 'Service Invoice'),
      ('Service Invoice', 'Sales Invoice'),
    ]) {
      await tester.tap(find.byKey(ValueKey('title $from')));
      await tester.pumpAndSettle();
      await tester.tap(find.text(to).last);
      await tester.pumpAndSettle();
      if (to == 'Service Invoice') {
        expect(find.text('Set up service invoice numbering'), findsOneWidget);
        expect(_typed(tester, 'startNo'), '');
      }
    }
    expect(_typed(tester, 'startNo'), '000001');
    expect(_typed(tester, 'endNo'), '000500');
    await tapText(tester, 'Previous');
    expect(find.text('Discard changes?'), findsOneWidget);
  });

  testWidgets('a saved range is confirmed in setup', (tester) async {
    server.series = {
      'id': 11,
      'documentType': 'sales_invoice',
      'prefix': '',
      'startNo': 1,
      'nextNo': 42,
      'endNo': 500,
    };
    await pumpSetup(tester, server);
    await openTemplateStep(tester);
    expect(find.text('Invoice numbering is saved'), findsOneWidget);
    expect(
      find.text('Numbers 000001 to 000500. Next unused number: 000042.'),
      findsOneWidget,
    );
    expect(find.byKey(const ValueKey('footer-permit-no')), findsNothing);
  });

  testWidgets('outside setup: three numbers without a range, else the footer', (
    tester,
  ) async {
    await pumpSetup(tester, server, screen: const InvoiceSetupScreen());
    expect(find.text('Invoice footer details'), findsNothing);
    expect(find.text('Branch invoice series'), findsNothing);
    expect(find.text('Prefix (optional)'), findsNothing);
    await _range(tester);
    await tapText(tester, 'Save invoice numbering');
    expect(server.writes, ['POST document-series']);
    expect(find.text('Invoice footer details'), findsOneWidget);
    expect(find.byKey(const ValueKey('footer-permit-no')), findsOneWidget);
  });

  testWidgets('fits 360x640 at 200 % text, light and dark', (tester) async {
    for (final dark in [false, true]) {
      server = SetupServer();
      await pumpSetup(
        tester,
        server,
        size: const Size(360, 640),
        scale: 2,
        dark: dark,
      );
      await tester.tap(find.byTooltip('Setup steps'));
      await tester.pumpAndSettle();
      await tester.tap(find.textContaining('Invoice Template:').last);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await scrollToEnd(tester);
    }
  });
}
