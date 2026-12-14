// OFF-7: the downtime report and its export in the server's branch scope
// (M27, G04).
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/offline/data/downtime_report.dart';
import 'package:mobile/features/offline/presentation/downtime_report_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

Map<String, Object?> _row(
  String id,
  String source,
  String serial, {
  String created = '2026-12-04',
  String total = '112.00',
  int? paperRecordId,
}) => {
  'id': id,
  'source': source,
  if (paperRecordId != null) 'paperRecordId': paperRecordId,
  'provisionalNumber': serial,
  'finalNumber': source == 'offline' ? '000123' : null,
  'offlineCreatedAt': created,
  'syncedAt': '2026-12-05T01:30:00.000Z',
  'deviceId': source == 'offline' ? 'device-a' : null,
  'issuedBy': 'Branch Staff',
  'userId': 'u1',
  'customerName': 'Walk-in buyer',
  'customerTin': null,
  'vatable': '100.00',
  'vat': '12.00',
  'exempt': '0.00',
  'zeroRated': '0.00',
  'total': total,
  'status': 'recorded',
  'noticeNumber': null,
};

final _rows = [
  _row(
    'offline:41',
    'offline',
    'OFF-20261204-0001',
    created: '2026-12-04T02:15:00.000Z',
  ),
  _row('paper:7', 'paper', 'PB-0007', paperRecordId: 7),
  _row('manual-paper:9', 'paper', 'MS-0009', total: '224.00'),
];

Map<String, Object?> _report(List<Map<String, Object?>> rows) => {
  'reportName': 'Invoices Issued During Downtime (Offline)',
  'header': {
    'companyName': 'North Trading Demo',
    'tin': '',
    'address': '',
    'from': '2026-12-01',
    'to': '2026-12-10',
    'generatedAt': '2026-12-10T02:00:00.000Z',
  },
  'rows': rows,
  // The server's totals, shown as given (never re-added on the phone).
  'totals': {
    'count': rows.length,
    'vatable': '300.00',
    'vat': '36.00',
    'exempt': '0.00',
    'zeroRated': '0.00',
    'total': '448.00',
  },
};

String _csv(List<String> serials, {String customer = 'Walk-in buyer'}) {
  final lines = [
    'Invoices Issued During Downtime (Offline)',
    'North Trading Demo',
    'TIN: —',
    '—',
    'Period: 2026-12-01 to 2026-12-10',
    'Device or user: All',
    'Generated: 2026-12-10T02:00:00.000Z',
    'BIR checklist item 15. Read-only report.',
    'Provisional offline no.,Final SN,Offline created date/time,Sync date/time,'
        'Device ID,Issued by,Customer,TIN,VATable,VAT,Exempt,Zero-rated,Total,'
        'Status,Offline Sync Adjustment Notice SN',
    for (final serial in serials)
      '$serial,,2026-12-04,,,Branch Staff,$customer,,100.00,12.00,0.00,0.00,'
          '112.00,recorded,',
    'TOTALS,,,,,,${serials.length},,300.00,36.00,0.00,0.00,448.00,,',
  ];
  return '﻿${lines.join('\r\n')}\r\n';
}

final _pdf = Uint8List.fromList(utf8.encode('%PDF-1.4 report'));

Workspace _ws({int? branchId = 1}) => Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: branchId,
  branchName: branchId == null ? 'All branches' : 'Branch 1',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access(Set<String> routes, {bool admin = false}) {
  final facts = AccessFacts(
    allowedRoutes: routes,
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: admin,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

final _staff = _access({'/accounting/sales-invoice'});

void main() {
  late _Server server;
  late _FakePdf pdf;
  late _FakeCsv csv;
  late Directory exports;

  setUp(() {
    server = _Server();
    pdf = _FakePdf();
    csv = _FakeCsv();
    exports = Directory.systemTemp.createTempSync('off7');
  });
  tearDown(() {
    if (exports.existsSync()) exports.deleteSync(recursive: true);
  });

  Future<void> pump(
    WidgetTester tester, {
    Access? access,
    Workspace? ws,
    Size size = const Size(800, 3000),
    double textScale = 1,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
      ..httpClientAdapter = server;
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(dio),
        accessProvider.overrideWith((ref) async => access ?? _staff),
        currentWorkspaceProvider.overrideWith((ref) => ws ?? _ws()),
        downtimeReportClockProvider.overrideWithValue(
          () => DateTime.utc(2026, 12, 10, 2),
        ),
        pdfPlatformProvider.overrideWithValue(pdf),
        csvSharePlatformProvider.overrideWithValue(csv),
        csvExportDirectoryProvider.overrideWithValue((_) async => exports),
      ],
    );
    addTearDown(c.dispose);
    final router = GoRouter(
      initialLocation: downtimeReportPath,
      routes: [
        GoRoute(
          path: downtimeReportPath,
          builder: (context, state) =>
              const Scaffold(body: DowntimeReportScreen()),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: MaterialApp.router(
          routerConfig: router,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  group('AC1: the server decides the scope; the app shows its rows', () {
    testWidgets('staff: the month in Manila is asked fresh, every server row '
        'is shown, labelled as their branch only', (tester) async {
      await pump(tester);
      expect(server.reports.single.queryParameters, {
        'from': '2026-12-01',
        'to': '2026-12-10',
      });
      expect(server.noStore, everyElement(isTrue));
      expect(find.textContaining('Your assigned branch only'), findsOneWidget);
      for (final serial in ['OFF-20261204-0001', 'PB-0007', 'MS-0009']) {
        expect(find.text(serial), findsOneWidget);
      }
      expect(find.text('Offline draft'), findsOneWidget);
      expect(find.text('Paper register'), findsOneWidget);
      expect(find.text('Legacy manual invoice'), findsOneWidget);
    });

    testWidgets('administrator: labelled company-wide', (tester) async {
      await pump(
        tester,
        access: _access({'/accounting/sales-invoice'}, admin: true),
        ws: _ws(branchId: null),
      );
      expect(find.textContaining('Company-wide'), findsOneWidget);
    });

    testWidgets('a device or user filter is sent to the server', (
      tester,
    ) async {
      await pump(tester);
      await tester.enterText(find.byType(TextField), 'device-a');
      await tester.tap(find.text('Apply filter'));
      await tester.pumpAndSettle();
      expect(server.reports.last.queryParameters['deviceOrUser'], 'device-a');
    });

    testWidgets('failed or offline: its state, never earlier rows', (
      tester,
    ) async {
      server.status = 500;
      await pump(tester);
      expect(find.text('PB-0007'), findsNothing);
      expect(find.text('Retry'), findsOneWidget);
    });
  });

  group('AC2: server totals and rows; date-only stays date-only', () {
    testWidgets('totals are the server\'s strings, digit for digit', (
      tester,
    ) async {
      await pump(tester);
      expect(find.text('Totals (3)'), findsOneWidget);
      expect(find.bySemanticsLabel('Total, ₱448.00'), findsOneWidget);
      expect(find.bySemanticsLabel('VAT, ₱36.00'), findsOneWidget);
    });

    testWidgets('a date-only row shows only its date; an instant its Manila '
        'time', (tester) async {
      await pump(tester);
      expect(
        find.bySemanticsLabel('Date (date only), Dec 4, 2026'),
        findsNWidgets(2),
      );
      expect(
        find.bySemanticsLabel(RegExp(r'^Created \(Manila\), .*10:15 AM')),
        findsOneWidget,
      );
    });

    testWidgets('an invalid period is refused and never sent', (tester) async {
      await pump(tester);
      final before = server.reports.length;
      (tester.state(find.byType(DowntimeReportScreen)) as dynamic).applyFilters(
        DowntimeReportFilters(
          BusinessDate.tryCreate(2026, 12, 10)!,
          BusinessDate.tryCreate(2026, 12, 1)!,
        ),
      );
      await tester.pumpAndSettle();
      expect(server.reports.length, before);
    });

    test('a numeric amount is refused (P05)', () {
      final bad = _report(_rows);
      (bad['totals'] as Map)['total'] = 448;
      expect(() => parseDowntimeReport(bad), throwsFormatException);
    });
  });

  group('AC3: counted once; export uses the same filters', () {
    testWidgets('a paper record (with its copy elsewhere) is one row and '
        'counted once', (tester) async {
      await pump(tester);
      expect(find.text('PB-0007'), findsOneWidget);
      expect(find.text('Totals (3)'), findsOneWidget);
    });

    testWidgets('CSV: same filters, checked, shared, then deleted', (
      tester,
    ) async {
      await pump(tester);
      await tester.enterText(find.byType(TextField), 'device-a');
      await tester.tap(find.text('Apply filter'));
      await tester.pumpAndSettle();
      await tester.runAsync(() async {
        await tester.tap(find.text('Export CSV'));
        for (var n = 0; n < 50 && csv.names.isEmpty; n++) {
          await tester.pump();
          await Future<void>.delayed(const Duration(milliseconds: 20));
        }
      });
      await tester.pumpAndSettle();
      final export = server.exports.single.queryParameters;
      expect(export, {...server.reports.last.queryParameters, 'format': 'csv'});
      expect(csv.names, ['downtime-report-2026-12-01-to-2026-12-10.csv']);
      expect(utf8.decode(csv.bytes.single), contains('PB-0007'));
      expect(exports.listSync(), isEmpty);
    });

    testWidgets('CSV with a different row count is not shared', (tester) async {
      server.csvSerials = ['OFF-20261204-0001'];
      await pump(tester);
      await tester.tap(find.text('Export CSV'));
      await tester.pumpAndSettle();
      expect(csv.names, isEmpty);
      expect(find.textContaining('report changed'), findsOneWidget);
    });

    testWidgets('CSV with a formula cell is not shared', (tester) async {
      server.csvCustomer = '=HYPERLINK("x")';
      await pump(tester);
      await tester.tap(find.text('Export CSV'));
      await tester.pumpAndSettle();
      expect(csv.names, isEmpty);
      expect(find.textContaining('safety check'), findsOneWidget);
    });

    testWidgets('PDF: same filters, the server\'s bytes shared', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(find.text('Export PDF'));
      await tester.pumpAndSettle();
      expect(server.exports.single.queryParameters['format'], 'pdf');
      expect(pdf.shared.single, _pdf);
      expect(pdf.names.single, 'downtime-report-2026-12-01-to-2026-12-10.pdf');
    });

    testWidgets('a refused export says so; nothing is shared', (tester) async {
      server.exportStatus = 403;
      await pump(tester);
      await tester.tap(find.text('Export PDF'));
      await tester.pumpAndSettle();
      expect(pdf.shared, isEmpty);
      expect(find.textContaining('access to export'), findsOneWidget);
    });
  });

  test('the server-shaped CSV passes the check', () {
    expect(
      checkDowntimeCsv(
        Uint8List.fromList(
          utf8.encode(_csv(['OFF-20261204-0001', 'PB-0007', 'MS-0009'])),
        ),
        3,
      ),
      isNull,
    );
  });

  group('AC4: the key follows the server; without it the server refuses', () {
    test('downtime.report.view is the server rule (REPORT_PAGES)', () {
      for (final grant in [
        '/accounting/reports/invoices-issued-during-downtime',
        '/accounting/sales-invoice',
        '/accounting/manual-invoices',
      ]) {
        expect(_access({grant}).can(Capability.downtimeReportView), isTrue);
      }
      expect(
        _access({
          '/accounting/offline-reconciliation',
        }).can(Capability.downtimeReportView),
        isFalse,
      );
    });

    testWidgets('without the key: the server is asked (403, audited) and '
        'only denied is shown', (tester) async {
      server.status = 403;
      await pump(tester, access: _access(const {}));
      expect(server.reports, hasLength(1));
      expect(
        find.textContaining('can’t view the downtime report'),
        findsOneWidget,
      );
      expect(find.text('Export CSV'), findsNothing);
    });

    testWidgets('a key the server refuses shows denied, no rows', (
      tester,
    ) async {
      server.status = 403;
      await pump(tester);
      expect(
        tester
            .widgetList<StateView>(find.byType(StateView))
            .map((v) => v.state),
        contains(ViewState.denied),
      );
      expect(find.text('PB-0007'), findsNothing);
    });
  });

  group('accessibility', () {
    testWidgets('no overflow at 320 px with 200 % text', (tester) async {
      await pump(tester, size: const Size(320, 8000), textScale: 2);
      expect(tester.takeException(), isNull);
    });

    testWidgets('tap targets and labels', (tester) async {
      await pump(tester);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      expect(
        find.bySemanticsLabel(
          'Report period, Dec 1, 2026 – Dec 10, 2026. Change',
        ),
        findsOneWidget,
      );
    });

    testWidgets('keyboard: Tab moves focus through the controls', (
      tester,
    ) async {
      await pump(tester);
      final seen = <FocusNode>{};
      for (var i = 0; i < 6; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pumpAndSettle();
        final focused = FocusManager.instance.primaryFocus;
        if (focused != null) seen.add(focused);
      }
      expect(seen.length, greaterThanOrEqualTo(4));
    });
  });
}

class _FakePdf extends PdfPlatform {
  final shared = <Uint8List>[];
  final names = <String>[];

  @override
  Stream<PdfPageImage> pages(Uint8List bytes) => const Stream.empty();

  @override
  Future<void> print(Uint8List bytes, String name) async {}

  @override
  Future<void> share(Uint8List bytes, String filename) async {
    shared.add(bytes);
    names.add(filename);
  }
}

class _FakeCsv extends CsvSharePlatform {
  final names = <String>[];
  final bytes = <Uint8List>[];

  @override
  Future<bool> share(File file, String fileName, {Rect? origin}) async {
    names.add(fileName);
    bytes.add(file.readAsBytesSync());
    return true;
  }
}

class _Server implements HttpClientAdapter {
  final reports = <Uri>[];
  final exports = <Uri>[];
  final noStore = <bool>[];
  int status = 200;
  int exportStatus = 200;
  List<String> csvSerials = ['OFF-20261204-0001', 'PB-0007', 'MS-0009'];
  String csvCustomer = 'Walk-in buyer';

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final uri = options.uri;
    noStore.add(options.headers['Cache-Control'] == 'no-store');
    if (uri.path.endsWith('/downtime-invoices/export')) {
      exports.add(uri);
      if (exportStatus != 200) {
        return _json({'message': 'refused'}, status: exportStatus);
      }
      final csv = uri.queryParameters['format'] == 'csv';
      return _json({
        'filename': csv
            ? 'invoices-issued-during-downtime.csv'
            : 'invoices-issued-during-downtime.pdf',
        'contentType': csv ? 'text/csv' : 'application/pdf',
        'bodyBase64': base64Encode(
          csv ? utf8.encode(_csv(csvSerials, customer: csvCustomer)) : _pdf,
        ),
      });
    }
    if (uri.path.endsWith('/downtime-invoices')) {
      reports.add(uri);
      if (status != 200) return _json({'message': 'refused'}, status: status);
      return _json(_report(_rows));
    }
    return _json({'message': 'unexpected'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}
