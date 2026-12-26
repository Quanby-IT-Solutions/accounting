// DSH-2 AC1: the preview of matching invoices, from the same answer (and so
// the same filters) as the totals, at most 100 rows.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';

import 'support/dashboard_harness.dart';

Map<String, Object?> _body({
  List<Object?>? rows,
  Object? rowLimit = 100,
  Object? truncated = false,
}) => {
  'generatedAt': '2026-12-09T23:47:00.000Z',
  'totals': reportTotals,
  'rows': rows ?? [reportRow(1)],
  'rowLimit': rowLimit,
  'truncated': truncated,
};

void main() {
  group('parser', () {
    test('rows keep decimal strings, real dates, enums and leading zeros', () {
      final report = parseDashboardReport(
        _body(
          rows: [
            reportRow(
              7,
              extra: {
                'invoiceNo': '0000007',
                'customerName': null,
                'branchName': null,
                'branchId': null,
                'status': 'partially_paid',
                'deliveryStatus': 'not_sent',
                'tenderRefunds': '12.50',
                'includedInTotals': false,
              },
            ),
          ],
          truncated: true,
        ),
      );
      final row = report.rows.single;
      expect(row.invoiceNo, '0000007');
      expect(row.customerName, isNull);
      expect(row.status, ReportStatus.partiallyPaid);
      expect(row.delivery, ReportDelivery.notSent);
      expect(row.tenderRefunds, '12.50');
      expect(row.includedInTotals, isFalse);
      expect(report.truncated, isTrue);
      expect(report.rowLimit, 100);
    });

    test('more than 100 rows, or more than rowLimit, is malformed', () {
      final many = [for (var i = 1; i <= 101; i++) reportRow(i)];
      expect(
        () => parseDashboardReport(_body(rows: many)),
        throwsA(isA<MalformedReport>()),
      );
      expect(
        () => parseDashboardReport(_body(rows: many, rowLimit: 101)),
        throwsA(isA<MalformedReport>()),
      );
      expect(
        () => parseDashboardReport(
          _body(rows: [reportRow(1), reportRow(2)], rowLimit: 1),
        ),
        throwsA(isA<MalformedReport>()),
      );
      expect(
        parseDashboardReport(
          _body(rows: [for (var i = 1; i <= 100; i++) reportRow(i)]),
        ).rows,
        hasLength(100),
      );
    });

    test('a bad row makes the whole report failed, never a guess', () {
      for (final bad in <Map<String, Object?>>[
        {'netAmount': 100},
        {'netAmount': '1e3'},
        {'outstanding': '-'},
        {'issueDate': '2026-02-30'},
        {'status': 'lost'},
        {'deliveryStatus': 'delivered'},
        {'id': 0},
        {'id': '5'},
        {'invoiceNo': 5},
        {'includedInTotals': 'yes'},
        {'customerName': 3},
      ]) {
        expect(
          () => parseDashboardReport(_body(rows: [reportRow(1, extra: bad)])),
          throwsA(isA<MalformedReport>()),
          reason: '$bad',
        );
      }
      for (final bad in <Map<String, Object?>>[
        {'rows': null},
        {'rowLimit': 0},
        {'truncated': 'no'},
      ]) {
        expect(
          () => parseDashboardReport({..._body(), ...bad}),
          throwsA(isA<MalformedReport>()),
          reason: '$bad',
        );
      }
    });
  });

  group('screen', () {
    late ReportServer server;
    late Directory dir;

    setUp(() {
      server = ReportServer();
      dir = Directory.systemTemp.createTempSync('dsh2-preview');
    });
    tearDown(() => dir.deleteSync(recursive: true));

    testWidgets('one request feeds every figure; a filter change updates '
        'them together', (tester) async {
      final c = await pumpDashboard(tester, server, exportDir: dir);
      expect(server.overviews, hasLength(1));
      // RON-423: the rows are no longer listed; the CSV has them.
      expect(find.text('Matching invoices'), findsNothing);
      expect(find.text('000001'), findsNothing);
      expect(find.text('From 2 posted invoices'), findsOneWidget);
      server.rows = [reportRow(3)];
      server.totals = {...reportTotals, 'recordCount': 1, 'issuedCount': 1};
      c.read(dashboardFiltersProvider.notifier).setStatus(ReportStatus.paid);
      await tester.pumpAndSettle();
      final filtered = filteredReports(server.overviews);
      expect(filtered, hasLength(1));
      expect(filtered.single.queryParameters['status'], 'paid');
      expect(find.text('From 2 posted invoices'), findsNothing); // RON-423
      expect(find.text('From 1 posted invoice'), findsOneWidget); // RON-423
      expect(server.exports, isEmpty, reason: 'nothing exported by itself');
    });

    testWidgets('no matches: says so and export is off', (tester) async {
      server.rows = [];
      server.totals = {...reportTotals, 'recordCount': 0, 'issuedCount': 0};
      await pumpDashboard(tester, server, exportDir: dir);
      // RON-423: the web's words.
      expect(
        find.text('No posted sales match the selected period and filters.'),
        findsOneWidget,
      );
      final button = tester.widget<ButtonStyleButton>(
        find.ancestor(
          of: find.text('Export CSV'),
          matching: find.bySubtype<ButtonStyleButton>(),
        ),
      );
      expect(button.onPressed, isNull);
    });

    testWidgets('no overflow at 320 px with 200 % text', (tester) async {
      server.rows = [
        reportRow(
          1,
          extra: {
            'customerName': 'A very long customer name Incorporated Holdings',
            'netAmount': '12345678901.25',
            'tenderRefunds': '1000000.00',
            'includedInTotals': false,
          },
        ),
      ];
      await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        size: const Size(320, 6000),
        textScale: 2,
      );
      expect(tester.takeException(), isNull);
      expect(find.text('Export CSV'), findsOneWidget);
    });
  });
}
