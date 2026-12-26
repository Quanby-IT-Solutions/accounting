import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/setup_wizard_harness.dart';

void main() {
  testWidgets('the Company Profile shows PTI and omits superseded fields', (
    tester,
  ) async {
    final server = SetupServer();
    server.company.addAll({
      'tinIssuanceDate': '2020-01-15',
      'taxRelief': 'yes',
      'taxReliefDetails': 'Existing reference',
      'ptuAccreditationNo': 'PTU-123',
    });
    await pumpSetup(tester, server);
    await tapText(tester, 'Show optional details');

    expect(find.text('PTI No. (optional)'), findsOneWidget);
    for (final removed in [
      'TIN Issuance Date',
      'Availing of Tax Relief?',
      'Tax Relief Details / Legal Basis',
      'PTU No. (optional)',
      'System Supplier Accreditation No. (optional)',
    ]) {
      expect(find.text(removed), findsNothing, reason: removed);
    }
  });

  testWidgets('RDO can be chosen by code and office name', (tester) async {
    await pumpSetup(tester, SetupServer());

    final dropdown = find.widgetWithText(
      DropdownButtonFormField<String>,
      'RDO Code',
    );
    expect(dropdown, findsOneWidget);
    final options = tester
        .widget<DropdownButton<String>>(
          find.descendant(
            of: dropdown,
            matching: find.byType(DropdownButton<String>),
          ),
        )
        .items!;
    final cebu = options.singleWhere((item) => item.value == '081');
    expect((cebu.child as Text).data, '081 – Cebu City North');
  });
}
