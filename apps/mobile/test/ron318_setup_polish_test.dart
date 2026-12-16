// RON-318: signature drawing, BIR forms, the Company Profile attention list,
// the status filter and page search.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/account/data/account_image.dart';
import 'package:mobile/features/account/presentation/widgets/signature_pad.dart';
import 'package:mobile/features/setup/data/bir_forms.dart';
import 'package:mobile/features/setup/data/company_readiness.dart';
import 'package:mobile/features/setup/data/registered_tax.dart';
import 'package:mobile/features/setup/data/staff_access.dart';
import 'package:mobile/features/setup/data/staff_users.dart';
import 'package:mobile/features/setup/presentation/widgets/company_attention_list.dart';
import 'package:mobile/features/setup/presentation/widgets/registered_taxes_section.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';

const _complete = {
  'businessTaxRegime': 'vat',
  'businessAddress': '1 Rizal St',
  'zipCode': '4500',
  'rdoCode': '067',
  'registeredEmail': 'owner@example.com',
  'registeredPhone': '09170000000',
  'branchCode': '00000',
  'issuingScope': 'Goods',
};

void main() {
  test('the BIR forms match the web catalog and deadline rules', () {
    final web = File(
      '../web/features/accounting-fmis/bir-form-catalog.ts',
    ).readAsStringSync();
    final rows = RegExp(
      r'frequency: "([^"]+)",\s+formNo: "([^"]+)",\s+shortTitle: "([^"]+)"',
    ).allMatches(web).toList();
    final ported = [for (final (_, forms) in birFormGroups) ...forms];
    expect(ported, hasLength(rows.length));
    for (final row in rows) {
      final form = findBirForm(row.group(2)!)!;
      expect(form.frequency, row.group(1), reason: form.formNo);
      expect(form.shortTitle, row.group(3), reason: form.formNo);
    }
    final rules = File(
      '../../packages/contracts/src/bir-filing.ts',
    ).readAsStringSync();
    for (final form in ported) {
      expect(rules, contains(form.dueDate), reason: form.formNo);
    }
    expect(findBirForm(' 2550 q ')?.formNo, '2550Q');
    expect(findBirForm('VAT'), isNull);
  });

  test('the attention list follows the web rules', () {
    Map<String, String> issues(
      Map<String, String> fields, {
      String tin = '123-456-789-00000',
      String status = 'active',
    }) => companyReadinessIssues(
      fields: fields,
      tin: tin,
      status: status,
      taxes: const [],
    );
    expect(issues(_complete), isEmpty);
    expect(issues(_complete, status: 'Draft').keys, ['status']);
    expect(issues(_complete, tin: '123-456-789').keys, ['tin']);
    expect(
      issues({
        ..._complete,
        'zipCode': '0000',
        'rdoCode': 'sample',
        'taxRelief': 'yes',
        'issuingScope': '',
      }).keys,
      ['zipCode', 'rdoCode', 'taxReliefDetails', 'issuingScope'],
    );
    expect(
      companyReadinessIssues(
        fields: _complete,
        tin: '123-456-789-00000',
        status: '',
        taxes: const [
          RegisteredTax(id: 'a', values: {'filingStartDate': '2026-02-30'}),
        ],
      ).keys,
      ['registeredTaxTypes'],
    );
  });

  testWidgets('the attention list opens and shows a field on tap', (
    tester,
  ) async {
    String? shown;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: CompanyAttentionList(
            issues: const {
              'status': 'Not active.',
              'zipCode': 'Enter your ZIP code.',
            },
            onShow: (key) => key == 'status' ? null : () => shown = key,
          ),
        ),
      ),
    );
    expect(find.text('2 details need attention'), findsOneWidget);
    expect(find.text('Enter your ZIP code.'), findsNothing);
    await tester.tap(find.text('2 details need attention'));
    await tester.pumpAndSettle();
    expect(find.text('Not active.'), findsOneWidget);
    await tester.tap(find.text('Enter your ZIP code.'));
    expect(shown, 'zipCode');
  });

  testWidgets('choosing a BIR form fills frequency and due date', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(800, 2000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    var rows = const [RegisteredTax(id: 'a')];
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: StatefulBuilder(
            builder: (context, setState) => SingleChildScrollView(
              child: RegisteredTaxesSection(
                rows: rows,
                errors: const {},
                enabled: true,
                canChange: true,
                onChanged: (next) => setState(() => rows = next),
                onAdd: () {},
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.byTooltip('Choose BIR form'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('bir-form-1601-C')));
    await tester.pumpAndSettle();
    expect(rows.single['formType'], '1601-C');
    expect(rows.single['filingFrequency'], 'Monthly');
    expect(rows.single['filingDueDate'], findBirForm('1601-C')!.dueDate);
    expect(find.text('Monthly'), findsOneWidget);
  });

  testWidgets('a drawn signature comes back as a PNG; Clear empties it', (
    tester,
  ) async {
    PreparedImage? drawn;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => TextButton(
            onPressed: () async => drawn = await Navigator.of(context)
                .push<PreparedImage>(
                  MaterialPageRoute(
                    builder: (_) => const SignaturePadScreen(),
                  ),
                ),
            child: const Text('open'),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    FilledButton use() => tester.widget(
      find.widgetWithText(FilledButton, 'Use signature'),
    );
    final pad = find.byKey(const ValueKey('signature-pad'));
    expect(use().onPressed, isNull);
    await tester.drag(pad, const Offset(80, 20));
    await tester.pump();
    await tester.tap(find.text('Clear'));
    await tester.pump();
    expect(use().onPressed, isNull);
    await tester.drag(pad, const Offset(80, 20));
    await tester.pump();
    await tester.runAsync(() async {
      await tester.tap(find.text('Use signature'));
      await Future<void>.delayed(const Duration(milliseconds: 500));
    });
    await tester.pumpAndSettle();
    expect(drawn!.type, AccountImageType.png);
    expect(sniffImageType(drawn!.bytes), AccountImageType.png);
  });

  testWidgets('the status filter offers the web statuses', (tester) async {
    String? status;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: StatefulBuilder(
            builder: (context, setState) => SetupStatusFilter(
              value: status,
              onChanged: (v) => setState(() => status = v),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Status: All'));
    await tester.pumpAndSettle();
    for (final option in ['All statuses', ...setupStatuses]) {
      expect(find.text(option), findsOneWidget);
    }
    await tester.tap(find.text('For Review'));
    await tester.pumpAndSettle();
    expect(find.text('Status: For Review'), findsOneWidget);
  });

  test('find a page matches its name or category', () {
    expect(findStaffPages('').length, staffPageGroups.length);
    expect(findStaffPages('credit').single.$2.single.label, 'Credit Memo');
    expect(
      findStaffPages('setup').firstWhere((g) => g.$1 == 'Setup').$2,
      hasLength(5),
    );
    expect(findStaffPages('nothing here'), isEmpty);
    expect(allStaffPages, contains(dashboardPage));
  });

  test('a user carries the last login, or never', () {
    Map<String, Object?> row(Object? at) => {
      'id': 'u',
      'email': 'a@b.co',
      'isSuspended': false,
      'lastLoginAt': at,
    };
    expect(StaffUser.fromJson(row(null)).lastLoginAt, isNull);
    expect(
      StaffUser.fromJson(row('2026-12-01T07:00:00.000Z')).lastLoginAt,
      DateTime.utc(2026, 12, 1, 7),
    );
  });
}
