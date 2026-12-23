// RON-399: Company Profile in setup has the web's four sections, its labels,
// required marks and progress, and asks first for what is missing.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/setup/presentation/screens/company_profile_screen.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

import 'support/setup_wizard_harness.dart';

const _complete = <String, Object?>{
  'id': 'c1',
  'status': 'Active',
  'legalName': 'Example Corp.',
  'tradeName': 'Example',
  'tin': '123-456-789-00000',
  'branchCode': '00000',
  'registeringOffice': 'Head office',
  'rdoCode': '044',
  'businessAddress': '1 Example St',
  'zipCode': '1000',
  'registeredEmail': 'a@example.com',
  'registeredPhone': '09170000000',
  'vatTaxpayerClassification': 'micro',
  'issuingScope': 'Goods',
  'registeredTaxTypes':
      '[{"id":"t1","taxType":"VAT","formType":"2550Q","filingStartDate":"",'
      '"filingFrequency":"","filingDueDate":""}]',
  'psicCode': '62010',
};

SetupServer _server([Map<String, Object?> changes = const {}]) =>
    SetupServer()..company = {..._complete, ...changes};

Finder _section(String title) => find.widgetWithText(FormSection, title);
Finder _in(String title, Finder what) =>
    find.descendant(of: _section(title), matching: what);
Finder _field(String label) => find.widgetWithText(TextFormField, label);
Finder _select(String label) =>
    find.widgetWithText(DropdownButtonFormField<String>, label);

const _needed = 'Details we still need';
const _onFile = 'Details already on file';
const _permit = 'Permit to Issue (PTI)';
const _optional = 'Optional details';

void main() {
  testWidgets('the four sections in the web’s order, with its words', (
    tester,
  ) async {
    await pumpSetup(tester, _server());
    var last = 0.0;
    for (final (title, description) in const [
      (
        _needed,
        'Copy these from your BIR Certificate of Registration (Form 2303).',
      ),
      (_onFile, 'Check that these match your Certificate of Registration.'),
      (
        _permit,
        'Your BIR office (RDO or Large Taxpayers office) issues this permit '
            'to your business. It is kept on file here and is not printed on '
            'your invoices. If you do not have it yet, leave this blank and '
            'add it in Company Profile later.', // Owner, 2026-12-17
      ),
      (
        _optional,
        'Your logo, other Certificate of Registration references, and system '
            'information. You can add these later in Company Profile.',
      ),
    ]) {
      expect(_in(title, find.text(description)), findsOneWidget);
      final top = tester.getTopLeft(_section(title)).dy;
      expect(top, greaterThan(last));
      last = top;
    }
    expect(find.text('* Required information'), findsOneWidget);
    // Asked first, in order; the rest of the profile is a summary.
    for (final label in ['Business Tax Registration', 'Issuing Scope']) {
      expect(_in(_needed, _select(label)), findsOneWidget, reason: label);
    }
    // RON-452: no TIN Issuance Date and no tax relief questions.
    expect(find.text('TIN Issuance Date'), findsNothing);
    expect(find.text('Availing of Tax Relief?'), findsNothing);
    expect(_field('Name of Taxpayer'), findsNothing);
    expect(_in(_onFile, find.text('Example Corp.')), findsOneWidget);
    expect(_in(_onFile, find.text('Micro')), findsOneWidget);
    // Filing references and the logo are not asked.
    expect(find.text('Registered Taxes (COR)'), findsNothing);
    expect(find.text('Company Logo'), findsNothing);
  });

  testWidgets('a missing detail moves to the top and stays there while typed', (
    tester,
  ) async {
    await pumpSetup(tester, _server({'zipCode': '', 'rdoCode': ''}));
    final zip = _in(_needed, _field('ZIP Code'));
    expect(zip, findsOneWidget);
    expect(
      tester.getTopLeft(zip).dy,
      lessThan(tester.getTopLeft(_select('Business Tax Registration')).dy),
    );
    expect(_in(_onFile, find.text('ZIP Code')), findsNothing);
    // RDO, ZIP and the tax registration.
    expect(_in(_needed, find.text('3 to complete or correct')), findsOneWidget);
    expect(find.text('Enter your company’s ZIP code.'), findsOneWidget);
    expect(find.textContaining('Required for live use'), findsOneWidget);
    await tester.enterText(zip, '1000');
    await tester.pumpAndSettle();
    expect(zip, findsOneWidget);
    expect(find.text('Enter your company’s ZIP code.'), findsNothing);
    expect(_in(_needed, find.text('2 to complete or correct')), findsOneWidget);
  });

  testWidgets('the count of required fields follows the entries', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await pumpSetup(tester, _server());
    expect(find.text('Required fields'), findsOneWidget);
    expect(find.text('12 / 13'), findsOneWidget);
    expect(
      find.bySemanticsLabel(RegExp('Required fields, 12 of 13')),
      findsOneWidget,
    );
    await tester.tap(_select('Business Tax Registration'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('VAT registered').last);
    await tester.pumpAndSettle();
    expect(find.text('13 / 13'), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('required is marked and read out', (tester) async {
    final semantics = tester.ensureSemantics();
    await pumpSetup(tester, _server());
    expect(
      find.descendant(
        of: _select('Business Tax Registration'), // RON-452
        matching: find.text('*'),
      ),
      findsOneWidget,
    );
    expect(
      find.bySemanticsLabel(RegExp('Business Tax Registration, required')),
      findsWidgets,
    );
    expect(
      find.descendant(
        of: _field('PTI date issued (optional)'),
        matching: find.text('*'),
      ),
      findsNothing,
    );
    semantics.dispose();
  });

  testWidgets('"Change these details" opens the fields', (tester) async {
    await pumpSetup(tester, _server());
    await tapText(tester, 'Change these details');
    await tester.enterText(_field('Name of Taxpayer'), 'New Corp.');
    await tester.pumpAndSettle();
    // The summary follows the entry.
    expect(_in(_onFile, find.text('New Corp.')), findsNWidgets(2));
  });

  testWidgets('optional details open on request, and alone on a problem', (
    tester,
  ) async {
    await pumpSetup(tester, _server());
    await tapText(tester, 'Show optional details');
    for (final text in [
      'Company Logo',
      'Taxpayer Type (COR)',
      'Business Registration Date (COR)',
      'PSIC Code',
      'Business Category (COR)',
      'Line of Business / Registered Activity',
      'Default Goods Invoice Title',
      'Default Services Invoice Title',
      'Software Name',
      'Software Version',
    ]) {
      expect(_in(_optional, find.text(text)), findsOneWidget, reason: text);
    }

    // RON-452: no PTU or supplier field; a placeholder PTU flags nothing.
    expect(find.text('PTU No. (optional)'), findsNothing);
    expect(
      find.text('System Supplier Accreditation No. (optional)'),
      findsNothing,
    );
    await pumpSetup(tester, _server({'ptuAccreditationNo': 'SAMPLE-1'}));
    expect(_in(_optional, find.text('1 to complete or correct')), findsNothing);
  });

  testWidgets('registered taxes show in setup only with a problem', (
    tester,
  ) async {
    await pumpSetup(
      tester,
      _server({
        'registeredTaxTypes':
            '[{"id":"t1","taxType":"VAT","filingStartDate":"2026-99-99"}]',
      }),
    );
    expect(_in(_optional, find.text('Registered Taxes (COR)')), findsOneWidget);
  });

  testWidgets('missing required fields are said before anything is sent', (
    tester,
  ) async {
    final server = _server();
    await pumpSetup(tester, server);
    await tapText(tester, 'Save and Continue');
    expect(server.writes, isEmpty);
    // RON-452: only the tax registration is still missing.
    expect(find.text('TIN Issuance Date is required.'), findsNothing);
    expect(find.text('Availing of Tax Relief? is required.'), findsNothing);
    expect(
      find.text('Not saved. Check the highlighted field.'),
      findsOneWidget,
    );
  });

  testWidgets('a save sends the whole profile, hidden fields too', (
    tester,
  ) async {
    final server = _server({
      'businessTaxRegime': 'VAT registered',
      'tinIssuanceDate': '2020-01-15',
      'taxRelief': 'no',
      'customField': 'kept',
    });
    await pumpSetup(tester, server);
    expect(find.text('13 / 13'), findsOneWidget);
    await tapText(tester, 'Save and Continue');
    final body = server.of('POST', '/setup/save-step').single.data as Map;
    final draft = body['draft'] as Map;
    expect(draft['legalName'], 'Example Corp.');
    expect(draft['psicCode'], '62010');
    expect(draft['customField'], 'kept');
    expect(draft['registeredTaxTypes'], contains('2550Q'));
  });

  testWidgets('a refusal opens the section of its field', (tester) async {
    final server = _server({
      'businessTaxRegime': 'VAT registered',
      'tinIssuanceDate': '2020-01-15',
      'taxRelief': 'no',
    });
    await pumpSetup(tester, server);
    server.next['/setup/save-step'] = (
      400,
      {
        'error': {
          'message': 'Business Registration Date cannot be in the future.',
          'details': {'field': 'businessRegistrationDate'},
        },
      },
    );
    await tapText(tester, 'Save and Continue');
    expect(
      _in(
        _optional,
        find.text('Business Registration Date cannot be in the future.'),
      ),
      findsOneWidget,
    );
  });

  testWidgets('the steps are named as on the web', (tester) async {
    await pumpSetup(tester, _server());
    for (final name in ['Company', 'Tax', 'Template']) {
      expect(find.text(name), findsOneWidget, reason: name);
    }
    await tapText(tester, 'Skip for now');
    expect(find.text('Skipped — needs setup'), findsOneWidget);
  });

  testWidgets('the full page keeps its sections, with the web’s labels', (
    tester,
  ) async {
    await pumpSetup(tester, _server(), screen: const CompanyProfileScreen());
    expect(_section(_needed), findsNothing);
    expect(_section('Registration and tax'), findsOneWidget);
    expect(find.text('Registered Taxes (COR)'), findsOneWidget);
    expect(find.text('* Required information'), findsOneWidget);
    expect(_field('Name of Taxpayer'), findsOneWidget);
    expect(_field('Trade / Registered Business Name'), findsOneWidget);
  });

  for (final (size, scale) in const [
    (Size(360, 640), 2.0),
    (Size(800, 1280), 1.0),
  ]) {
    for (final dark in [false, true]) {
      testWidgets('no overflow at $size, ${scale}x, dark $dark', (
        tester,
      ) async {
        await pumpSetup(
          tester,
          _server({'ptuAccreditationNo': 'SAMPLE', 'zipCode': '0000'}),
          size: size,
          scale: scale,
          dark: dark,
        );
        await scrollToEnd(tester);
      });
    }
  }
}
