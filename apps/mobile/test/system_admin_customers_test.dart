// RON-368: the system customers page, and the one-company filter.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/admin_harness.dart';
import 'support/system_admin_harness.dart';

void main() {
  SystemServer server({bool empty = false, int total = 2}) => SystemServer({
    'customers': (query) => {
      'items': [
        if (!empty)
          for (final (id, active) in [(1, true), (2, false)])
            {
              'id': id,
              'customerNo': 'C-000$id',
              'name': 'Sample Customer $id',
              'companyName': 'Alpha Sample Trading',
              'type': 'walk_in',
              'tin': '',
              'email': 'customer$id@example.test',
              'phone': '',
              'address': '2 Example Street, Sample City',
              'isActive': active,
              'createdAt': '2026-12-10T00:30:00.000Z',
            },
      ],
      'total': empty ? 0 : total,
      'page': query['page'],
    },
  });

  testWidgets('lists customers and opens one', (tester) async {
    await pumpSystem(tester, server(), location: '/customers');
    expect(
      find.bySemanticsLabel('Sample Customer 1, Alpha Sample Trading, Active'),
      findsOneWidget,
    );
    expect(find.text('Inactive'), findsOneWidget);
    await tapAdmin(tester, find.text('Sample Customer 1'));
    for (final fact in [
      'Customer number, C-0001',
      'Type, Walk in',
      'TIN, —',
      'Email, customer1@example.test',
      'Phone, —',
      'Address, 2 Example Street, Sample City',
      'Added, Dec 10, 2026, 8:30 AM',
    ]) {
      expect(find.bySemanticsLabel(fact), findsOneWidget, reason: fact);
    }
  });

  testWidgets('one company only, until it is cleared', (tester) async {
    final s = server(total: 60);
    await pumpSystem(tester, s, location: '/customers?company=alpha');
    expect(s.to('customers').single.queryParameters, {
      'page': 1,
      'companyId': 'alpha',
    });
    await tapAdmin(tester, find.text('Next'));
    expect(s.to('customers').last.queryParameters, {
      'page': 2,
      'companyId': 'alpha',
    });
    await tapAdmin(tester, find.byTooltip('Remove One company only'));
    expect(s.to('customers').last.queryParameters, {'page': 1});
    expect(find.text('One company only'), findsNothing);
    // The overview under this list does not go on asking.
    final asked = s.to('overview').length;
    await tester.pump(const Duration(seconds: 65));
    await settleAdmin(tester);
    expect(s.to('overview'), hasLength(asked));
  });

  testWidgets('empty, failed and denied', (tester) async {
    final s = server(empty: true);
    await pumpSystem(tester, s, location: '/customers');
    expect(find.text('No customers here yet.'), findsOneWidget);
    s.status = 500;
    await tester.fling(find.byType(ListView), const Offset(0, 1500), 3000);
    await settleAdmin(tester);
    expect(find.text('We couldn’t load these records.'), findsOneWidget);
    s.status = 403;
    await tapAdmin(tester, find.text('Retry'));
    expect(find.text('You don’t have access'), findsOneWidget);
  });

  for (final brightness in Brightness.values) {
    testWidgets('fits 360x640 at 200 % text, ${brightness.name}', (
      tester,
    ) async {
      await pumpSystem(
        tester,
        server(total: 60),
        location: '/customers?company=alpha',
        size: const Size(360, 640),
        textScale: 2,
        theme: ThemeData(brightness: brightness),
      );
      expect(tester.takeException(), isNull);
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await tapSystemRow(tester, 'Sample Customer 1');
      expect(tester.takeException(), isNull);
    });
  }
}
