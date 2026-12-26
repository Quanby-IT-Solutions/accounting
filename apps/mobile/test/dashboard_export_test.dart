// DSH-2 AC2-AC4: CSV export from invoiceReports.exportCsv, checked for
// formula cells, shared through the OS share sheet, never partial.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';

import 'support/dashboard_harness.dart';

void main() {
  late ReportServer server;
  late Directory dir;
  late FakeSharePlatform share;

  setUp(() {
    server = ReportServer();
    dir = Directory.systemTemp.createTempSync('dsh2-export');
    share = FakeSharePlatform();
  });
  tearDown(() => dir.deleteSync(recursive: true));

  final filters = ReportFilters.monthToDate(
    DateTime.utc(2026, 12, 10, 2),
  ).copyWith(status: () => ReportStatus.posted, search: 'ACME');

  CsvExporter exporter({bool current = true}) => CsvExporter(
    repository: DashboardRepository(
      Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
        ..httpClientAdapter = server,
    ),
    platform: share,
    directory: (_) async => dir,
  );

  Future<CsvExportOutcome> run({
    int expected = 2,
    bool Function()? stillCurrent,
  }) => exporter().run(
    workspace: testWorkspace(),
    filters: filters,
    expectedRows: expected,
    stillCurrent: stillCurrent ?? () => true,
  );

  group('exporter', () {
    test('AC3: within limits, the exact server bytes are shared as the '
        'report file, with the same query as the totals', () async {
      expect(await run(), CsvExportOutcome.shared);
      expect(server.exports.single.path, endsWith('/v1/invoice-reports/csv'));
      expect(server.exports.single.queryParameters, filters.toQuery());
      final sent = share.shared.single;
      expect(sent.name, 'invoice-report-2026-12-01-to-2026-12-10.csv');
      expect(sent.bytes, utf8.encode(server.csv));
      expect(dir.listSync(), isEmpty, reason: 'temp file deleted');
    });

    test('AC2: over 10,000 nothing is asked for and no file is made', () async {
      expect(await run(expected: 10001), CsvExportOutcome.tooLarge);
      expect(server.exports, isEmpty);
      expect(share.shared, isEmpty);
      expect(dir.listSync(), isEmpty);
    });

    test('exactly 10,000 is allowed', () async {
      server.csvRowCount = 10000;
      // The fake file has 2 rows, so the shape check refuses it, but the
      // request was made: the limit is inclusive.
      expect(await run(expected: 10000), isNot(CsvExportOutcome.tooLarge));
      expect(server.exports, hasLength(1));
    });

    test(
      'AC2: the server limit (400) maps to the narrower-range answer',
      () async {
        server.csvStatus = 400;
        expect(await run(), CsvExportOutcome.tooLarge);
        expect(share.shared, isEmpty);
        expect(dir.listSync(), isEmpty);
      },
    );

    test('AC3: an unneutralised formula cell is never shared', () async {
      for (final cell in ['=cmd', '+1', '-1', '@x', ' =x', '"\t=x"']) {
        server.csv =
            '\uFEFFInvoice number,Customer,Net invoiced\r\n'
            '000001,Customer 1,100.00\r\n'
            '000002,$cell,100.00\r\n';
        expect(await run(), CsvExportOutcome.unsafe, reason: cell);
      }
      expect(share.shared, isEmpty);
      expect(dir.listSync(), isEmpty);
    });

    test('AC4: a refusal (403, audited by the server) makes no file', () async {
      for (final status in [403, 404]) {
        server.csvStatus = status;
        expect(await run(), CsvExportOutcome.denied);
      }
      expect(share.shared, isEmpty);
    });

    test('409, offline, wrong count, wrong name, malformed: no file', () async {
      server.csvStatus = 409;
      expect(await run(), CsvExportOutcome.review);
      server.csvStatus = 500;
      expect(await run(), CsvExportOutcome.failed);
      server.csvStatus = 200;
      server.csvOffline = true;
      expect(await run(), CsvExportOutcome.offline);
      server.csvOffline = false;
      expect(await run(expected: 3), CsvExportOutcome.changed);
      server.csvFileName = '../../evil.csv';
      expect(await run(), CsvExportOutcome.failed);
      server.csvFileName = null;
      server.csv = '\uFEFFa,b\r\n1\r\n2,3\r\n';
      expect(await run(), CsvExportOutcome.unsafe);
      expect(share.shared, isEmpty);
      expect(dir.listSync(), isEmpty);
    });

    test(
      'a dismissed sheet is not an error; a share failure leaves no file',
      () async {
        share.dismiss = true;
        expect(await run(), CsvExportOutcome.dismissed);
        share
          ..dismiss = false
          ..fail = true;
        expect(await run(), CsvExportOutcome.failed);
        expect(dir.listSync(), isEmpty);
      },
    );

    test(
      'a workspace switch meanwhile drops the answer: nothing written',
      () async {
        expect(
          await run(stillCurrent: () => false),
          CsvExportOutcome.discarded,
        );
        expect(share.shared, isEmpty);
        expect(dir.listSync(), isEmpty);
      },
    );

    test('stale files from an interrupted export are cleared', () async {
      File('${dir.path}/old.csv').writeAsStringSync('left over');
      expect(await run(), CsvExportOutcome.shared);
      expect(dir.listSync(), isEmpty);
    });
  });

  group('screen', () {
    Future<void> tapExport(WidgetTester tester) async {
      await tester.runAsync(() async {
        await tester.tap(find.text('Export CSV'));
        await tester.pump();
        for (
          var i = 0;
          i < 250 && find.text('Preparing export').evaluate().isNotEmpty;
          i++
        ) {
          await Future<void>.delayed(const Duration(milliseconds: 20));
          await tester.pump();
        }
      });
      await tester.pumpAndSettle();
    }

    testWidgets('AC3: Export CSV shares the file for the shown filters', (
      tester,
    ) async {
      final c = await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        share: share,
      );
      c.read(dashboardFiltersProvider.notifier).setStatus(ReportStatus.posted);
      await tester.pumpAndSettle();
      await tapExport(tester);
      expect(share.shared, hasLength(1));
      expect(
        server.exports.single.queryParameters,
        filteredReports(server.overviews).last.queryParameters,
      );
    });

    testWidgets('AC2: over 10,000 asks for a narrower range, sends nothing', (
      tester,
    ) async {
      server.totals = {...reportTotals, 'recordCount': 10001};
      server.truncated = true;
      await pumpDashboard(tester, server, exportDir: dir, share: share);
      await tapExport(tester);
      expect(server.exports, isEmpty);
      expect(share.shared, isEmpty);
      expect(
        find.textContaining('Narrow the period or add filters'),
        findsOneWidget,
      );
    });

    testWidgets('AC4: a refused export says so with a fixed message', (
      tester,
    ) async {
      server.csvStatus = 403;
      await pumpDashboard(tester, server, exportDir: dir, share: share);
      await tapExport(tester);
      expect(
        find.text(
          'You don’t have access to export this report. No file was made.',
        ),
        findsOneWidget,
      );
      expect(find.textContaining('refused'), findsNothing);
    });

    testWidgets('without the invoice grant the report is denied and there is '
        'no export button', (tester) async {
      await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        share: share,
        access: testAccess(dashboard: false),
      );
      expect(find.text('Export CSV'), findsNothing);
      expect(server.exports, isEmpty);
    });
  });
}
