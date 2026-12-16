// RON-320: client workspaces for firm and platform administrators, web
// parity. What a row allows comes from the server's canCreate, canManage and
// canDelete; no write is resent on its own.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/admin/presentation/client_staff_screen.dart';
import 'package:mobile/features/admin/presentation/client_workspaces_screen.dart';

import 'support/admin_harness.dart';

Map<String, Object?> _client(
  String id,
  String name, {
  bool home = false,
  bool archived = false,
  bool manage = true,
}) => {
  'id': id,
  'name': name,
  'tradeName': null,
  'tin': home ? '123-456-789' : '',
  'role': 'administrator',
  'isHome': home,
  'isArchived': archived,
  'onboardingFinished': true,
  'canEnter': !archived,
  'canManage': !home && manage,
  'canDelete': !home && manage,
  'invoiceCount': home ? 4 : 2,
};

AdminServer _server({bool platform = true}) => AdminServer((options) {
  final path = options.uri.path;
  if (path.endsWith('/members') && options.method == 'GET') {
    return {
      'members': [
        {
          'userId': 's1',
          'name': 'Sam Staff',
          'email': 'sam@example.invalid',
          'role': 'viewer',
        },
      ],
    };
  }
  if (options.method == 'GET') {
    return {
      'activeCompanyId': 'north',
      'canCreate': platform,
      'canManage': platform,
      'creationScope': 'firm',
      'firm': {'id': 'north', 'name': 'North Firm', 'enabled': true},
      'portfolioInvoiceCount': 6,
      'workspaces': [
        _client('north', 'North Firm', home: true),
        _client('c1', 'Acme Client', manage: platform),
      ],
      'staff': [
        {'id': 's2', 'name': 'Ana Staff', 'email': 'ana@example.invalid'},
      ],
    };
  }
  if (path.endsWith('/client-workspaces')) return {'companyId': 'c2'};
  return {'ok': true};
});

void main() {
  test('only firm and platform administrators see the destination', () {
    bool sees({bool platform = false, bool firm = false}) => shellDestinations
        .singleWhere((d) => d.id == 'client-workspaces')
        .visible(adminAccess(platform: platform, firm: firm));
    expect(sees(), isFalse);
    expect(sees(platform: true), isTrue);
    expect(sees(firm: true), isTrue);
  });

  testWidgets('anyone else is denied and nothing is asked', (tester) async {
    final server = _server();
    await pumpAdmin(
      tester,
      server,
      const ClientWorkspacesScreen(),
      access: adminAccess(),
    );
    expect(find.text('You don’t have access'), findsOneWidget);
    expect(server.requests, isEmpty);
  });

  testWidgets('lists TIN and counts; a firm admin only reads', (tester) async {
    await pumpAdmin(
      tester,
      _server(platform: false),
      const ClientWorkspacesScreen(),
      access: adminAccess(firm: true),
    );
    expect(find.text('TIN 123-456-789'), findsOneWidget);
    expect(find.text('TIN Not configured'), findsOneWidget);
    expect(find.text('Invoices 4'), findsOneWidget);
    expect(find.textContaining('6 portfolio invoices'), findsOneWidget);
    expect(find.text('Add client workspace'), findsNothing);
    expect(find.text('Staff access'), findsNothing);
    expect(find.text('Delete client'), findsNothing);
  });

  testWidgets('adds a client; a lost answer keeps the key', (tester) async {
    final server = _server()..writeAnswers.addAll([null]);
    await pumpAdmin(
      tester,
      server,
      const ClientWorkspacesScreen(),
      access: adminAccess(platform: true),
    );
    await tapAdmin(tester, find.text('Add client workspace'));
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Registered / legal name'),
      ' New Client ',
    );
    await tester.pump();
    await tapAdmin(tester, find.text('Create client workspace'));
    expect(server.writes, hasLength(1));
    expect(find.textContaining('No answer from the server'), findsOneWidget);
    await tapAdmin(tester, find.text('Create client workspace'));
    expect(server.writes, hasLength(2));
    expect(server.writes.first.data, {'legalName': 'New Client'});
    expect(
      server.writes.last.headers['Idempotency-Key'],
      server.writes.first.headers['Idempotency-Key'],
    );
    expect(find.textContaining('Client workspace created'), findsOneWidget);
  });

  testWidgets('archives after confirmation', (tester) async {
    final server = _server();
    await pumpAdmin(
      tester,
      server,
      const ClientWorkspacesScreen(),
      access: adminAccess(platform: true),
    );
    await tapAdmin(tester, find.text('Archive'));
    expect(server.writes, isEmpty);
    await tapAdmin(tester, find.widgetWithText(FilledButton, 'Archive'));
    expect(server.writes.single.method, 'PATCH');
    expect(server.writes.single.data, {'status': 'archived'});
    expect(server.writes.single.headers['Idempotency-Key'], isNotNull);
  });

  testWidgets('delete needs the exact name and hides server words', (
    tester,
  ) async {
    final server = _server()..writeAnswers.add(409);
    await pumpAdmin(
      tester,
      server,
      const ClientWorkspacesScreen(),
      access: adminAccess(platform: true),
    );
    await tapAdmin(tester, find.text('Delete client'));
    final button = find.widgetWithText(FilledButton, 'Delete client');
    await tester.enterText(find.byType(TextFormField), 'acme client');
    await tester.pump();
    expect(tester.widget<FilledButton>(button).onPressed, isNull);
    await tester.enterText(find.byType(TextFormField), 'Acme Client');
    await tester.pump();
    await tapAdmin(tester, button);
    expect(server.writes.single.method, 'DELETE');
    expect(server.writes.single.data, {'confirmationName': 'Acme Client'});
    expect(find.textContaining('can’t be deleted now'), findsOneWidget);
    expect(find.textContaining('Server words'), findsNothing);
  });

  testWidgets('staff access lists, assigns and removes', (tester) async {
    final server = _server();
    await pumpAdmin(
      tester,
      server,
      const ClientStaffScreen(clientId: 'c1'),
      access: adminAccess(platform: true),
    );
    expect(find.text('sam@example.invalid · Viewer'), findsOneWidget);
    await tapAdmin(tester, find.byType(DropdownButtonFormField<String>).first);
    await tapAdmin(tester, find.text('Ana Staff — ana@example.invalid').last);
    await tapAdmin(tester, find.text('Save client access'));
    expect(server.writes.single.data, {'userId': 's2', 'role': 'accountant'});
    await tapAdmin(tester, find.text('Remove access'));
    await tapAdmin(tester, find.widgetWithText(FilledButton, 'Remove access'));
    expect(server.writes.last.method, 'DELETE');
    expect(server.writes.last.uri.path, endsWith('/c1/members/s1'));
  });

  testWidgets('fits a small screen at 200 % text', (tester) async {
    await pumpAdmin(
      tester,
      _server(),
      const ClientWorkspacesScreen(),
      access: adminAccess(platform: true),
      size: const Size(360, 640),
      textScale: 2,
    );
    expect(tester.takeException(), isNull);
    await tapAdmin(tester, find.text('Add client workspace'));
    expect(tester.takeException(), isNull);
  });
}
