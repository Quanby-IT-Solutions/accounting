// RON-368: the system users page.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/admin_harness.dart';
import 'support/system_admin_harness.dart';

Map<String, Object?> _user(int id, {String status = 'active'}) => {
  'id': 'user-$id',
  'name': 'Sample Person $id',
  'email': 'person$id@example.test',
  'companyName': id == 1 ? 'Alpha Sample Trading' : null,
  'branchName': null,
  'access': id == 1 ? 'system_administrator' : 'applicant',
  'status': status,
  'emailVerified': true,
  'twoFactorEnabled': false,
  'lastLoginAt': null,
  'createdAt': '2026-12-10T00:30:00.000Z',
};

void main() {
  SystemServer server({bool empty = false, int total = 2}) => SystemServer({
    'users': (query) => {
      'items': [
        if (!empty) ...[_user(1), _user(2, status: 'locked')],
      ],
      'total': empty ? 0 : total,
      'page': query['page'],
    },
  });

  testWidgets('lists users and opens one', (tester) async {
    await pumpSystem(tester, server(), location: '/users');
    expect(
      find.bySemanticsLabel('Sample Person 1, Alpha Sample Trading, Active'),
      findsOneWidget,
    );
    expect(find.bySemanticsLabel('Sample Person 2, —, Locked'), findsOneWidget);
    await tapAdmin(tester, find.text('Sample Person 1'));
    expect(find.text('person1@example.test'), findsOneWidget);
    for (final fact in [
      'Status, Active',
      'Access, System administrator',
      'Company, Alpha Sample Trading',
      'Branch, —',
      'Email verified, Yes',
      'Two-factor sign-in, Off',
      'Last sign-in, —',
      'Account created, Dec 10, 2026, 8:30 AM',
    ]) {
      expect(find.bySemanticsLabel(fact), findsOneWidget, reason: fact);
    }
  });

  testWidgets('one company only, paged on the server', (tester) async {
    final s = server(total: 26);
    await pumpSystem(tester, s, location: '/users?company=alpha');
    await tapAdmin(tester, find.text('Next'));
    expect(s.to('users').map((r) => r.queryParameters), [
      {'page': 1, 'companyId': 'alpha'},
      {'page': 2, 'companyId': 'alpha'},
    ]);
    expect(find.text('26–26 of 26'), findsOneWidget);
  });

  testWidgets('empty, failed and denied', (tester) async {
    final s = server(empty: true);
    await pumpSystem(tester, s, location: '/users');
    expect(find.text('No users here yet.'), findsOneWidget);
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
        location: '/users',
        size: const Size(360, 640),
        textScale: 2,
        theme: ThemeData(brightness: brightness),
      );
      expect(tester.takeException(), isNull);
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await tapSystemRow(tester, 'Sample Person 1');
      expect(tester.takeException(), isNull);
    });
  }
}
