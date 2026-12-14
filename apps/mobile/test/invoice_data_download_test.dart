// INV-15 and CRD-7: the invoice JSON, sales-data JSON and audit history,
// and a posted credit memo's JSON, downloaded online and shared unchanged.
// The BIR preview exports stay gated (REL-1 gate 1).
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
import 'package:mobile/features/credits/presentation/screens/invoice_credits_screen.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/invoices/data/invoice_data_download.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/presentation/providers/data_download_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

import 'gated_operations.dart';

Map<String, Object?> _invoice(
  int id, {
  String status = 'posted',
  String origin = 'system_issued',
  String? posting = 'posted',
}) => {
  'id': id,
  'invoiceNo': 'INV/00${id}7',
  'documentLabel': 'Sales Invoice',
  'transactionDate': '2026-12-01',
  'dueDate': null,
  'status': status,
  'postingStatus': ?posting,
  'paymentStatus': 'unpaid',
  'recordOrigin': origin,
  'manualSerial': null,
  'customerId': 3,
  'sourceCustomerName': origin == 'historical' ? 'Old Buyer Co.' : null,
  'grossAmount': '1120.00',
  'discountAmount': '0.00',
  'outputVatAmount': '120.00',
  'netAmount': '1000.00',
  'withholdingTax': '0.00',
  'totalAmountDue': '1120.00',
  'amountPaid': '0.00',
  'balanceDue': '1120.00',
  'lineItems': [
    {
      'id': 1,
      'lineNo': 1,
      'description': 'Item',
      'quantity': '1.0000',
      'unitPrice': '1000.00',
      'netAmount': '1000.00',
    },
  ],
};

Map<String, Object?> _memo(int id, {String posting = 'posted'}) => {
  'id': id,
  'returnNo': 'SR-00000$id',
  'memoKind': 'price_reduction',
  'salesInvoiceId': 7,
  'salesInvoiceLineId': 70,
  'originalReceiptNo': '0000770007',
  'originalInvoiceDate': '2026-12-01T00:00:00.000Z',
  'originalSaleReference': 'T-7',
  'customerName': 'ACME Trading',
  'terminalId': null,
  'branchId': 1,
  'itemName': 'Synthetic item',
  'quantitySold': '2.0000',
  'quantityReturned': '0.0000',
  'eligibleQuantity': '2.0000',
  'itemCondition': 'good',
  'restock': false,
  'returnReason': 'Price corrected',
  'returnAmount': '112.00',
  'outputVatAmount': '12.00',
  'linkedRefundId': null,
  'linkedRefundRef': null,
  'creditMemoRef': null,
  'requestedById': 'u1',
  'approvedById': null,
  'approvalStatus': posting == 'posted' ? 'posted' : 'approved',
  'postingStatus': posting,
  'reversalJournalEntryId': null,
  'reversalJournalRef': null,
  'adjustmentDocumentId': posting == 'posted' ? 90 : null,
  'adjustmentDocumentNo': posting == 'posted' ? 'CM-000$id' : null,
  'originalNetAmount': '1000.00',
  'returnableAmount': '1120.00',
  'notes': null,
  'createdAt': '2026-12-02T01:00:00.000Z',
  'returnedAt': posting == 'posted'
      ? '2026-12-03T01:00:00.000Z'
      : '1970-01-01T00:00:00.000Z',
};

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access({
  bool admin = false,
  bool readOnly = false,
  String? role,
  bool client = false,
  Set<String> routes = const {'/dashboard', '/accounting/sales-invoice'},
}) {
  final facts = AccessFacts(
    allowedRoutes: routes,
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: admin,
    workspaceRole: role,
    isClientWorkspace: client,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

class _Share implements JsonSharePlatform {
  final shared = <({String path, String name, Uint8List bytes})>[];
  bool dismiss = false;
  bool fail = false;

  @override
  Future<bool> share(File file, String fileName, {Rect? origin}) async {
    shared.add((
      path: file.path,
      name: fileName,
      bytes: await file.readAsBytes(),
    ));
    if (fail) throw StateError('share failed');
    return !dismiss;
  }
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  int status = 200;
  bool offline = false;
  String contentType = 'application/json; charset=utf-8';
  List<int>? body;
  String invoiceStatus = 'posted';
  String origin = 'system_issued';
  String? posting = 'posted';
  String memoPosting = 'posted';

  /// The data requests only (not the screen's own reads).
  List<RequestOptions> get downloads => [
    for (final r in requests)
      if (RegExp(
        r'/invoice-json/|/invoice-audit/|/invoice-credits/\d+/json$',
      ).hasMatch(r.uri.path))
        r,
  ];

  static List<int> payload(String path) => utf8.encode(
    '${const JsonEncoder.withIndent('  ').convert({'format': 'test', 'path': path, 'number': 'INV/0017'})}\n',
  );

  ResponseBody _json(Object? data, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(data),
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
    requests.add(options);
    final path = options.uri.path;
    final data = RegExp(
      r'/invoice-json/\d+(/sales-data)?$|/invoice-audit/\d+$|/invoice-credits/\d+/json$',
    ).hasMatch(path);
    if (data) {
      if (offline) {
        throw DioException.connectionError(
          requestOptions: options,
          reason: 'offline',
        );
      }
      if (status != 200) {
        return _json({
          'message': 'Server words https://example.invalid/secret',
        }, status: status);
      }
      return ResponseBody.fromBytes(
        Uint8List.fromList(body ?? payload(path)),
        200,
        headers: {
          Headers.contentTypeHeader: [contentType],
          'content-disposition': ['attachment; filename="../../evil.json"'],
        },
      );
    }
    if (RegExp(r'/invoices/\d+$').hasMatch(path)) {
      return _json(
        _invoice(
          int.parse(options.uri.pathSegments.last),
          status: invoiceStatus,
          origin: origin,
          posting: posting,
        ),
      );
    }
    if (path.endsWith('/accounting/documents')) {
      return _json({'documents': <Object?>[]});
    }
    if (path.endsWith('/invoice-credits/refunds')) return _json(<Object?>[]);
    if (path.endsWith('/invoice-credits')) {
      return _json([_memo(5, posting: memoPosting)]);
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  group('visibility (web parity, canExportJson)', () {
    InvoiceDetail detail({
      String status = 'posted',
      String origin = 'system_issued',
      String? posting = 'posted',
    }) => parseInvoiceDetail(
      _invoice(1, status: status, origin: origin, posting: posting),
    );

    test('posted, paid, partly paid and refunded invoices offer it', () {
      for (final status in ['posted', 'paid', 'partially_paid', 'refunded']) {
        expect(canDownloadInvoiceData(detail(status: status)), isTrue);
      }
      // A server that does not send postingStatus: as on the web.
      expect(canDownloadInvoiceData(detail(posting: null)), isTrue);
    });

    test('drafts, historical records, voided and unposted ones do not', () {
      expect(canDownloadInvoiceData(detail(status: 'draft')), isFalse);
      expect(canDownloadInvoiceData(detail(status: 'voided')), isFalse);
      expect(canDownloadInvoiceData(detail(status: 'cancelled')), isFalse);
      expect(canDownloadInvoiceData(detail(origin: 'historical')), isFalse);
      expect(canDownloadInvoiceData(detail(posting: 'not_posted')), isFalse);
    });

    test('the audit history needs an administrator with write authority', () {
      expect(_access(admin: true).can(Capability.invoiceAuditDownload), isTrue);
      expect(_access().can(Capability.invoiceAuditDownload), isFalse);
      expect(
        _access(
          admin: true,
          readOnly: true,
        ).can(Capability.invoiceAuditDownload),
        isFalse,
      );
      expect(
        _access(
          role: 'viewer',
          client: true,
          readOnly: true,
        ).can(Capability.invoiceAuditDownload),
        isFalse,
      );
      expect(
        _access(
          role: 'administrator',
          client: true,
        ).can(Capability.invoiceAuditDownload),
        isTrue,
      );
    });

    test('no label matches the gated "Export JSON" wording (REL-1)', () {
      final banned = RegExp('Export JSON|BIR', caseSensitive: false);
      for (final kind in DataDownloadKind.values) {
        expect(banned.hasMatch(kind.label), isFalse, reason: kind.label);
        expect(banned.hasMatch(kind.busyLabel), isFalse);
        for (final outcome in DataDownloadOutcome.values) {
          final message = dataDownloadMessage(kind, outcome) ?? '';
          expect(banned.hasMatch(message), isFalse);
          expect(message, isNot(contains('http')));
        }
      }
    });
  });

  group('file name and content checks', () {
    test('the app builds the name from the number, never a header', () {
      expect(
        dataDownloadFileName(DataDownloadKind.invoiceJson, 'INV/0017', 1),
        'invoice-INV-0017.json',
      );
      expect(
        dataDownloadFileName(DataDownloadKind.salesData, '../../x', 1),
        'sales-data-------x.json',
      );
      expect(
        dataDownloadFileName(DataDownloadKind.auditHistory, '0001', 1),
        'invoice-audit-0001.json',
      );
      expect(
        dataDownloadFileName(DataDownloadKind.creditMemoJson, 'CM-0005', 5),
        'credit-memo-CM-0005.json',
      );
      expect(
        dataDownloadFileName(DataDownloadKind.creditMemoJson, '//', 5),
        'credit-memo-5.json',
      );
      expect(
        dataDownloadFileName(DataDownloadKind.invoiceJson, 'A' * 300, 1),
        'invoice-${'A' * 100}.json',
      );
    });

    test('only strict UTF-8 holding one JSON object passes', () {
      expect(isJsonObject(Uint8List.fromList(utf8.encode('{"a":1}'))), isTrue);
      expect(isJsonObject(Uint8List.fromList(utf8.encode('[1]'))), isFalse);
      expect(isJsonObject(Uint8List.fromList(utf8.encode('{"a":'))), isFalse);
      expect(isJsonObject(Uint8List.fromList([0x7b, 0xff, 0x7d])), isFalse);
      expect(isJsonObject(Uint8List(0)), isFalse);
    });
  });

  group('downloader', () {
    late _Server server;
    late _Share share;
    late Directory dir;

    setUp(() {
      server = _Server();
      share = _Share();
      dir = Directory.systemTemp.createTempSync('inv15-download');
    });
    tearDown(() => dir.deleteSync(recursive: true));

    Future<DataDownloadOutcome> run(
      DataDownloadKind kind, {
      int id = 1,
      String number = 'INV/0017',
      bool Function()? stillCurrent,
    }) =>
        DataDownloader(
          dio: Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
          platform: share,
          directory: (_) async => dir,
        ).run(
          workspace: _workspace,
          request: DataDownloadRequest(kind: kind, id: id, number: number),
          stillCurrent: stillCurrent ?? () => true,
        );

    test('each export asks its own endpoint once and shares the exact '
        'bytes under the app-built name; the file is deleted', () async {
      final cases = {
        DataDownloadKind.invoiceJson: (
          'GET',
          '/v1/invoice-json/1',
          'invoice-INV-0017.json',
        ),
        DataDownloadKind.salesData: (
          'GET',
          '/v1/invoice-json/1/sales-data',
          'sales-data-INV-0017.json',
        ),
        DataDownloadKind.auditHistory: (
          'POST',
          '/v1/invoice-audit/1',
          'invoice-audit-INV-0017.json',
        ),
      };
      for (final MapEntry(key: kind, value: (method, path, name))
          in cases.entries) {
        server.requests.clear();
        share.shared.clear();
        expect(await run(kind), DataDownloadOutcome.shared, reason: '$kind');
        final request = server.requests.single;
        expect(request.method, method);
        expect(request.uri.path, endsWith(path));
        expect(request.headers['Cache-Control'], 'no-store');
        final sent = share.shared.single;
        expect(sent.name, name);
        expect(sent.bytes, _Server.payload(request.uri.path));
        expect(File(sent.path).existsSync(), isFalse);
        expect(dir.listSync(), isEmpty);
      }
      expect(
        await run(DataDownloadKind.creditMemoJson, id: 5, number: 'CM-0005'),
        DataDownloadOutcome.shared,
      );
      expect(
        server.requests.last.uri.path,
        endsWith('/invoice-credits/5/json'),
      );
      expect(share.shared.last.name, 'credit-memo-CM-0005.json');
    });

    test('the audit history POST carries no Idempotency-Key and is not a '
        'registered write', () async {
      final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
        ..httpClientAdapter = server
        ..interceptors.add(IdempotencyInterceptor());
      await DataDownloader(
        dio: dio,
        platform: share,
        directory: (_) async => dir,
      ).run(
        workspace: _workspace,
        request: const DataDownloadRequest(
          kind: DataDownloadKind.auditHistory,
          id: 1,
          number: '1',
        ),
        stillCurrent: () => true,
      );
      final request = server.requests.single;
      expect(request.method, 'POST');
      expect(request.headers.containsKey('Idempotency-Key'), isFalse);
      expect(request.extra.containsKey(idempotencyKeyExtra), isFalse);
      expect(request.extra.containsKey(writeOperationExtra), isFalse);
      expect(request.data, isNull);
    });

    test('403 and 404 are denied, 409 needs review; no file, no server '
        'words', () async {
      for (final status in [403, 404]) {
        server.status = status;
        expect(
          await run(DataDownloadKind.invoiceJson),
          DataDownloadOutcome.denied,
        );
      }
      server.status = 409;
      expect(await run(DataDownloadKind.salesData), DataDownloadOutcome.review);
      server.status = 500;
      expect(
        await run(DataDownloadKind.invoiceJson),
        DataDownloadOutcome.failed,
      );
      expect(share.shared, isEmpty);
      expect(dir.listSync(), isEmpty);
      for (final kind in DataDownloadKind.values) {
        for (final outcome in DataDownloadOutcome.values) {
          expect(
            dataDownloadMessage(kind, outcome) ?? '',
            isNot(contains('Server words')),
          );
        }
      }
      expect(
        dataDownloadMessage(
          DataDownloadKind.salesData,
          DataDownloadOutcome.review,
        ),
        'This invoice’s saved data needs review before it can be downloaded. '
        'No file was made.',
      );
    });

    test('offline: nothing written', () async {
      server.offline = true;
      expect(
        await run(DataDownloadKind.invoiceJson),
        DataDownloadOutcome.offline,
      );
      expect(share.shared, isEmpty);
      expect(dir.listSync(), isEmpty);
    });

    test('paused writes (WSP-4) say so; nothing sent again', () async {
      final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
        ..httpClientAdapter = server
        ..interceptors.add(ContextGenerationInterceptor()..writesPaused = true);
      final outcome =
          await DataDownloader(
            dio: dio,
            platform: share,
            directory: (_) async => dir,
          ).run(
            workspace: _workspace,
            request: const DataDownloadRequest(
              kind: DataDownloadKind.auditHistory,
              id: 1,
              number: '1',
            ),
            stillCurrent: () => true,
          );
      expect(outcome, DataDownloadOutcome.paused);
      expect(server.requests, isEmpty);
    });

    test('anything but UTF-8 JSON is never shared', () async {
      server.contentType = 'text/html';
      expect(
        await run(DataDownloadKind.invoiceJson),
        DataDownloadOutcome.unsafe,
      );
      server
        ..contentType = 'application/json'
        ..body = [0x7b, 0xff, 0x7d];
      expect(
        await run(DataDownloadKind.invoiceJson),
        DataDownloadOutcome.unsafe,
      );
      server.body = utf8.encode('<html>');
      expect(
        await run(DataDownloadKind.invoiceJson),
        DataDownloadOutcome.unsafe,
      );
      expect(share.shared, isEmpty);
      expect(dir.listSync(), isEmpty);
    });

    test('a dismissed sheet is not an error; a share failure leaves no '
        'file', () async {
      share.dismiss = true;
      expect(
        await run(DataDownloadKind.invoiceJson),
        DataDownloadOutcome.dismissed,
      );
      share
        ..dismiss = false
        ..fail = true;
      expect(
        await run(DataDownloadKind.invoiceJson),
        DataDownloadOutcome.failed,
      );
      expect(dir.listSync(), isEmpty);
    });

    test('a workspace switch meanwhile drops the answer', () async {
      expect(
        await run(DataDownloadKind.invoiceJson, stillCurrent: () => false),
        DataDownloadOutcome.discarded,
      );
      expect(share.shared, isEmpty);
      expect(dir.listSync(), isEmpty);
    });

    test('stale files from an interrupted download are cleared', () async {
      File('${dir.path}/old.json').writeAsStringSync('{}');
      expect(
        await run(DataDownloadKind.invoiceJson),
        DataDownloadOutcome.shared,
      );
      expect(dir.listSync(), isEmpty);
    });

    test('no gated operation and no BIR preview path is ever asked for '
        '(REL-1)', () async {
      for (final kind in DataDownloadKind.values) {
        await run(kind);
      }
      for (final request in server.requests) {
        expect(
          gatedOperationFor(request.method, request.uri.path),
          isNull,
          reason: request.uri.path,
        );
        expect(request.uri.path, isNot(contains('eis-preview')));
        expect(request.uri.path, isNot(contains('bir-eis')));
      }
    });
  });

  group('screens', () {
    late _Server server;
    late _Share share;
    late Directory dir;

    setUp(() {
      server = _Server();
      share = _Share();
      dir = Directory.systemTemp.createTempSync('inv15-screen');
    });
    tearDown(() => dir.deleteSync(recursive: true));

    Future<void> pump(
      WidgetTester tester, {
      String location = '/invoices/1',
      Access? access,
    }) async {
      tester.view.physicalSize = const Size(800, 4000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith((ref) async => access ?? _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace),
          jsonSharePlatformProvider.overrideWithValue(share),
          csvExportDirectoryProvider.overrideWithValue((_) async => dir),
          pdfPlatformProvider.overrideWithValue(const _NoPdf()),
          workspaceCacheStoreProvider.overrideWith(
            (ref) => throw UnsupportedError('no cache'),
          ),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: location,
        routes: [
          GoRoute(
            path: '/invoices/:id',
            builder: (context, state) => Scaffold(
              body: InvoiceDetailScreen(
                id: int.parse(state.pathParameters['id']!),
              ),
            ),
          ),
          GoRoute(
            path: '/credit-memos/invoices/:id/memos/:memo',
            builder: (context, state) => Scaffold(
              body: CreditMemoDetailScreen(
                invoiceId: int.parse(state.pathParameters['id']!),
                memoId: int.parse(state.pathParameters['memo']!),
              ),
            ),
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();
    }

    Future<void> tap(WidgetTester tester, String label) async {
      await tester.runAsync(() async {
        await tester.ensureVisible(find.text(label));
        await tester.tap(find.text(label));
        await tester.pump();
        for (
          var i = 0;
          i < 250 && find.textContaining('Preparing').evaluate().isNotEmpty;
          i++
        ) {
          await Future<void>.delayed(const Duration(milliseconds: 20));
          await tester.pump();
        }
      });
      await tester.pumpAndSettle();
    }

    testWidgets('INV-15: a posted invoice offers its JSON and sales data; '
        'the audit history only to an administrator', (tester) async {
      await pump(tester);
      expect(find.text('Data downloads'), findsOneWidget);
      expect(find.text('Download invoice data (JSON)'), findsOneWidget);
      expect(find.text('Download sales data (JSON)'), findsOneWidget);
      expect(find.text('Download audit history (JSON)'), findsNothing);
      expect(server.downloads, isEmpty, reason: 'nothing asked until a tap');
    });

    testWidgets('INV-15: an administrator also gets the audit history', (
      tester,
    ) async {
      await pump(tester, access: _access(admin: true));
      expect(find.text('Download audit history (JSON)'), findsOneWidget);
      await tap(tester, 'Download audit history (JSON)');
      expect(server.downloads.single.method, 'POST');
      expect(share.shared.single.name, 'invoice-audit-INV-0017.json');
      expect(dir.listSync(), isEmpty);
    });

    testWidgets('INV-15: a tap shares the file; a refusal shows a fixed '
        'message', (tester) async {
      await pump(tester);
      await tap(tester, 'Download invoice data (JSON)');
      expect(share.shared.single.name, 'invoice-INV-0017.json');
      server.status = 409;
      await tap(tester, 'Download sales data (JSON)');
      expect(find.textContaining('saved data needs review'), findsOneWidget);
      server.status = 403;
      await tap(tester, 'Download invoice data (JSON)');
      expect(
        find.text(
          'This invoice’s data isn’t available to your account in this '
          'workspace. No file was made.',
        ),
        findsOneWidget,
      );
      expect(find.textContaining('Server words'), findsNothing);
      expect(share.shared, hasLength(1));
    });

    testWidgets('INV-15: offline says so; nothing is shared', (tester) async {
      server.offline = true;
      await pump(tester);
      await tap(tester, 'Download invoice data (JSON)');
      expect(
        find.text('No connection. Check it and try again. No file was made.'),
        findsOneWidget,
      );
      expect(share.shared, isEmpty);
    });

    for (final (label, setUpServer) in <(String, void Function(_Server))>[
      ('a draft', (s) => s.invoiceStatus = 'draft'),
      ('a historical record', (s) => s.origin = 'historical'),
      ('a voided invoice', (s) => s.invoiceStatus = 'voided'),
      ('an unposted invoice', (s) => s.posting = 'not_posted'),
    ]) {
      testWidgets('INV-15: $label offers no data downloads', (tester) async {
        setUpServer(server);
        await pump(tester, access: _access(admin: true));
        expect(find.text('Data downloads'), findsNothing);
        expect(find.textContaining('(JSON)'), findsNothing);
      });
    }

    testWidgets('CRD-7: a posted memo offers its JSON', (tester) async {
      await pump(tester, location: '/credit-memos/invoices/7/memos/5');
      expect(find.text('Download credit memo data (JSON)'), findsOneWidget);
      await tap(tester, 'Download credit memo data (JSON)');
      expect(
        server.downloads.single.uri.path,
        endsWith('/invoice-credits/5/json'),
      );
      expect(share.shared.single.name, 'credit-memo-CM-0005.json');
      expect(dir.listSync(), isEmpty);
    });

    testWidgets('CRD-7: an unposted memo has no JSON', (tester) async {
      server.memoPosting = 'not_posted';
      await pump(tester, location: '/credit-memos/invoices/7/memos/5');
      expect(find.text('Download credit memo data (JSON)'), findsNothing);
    });

    testWidgets('CRD-7: with the official-receipt grant alone it is still '
        'offered (credit.memo.view)', (tester) async {
      await pump(
        tester,
        location: '/credit-memos/invoices/7/memos/5',
        access: _access(
          routes: const {'/accounting/sales-invoice-official-receipt'},
        ),
      );
      expect(find.text('Download credit memo data (JSON)'), findsOneWidget);
    });
  });
}

class _NoPdf implements PdfPlatform {
  const _NoPdf();

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
