// RON-402: the template editor's preview is always open, drawn like the
// printed invoice from what is on screen, and "Preview PDF" never shows old
// details silently.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/setup/presentation/screens/invoice_setup_screen.dart';
import 'package:mobile/features/setup/presentation/widgets/template_live_preview.dart';

import 'support/setup_wizard_harness.dart';

final _paper = find.byKey(const ValueKey('template-paper'));
final _paperLogo = find.descendant(of: _paper, matching: find.byType(Image));
Finder _printed(String text) =>
    find.descendant(of: _paper, matching: find.textContaining(text));

const _draft = TemplateDraft(
  documentTitle: 'Service Invoice',
  numberDigits: 8,
  brandName: 'Acme',
  logoUrl: '',
  logoAlt: '',
  sellerRegisteredName: 'Acme Corporation',
  sellerTin: '123-456-789',
  sellerAddress: 'Manila',
);

Future<void> _pumpPaper(
  WidgetTester tester, {
  required InvoiceFormat format,
  required String registration,
}) => pumpSetup(
  tester,
  SetupServer(),
  screen: SingleChildScrollView(
    child: TemplateLivePreview(
      draft: _draft,
      format: format,
      vatRegistration: registration,
      footer: '<p>Thank you.</p>',
    ),
  ),
);

void main() {
  testWidgets('the preview is open below the form, as on the web', (
    tester,
  ) async {
    await pumpSetup(tester, SetupServer());
    await openTemplateStep(tester);
    expect(find.text('Show live preview'), findsNothing);
    expect(find.text('Hide live preview'), findsNothing);
    expect(find.text('Preview'), findsOneWidget);
    expect(
      find.text('A sample sales invoice, as it will print and download.'),
      findsOneWidget,
    );
    expect(find.text('Preview PDF'), findsOneWidget);
    expect(_printed('Product / Service Line'), findsOneWidget);
    expect(
      tester.getTopLeft(_paper).dy,
      greaterThan(tester.getBottomLeft(find.byType(TextFormField).at(3)).dy),
    );
  });

  testWidgets('a chosen logo shows before saving and leaves with Remove', (
    tester,
  ) async {
    final server = SetupServer();
    await pumpSetup(tester, server);
    await openTemplateStep(tester);
    expect(_paperLogo, findsNothing);
    await tapText(tester, 'Choose logo');
    expect(_paperLogo, findsOneWidget);
    expect(server.writes, isNot(contains('PUT c1')));
    await tapText(tester, 'Remove logo');
    expect(_paperLogo, findsNothing);
  });

  testWidgets('a saved logo is still there when the step opens again', (
    tester,
  ) async {
    final server = SetupServer();
    server.template = {
      ...server.template,
      'id': 7,
      'logoUrl': '/upload/file?key=companies%2Fc1%2Fa.png',
    };
    await pumpSetup(tester, server);
    await openTemplateStep(tester);
    expect(_paperLogo, findsOneWidget);
  });

  testWidgets('a logo that can’t be loaded is said, not left blank', (
    tester,
  ) async {
    final server = SetupServer()..logoFails = true;
    server.template = {
      ...server.template,
      'id': 7,
      'logoUrl': '/upload/file?key=companies%2Fc1%2Fa.png',
    };
    await pumpSetup(tester, server);
    await openTemplateStep(tester);
    expect(_paperLogo, findsNothing);
    expect(
      find.text('The logo couldn’t be loaded, so the preview leaves it out.'),
      findsOneWidget,
    );
    server.logoFails = false;
    await tapText(tester, 'Try again');
    expect(_paperLogo, findsOneWidget);
  });

  group('Preview PDF', () {
    Future<SetupServer> edited(WidgetTester tester) async {
      final server = SetupServer();
      server.template = {...server.template, 'id': 7};
      await pumpSetup(tester, server, screen: const InvoiceSetupScreen());
      await tapText(tester, 'Choose logo');
      await tapText(tester, 'Preview PDF');
      return server;
    }

    testWidgets('with unsaved changes it offers to save first', (tester) async {
      final server = await edited(tester);
      expect(find.text('Save before you preview?'), findsOneWidget);
      expect(server.of('POST', '/accounting/invoice-pdf'), isEmpty);
      await tapText(tester, 'Save and preview');
      expect(server.writes, ['POST single', 'PUT c1', 'POST invoice-pdf']);
      expect(server.template['logoUrl'], contains('receipt-template-logos'));
      expect(find.text('Template preview'), findsOneWidget);
    });

    testWidgets('the saved version is shown only when asked for', (
      tester,
    ) async {
      final server = await edited(tester);
      await tapText(tester, 'Preview saved version');
      expect(server.writes, ['POST single', 'POST invoice-pdf']);
    });

    testWidgets('Cancel does neither', (tester) async {
      final server = await edited(tester);
      await tapText(tester, 'Cancel');
      expect(server.writes, ['POST single']);
      expect(find.text('Template preview'), findsNothing);
    });

    testWidgets('a failed save opens no preview', (tester) async {
      final server = await edited(tester);
      server.next['/c1'] = (400, {'message': 'Use a shorter brand name.'});
      await tapText(tester, 'Save and preview');
      expect(server.of('POST', '/accounting/invoice-pdf'), isEmpty);
      expect(find.textContaining('Use a shorter brand name.'), findsOneWidget);
    });
  });

  testWidgets('a VAT invoice prints the web’s sample', (tester) async {
    await _pumpPaper(tester, format: InvoiceFormat.vat, registration: 'vat');
    for (final text in [
      'SERVICE',
      'Invoice No. 00000001',
      'VAT REG TIN 123-456-789-00000',
      'ACME CORPORATION',
      'CHARGE SALES',
      '06/15/2026',
      'SOLD TO:',
      'Customer name',
      'Professional Service Fee',
      'VATable Sales',
      'Less: VAT',
      'TOTAL AMOUNT DUE',
      'PERMIT TO USE LOOSE LEAF NO.',
      'DRAFT - NOT ISSUED',
      'Thank you.',
    ]) {
      expect(_printed(text), findsWidgets, reason: text);
    }
    expect(_printed('1,428.57'), findsNWidgets(2));
    expect(_printed('171.43'), findsNWidgets(3));
    expect(_printed('INPUT TAX'), findsNothing);
    expect(_printed('<p>'), findsNothing);
  });

  testWidgets('each layout prints its own totals', (tester) async {
    await _pumpPaper(
      tester,
      format: InvoiceFormat.nonVatMixed,
      registration: 'non_vat',
    );
    expect(_printed('NON-VAT REG TIN'), findsOneWidget);
    expect(_printed('MIXED SALES TRANSACTION'), findsOneWidget);
    expect(_printed('Percentage Tax (SSPT)'), findsOneWidget);
    expect(_printed('800.00'), findsNWidgets(2));
    expect(_printed('VATable Sales'), findsNothing);
    expect(
      _printed('THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX'),
      findsOneWidget,
    );

    await _pumpPaper(
      tester,
      format: InvoiceFormat.vatExempt,
      registration: 'vat',
    );
    expect(_printed('VAT-EXEMPT SALE'), findsOneWidget);
    expect(_printed('VAT-Exempt Retail Item'), findsOneWidget);
    expect(_printed('Less: VAT'), findsNothing);

    await _pumpPaper(
      tester,
      format: InvoiceFormat.vatZeroRated,
      registration: 'vat',
    );
    expect(_printed('ZERO-RATED SALE'), findsWidgets);
    expect(_printed('Add: VAT'), findsNothing);
  });

  testWidgets('a tap opens it larger, and zoom needs no pinch', (tester) async {
    await pumpSetup(
      tester,
      SetupServer(),
      screen: const InvoiceSetupScreen(),
      size: const Size(360, 640),
    );
    await tester.scrollUntilVisible(
      _paper,
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    // Fitted to the card, it is smaller than it prints.
    expect(tester.getRect(_paper).width, lessThan(360));
    await tester.tapAt(tester.getTopLeft(_paper) + const Offset(40, 40));
    await tester.pumpAndSettle();
    expect(find.byType(InteractiveViewer), findsOneWidget);
    final before = tester.getRect(_paper).width;
    expect(before, 536);
    await tester.tap(find.byTooltip('Zoom in'));
    await tester.pumpAndSettle();
    expect(tester.getRect(_paper).width, greaterThan(before));
    expect(tester.takeException(), isNull);
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.byType(InteractiveViewer), findsNothing);
  });

  for (final dark in [false, true]) {
    testWidgets('no overflow at 360x640, 200 % text, dark $dark', (
      tester,
    ) async {
      final server = SetupServer()..logoFails = true;
      server.template = {
        ...server.template,
        'id': 7,
        'brandName': 'A very long brand name ' * 3,
        'sellerAddress': 'A very long registered address ' * 8,
        'logoUrl': '/upload/file?key=companies%2Fc1%2Fa.png',
      };
      await pumpSetup(
        tester,
        server,
        screen: const InvoiceSetupScreen(),
        size: const Size(360, 640),
        scale: 2,
        dark: dark,
      );
      await scrollToEnd(tester);
    });
  }

  test('the PDF example is the web’s sale', () {
    final receipt = sampleReceipt(
      companyId: 'c1',
      branchId: 1,
      format: InvoiceFormat.vat,
      documentTitle: 'Sales Invoice',
      numberDigits: 6,
      today: '2026-12-17',
    );
    expect(receipt['salesType'], 'credit');
    expect(receipt['description'], 'Product / Service Line');
    expect(jsonEncode(receipt), isNot(contains('Sample item')));
  });
}
