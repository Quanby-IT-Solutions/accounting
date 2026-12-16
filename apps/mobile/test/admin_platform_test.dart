// RON-322: operations report, incident reports, release log, support contacts
// and service notices for platform administrators, web parity.
import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/admin/presentation/admin_form.dart';
import 'package:mobile/features/admin/presentation/incident_reports_screen.dart';
import 'package:mobile/features/admin/presentation/operations_report_screen.dart';
import 'package:mobile/features/admin/presentation/release_log_screen.dart';
import 'package:mobile/features/support/presentation/service_notices_screen.dart';
import 'package:mobile/features/support/presentation/support_screen.dart';

import 'support/admin_harness.dart';

const _payload = '{"report":1}';

Map<String, Object?> _filing() => {
  'id': '22222222-2222-4222-8222-222222222222',
  'from': '2026-12-01',
  'to': '2026-12-14',
  'generatedAt': '2026-12-10T02:00:00.000Z',
  'sha256': sha256.convert(utf8.encode(_payload)).toString(),
  'receipt': null,
};

AdminServer _server({bool platform = true}) => AdminServer((options) {
  final path = options.uri.path;
  if (options.method != 'GET') {
    if (path.endsWith('/probe')) {
      return {'observedAt': '2026-12-14T01:00:00.000Z'};
    }
    return {'id': '7', 'ok': true};
  }
  if (path.endsWith('/operations-report')) {
    return {
      'from': '2026-12-01',
      'to': '2026-12-14',
      'lastProbeAt': null,
      'metrics': [
        {
          'key': 'a',
          'label': 'Invoices issued',
          'value': 1234.5,
          'unit': 'count',
          'evidence': 'From the register.',
        },
      ],
    };
  }
  if (path.endsWith('/package')) {
    return {
      'filename': 'filing.json',
      'payload': _payload,
      'sha256': _filing()['sha256'],
    };
  }
  if (path.endsWith('/filings')) {
    return {
      'filings': [_filing()],
    };
  }
  if (path.endsWith('/signals')) return <Object?>[];
  if (path.endsWith('/incident-reports')) {
    return {
      'entries': [
        {
          'id': '7',
          'category': 'security',
          'nature': 'Odd sign-in',
          'affectedSystems': 'Web',
          'discoveredAt': '2026-12-10T02:00:00.000Z',
          'containedAt': null,
          'resolvedAt': null,
          'assessmentSeverity': null,
        },
      ],
      'nextCursor': null,
    };
  }
  if (path.endsWith('/release-log')) {
    return {'entries': <Object?>[], 'nextCursor': null};
  }
  if (path.endsWith('/support-tickets')) {
    return {
      'tickets': <Object?>[],
      'nextCursor': null,
      'contacts': {'channels': 'a@x.test', 'hours': '', 'escalation': ''},
      'canSubmit': false,
      'canResolve': false,
      'canEditContacts': platform,
    };
  }
  return {
    'entries': [
      {
        'id': '4',
        'kind': 'outage',
        'title': 'Maintenance',
        'body': 'Tonight.',
        'active': true,
        'createdAt': '2026-12-10T02:00:00.000Z',
        'acknowledgedAt': null,
        'receiptCount': 0,
      },
    ],
    'nextCursor': null,
    'canPublish': platform,
  };
});

void main() {
  test('only platform administrators see the three destinations', () {
    Set<String> seen({bool platform = false, bool firm = false}) => {
      for (final d in shellDestinations)
        if (d.visible(adminAccess(platform: platform, firm: firm))) d.id,
    };
    const ids = {'operations-report', 'incident-reports', 'release-log'};
    expect(seen(firm: true).intersection(ids), isEmpty);
    expect(seen(platform: true), containsAll(ids));
  });

  test('form values: Philippine time, hidden fields and patterns', () {
    expect(manilaInstant('2026-12-14', '08:30'), '2026-12-14T00:30:00.000Z');
    expect(manilaInstant('2026-12-14', '24:00'), isNull);
    final body = releaseBody({
      'version': '1',
      'buildCommit': 'abc',
      'approver': 'A',
      'deployedAt': 'x',
      'notes': 'n',
      'classification': 'material',
      'impacts': 'security,data_model',
      'approvalReference': 'r',
      'approvedAt': 'y',
      'verificationReference': 'v',
    });
    expect((body['materialReview'] as Map)['impacts'], [
      'security',
      'data_model',
    ]);
    const fields = [AdminField('code', 'Code', pattern: r'^[a-z]+$')];
    expect(adminFormValues(fields, {'code': '1'}), isNull);
    expect(adminFormValues(fields, {'code': ' ab '}), {'code': 'ab'});
  });

  for (final screen in const <Widget>[
    OperationsReportScreen(),
    IncidentReportsScreen(),
    ReleaseLogScreen(),
  ]) {
    testWidgets('${screen.runtimeType} is denied to anyone else', (
      tester,
    ) async {
      final server = _server();
      await pumpAdmin(tester, server, screen, access: adminAccess(firm: true));
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(server.requests, isEmpty);
    });

    testWidgets('${screen.runtimeType} fits a small screen at 200 % text', (
      tester,
    ) async {
      await pumpAdmin(
        tester,
        _server(),
        screen,
        access: adminAccess(platform: true),
        size: const Size(360, 640),
        textScale: 2,
      );
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('the report shows measurements and records a probe', (
    tester,
  ) async {
    final server = _server();
    await pumpAdmin(
      tester,
      server,
      const OperationsReportScreen(),
      access: adminAccess(platform: true),
    );
    expect(find.text('1,234.5'), findsOneWidget);
    // Filing is for the company's own administrator only.
    expect(find.text('Operational report filings'), findsNothing);
    expect(
      server.requests.single.uri.queryParameters,
      containsPair('companyId', 'north'),
    );
    await tapAdmin(tester, find.text('Record database probe'));
    final body = server.writes.single.data as Map;
    expect(body['companyId'], 'north');
    expect(body['requestId'], server.writes.single.headers['Idempotency-Key']);
    expect(find.textContaining('Probe saved at'), findsOneWidget);
  });

  testWidgets('an incident assessment is sent for this company', (
    tester,
  ) async {
    final server = _server();
    await pumpAdmin(
      tester,
      server,
      const IncidentReportsScreen(),
      access: adminAccess(platform: true),
    );
    await tapAdmin(tester, find.text('Record assessment'));
    await tapAdmin(tester, find.byType(DropdownButtonFormField<String>).first);
    await tapAdmin(tester, find.text('High').last);
    await tester.enterText(find.byType(TextFormField).first, 'Checked logs');
    await tester.pump();
    await tapAdmin(tester, find.text('Save assessment'));
    expect(server.writes.single.uri.path, endsWith('/7/progress'));
    expect(server.writes.single.data, {
      'companyId': 'north',
      'entry': {
        'stage': 'assessment',
        'severity': 'high',
        'investigationFindings': 'Checked logs',
      },
    });
    expect(find.text('Assessment recorded for incident #7.'), findsOneWidget);
  });

  testWidgets('contacts are edited only where the server allows it', (
    tester,
  ) async {
    await pumpAdmin(
      tester,
      _server(platform: false),
      const SupportScreen(),
      access: adminAccess(),
    );
    expect(find.text('Edit contacts'), findsNothing);

    // A new tree, so nothing of the first screen is reused.
    await tester.pumpWidget(const SizedBox());
    final server = _server();
    await pumpAdmin(
      tester,
      server,
      const SupportScreen(),
      access: adminAccess(platform: true),
    );
    await tapAdmin(tester, find.text('Edit contacts'));
    await tapAdmin(tester, find.text('Save contacts'));
    expect(server.writes.single.method, 'PUT');
    expect(server.writes.single.data, {
      'channels': 'a@x.test',
      'hours': '',
      'escalation': '',
    });
  });

  testWidgets('notices: publish and withdraw for a publisher only', (
    tester,
  ) async {
    await pumpAdmin(
      tester,
      _server(platform: false),
      const ServiceNoticesScreen(),
      access: adminAccess(),
    );
    expect(find.text('Publish notice'), findsNothing);
    expect(find.text('Withdraw'), findsNothing);

    // A new tree, so nothing of the first screen is reused.
    await tester.pumpWidget(const SizedBox());
    final server = _server();
    await pumpAdmin(
      tester,
      server,
      const ServiceNoticesScreen(),
      access: adminAccess(platform: true),
    );
    expect(find.text('Publish notice'), findsOneWidget);
    await tapAdmin(tester, find.text('Withdraw'));
    expect(server.writes, isEmpty);
    await tapAdmin(tester, find.widgetWithText(FilledButton, 'Withdraw'));
    expect(server.writes.single.uri.path, endsWith('/4/withdraw'));
    expect(server.writes.single.headers['Idempotency-Key'], isNotNull);
  });
}
