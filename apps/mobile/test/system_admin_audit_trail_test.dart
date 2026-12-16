// RON-368: the system audit trail, across every company.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/presentation/system_admin_routes.dart';

import 'support/admin_harness.dart';
import 'support/system_admin_harness.dart';

const _activity = 'Saved onboarding application';

void main() {
  SystemServer server({Map<String, Object?>? row, int total = 1}) =>
      SystemServer({
        'audit-trail': (query) => {
          'items': [if (total > 0) row ?? auditRow()],
          'total': total,
          'page': query['page'],
        },
      });

  testWidgets('lists activity and opens an entry', (tester) async {
    final s = server();
    await pumpSystem(tester, s, location: '/activity');
    expect(
      find.bySemanticsLabel('$_activity, System, Dec 10, 2026, 8:30 AM'),
      findsOneWidget,
    );
    await tapAdmin(tester, find.text(_activity));
    for (final fact in [
      'Person, System',
      'Company, Alpha Sample Trading',
      'Branch, —',
      'Action, Invoice post',
      'Module, Sales invoice',
      'Record, Invoice · 7',
      'IP address, 192.0.2.1',
    ]) {
      expect(find.bySemanticsLabel(fact), findsOneWidget, reason: fact);
    }
    expect(find.text('Recorded values'), findsOneWidget);
    expect(find.text('Before: draft'), findsOneWidget);
    expect(find.text('After: posted'), findsOneWidget);
    expect(find.text('After: 2'), findsOneWidget);
    // A value the entry did not have before, and one it no longer has.
    expect(find.text('Before: —'), findsNWidgets(2));
    expect(find.text('After: —'), findsOneWidget);
    expect(s.requests.every((r) => r.method == 'GET'), isTrue);
  });

  testWidgets('an entry with new values only says no before or after', (
    tester,
  ) async {
    await pumpSystem(
      tester,
      server(
        row: auditRow(
          oldValues: null,
          newValues: {
            'lines': [1, 2],
          },
        ),
      ),
      location: '/activity',
    );
    await tapAdmin(tester, find.text(_activity));
    expect(find.text('[1,2]'), findsOneWidget);
    expect(find.textContaining('Before:'), findsNothing);
    expect(find.textContaining('After:'), findsNothing);
  });

  testWidgets('an entry with no values has no values section', (tester) async {
    await pumpSystem(
      tester,
      server(row: auditRow(oldValues: null, newValues: null)),
      location: '/activity',
    );
    await tapAdmin(tester, find.text(_activity));
    expect(find.text('Recorded values'), findsNothing);
  });

  testWidgets('one company only, paged on the server', (tester) async {
    final s = server(total: 26);
    await pumpSystem(tester, s, location: '/activity?company=alpha');
    await tapAdmin(tester, find.text('Next'));
    expect(s.to('audit-trail').map((r) => r.queryParameters), [
      {'page': 1, 'companyId': 'alpha'},
      {'page': 2, 'companyId': 'alpha'},
    ]);
  });

  testWidgets('empty, failed and denied', (tester) async {
    final s = server(total: 0);
    await pumpSystem(tester, s, location: '/activity');
    expect(find.text('No activity here yet.'), findsOneWidget);
    s.status = 500;
    await tester.fling(find.byType(ListView), const Offset(0, 1500), 3000);
    await settleAdmin(tester);
    expect(find.text('We couldn’t load these records.'), findsOneWidget);
    s.status = 403;
    await tapAdmin(tester, find.text('Retry'));
    expect(find.text('You don’t have access'), findsOneWidget);
  });

  test('the pages keep the web menu order', () {
    expect(systemPages.map((page) => page.title), [
      'Companies',
      'Invoices',
      'Customers',
      'Users',
      'System audit trail',
    ]);
  });

  testWidgets('the overview opens the full lists', (tester) async {
    final s = server();
    s.answers['overview'] = (_) => overviewAnswer();
    s.answers['invoices'] = (_) => {
      'items': [invoiceRow()],
      'total': 1,
      'page': 1,
    };
    final app = await pumpSystem(tester, s);
    String path() => app.router.routeInformationProvider.value.uri.path;
    await tapAdmin(tester, find.bySemanticsLabel('View all activity'));
    expect(path(), systemPagePath('activity'));
    app.router.go(systemAdminPath);
    await settleAdmin(tester);
    await tapAdmin(tester, find.bySemanticsLabel('View all invoices'));
    expect(path(), systemPagePath('invoices'));
  });

  testWidgets('a company opens its own records', (tester) async {
    final s = server();
    s.answers['companies'] = (_) => {
      'items': [
        {
          'id': 'alpha',
          'legalName': 'Alpha Sample Trading',
          'tradeName': '',
          'workspaceStatus': 'active',
          'setupStatus': 'complete',
          'userCount': 3,
          'invoiceCount': 1500,
          'createdAt': '2026-12-01T00:00:00.000Z',
        },
      ],
      'total': 1,
      'page': 1,
    };
    await pumpSystem(tester, s, location: '/companies');
    await tapAdmin(tester, find.text('Alpha Sample Trading'));
    expect(find.text('Invoices (1,500 issued)'), findsOneWidget);
    expect(find.text('Users (3)'), findsOneWidget);
    expect(find.text('Customers'), findsOneWidget);
    await tapAdmin(tester, find.text('System audit trail'));
    expect(s.to('audit-trail').single.queryParameters, {
      'page': 1,
      'companyId': 'alpha',
    });
    expect(find.text('One company only'), findsOneWidget);
  });

  for (final brightness in Brightness.values) {
    testWidgets('fits 360x640 at 200 % text, ${brightness.name}', (
      tester,
    ) async {
      await pumpSystem(
        tester,
        server(total: 60),
        location: '/activity',
        size: const Size(360, 640),
        textScale: 2,
        theme: ThemeData(brightness: brightness),
      );
      expect(tester.takeException(), isNull);
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await tapSystemRow(tester, _activity);
      expect(tester.takeException(), isNull);
      await tester.scrollUntilVisible(
        find.text('After: posted'),
        300,
        scrollable: find
            .descendant(
              of: find.byType(ListView),
              matching: find.byType(Scrollable),
            )
            .first,
      );
      expect(tester.takeException(), isNull);
    });
  }
}
