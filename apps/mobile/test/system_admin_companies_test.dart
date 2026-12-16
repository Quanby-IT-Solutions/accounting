// RON-368: the companies page, and what every system list shares (search,
// paging, states, and dropping its records).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/data/system_admin.dart';
import 'package:mobile/features/admin/presentation/system_admin_routes.dart';

import 'support/admin_harness.dart';
import 'support/system_admin_harness.dart';

Map<String, Object?> _company(int id, {String status = 'active'}) => {
  'id': 'company-$id',
  'legalName': 'Sample Company $id',
  'tradeName': 'Trade $id',
  'tin': '000-000-00$id',
  'branchCode': '00000',
  'rdoCode': '',
  'businessAddress': '1 Example Street, Sample City',
  'registeredEmail': 'company$id@example.test',
  'registeredPhone': '',
  'setupStatus': 'in_progress',
  'workspaceStatus': status,
  'userCount': 3,
  'invoiceCount': 1500,
  'createdAt': '2026-12-01T16:30:00.000Z',
};

void main() {
  /// [total] companies, paged and searched as the server does.
  SystemServer server({int total = 2}) => SystemServer({
    'companies': (query) {
      final page = query['page'] as int;
      final search = query['search'] as String?;
      final all = [
        for (var i = 1; i <= total; i++)
          if (search == null || 'Sample Company $i'.contains(search))
            _company(i, status: i == 2 ? 'deleted' : 'active'),
      ];
      return {
        'items': all.skip((page - 1) * 25).take(25).toList(),
        'total': all.length,
        'page': page,
      };
    },
  });

  testWidgets('lists companies and opens one', (tester) async {
    final s = server();
    await pumpSystem(tester, s, location: '/companies');
    expect(find.text('2 total'), findsOneWidget);
    expect(
      find.bySemanticsLabel('Sample Company 1, 1,500 issued, Active'),
      findsOneWidget,
    );
    expect(find.text('Deleted'), findsOneWidget);
    expect(find.text('Next'), findsNothing);
    await tapAdmin(tester, find.text('Sample Company 1'));
    expect(find.text('Trade 1'), findsOneWidget);
    for (final fact in [
      'Workspace, Active',
      'Setup, In progress',
      'TIN, 000-000-001',
      'Branch code, 00000',
      'Revenue District Office, —',
      'Registered address, 1 Example Street, Sample City',
      'Email, company1@example.test',
      'Phone, —',
      // 16:30 UTC is the next day in Manila.
      'Created, Dec 2, 2026, 12:30 AM',
    ]) {
      expect(find.bySemanticsLabel(fact), findsOneWidget, reason: fact);
    }
    expect(s.requests.every((r) => r.method == 'GET'), isTrue);
    expect(s.to('companies'), hasLength(1));
  });

  testWidgets('pages on the server', (tester) async {
    final s = server(total: 60);
    await pumpSystem(tester, s, location: '/companies');
    expect(find.text('1–25 of 60'), findsOneWidget);
    await tapAdmin(tester, find.text('Next'));
    expect(find.text('26–50 of 60'), findsOneWidget);
    expect(find.text('Sample Company 26'), findsOneWidget);
    expect(find.text('Sample Company 1'), findsNothing);
    await tapAdmin(tester, find.text('Next'));
    expect(find.text('51–60 of 60'), findsOneWidget);
    expect(
      tester
          .widget<ButtonStyleButton>(
            find.ancestor(
              of: find.text('Next'),
              matching: find.bySubtype<OutlinedButton>(),
            ),
          )
          .onPressed,
      isNull,
    );
    await tapAdmin(tester, find.text('Previous'));
    expect(s.to('companies').map((r) => r.queryParameters['page']), [
      1,
      2,
      3,
      2,
    ]);
  });

  testWidgets('a search waits for a pause and starts at page 1', (
    tester,
  ) async {
    final s = server(total: 60);
    await pumpSystem(tester, s, location: '/companies');
    await tapAdmin(tester, find.text('Next'));
    final asked = s.requests.length;
    await tester.enterText(find.byType(TextField), 'Company');
    await tester.pump(const Duration(milliseconds: 100));
    await tester.enterText(find.byType(TextField), ' Company 60 ');
    await tester.pump(const Duration(milliseconds: 299));
    expect(s.requests, hasLength(asked));
    await tester.pump(const Duration(milliseconds: 1));
    await settleAdmin(tester);
    expect(s.requests, hasLength(asked + 1));
    expect(s.requests.last.queryParameters, {
      'page': 1,
      'search': 'Company 60',
    });
    expect(find.text('1 total'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'nobody');
    await tester.pump(const Duration(milliseconds: 300));
    await settleAdmin(tester);
    expect(find.text('Nothing matches “nobody”.'), findsOneWidget);
  });

  testWidgets('empty, failed and offline', (tester) async {
    final s = server(total: 0);
    await pumpSystem(tester, s, location: '/companies');
    expect(find.text('No companies yet.'), findsOneWidget);
    s.status = 500;
    await tester.fling(find.byType(ListView), const Offset(0, 1500), 3000);
    await settleAdmin(tester);
    expect(find.text('We couldn’t load these records.'), findsOneWidget);
    expect(find.textContaining('Server words'), findsNothing);
    s.offline = true;
    await tapAdmin(tester, find.text('Retry'));
    expect(find.text('You’re offline'), findsOneWidget);
  });

  testWidgets('denied without the session fact, and nothing is asked', (
    tester,
  ) async {
    final s = server();
    await pumpSystem(
      tester,
      s,
      location: '/companies',
      user: systemAdmin.copyWith(canViewSystemData: false),
    );
    expect(find.text('You don’t have access'), findsOneWidget);
    expect(s.requests, isEmpty);
  });

  testWidgets('losing access drops the list and the open record over it', (
    tester,
  ) async {
    final s = server();
    final app = await pumpSystem(tester, s, location: '/companies');
    await tapAdmin(tester, find.text('Sample Company 1'));
    const query = (
      list: 'companies',
      search: '',
      companyId: null,
      status: null,
      page: 1,
    );
    expect(app.container.exists(systemRecordsProvider(query)), isTrue);
    app.container.read(systemAccessLostProvider.notifier).lost();
    await settleAdmin(tester);
    expect(find.text('You don’t have access'), findsOneWidget);
    // Also the list the record covers.
    expect(
      find.textContaining('Sample Company', skipOffstage: false),
      findsNothing,
    );
    expect(app.container.exists(systemRecordsProvider(query)), isFalse);
  });

  testWidgets('a refusal by the server shows denied', (tester) async {
    await pumpSystem(tester, server()..status = 403, location: '/companies');
    expect(find.text('You don’t have access'), findsOneWidget);
  });

  testWidgets('opens from the overview', (tester) async {
    final s = server();
    s.answers['overview'] = (_) => overviewAnswer();
    final app = await pumpSystem(tester, s);
    await tapAdmin(tester, find.text('Active companies'));
    expect(
      app.router.routeInformationProvider.value.uri.path,
      systemPagePath('companies'),
    );
    expect(find.text('Sample Company 1'), findsOneWidget);
  });

  for (final brightness in Brightness.values) {
    testWidgets('fits 360x640 at 200 % text, ${brightness.name}', (
      tester,
    ) async {
      await pumpSystem(
        tester,
        server(total: 30),
        location: '/companies',
        size: const Size(360, 640),
        textScale: 2,
        theme: ThemeData(brightness: brightness),
      );
      expect(tester.takeException(), isNull);
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await tapSystemRow(tester, 'Sample Company 1');
      expect(tester.takeException(), isNull);
      expect(find.text('Trade 1'), findsOneWidget);
    });
  }
}
