// INV-2: invoice detail and saved PDF versions.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

const _v1 = '6f1b6a8e-1d2c-4a5b-9c3d-000000000001';
const _v2 = '6f1b6a8e-1d2c-4a5b-9c3d-000000000002';
const _v3 = '6f1b6a8e-1d2c-4a5b-9c3d-000000000003';
const _v4 = '6f1b6a8e-1d2c-4a5b-9c3d-000000000004';

Map<String, Object?> _detail(
  int id, {
  String status = 'posted',
  String origin = 'system_issued',
  String? manual,
  int lines = 2,
}) => {
  'id': id,
  'invoiceNo': '000077000$id',
  'primaryDocumentNo': '000077000$id',
  'receiptNo': 'R-$id',
  'documentLabel': 'Sales Invoice',
  'transactionDate': '2026-11-15',
  'dueDate': null,
  'status': status,
  'paymentStatus': 'unpaid',
  'recordOrigin': origin,
  'manualSerial': manual,
  'customerId': 3,
  'sourceCustomerName': origin == 'historical' ? 'Old Buyer Co.' : null,
  'grossAmount': '12345678901234567890.10',
  'discountAmount': '0.00',
  'outputVatAmount': '120.00',
  'netAmount': '1000.00',
  'withholdingTax': '0.00',
  'totalAmountDue': '1120.00',
  'amountPaid': '0.00',
  'balanceDue': '1120.00',
  'lineItems': [
    for (var n = 1; n <= lines; n++)
      {
        'id': n,
        'lineNo': n,
        'description': 'Item $n',
        'quantity': '1.0000',
        'unitPrice': '500.00',
        'netAmount': '500.00',
        'discountAmount': '0.00',
        'grossAmount': '560.00',
        'vatAmount': '60.00',
      },
  ],
};

Map<String, Object?> _doc(
  String id, {
  String status = 'ready',
  String event = 'invoice_posted',
  String createdAt = '2026-11-15T02:05:00.000Z',
  String? error,
  String kind = 'invoice',
}) => {
  'id': id,
  'kind': kind,
  'event': event,
  'status': status,
  'documentNumber': '0000770001',
  'invoiceId': 1,
  'paymentId': null,
  'createdAt': createdAt,
  'readyAt': status == 'ready' ? createdAt : null,
  'attempts': error == null ? 0 : 3,
  'lastErrorCode': error,
  'retention': null,
};

/// Bytes that start like a PDF; the fake platform never parses them.
Uint8List _pdf(String tag) => Uint8List.fromList(utf8.encode('%PDF-1.4 $tag'));

Workspace _workspace() => const Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access({bool register = true}) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', if (register) '/accounting/sales-invoice'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

DioException _bad(int status, [Object? body]) {
  final options = RequestOptions(path: '/x');
  return DioException(
    requestOptions: options,
    type: DioExceptionType.badResponse,
    response: Response(requestOptions: options, statusCode: status, data: body),
  );
}

void main() {
  group('saved facts', () {
    test('amounts stay decimal strings; numbers keep leading zeros', () {
      final invoice = parseInvoiceDetail(_detail(1));
      expect(invoice.number, '0000770001');
      expect(invoice.gross, '12345678901234567890.10');
      expect(invoice.lines.map((l) => l.netAmount), ['500.00', '500.00']);
      expect(invoice.date?.toIso(), '2026-11-15');
      expect(invoice.source, InvoiceSource.electronic);
      expect(invoice.isDraft, isFalse);
    });

    test('source follows the register rule', () {
      expect(
        parseInvoiceDetail(_detail(3, origin: 'historical')).source,
        InvoiceSource.historical,
      );
      expect(
        parseInvoiceDetail(_detail(4, manual: 'MS-1')).source,
        InvoiceSource.manual,
      );
      expect(
        parseInvoiceDetail(_detail(5, status: 'draft')).source,
        InvoiceSource.draft,
      );
      expect(
        parseInvoiceDetail(_detail(3, origin: 'historical')).buyer,
        'Old Buyer Co.',
      );
    });

    test('a number for money, or a malformed line, is refused', () {
      for (final bad in [
        {..._detail(1), 'totalAmountDue': 1120.0},
        {..._detail(1), 'lineItems': null},
        {
          ..._detail(1),
          'lineItems': [
            {
              'lineNo': 1,
              'quantity': 1,
              'unitPrice': '1.00',
              'netAmount': '1.00',
            },
          ],
        },
        {..._detail(1), 'id': '1'},
        'nope',
      ]) {
        expect(
          () => parseInvoiceDetail(bad),
          throwsA(isA<MalformedDocument>()),
        );
      }
    });
  });

  group('saved versions', () {
    test('AC3: ready, pending and failed are document statuses, in the server '
        'order (RON-420)', () {
      final versions = parseSavedDocuments({
        'documents': [
          _doc(
            _v2,
            event: 'invoice_qr_updated',
            createdAt: '2026-11-16T01:00:00.000Z',
          ),
          _doc(_v1),
          _doc(_v3, status: 'pending', createdAt: '2026-11-17T00:00:00.000Z'),
          _doc(
            _v4,
            status: 'pending',
            error: 'RENDER_FAILED',
            createdAt: '2026-11-18T00:00:00.000Z',
          ),
          _doc('6f1b6a8e-1d2c-4a5b-9c3d-000000000009', kind: 'payment'),
        ],
      });
      expect(versions.map((v) => v.id), [_v2, _v1, _v3, _v4]); // RON-420
      expect(versions.map((v) => v.status), [
        DocumentStatus.ready,
        DocumentStatus.ready,
        DocumentStatus.pending,
        DocumentStatus.failed,
      ]);
      expect(versions.first.event, 'invoice_qr_updated'); // RON-420
    });

    test('an unknown status or a bad id is refused, never guessed', () {
      for (final bad in [
        {
          'documents': [_doc(_v1, status: 'processing')],
        },
        {
          'documents': [_doc('../../etc/passwd')],
        },
        {'documents': 'x'},
        [],
      ]) {
        expect(
          () => parseSavedDocuments(bad),
          throwsA(isA<MalformedDocument>()),
        );
      }
    });

    test('read failures are classified by the server code, not its text', () {
      Map<String, Object?> nest(String code) => {
        'success': false,
        'error': {
          'code': 'SERVICE_UNAVAILABLE',
          'message': 'anything',
          'details': {'code': code},
        },
      };
      expect(
        documentReadFailureOf(_bad(503, nest('DOCUMENT_PDF_PENDING'))),
        DocumentReadFailure.pending,
      );
      expect(
        documentReadFailureOf(
          _bad(503, utf8.encode(jsonEncode(nest('DOCUMENT_PDF_UNAVAILABLE')))),
        ),
        DocumentReadFailure.unavailable,
        reason: 'a bytes request gets its error body as bytes',
      );
      expect(
        documentReadFailureOf(_bad(503, nest('DOCUMENT_PDF_INTEGRITY_FAILED'))),
        DocumentReadFailure.integrity,
      );
      expect(documentReadFailureOf(_bad(403)), DocumentReadFailure.denied);
      expect(documentReadFailureOf(_bad(404)), DocumentReadFailure.denied);
      expect(
        documentReadFailureOf(_bad(503, {'message': 'DOCUMENT_PDF_PENDING'})),
        DocumentReadFailure.other,
      );
    });
  });

  group('requests', () {
    late _Server server;
    setUp(() => server = _Server());

    ProviderContainer container({Access? access, WorkspaceCacheStore? store}) {
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith((ref) async => access ?? _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
          if (store != null)
            workspaceCacheStoreProvider.overrideWithValue(store),
        ],
      );
      addTearDown(c.dispose);
      return c;
    }

    test('AC1: facts from salesInvoices.get, versions from the archive, '
        'never stored by HTTP caches', () async {
      final c = container();
      await (c..listen(invoiceDetailProvider(1), (_, _) {})).read(
        invoiceDetailProvider(1).future,
      );
      await (c..listen(invoiceDocumentsProvider(1), (_, _) {})).read(
        invoiceDocumentsProvider(1).future,
      );
      expect(server.requests.map((r) => r.uri.path), [
        '/api/v1/sales-invoice-official-receipt/invoices/1',
        '/api/v1/accounting/documents',
      ]);
      expect(server.requests.last.uri.queryParameters, {'invoiceId': '1'});
      expect(
        server.requests.every((r) => r.headers['Cache-Control'] == 'no-store'),
        isTrue,
      );
    });

    test('AC2: content is the server bytes, exactly', () async {
      final c = container();
      final pdf = await (c..listen(savedPdfProvider(_v1), (_, _) {})).read(
        savedPdfProvider(_v1).future,
      );
      expect(
        server.requests.single.uri.path,
        '/api/v1/accounting/documents/$_v1/content',
      );
      expect(pdf.bytes, server.content[_v1]);
      expect(pdf.fromCache, isFalse);
    });

    test('AC5: the draft preview is the server render (POST {id})', () async {
      final c = container();
      final bytes = await (c..listen(draftPdfProvider(5), (_, _) {})).read(
        draftPdfProvider(5).future,
      );
      final request = server.requests.single;
      expect(request.method, 'POST');
      expect(request.uri.path, '/api/v1/accounting/invoice-pdf');
      expect(request.data, {'id': 5});
      expect(bytes, server.draft);
    });

    test('a response that is not a PDF is refused', () async {
      server.content[_v1] = Uint8List.fromList(utf8.encode('<html>'));
      final c = container();
      await expectLater(
        (c..listen(savedPdfProvider(_v1), (_, _) {})).read(
          savedPdfProvider(_v1).future,
        ),
        throwsA(isA<MalformedDocument>()),
      );
    });

    test('without invoice.register.view nothing is asked or shown', () async {
      final c = container(access: _access(register: false));
      await expectLater(
        (c..listen(invoiceDetailProvider(1), (_, _) {})).read(
          invoiceDetailProvider(1).future,
        ),
        throwsA(isA<Object>()),
      );
      expect(server.requests, isEmpty);
    });

    group('PDF cache (WSP-2)', () {
      late Directory root;
      late WorkspaceCacheStore store;

      setUp(() async {
        root = await Directory.systemTemp.createTemp('inv2-');
        FlutterSecureStorage.setMockInitialValues({});
        store = WorkspaceCacheStore(
          root: () async => root,
          keys: SecureStorageService(),
          currentGeneration: () => 0,
          requireCipher: false,
        );
      });

      tearDown(() async {
        await store.close();
        if (await root.exists()) await root.delete(recursive: true);
      });

      Future<File> kept() async => File(
        '${(await store.pdfDirectory(CacheContext.of(_workspace()))).path}/$_v1.pdf',
      );

      test('offline: the kept copy shows, marked', () async {
        await (container(store: store)
              ..listen(savedPdfProvider(_v1), (_, _) {}))
            .read(savedPdfProvider(_v1).future);
        expect(await (await kept()).exists(), isTrue);
        server.offline = true;
        final pdf =
            await (container(store: store)
                  ..listen(savedPdfProvider(_v1), (_, _) {}))
                .read(savedPdfProvider(_v1).future);
        expect(pdf.fromCache, isTrue);
        expect(pdf.bytes, server.content[_v1]);
      });

      for (final status in [403, 404]) {
        test('AC4: a refusal ($status) deletes the kept copy and shows '
            'nothing', () async {
          await (container(store: store)
                ..listen(savedPdfProvider(_v1), (_, _) {}))
              .read(savedPdfProvider(_v1).future);
          server.contentStatus = status;
          await expectLater(
            (container(store: store)..listen(savedPdfProvider(_v1), (_, _) {}))
                .read(savedPdfProvider(_v1).future),
            throwsA(isA<DioException>()),
          );
          expect(await (await kept()).exists(), isFalse);
        });
      }

      test('a pending PDF is not served from a kept copy', () async {
        await (container(store: store)
              ..listen(savedPdfProvider(_v1), (_, _) {}))
            .read(savedPdfProvider(_v1).future);
        server.contentStatus = 503;
        await expectLater(
          (container(store: store)..listen(savedPdfProvider(_v1), (_, _) {}))
              .read(savedPdfProvider(_v1).future),
          throwsA(isA<DioException>()),
        );
      });
    });
  });

  group('screen', () {
    late _Server server;
    late _FakePlatform platform;

    setUp(() {
      server = _Server();
      platform = _FakePlatform();
    });

    Future<GoRouter> pump(
      WidgetTester tester, {
      String location = '/invoices/1',
      Access? access,
      Size size = const Size(800, 3000),
      double textScale = 1,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith((ref) async => access ?? _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
          pdfPlatformProvider.overrideWithValue(platform),
          // No disk in widget tests; the cache path is covered above.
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
                buyerHint: 'ACME Trading',
              ),
            ),
          ),
          GoRoute(
            path: '/invoices/:id/documents/:doc',
            builder: (context, state) => PdfViewerScreen.saved(
              invoiceId: int.parse(state.pathParameters['id']!),
              documentId: state.pathParameters['doc']!,
            ),
          ),
          GoRoute(
            path: '/invoices/:id/draft-pdf',
            builder: (context, state) => PdfViewerScreen.draft(
              invoiceId: int.parse(state.pathParameters['id']!),
            ),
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
      return router;
    }

    // RON-420: the page shows one saved PDF's status, not every version.
    testWidgets('AC1, AC3: saved facts, and the PDF’s own document status '
        'apart from the invoice status', (tester) async {
      server.qrStatus = 'pending';
      await pump(tester);
      expect(find.text('Invoice 0000770001'), findsOneWidget);
      expect(find.text('Sales Invoice'), findsOneWidget);
      expect(find.text('Invoice: Posted'), findsOneWidget);
      expect(find.text('ACME Trading'), findsOneWidget);
      expect(find.text('₱12,345,678,901,234,567,890.10'), findsOneWidget);
      // RON-420
      expect(
        find.text('The saved invoice PDF is being prepared.'),
        findsOneWidget,
      );
      expect(find.text('PDF preparation failed'), findsNothing);
    });

    testWidgets('AC2: the ready PDF opens every page, with share and print', (
      tester,
    ) async {
      final router = await pump(tester);
      await tester.tap(find.text('View PDF')); // RON-420
      await tester.pumpAndSettle();
      expect(router.state.matchedLocation, '/invoices/1/documents/$_v2');
      expect(platform.rendered.single, server.content[_v2]);
      expect(find.bySemanticsLabel('Page 1 of 3'), findsOneWidget);
      expect(find.bySemanticsLabel('Page 3 of 3'), findsOneWidget);
      await tester.tap(find.byTooltip('Share or save'));
      await tester.tap(find.byTooltip('Print'));
      expect(platform.shared.single, server.content[_v2]);
      expect(platform.printed.single, server.content[_v2]);
    });

    testWidgets('a PDF being prepared does not open', (tester) async {
      server.qrStatus = 'pending'; // RON-420
      final router = await pump(tester);
      await tester.tap(find.text('View PDF'), warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(router.state.matchedLocation, '/invoices/1');
      expect(
        server.requests.where((r) => r.uri.path.endsWith('/content')),
        isEmpty,
      );
    });

    testWidgets('AC4: a refused version shows denied and renders nothing', (
      tester,
    ) async {
      server.contentStatus = 403;
      await pump(tester, location: '/invoices/1/documents/$_v1');
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(platform.rendered, isEmpty);
      expect(find.byTooltip('Print'), findsNothing);
    });

    for (final status in [403, 404]) {
      testWidgets('AC4: an invoice the server refuses ($status) shows denied', (
        tester,
      ) async {
        server.detailStatus = status;
        await pump(tester);
        expect(find.text('You don’t have access'), findsOneWidget);
        expect(find.textContaining('₱'), findsNothing);
      });
    }

    testWidgets('AC4: the archive refusing the list shows denied there', (
      tester,
    ) async {
      server.listStatus = 403;
      await pump(tester);
      expect(find.text('Invoice 0000770001'), findsOneWidget);
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(find.textContaining('PDF preparation'), findsNothing); // RON-420
    });

    testWidgets('a pending PDF opened by link says so, with retry; never '
        'a failed posting', (tester) async {
      server.contentStatus = 503;
      await pump(tester, location: '/invoices/1/documents/$_v3');
      expect(find.text('PDF being prepared'), findsOneWidget);
      expect(find.textContaining('The record is saved'), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);
      expect(find.textContaining('anything'), findsNothing);
    });

    testWidgets('AC5: a draft has no versions; its preview is the server '
        'render, labelled and with every page', (tester) async {
      server.detailStatusValue = 'draft';
      platform.pageCount = 4;
      await pump(tester, location: '/invoices/5');
      expect(find.text('Saved PDF versions'), findsNothing);
      expect(
        server.requests.where((r) => r.uri.path.endsWith('/documents')),
        isEmpty,
      );
      await tester.tap(find.text('Preview draft PDF'));
      await tester.pumpAndSettle();
      expect(find.text(draftNotIssued), findsOneWidget);
      expect(platform.rendered.single, server.draft);
      expect(find.bySemanticsLabel('Page 1 of 4'), findsOneWidget);
    });

    testWidgets('without invoice.register.view: denied, nothing asked', (
      tester,
    ) async {
      await pump(tester, access: _access(register: false));
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(server.requests, isEmpty);
    });

    testWidgets('a long invoice: its saved PDFs come before its lines', (
      tester,
    ) async {
      server.lineCount = 60;
      await pump(tester, size: const Size(400, 900));
      expect(find.text('View PDF').hitTestable(), findsOneWidget); // RON-420
      // RON-420: without the versions list the lines start on the first screen.
      expect(
        tester.getBottomLeft(find.text('View PDF')).dy,
        lessThan(tester.getTopLeft(find.text('Lines (60)')).dy),
      );
    });

    testWidgets('narrow phone at 200% text: no overflow', (tester) async {
      await pump(tester, size: const Size(360, 4000), textScale: 2);
      expect(tester.takeException(), isNull);
      expect(find.text('View PDF'), findsOneWidget); // RON-420
    });

    testWidgets('320 px wide at 200% text: detail and viewer do not overflow', (
      tester,
    ) async {
      await pump(tester, size: const Size(320, 6000), textScale: 2);
      expect(tester.takeException(), isNull);
      expect(find.text('View PDF'), findsOneWidget); // RON-420
      await tester.tap(find.text('View PDF')); // RON-420
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.byTooltip('Share or save'), findsOneWidget);
      expect(find.byTooltip('Print'), findsOneWidget);
    });

    // Whether Tab (a hardware keyboard) moves focus onto the control showing
    // [target], within [presses] presses.
    Future<bool> tabReaches(WidgetTester tester, Finder target) async {
      for (var i = 0; i < 40; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        if (focused == null) continue;
        final node = find.byElementPredicate((e) => e == focused);
        // The control holds the target (a tile's text), or the target wraps
        // the control (an IconButton's tooltip).
        final inFocus = find.descendant(of: node, matching: target);
        final around = find.ancestor(of: node, matching: target);
        if (inFocus.evaluate().isNotEmpty || around.evaluate().isNotEmpty) {
          return true;
        }
      }
      return false;
    }

    testWidgets('Tab reaches View PDF, then share and print in the viewer', (
      tester,
    ) async {
      await pump(tester);
      expect(await tabReaches(tester, find.text('View PDF')), isTrue);
      await tester.tap(find.text('View PDF')); // RON-420
      await tester.pumpAndSettle();
      expect(await tabReaches(tester, find.byTooltip('Share or save')), isTrue);
      expect(await tabReaches(tester, find.byTooltip('Print')), isTrue);
    });

    testWidgets('meets tap-target and label guidelines', (tester) async {
      final handle = tester.ensureSemantics();
      await pump(tester);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      handle.dispose();
    });
  });
}

class _FakePlatform implements PdfPlatform {
  final rendered = <Uint8List>[];
  final shared = <Uint8List>[];
  final printed = <Uint8List>[];
  int pageCount = 3;

  @override
  Stream<PdfPageImage> pages(Uint8List bytes) async* {
    rendered.add(bytes);
    for (var i = 0; i < pageCount; i++) {
      final recorder = ui.PictureRecorder();
      Canvas(recorder).drawRect(
        const Rect.fromLTWH(0, 0, 60, 84),
        Paint()..color = const Color(0xFFFFFFFF),
      );
      final image = await recorder.endRecording().toImage(60, 84);
      yield PdfPageImage(image, width: 60, height: 84);
    }
  }

  @override
  Future<void> share(Uint8List bytes, String filename) async =>
      shared.add(bytes);

  @override
  Future<void> print(Uint8List bytes, String name) async => printed.add(bytes);
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  final content = <String, Uint8List>{_v1: _pdf('v1'), _v2: _pdf('v2')};
  final draft = _pdf('draft');
  int detailStatus = 200;
  String detailStatusValue = 'posted';
  int lineCount = 2;
  int listStatus = 200;

  /// RON-420: the version "View PDF" opens, `ready` or `pending`.
  String qrStatus = 'ready';
  int contentStatus = 200;
  bool offline = false;

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  ResponseBody _bytes(Uint8List bytes) => ResponseBody.fromBytes(
    bytes,
    200,
    headers: {
      Headers.contentTypeHeader: ['application/pdf'],
    },
  );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    final path = options.uri.path;
    final refused = {
      'success': false,
      'error': {'code': 'FORBIDDEN', 'message': 'anything'},
    };
    if (RegExp(r'/invoices/\d+$').hasMatch(path)) {
      if (detailStatus != 200) return _json(refused, status: detailStatus);
      return _json(
        _detail(
          int.parse(options.uri.pathSegments.last),
          status: detailStatusValue,
          lines: lineCount,
        ),
      );
    }
    if (path.endsWith('/accounting/documents')) {
      if (listStatus != 200) return _json(refused, status: listStatus);
      return _json({
        'documents': [
          _doc(_v1),
          _doc(
            _v2,
            event: 'invoice_qr_updated',
            status: qrStatus,
            createdAt: '2026-11-16T01:00:00.000Z',
          ),
          _doc(_v3, status: 'pending', createdAt: '2026-11-17T00:00:00.000Z'),
          _doc(
            _v4,
            status: 'pending',
            error: 'RENDER_FAILED',
            createdAt: '2026-11-18T00:00:00.000Z',
          ),
        ],
      });
    }
    if (path.endsWith('/content')) {
      if (contentStatus == 503) {
        return _json({
          'success': false,
          'error': {
            'code': 'SERVICE_UNAVAILABLE',
            'message': 'anything',
            'details': {'code': 'DOCUMENT_PDF_PENDING'},
          },
        }, status: 503);
      }
      if (contentStatus != 200) return _json(refused, status: contentStatus);
      final id = options.uri.pathSegments[options.uri.pathSegments.length - 2];
      return _bytes(content[id]!);
    }
    if (path.endsWith('/accounting/invoice-pdf')) return _bytes(draft);
    return _json({'message': 'unexpected'}, status: 500);
  }

  @override
  void close({bool force = false}) {}
}
