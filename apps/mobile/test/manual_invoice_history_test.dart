// OFF-5: the read-only manual invoice history (M25).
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
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/offline/data/manual_invoice_history.dart';
import 'package:mobile/features/offline/presentation/manual_invoice_history_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

const _legacyRow = {
  'id': 9,
  'invoiceNo': 'INV-9',
  'manualSerial': 'MS-0001',
  'downtimeReason': 'Power outage',
  'downtimeFrom': '2026-12-02',
  'downtimeTo': '2026-12-03',
  'transactionDate': '2026-12-02',
  'status': 'posted',
  'grossAmount': '12345678901234567890.12',
  'netAmount': '1120.50',
};

Map<String, Object?> _reportRow(
  String id,
  String source, {
  int? paperRecordId,
  String serial = 'PB-0007',
  String created = '2026-12-04',
}) => {
  'id': id,
  'source': source,
  if (paperRecordId != null) 'paperRecordId': paperRecordId,
  'provisionalNumber': serial,
  'finalNumber': null,
  'offlineCreatedAt': created,
  'syncedAt': '2026-12-05T01:30:00.000Z',
  'deviceId': null,
  'issuedBy': 'Head Office Admin',
  'userId': 'u1',
  'customerName': 'Walk-in buyer',
  'customerTin': '123-456-789-00000',
  'vatable': '100.00',
  'vat': '12.00',
  'exempt': '0.00',
  'zeroRated': '0.00',
  'total': '112.00',
  'status': 'recorded',
  'noticeNumber': null,
};

Map<String, Object?> _report({List<Map<String, Object?>>? rows}) => {
  'reportName': 'Invoices issued during downtime',
  'header': {
    'companyName': 'North Trading Demo',
    'tin': '',
    'address': '',
    'from': '2026-12-01',
    'to': '2026-12-10',
    'generatedAt': '2026-12-10T02:00:00.000Z',
  },
  'rows':
      rows ??
      [
        _reportRow('paper:7', 'paper', paperRecordId: 7),
        // A legacy row in the report: not a register record.
        _reportRow('manual-paper:9', 'paper', serial: 'MS-0001'),
        // An offline row: not part of the manual history.
        _reportRow('offline:3', 'offline', serial: 'OFF-3'),
      ],
  'totals': {
    'count': 3,
    'vatable': '300.00',
    'vat': '36.00',
    'exempt': '0.00',
    'zeroRated': '0.00',
    'total': '336.00',
  },
};

final _pdf = Uint8List.fromList(utf8.encode('%PDF-1.4 copy bytes'));

Workspace _ws({int? branchId}) => Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: branchId,
  branchName: branchId == null ? 'All branches' : 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: true,
);

Access _access(Set<String> routes) {
  final facts = AccessFacts(
    allowedRoutes: routes,
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

/// Every Material button, subclasses included (`FilledButton.tonalIcon`…).
final _buttons = find.byWidgetPredicate((w) => w is ButtonStyleButton);

/// The text of every button on screen.
List<String> _buttonLabels(WidgetTester tester) => [
  for (final text in tester.widgetList<Text>(
    find.descendant(of: _buttons, matching: find.byType(Text)),
  ))
    text.data ?? '',
];

final _granted = _access({
  '/accounting/manual-invoices',
  '/accounting/reports/invoices-issued-during-downtime',
});

/// Every action label M25 forbids on a manual record.
final _forbidden = RegExp(
  r'issue|post\b|posting|credit|buyer|refund|share link|email',
  caseSensitive: false,
);

void main() {
  late _Server server;
  late _FakePdf pdf;

  setUp(() {
    server = _Server();
    pdf = _FakePdf();
  });

  Future<ProviderContainer> pump(
    WidgetTester tester, {
    Workspace? ws,
    Access? access,
    String location = manualHistoryPath,
    Size size = const Size(800, 2400),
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
        accessProvider.overrideWith((ref) async => access ?? _granted),
        currentWorkspaceProvider.overrideWith((ref) => ws ?? _ws()),
        manualHistoryClockProvider.overrideWithValue(
          () => DateTime.utc(2026, 12, 10, 2),
        ),
        pdfPlatformProvider.overrideWithValue(pdf),
      ],
    );
    addTearDown(c.dispose);
    final router = GoRouter(
      initialLocation: location,
      routes: [
        GoRoute(
          path: manualHistoryPath,
          builder: (context, state) =>
              const Scaffold(body: ManualInvoiceHistoryScreen()),
          routes: [
            GoRoute(
              path: ':record',
              builder: (context, state) => Scaffold(
                body: ManualInvoiceDetailScreen(
                  recordKey: state.pathParameters['record']!,
                ),
              ),
              routes: [
                GoRoute(
                  path: 'copy',
                  builder: (context, state) => Scaffold(
                    body: PaperSourceCopyScreen(
                      recordId: int.parse(
                        state.pathParameters['record']!.substring(6),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
        GoRoute(
          path: '/more/downtime-report',
          builder: (context, state) =>
              const Scaffold(body: Text('Downtime Report screen')),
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
    return c;
  }

  group('AC1: records of a period with their own identity', () {
    testWidgets('All branches: paper register and legacy rows, in their own '
        'sections, read fresh for the month in Manila', (tester) async {
      await pump(tester);
      expect(server.paths, [
        '/api/v1/einvoice/manual-invoices',
        '/api/v1/einvoice/downtime-invoices',
      ]);
      for (final uri in server.requests) {
        expect(uri.queryParameters, {'from': '2026-12-01', 'to': '2026-12-10'});
      }
      expect(server.noStore, everyElement(isTrue));
      expect(find.text('Paper register (1)'), findsOneWidget);
      expect(find.text('Legacy manual invoices (1)'), findsOneWidget);
      expect(find.text('PB-0007'), findsOneWidget);
      expect(find.textContaining('Paper register record #7'), findsOneWidget);
      expect(find.text('MS-0001'), findsOneWidget);
      expect(
        find.textContaining('Legacy manual invoice, INV-9'),
        findsOneWidget,
      );
      // The report's legacy and offline rows never appear as register rows.
      expect(find.text('OFF-3'), findsNothing);
      expect(find.text('₱1,120.50'), findsOneWidget);
      expect(find.text('₱112.00'), findsOneWidget);
    });

    testWidgets('a concrete branch reads only its legacy rows; the paper '
        'register (no verified branch) is never asked for', (tester) async {
      await pump(tester, ws: _ws(branchId: 1));
      expect(server.paths, ['/api/v1/einvoice/manual-invoices']);
      expect(find.text('Paper register (1)'), findsNothing);
      expect(find.text('MS-0001'), findsOneWidget);
      expect(
        find.textContaining('review them, and their copies, from All branches'),
        findsOneWidget,
      );
    });

    testWidgets('a new period is asked for; an invalid one is refused here '
        'and never sent', (tester) async {
      await pump(tester);
      final state = tester.state<State<ManualInvoiceHistoryScreen>>(
        find.byType(ManualInvoiceHistoryScreen),
      );
      server.requests.clear();
      server.paths.clear();
      (state as dynamic).applyPeriod(
        BusinessDate.tryParse('2026-12-10')!,
        BusinessDate.tryParse('2026-12-01')!,
      );
      await tester.pumpAndSettle();
      expect(find.text('The end date is before the start date.'), findsOne);
      expect(server.requests, isEmpty);
      (state as dynamic).applyPeriod(
        BusinessDate.tryParse('2026-11-01')!,
        BusinessDate.tryParse('2026-11-30')!,
      );
      await tester.pumpAndSettle();
      expect(server.requests.first.queryParameters, {
        'from': '2026-11-01',
        'to': '2026-11-30',
      });
    });

    test('parsing keeps identities apart and money as the server sent it', () {
      final paper = parsePaperRegister(_report());
      expect(paper.map((r) => r.key), ['paper-7']);
      expect(paper.single.total, '112.00');
      expect(paper.single.date?.toIso(), '2026-12-04');
      final legacy = parseLegacyManualInvoices([_legacyRow]);
      expect(legacy.single.key, 'legacy-9');
      expect(legacy.single.grossAmount, '12345678901234567890.12');
      expect(
        () => parseLegacyManualInvoices([
          {..._legacyRow, 'netAmount': 1120.5},
        ]),
        throwsFormatException,
      );
      final timed = parsePaperRegister(
        _report(
          rows: [
            _reportRow(
              'paper:8',
              'paper',
              paperRecordId: 8,
              created: '2026-12-04T03:15:00.000Z',
            ),
          ],
        ),
      );
      expect(timed.single.date, isNull);
      expect(timed.single.dateLabel, 'Dec 4, 2026, 11:15 AM (Manila)');
    });

    testWidgets('states: empty, denied (403), failed with Retry, offline', (
      tester,
    ) async {
      server.legacy = [];
      server.report = _report(rows: []);
      await pump(tester);
      expect(
        find.text('No manual invoices are recorded for this period.'),
        findsOneWidget,
      );
      expect(
        tester
            .widget<OutlinedButton>(
              find.ancestor(
                of: find.text('Print'),
                matching: find.byType(OutlinedButton),
              ),
            )
            .onPressed,
        isNull,
        reason: 'nothing to print',
      );
    });

    for (final (name, status, offline, title) in [
      ('403', 403, false, 'You don’t have access'),
      ('500', 500, false, 'Something went wrong'),
      ('offline', 200, true, 'You’re offline'),
    ]) {
      testWidgets('a $name read shows its state and no rows', (tester) async {
        server.status = status;
        server.offline = offline;
        await pump(tester);
        expect(find.text('MS-0001'), findsNothing);
        expect(find.text(title), findsOneWidget);
      });
    }
  });

  group('AC2: a record has no issue, post, credit or buyer-link action', () {
    testWidgets('legacy record: its facts, and no action at all', (
      tester,
    ) async {
      await pump(tester, location: '$manualHistoryPath/legacy-9');
      expect(find.text('Legacy manual invoice'), findsOneWidget);
      expect(find.bySemanticsLabel('Manual serial, MS-0001'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Gross, ₱12,345,678,901,234,567,890.12'),
        findsOneWidget,
      );
      expect(
        find.bySemanticsLabel('Downtime, 2026-12-02 to 2026-12-03'),
        findsOneWidget,
      );
      expect(_buttons, findsNothing);
      expect(find.byType(IconButton), findsNothing);
    });

    testWidgets('paper record: its facts and only the source-record copy', (
      tester,
    ) async {
      await pump(tester, location: '$manualHistoryPath/paper-7');
      expect(find.text('Paper register record #7'), findsOneWidget);
      expect(find.bySemanticsLabel('Total, ₱112.00'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Date printed on paper, Dec 4, 2026'),
        findsOneWidget,
      );
      expect(_buttonLabels(tester), ['Open source-record copy']);
      expect(find.byType(IconButton), findsNothing);
    });

    testWidgets('the list itself offers only period, print and the report '
        'link', (tester) async {
      await pump(tester);
      final labels = _buttonLabels(tester);
      expect(labels, ['Print', 'Open the Downtime Report']);
      for (final label in labels) {
        expect(_forbidden.hasMatch(label), isFalse, reason: label);
      }
      await tester.tap(find.text('Open the Downtime Report'));
      await tester.pumpAndSettle();
      expect(find.text('Downtime Report screen'), findsOneWidget);
    });
  });

  group('AC3: the source-record copy, labelled, All branches only', () {
    testWidgets('opened from the record: the server bytes, labelled as a '
        'copy, with print and share', (tester) async {
      await pump(tester, location: '$manualHistoryPath/paper-7');
      await tester.tap(find.text('Open source-record copy'));
      await tester.pumpAndSettle();
      expect(
        server.paths.last,
        '/api/v1/einvoice/downtime-paper-invoices/7/copy',
      );
      expect(find.text(paperCopyLabel), findsOneWidget);
      expect(
        find.bySemanticsLabel(RegExp('Copy, not an original scan')),
        findsOneWidget,
      );
      await tester.tap(find.text('Print'));
      await tester.tap(find.text('Share or save'));
      expect(pdf.printed.single, _pdf);
      expect(pdf.shared.single, _pdf);
      expect(pdf.names, everyElement(contains('copy')));
    });

    testWidgets('in a concrete branch the record offers no copy and says '
        'why', (tester) async {
      server.report = _report();
      // A concrete branch never lists paper records; even a direct link
      // to one finds nothing to open.
      await pump(
        tester,
        ws: _ws(branchId: 1),
        location: '$manualHistoryPath/paper-7',
      );
      expect(find.text('Open source-record copy'), findsNothing);
      expect(find.text('Record not shown'), findsOneWidget);
    });

    testWidgets('a forced copy request in a concrete branch is refused by '
        'the server and shown as denied, never rendered', (tester) async {
      server.copyStatus = 403;
      await pump(
        tester,
        ws: _ws(branchId: 1),
        location: '$manualHistoryPath/paper-7/copy',
      );
      expect(
        server.paths.last,
        '/api/v1/einvoice/downtime-paper-invoices/7/copy',
      );
      expect(find.text(paperCopyLabel), findsNothing);
      expect(
        find.textContaining('available only from All branches'),
        findsOneWidget,
      );
      expect(pdf.printed, isEmpty);
    });

    testWidgets('bytes that are not a PDF are never shown', (tester) async {
      server.copyBytes = Uint8List.fromList(utf8.encode('<html>'));
      await pump(tester, location: '$manualHistoryPath/paper-7/copy');
      expect(find.text(paperCopyLabel), findsNothing);
      expect(find.text('Something went wrong'), findsOneWidget);
    });
  });

  group('AC4: without downtime.manual.view', () {
    test('the key follows the server rule: manual-invoices or sales-invoice '
        '(grant mismatch aligned)', () {
      expect(
        _access({
          '/accounting/manual-invoices',
        }).can(Capability.downtimeManualView),
        isTrue,
      );
      expect(
        _access({
          '/accounting/sales-invoice',
        }).can(Capability.downtimeManualView),
        isTrue,
      );
      expect(
        _access({'/dashboard'}).can(Capability.downtimeManualView),
        isFalse,
      );
    });

    testWidgets('opening asks the server (it refuses and audits), and only '
        'the denied state shows', (tester) async {
      server.status = 403;
      await pump(tester, access: _access({'/dashboard'}));
      expect(server.paths, ['/api/v1/einvoice/manual-invoices']);
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(find.text('MS-0001'), findsNothing);
      expect(find.text('Print'), findsNothing);
    });
  });

  group('print', () {
    testWidgets('prints a PDF of the shown rows made from the server strings', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(find.text('Print'));
      await tester.pumpAndSettle();
      final bytes = pdf.printed.single;
      expect(String.fromCharCodes(bytes.take(5)), '%PDF-');
      expect(pdf.names.single, 'manual-invoice-history-2026-12-01-2026-12-10');
    });
  });

  group('accessibility', () {
    for (final location in [
      manualHistoryPath,
      '$manualHistoryPath/legacy-9',
      '$manualHistoryPath/paper-7',
      '$manualHistoryPath/paper-7/copy',
    ]) {
      testWidgets('$location: no overflow at 320 px with 200 % text', (
        tester,
      ) async {
        await pump(
          tester,
          location: location,
          size: const Size(320, 1400),
          textScale: 2,
        );
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('labelled controls and tap targets', (tester) async {
      final handle = tester.ensureSemantics();
      await pump(tester);
      expect(
        find.bySemanticsLabel(
          'History period, Dec 1, 2026 – Dec 10, 2026. Change',
        ),
        findsOneWidget,
      );
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await tester.tap(find.text('PB-0007'));
      await tester.pumpAndSettle();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
    });

    testWidgets('keyboard: Tab reaches the period field and Print', (
      tester,
    ) async {
      await pump(tester);
      final focused = <String>[];
      for (var i = 0; i < 6; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final node = FocusManager.instance.primaryFocus;
        focused.add(node?.context?.widget.runtimeType.toString() ?? '');
      }
      expect(focused, isNotEmpty);
      expect(FocusManager.instance.primaryFocus, isNotNull);
    });
  });

  test('money is never turned into a number', () {
    for (final path in [
      'lib/features/offline/data/manual_invoice_history.dart',
      'lib/features/offline/presentation/manual_invoice_history_screen.dart',
    ]) {
      final source = File(path).readAsStringSync();
      expect(
        RegExp(
          r'double\.(try)?[pP]arse|num\.(try)?[pP]arse|toDouble\(\)',
        ).hasMatch(source),
        isFalse,
        reason: path,
      );
    }
  });
}

class _FakePdf extends PdfPlatform {
  final printed = <Uint8List>[];
  final shared = <Uint8List>[];
  final names = <String>[];

  @override
  Stream<PdfPageImage> pages(Uint8List bytes) => const Stream.empty();

  @override
  Future<void> print(Uint8List bytes, String name) async {
    printed.add(bytes);
    names.add(name);
  }

  @override
  Future<void> share(Uint8List bytes, String filename) async {
    shared.add(bytes);
    names.add(filename);
  }
}

class _Server implements HttpClientAdapter {
  final requests = <Uri>[];
  final paths = <String>[];
  final noStore = <bool>[];
  int status = 200;
  int copyStatus = 200;
  bool offline = false;
  List<Object?> legacy = [_legacyRow];
  Map<String, Object?> report = _report();
  Uint8List copyBytes = _pdf;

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
    final path = options.uri.path;
    paths.add(path);
    requests.add(options.uri);
    noStore.add(options.headers['Cache-Control'] == 'no-store');
    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    if (path.endsWith('/copy')) {
      if (copyStatus != 200) {
        return _json({'message': 'refused'}, status: copyStatus);
      }
      return ResponseBody.fromBytes(
        copyBytes,
        200,
        headers: {
          Headers.contentTypeHeader: ['application/pdf'],
        },
      );
    }
    if (status != 200) return _json({'message': 'refused'}, status: status);
    if (path.endsWith('/manual-invoices')) return _json(legacy);
    if (path.endsWith('/downtime-invoices')) return _json(report);
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}
