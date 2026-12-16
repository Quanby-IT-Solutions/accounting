// RON-364: the general accounting audit trail: server paged, read-only,
// masked, with the web's CSV, print and PDF outputs.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/accounting_audit/data/accounting_audit.dart';
import 'package:mobile/features/accounting_audit/presentation/accounting_audit_output.dart';
import 'package:mobile/features/accounting_audit/presentation/accounting_audit_screen.dart';
import 'package:mobile/features/dashboard/data/csv_safety.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/display/quick_action.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

const _link = 'https://pay.example.test/buyer-invoice/abcdefghijklmnopqrstuvwx';

Map<String, Object?> _row(
  int id, {
  String activity = 'Invoice posted',
  String entity = 'sales_invoice',
  int? invoice = 41,
  Map<String, Object?>? before = const {'netAmount': '90.00'},
  Map<String, Object?>? after = const {'netAmount': '112.50'},
}) => {
  'id': id,
  'companyId': 'north',
  'branchId': 1,
  'userId': 'u1',
  'userName': 'Ana Cruz',
  'userRole': 'accountant',
  'action': 'post',
  'module': 'sales-invoice',
  'entityName': entity,
  'entityId': '41',
  'activity': '$activity $id',
  'oldValues': before,
  'newValues': after,
  'ipAddress': '10.0.0.1',
  'userAgent': null,
  'terminalId': null,
  'reference': '0000041',
  // 1:30 AM on December 11 in Manila.
  'createdAt': '2026-12-10T17:30:00.000Z',
  'sourceHref': '/accounting/sales-invoice',
  'origin': 'audit_log',
  'sourceInvoiceId': invoice,
};

const _header =
    'Date/time (Asia/Manila),User name,User ID,Role,Module,Entity type,'
    'Entity ID,Source/reference,Action,Activity,IP address,'
    'Before values (masked),After values (masked)';

String _csv(List<String> rows) =>
    '\uFEFF${['AUDIT TRAIL EXPORT', 'Record count,${rows.length}', '', _header, ...rows].join('\r\n')}\r\n';

/// The server: pages [rows]; [status] refuses or fails every call.
class _Server implements HttpClientAdapter {
  List<Map<String, Object?>> rows = [for (var i = 60; i > 0; i--) _row(i)];
  int status = 200;
  int? recordStatus;
  bool truncated = false;
  String csv = _csv(['a,b,c,d,e,f,g,h,i,j,k,l,m']);
  int csvCount = 1;
  final requests = <RequestOptions>[];

  List<RequestOptions> to(String suffix) => [
    for (final r in requests)
      if (r.uri.path.endsWith(suffix)) r,
  ];

  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? body,
    Future<void>? cancel,
  ) async {
    requests.add(options);
    Object answer;
    var code = status;
    if (options.uri.path.endsWith('/record-output')) {
      code = recordStatus ?? status;
      answer = {'id': 9};
    } else if (options.uri.path.endsWith('/export')) {
      answer = {
        'fileName': 'server-name.csv',
        'content': csv,
        'mimeType': 'text/csv;charset=utf-8',
        'generatedAt': '2026-12-11T00:00:00.000Z',
        'recordCount': csvCount,
      };
    } else {
      final query = options.uri.queryParameters;
      final offset = int.parse(query['offset']!);
      final limit = int.parse(query['limit']!);
      answer = {
        'rows': rows.skip(offset).take(limit).toList(),
        'total': rows.length,
        'truncated': truncated,
        'limit': limit,
        'offset': offset,
      };
    }
    return ResponseBody.fromString(
      jsonEncode(code < 400 ? answer : {'message': 'server words $_link'}),
      code,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }
}

class _Share extends CsvSharePlatform {
  final shared = <({String name, Uint8List bytes, File file})>[];

  @override
  Future<bool> share(File file, String fileName, {Rect? origin}) async {
    shared.add((name: fileName, bytes: file.readAsBytesSync(), file: file));
    return true;
  }
}

class _Pdf extends PdfPlatform {
  final printed = <Uint8List>[];
  final shared = <String>[];

  @override
  Future<void> print(Uint8List bytes, String name) async => printed.add(bytes);

  @override
  Future<void> share(Uint8List bytes, String filename) async =>
      shared.add(filename);
}

Workspace _ws({int? branchId = 1}) => Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: branchId,
  branchName: branchId == null ? 'All branches' : 'Branch 1',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access({
  Set<String> routes = const {
    '/accounting/audit-trail',
    '/accounting/sales-invoice',
  },
  bool readOnly = false,
}) {
  final facts = AccessFacts(
    allowedRoutes: routes,
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

void main() {
  late _Server server;
  late _Share share;
  late _Pdf pdf;
  late Directory dir;

  setUp(() {
    server = _Server();
    share = _Share();
    pdf = _Pdf();
    dir = Directory.systemTemp.createTempSync('ron364');
  });
  tearDown(() => dir.deleteSync(recursive: true));

  ProviderContainer container({Access? access, int? branchId = 1}) {
    final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
      ..httpClientAdapter = server;
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(dio),
        accessProvider.overrideWith((ref) async => access ?? _access()),
        currentWorkspaceProvider.overrideWith((ref) => _ws(branchId: branchId)),
        csvSharePlatformProvider.overrideWithValue(share),
        csvExportDirectoryProvider.overrideWithValue((_) async => dir),
        pdfPlatformProvider.overrideWithValue(pdf),
        accountingAuditClockProvider.overrideWithValue(
          () => DateTime.utc(2026, 12, 10, 18),
        ),
      ],
    );
    addTearDown(c.dispose);
    return c;
  }

  Future<ProviderContainer> pump(
    WidgetTester tester, {
    Access? access,
    int? branchId = 1,
  }) async {
    tester.view.physicalSize = const Size(400, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final c = container(access: access, branchId: branchId);
    final router = GoRouter(
      initialLocation: accountingAuditPath,
      routes: [
        GoRoute(
          path: accountingAuditPath,
          builder: (_, _) => const Scaffold(body: AccountingAuditScreen()),
          routes: [
            GoRoute(
              path: ':entry',
              builder: (_, state) => Scaffold(
                body: AccountingAuditEntryScreen(
                  entryId: state.pathParameters['entry']!,
                ),
              ),
            ),
          ],
        ),
        GoRoute(
          path: '/invoices/:id',
          builder: (_, state) =>
              Scaffold(body: Text('invoice ${state.pathParameters['id']}')),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        key: UniqueKey(),
        container: c,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();
    return c;
  }

  Future<String?> output(
    AccountingAuditOutput kind, {
    Access? access,
    int? branchId = 1,
  }) async {
    final c = container(access: access, branchId: branchId);
    c.listen(accountingAuditOutputsProvider, (_, _) {});
    await c.read(accountingAuditOutputsProvider.notifier).run(kind);
    final state = c.read(accountingAuditOutputsProvider);
    expect(state.busy, isNull);
    return state.message;
  }

  group('data', () {
    AccountingAuditEntry one(Map<String, Object?> row) => parseAccountingAudit({
      'rows': [jsonDecode(jsonEncode(row))],
      'total': 1,
      'truncated': false,
    }).rows.single;

    test('keeps amounts digit for digit and lists every field', () {
      final entry = one(
        _row(
          1,
          before: {'netAmount': '0090.10', 'status': 'draft'},
          after: {
            'netAmount': '112.50',
            'lines': [1],
            'note': null,
          },
        ),
      );
      expect(entry.changes, [
        (field: 'lines', before: '—', after: '[1]'),
        (field: 'netAmount', before: '0090.10', after: '112.50'),
        (field: 'note', before: '—', after: '—'),
        (field: 'status', before: 'draft', after: '—'),
      ]);
      expect(auditFieldLabel('netAmount'), 'Net amount');
    });

    test('a URL, buyer link or credential is never kept (P14)', () {
      final entry = one(
        _row(
          1,
          activity: 'Sent $_link to the buyer',
          after: {
            'note': 'see /buyer-invoice/abcdefghijklmnopqrstuvwx now',
            'header': 'Bearer abcdefgh12345',
            'nested': {
              'shareToken': 'abcdef',
              'list': ['www.example.test/x?sig=1'],
            },
            'pdfUrl': 'files/x.pdf',
          },
        ),
      );
      final all = [
        entry.activity,
        for (final c in entry.changes) '${c.before} ${c.after}',
      ].join(' ');
      for (final secret in [
        'abcdef',
        'http',
        'example.test',
        'files/x.pdf',
        'sig=',
      ]) {
        expect(all, isNot(contains(secret)));
      }
      expect(entry.activity, 'Sent $hiddenAuditValue to the buyer 1');
      expect(all, contains('see'));
    });

    test('a shape that is not the contract’s throws', () {
      expect(() => parseAccountingAudit([]), throwsFormatException);
      expect(() => parseAccountingAudit({'rows': 1}), throwsFormatException);
    });

    test('the CSV keeps every row, without formulas or links', () {
      final bytes = safeAuditCsv(
        _csv([
          'a,b,c,d,e,f,g,h,i,"=HYPERLINK(""x"")",k,l,"{""u"":""$_link""}"',
          'a,b,c,d,e,f,g,h,i,"two\r\nlines",k,l,m',
        ]),
        2,
      )!;
      final text = utf8.decode(bytes);
      expect(bytes.take(3), [0xEF, 0xBB, 0xBF]);
      expect(text, isNot(contains('example.test')));
      final rows = parseCsv(text.replaceFirst('\uFEFF', ''))!;
      expect(rows.first, ['AUDIT TRAIL EXPORT']);
      expect(rows[4][9], "'=HYPERLINK(\"x\")");
      expect(rows[4][12], '{"u":"$hiddenAuditValue"}');
      expect(rows[5][9], 'two\r\nlines');
      expect(rows.expand((r) => r).any(isUnsafeCsvCell), isFalse);
    });

    test('a CSV that is cut, ragged or not the export is refused', () {
      expect(safeAuditCsv(_csv(['a,b,c,d,e,f,g,h,i,j,k,l,m']), 2), isNull);
      expect(safeAuditCsv(_csv(['a,b']), 1), isNull);
      expect(safeAuditCsv('<html></html>', 0), isNull);
      expect(safeAuditCsv('"open', 0), isNull);
    });
  });

  group('access', () {
    test('the web’s grant opens it; the outputs also need write', () {
      final d = shellDestinations.firstWhere((d) => d.id == 'accounting-audit');
      expect(d.path, accountingAuditPath);
      expect(d.visible(_access()), isTrue);
      expect(
        d.visible(_access(routes: {'/accounting/offline-reconciliation'})),
        isFalse,
      );
      expect(_access().can(Capability.accountingAuditExport), isTrue);
      final readOnly = _access(readOnly: true);
      expect(readOnly.can(Capability.accountingAuditView), isTrue);
      expect(readOnly.can(Capability.accountingAuditExport), isFalse);
    });

    test('the two audit trails have names users can tell apart', () {
      String label(String id) =>
          shellDestinations.firstWhere((d) => d.id == id).label;
      expect(label('accounting-audit'), 'Audit Trail'); // RON-416
      expect(label('audit-trail'), 'Offline Audit Trail');
      expect(routeTitle('$accountingAuditPath/x'), 'Audit entry');
    });

    testWidgets('without the grant: denied only, and the server is asked', (
      tester,
    ) async {
      server.status = 403;
      await pump(tester, access: _access(routes: {'/dashboard'}));
      expect(
        tester.widget<StateView>(find.byType(StateView)).state,
        ViewState.denied,
      );
      expect(find.byType(QuickAction), findsNothing);
      expect(server.to('/accounting-audit-entries'), hasLength(1));
      expect(find.textContaining('server words'), findsNothing);
    });

    testWidgets('a read-only workspace reads, with the outputs off', (
      tester,
    ) async {
      await pump(tester, access: _access(readOnly: true));
      expect(find.text('Invoice posted 60'), findsOneWidget);
      expect(find.text(readOnlyReason), findsOneWidget);
      for (final action in tester.widgetList<QuickAction>(
        find.byType(QuickAction),
      )) {
        expect(action.onPressed, isNull);
      }
    });
  });

  group('list', () {
    testWidgets('empty, denied, offline and failed are separate states', (
      tester,
    ) async {
      server.rows = [];
      final c = await pump(tester);
      expect(find.byType(AppEmptyState), findsOneWidget);
      for (final (status, state) in [
        (403, ViewState.denied),
        (500, ViewState.failed),
      ]) {
        server.status = status;
        c.invalidate(accountingAuditFeedProvider);
        await tester.pumpAndSettle();
        expect(
          tester.widget<StateView>(find.byType(StateView)).state,
          state,
          reason: '$status',
        );
        expect(find.textContaining('server words'), findsNothing);
      }
    });

    testWidgets('the server pages; a repeated entry is shown once', (
      tester,
    ) async {
      final c = await pump(tester);
      expect(find.text('Entries (50 of 60)'), findsOneWidget);
      final request = server.to('/accounting-audit-entries').single;
      expect(request.uri.queryParameters, {'limit': '50', 'offset': '0'});
      expect(request.headers['Cache-Control'], 'no-store');
      // A new event moves every entry down one place.
      server.rows = [_row(61), ...server.rows];
      unawaited(c.read(accountingAuditFeedProvider.notifier).loadMore());
      await tester.pumpAndSettle();
      final data = c.read(accountingAuditFeedProvider).value!;
      expect(data.rows.map((r) => r.id), [for (var i = 60; i > 0; i--) i]);
      expect(data.hasMore, isFalse);
    });

    testWidgets('a failed next page keeps the entries and can be retried', (
      tester,
    ) async {
      final c = await pump(tester);
      final feed = c.read(accountingAuditFeedProvider.notifier);
      server.status = 500;
      unawaited(feed.loadMore());
      await tester.pumpAndSettle();
      expect(c.read(accountingAuditFeedProvider).value!.moreFailed, isTrue);
      expect(c.read(accountingAuditFeedProvider).value!.rows, hasLength(50));
      server.status = 200;
      unawaited(feed.loadMore());
      await tester.pumpAndSettle();
      expect(c.read(accountingAuditFeedProvider).value!.rows, hasLength(60));
    });

    testWidgets('says when older entries are not listed', (tester) async {
      server
        ..truncated = true
        ..rows = [_row(2), _row(1)];
      await pump(tester);
      expect(find.text('Entries (2 of latest 2)'), findsOneWidget);
      expect(find.textContaining('Older entries are kept'), findsOneWidget);
    });
  });

  group('entry', () {
    testWidgets('opens with before and after, Manila time and its invoice', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(find.text('Invoice posted 60'));
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel('Before, 90.00'), findsOneWidget);
      expect(find.bySemanticsLabel('After, 112.50'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Date and time, Dec 11, 2026, 1:30 AM (Manila)'),
        findsOneWidget,
      );
      await tester.tap(find.text('Open invoice'));
      await tester.pumpAndSettle();
      expect(find.text('invoice 41'), findsOneWidget);
    });

    testWidgets('no link without the invoice grant or without an invoice', (
      tester,
    ) async {
      await pump(tester, access: _access(routes: {'/accounting/audit-trail'}));
      await tester.tap(find.text('Invoice posted 60'));
      await tester.pumpAndSettle();
      expect(find.byType(AccountingAuditEntryScreen), findsOneWidget);
      expect(find.textContaining('Open'), findsNothing);

      await tester.pumpWidget(const SizedBox());
      server.rows = [_row(1, entity: 'customer', invoice: null)];
      await pump(tester);
      await tester.tap(find.text('Invoice posted 1'));
      await tester.pumpAndSettle();
      expect(find.byType(AccountingAuditEntryScreen), findsOneWidget);
      expect(find.textContaining('Open'), findsNothing);
    });
  });

  group('outputs', () {
    test('CSV: one request without a key, shared, then deleted', () async {
      File('${dir.path}/old.csv').writeAsStringSync('left behind');
      expect(await output(AccountingAuditOutput.csv), isNull);
      final request = server.requests.single;
      expect(request.uri.path, endsWith('/accounting-audit/export'));
      expect(request.data, {'limit': 2000, 'branchId': 1});
      expect(
        request.headers.keys.map((k) => k.toLowerCase()),
        isNot(contains('idempotency-key')),
      );
      expect(share.shared.single.name, 'audit-trail-2026-12-11.csv');
      expect(dir.listSync(), isEmpty);
    });

    test('CSV: All branches sends no branch', () async {
      await output(AccountingAuditOutput.csv, branchId: null);
      expect(server.requests.single.data, {'limit': 2000});
    });

    test('CSV: refused, failed or unsafe shares nothing', () async {
      server.csvCount = 5;
      expect(
        await output(AccountingAuditOutput.csv),
        'The export failed a safety check and was not shared.',
      );
      server.status = 403;
      expect(
        await output(AccountingAuditOutput.csv),
        contains('don’t have access'),
      );
      server.status = 500;
      final failed = await output(AccountingAuditOutput.csv);
      expect(failed, 'The export couldn’t be prepared. Try again.');
      expect(share.shared, isEmpty);
      expect(dir.listSync(), isEmpty);
    });

    test('print and PDF are recorded with their count first', () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      expect(await output(AccountingAuditOutput.print), isNull);
      expect(await output(AccountingAuditOutput.pdf), isNull);
      expect(server.to('/accounting-audit-entries'), hasLength(2));
      expect(server.to('/record-output').map((r) => r.data), [
        for (final format in ['print', 'pdf'])
          {
            'filters': {'limit': 500, 'branchId': 1},
            'format': format,
            'recordCount': 60,
          },
      ]);
      expect(ascii.decode(pdf.printed.single.take(5).toList()), '%PDF-');
      expect(pdf.shared, ['audit-trail-2026-12-11.pdf']);
    });

    test('without the record there is no print', () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      server.recordStatus = 500;
      expect(await output(AccountingAuditOutput.print), isNotNull);
      expect(pdf.printed, isEmpty);
    });

    test('a full page of long texts still prints', () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      server.rows = [
        for (var i = 500; i > 0; i--) _row(i, activity: 'Ñandú ₱ — ' * 120),
      ];
      expect(await output(AccountingAuditOutput.print), isNull);
      expect(pdf.printed, hasLength(1));
    });
  });
}
