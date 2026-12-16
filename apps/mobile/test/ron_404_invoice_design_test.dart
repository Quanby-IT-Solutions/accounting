// RON-404: the invoice template form has the web's card, sections, labels
// and help text.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/features/setup/presentation/screens/invoice_setup_screen.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

import 'support/setup_wizard_harness.dart';

const _screen = InvoiceSetupScreen();
const _unsavedNote =
    'This is an unsaved template preview, filled in from your company '
    'details. Check it, or skip this step and return later.';

void main() {
  testWidgets('sections, fields and help are the web’s, in its order', (
    tester,
  ) async {
    await pumpSetup(tester, SetupServer());
    await openTemplateStep(tester);
    expect(find.text(_unsavedNote), findsOneWidget);
    var last = 0.0;
    for (final text in [
      'Invoice design',
      'Changes appear in the preview as you type.',
      'Document',
      'The type of invoice and how it is numbered.',
      'Invoice Format',
      'Your company is VAT registered, so use VAT Invoice, VAT-exempt, or '
          'Zero-rated. The Non-VAT formats are for preview.',
      'Document Title',
      'Your company issues goods, so Sales Invoice fits.',
      'Invoice Number Digits',
      'New invoices print like 000001. Type your starting, next unused and '
          'last allowed numbers with all 6 digits too. Issued invoices keep '
          'their numbers.',
      'Branding',
      'Your logo and the name customers know.',
      'PNG, JPG, or WebP, up to 5 MB.',
      'Brand Name',
      'Seller details',
      'The BIR requires these on every invoice. Match your Certificate of '
          'Registration.',
      'Company',
      'From your Company Profile.',
      'VAT REG TIN',
      'Registered Name',
      'Registered Address',
      'Preview',
    ]) {
      // The wizard's step card and the preview repeat a few of these words.
      final below = [
        for (final element in find.text(text).evaluate())
          if (tester.getTopLeft(find.byWidget(element.widget).first).dy
              case final y when y > last)
            y,
      ];
      expect(below, isNotEmpty, reason: text);
      last = below.reduce((a, b) => a < b ? a : b);
    }
    expect(find.text('6 digits (000001)'), findsOneWidget);
  });

  testWidgets('the company is shown and cannot be edited', (tester) async {
    await pumpSetup(tester, SetupServer(), screen: _screen);
    final company = find.widgetWithText(TextFormField, 'Company');
    expect(tester.widget<TextFormField>(company).enabled, isFalse);
    expect(
      find.descendant(of: company, matching: find.text('Example Corp.')),
      findsOneWidget,
    );
  });

  testWidgets('Draft until it is saved, then Saved', (tester) async {
    final server = SetupServer();
    await pumpSetup(tester, server, screen: _screen);
    expect(find.widgetWithText(StatusPill, 'Draft'), findsOneWidget);
    await tapText(tester, 'Save Template');
    await tapText(tester, 'Save');
    expect(find.widgetWithText(StatusPill, 'Saved'), findsOneWidget);
    expect(find.text(_unsavedNote), findsNothing);
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Brand Name'),
      'Other',
    );
    await tester.pumpAndSettle();
    expect(find.widgetWithText(StatusPill, 'Draft'), findsOneWidget);
  });

  testWidgets('the logo is a picture, with Remove logo', (tester) async {
    await pumpSetup(tester, SetupServer(), screen: _screen);
    final box = find.byKey(const ValueKey('template-logo'));
    final picture = find.descendant(of: box, matching: find.byType(Image));
    expect(
      find.descendant(of: box, matching: find.text('Logo')),
      findsOneWidget,
    );
    expect(tester.getSize(box), const Size(64, 64));
    await tapText(tester, 'Choose logo');
    expect(picture, findsOneWidget);
    expect(find.text('A logo is set'), findsNothing);
    await tapText(tester, 'Remove logo');
    expect(picture, findsNothing);
  });

  testWidgets('the TIN label follows the format, not the registration', (
    tester,
  ) async {
    await pumpSetup(tester, SetupServer(), screen: _screen);
    expect(find.widgetWithText(TextFormField, 'VAT REG TIN'), findsOneWidget);
    await tapText(tester, 'VAT Invoice');
    await tapText(tester, 'Non-VAT Invoice - Mixed Sales Transaction');
    expect(
      find.widgetWithText(TextFormField, 'NON-VAT REG TIN'),
      findsOneWidget,
    );
  });

  test('a short length is explained from the saved ranges', () {
    expect(numberLengthProblem(const [(next: 1, end: 999999)], 6), (
      null,
      null,
    ));
    expect(numberLengthProblem(const [(next: 1234567, end: 9999999)], 6), (
      'Your next invoice number is 1234567, so choose at least 7 digits.',
      null,
    ));
    expect(numberLengthProblem(const [(next: 5, end: 9999999)], 6), (
      null,
      'Your saved range ends at 9999999. With 6 digits, you can issue only up '
          'to 999999.',
    ));
    // A used-up range no longer counts.
    expect(numberLengthProblem(const [(next: 10000000, end: 9999999)], 6), (
      null,
      null,
    ));
  });

  testWidgets('a length too short for the next number is not saved', (
    tester,
  ) async {
    final server = SetupServer();
    server.template = {...server.template, 'id': 7, 'invoiceNumberDigits': 8};
    server.series = {
      'id': 11,
      'startNo': 1,
      'nextNo': 1234567,
      'endNo': 99999999,
    };
    await pumpSetup(tester, server, screen: _screen);
    await tapText(tester, '8 digits (00000001)');
    await tapText(tester, '6 digits (000001)');
    const problem =
        'Your next invoice number is 1234567, so choose at least 7 digits.';
    expect(find.text(problem), findsOneWidget);
    await tapText(tester, 'Save Template');
    expect(find.text('Save template?'), findsNothing);
    expect(find.text('Not saved. $problem'), findsOneWidget);
    expect(server.writes, isEmpty);
  });

  for (final dark in [false, true]) {
    testWidgets('no overflow at 360x640, 200 % text, dark $dark', (
      tester,
    ) async {
      final server = SetupServer();
      server.template = {
        ...server.template,
        'logoUrl': '/upload/file?key=companies%2Fc1%2Fa.png',
      };
      await pumpSetup(
        tester,
        server,
        screen: _screen,
        size: const Size(360, 640),
        scale: 2,
        dark: dark,
      );
      await scrollToEnd(tester);
    });
  }
}
