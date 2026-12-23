// INV-1: browse and search the invoice register.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

Map<String, Object?> _invoice(
  int id, {
  String? invoiceNo,
  String source = 'electronic',
  String status = 'posted',
  String date = '2026-12-01',
  String? buyer = 'ACME Trading',
  int branchId = 1,
  String total = '1120.00',
  String balance = '0.00',
}) => {
  'id': id,
  'invoiceNo': invoiceNo ?? '00000$id',
  'primaryDocumentNo': invoiceNo ?? '00000$id',
  'receiptNo': 'R-$id',
  'transactionNo': 'T-$id',
  'transactionDate': date,
  'buyerName': buyer,
  'branchId': branchId,
  'status': status,
  'source': source,
  'recordOrigin': source == 'historical' ? 'historical' : 'system_issued',
  'manualSerial': source == 'manual' ? 'MS-$id' : null,
  'totalAmountDue': total,
  'balanceDue': balance,
};

Workspace _workspace({int? branchId = 1}) => Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: branchId,
  branchName: branchId == null ? 'All branches' : 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: branchId == null,
);

Access _access({
  bool register = true,
  bool readOnly = false,
  Set<String> extra = const {'/accounting/credit-memo'},
}) {
  final facts = AccessFacts(
    allowedRoutes: {
      '/dashboard',
      if (register) '/accounting/sales-invoice',
      ...extra,
    },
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
  group('rows and query', () {
    test(
      'numbers stay strings with leading zeros; amounts stay decimal strings',
      () {
        final row = parseRegisterRow(
          _invoice(
            7,
            invoiceNo: '0000123',
            total: '12345678901234567890.10',
            balance: '5.5',
          ),
        );
        expect(row.number, '0000123');
        expect(row.total, '12345678901234567890.10');
        expect(row.balance, '5.5');
        expect(row.date?.toIso(), '2026-12-01');
        expect(row.source, InvoiceSource.electronic);
      },
    );

    test(
      'a draft without a number says so, never a guess', // RON-418
      () {
        final row = parseRegisterRow({
          ..._invoice(8, source: 'draft', status: 'draft'),
          'invoiceNo': null,
          'primaryDocumentNo': 'DRAFT-8',
        });
        expect(row.number, 'No number yet');
      },
    );

    test('anything malformed is refused', () {
      for (final bad in [
        {..._invoice(1), 'totalAmountDue': 1120.0},
        {..._invoice(1), 'balanceDue': '1e3'},
        {..._invoice(1), 'source': 'paper'},
        {..._invoice(1), 'id': '1'},
      ]) {
        expect(() => parseRegisterRow(bad), throwsA(isA<MalformedRegister>()));
      }
      expect(
        () => parseRegisterPage({'rows': []}),
        throwsA(isA<MalformedRegister>()),
      );
    });

    test('filters become the register query; the cache key ignores paging', () {
      final filters = RegisterFilters(
        status: ReportStatus.posted,
        source: InvoiceSource.historical,
        from: BusinessDate.tryParse('2026-11-01'),
        to: BusinessDate.tryParse('2026-11-30'),
        search: ' acme ',
      );
      expect(filters.toQuery(limit: 25, offset: 50), {
        'limit': '25',
        'offset': '50',
        'status': 'posted',
        'source': 'historical',
        'from': '2026-11-01',
        'to': '2026-11-30',
        'search': 'acme',
      });
      expect(
        filters.cacheKey,
        'invoice-register?from=2026-11-01&search=acme&source=historical&status=posted&to=2026-11-30',
      );
      expect(const RegisterFilters().cacheKey, 'invoice-register?');
    });
  });

  group('row actions (AC3)', () {
    RegisterRow row(String source, {String status = 'posted'}) =>
        parseRegisterRow(_invoice(1, source: source, status: status));

    test(
      'an issued electronic invoice may offer credit, buyer link and email',
      () {
        final actions = registerRowActions(row('electronic'), _access());
        expect(actions.map((a) => a.$1.label), [
          'New credit memo', // RON-415
          'Share buyer link',
          'Email to buyer',
        ]);
        expect(
          actions.every((a) => a.$2 == ActionAvailability.enabled),
          isTrue,
        );
      },
    );

    test('draft, historical and paper rows offer none of them', () {
      expect(
        registerRowActions(row('draft', status: 'draft'), _access()),
        isEmpty,
      );
      expect(registerRowActions(row('historical'), _access()), isEmpty);
      expect(registerRowActions(row('manual'), _access()), isEmpty);
    });

    test('a void or cancelled electronic invoice offers none either', () {
      expect(
        registerRowActions(row('electronic', status: 'voided'), _access()),
        isEmpty,
      );
      expect(
        registerRowActions(row('electronic', status: 'cancelled'), _access()),
        isEmpty,
      );
    });

    test(
      'keys still decide: the invoice grant shows credit; read-only disables',
      () {
        // CRD-2 (approved by the user, Dec 11): credit.memo.request follows
        // the server's rule, write on an invoice grant; the credit-memo
        // grant no longer decides.
        expect(
          registerRowActions(
            row('electronic'),
            _access(extra: const {}),
          ).map((a) => a.$1.label),
          ['New credit memo', 'Share buyer link', 'Email to buyer'], // RON-415
        );
        expect(
          registerRowActions(
            row('electronic'),
            _access(register: false),
          ).map((a) => a.$1.label),
          isNot(contains('New credit memo')), // RON-415
        );
        final readOnly = registerRowActions(
          row('electronic'),
          _access(readOnly: true),
        );
        expect(
          readOnly.every((a) => a.$2 == ActionAvailability.readOnly),
          isTrue,
        );
      },
    );
  });

  group('first page cache (WSP-2)', () {
    late Directory root;
    late WorkspaceCacheStore store;
    late _Server server;

    setUp(() async {
      root = await Directory.systemTemp.createTemp('inv1-');
      FlutterSecureStorage.setMockInitialValues({});
      store = WorkspaceCacheStore(
        root: () async => root,
        keys: SecureStorageService(),
        currentGeneration: () => 0,
        requireCipher: false,
      );
      server = _Server();
    });

    tearDown(() async {
      await store.close();
      if (await root.exists()) await root.delete(recursive: true);
    });

    ProviderContainer container() {
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith((ref) async => _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
          workspaceCacheStoreProvider.overrideWithValue(store),
        ],
      );
      addTearDown(c.dispose);
      return c;
    }

    test(
      'the live first page is saved in the encrypted workspace cache, and only the first',
      () async {
        server.total = 30;
        final c = container();
        c.listen(invoiceRegisterProvider, (_, _) {});
        await c.read(invoiceRegisterProvider.future);
        await c.read(invoiceRegisterProvider.notifier).loadMore();
        expect(c.read(invoiceRegisterProvider).value!.rows, hasLength(30));
        final saved = await store.read(
          CacheContext.of(_workspace()),
          const RegisterFilters().cacheKey,
        );
        expect((saved as Map)['rows'], hasLength(25));
        final cached = await c.read(cachedRegisterPageProvider.future);
        expect(cached!.rows.first.number, '000001');
      },
    );

    test('nothing is cached for a refused register', () async {
      server.status = 403;
      final c = container();
      c.listen(invoiceRegisterProvider, (_, _) {});
      await expectLater(
        c.read(invoiceRegisterProvider.future),
        throwsA(isA<DioException>()),
      );
      expect(await c.read(cachedRegisterPageProvider.future), isNull);
    });
  });

  group('screen', () {
    late _Server server;

    setUp(() => server = _Server());

    Future<(ProviderContainer, GoRouter)> pump(
      WidgetTester tester, {
      Access? access,
      Workspace? workspace,
      CachedRegisterPage? cached,
      String location = '/invoices',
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
          currentWorkspaceProvider.overrideWithValue(workspace ?? _workspace()),
          cachedRegisterPageProvider.overrideWith((ref) async => cached),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: location,
        routes: [
          GoRoute(
            path: '/invoices',
            builder: (context, state) =>
                const Scaffold(body: InvoiceRegisterScreen()),
          ),
          GoRoute(
            path: '/invoices/:id',
            builder: (context, state) => Scaffold(
              body: InvoiceDetailScreen(
                id: int.parse(state.pathParameters['id']!),
              ),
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
      return (c, router);
    }

    testWidgets('RON-458: the dashboard\u2019s drafts link asks for drafts', (
      tester,
    ) async {
      final (c, _) = await pump(tester, location: '/invoices?status=draft');
      expect(c.read(invoiceRegisterFiltersProvider).status, ReportStatus.draft);
      expect(server.pages.last.queryParameters['status'], 'draft');
    });

    testWidgets(
      'AC1: rows come from salesInvoices.list, paged; numbers and totals as sent',
      (tester) async {
        server.total = 30;
        await pump(tester);
        expect(server.pages.first.queryParameters, {
          'limit': '25',
          'offset': '0',
        });
        expect(
          server.pages.first.path,
          '/api/v1/sales-invoice-official-receipt/invoices',
        );
        expect(find.text('000001'), findsOneWidget);
        expect(find.text('Total ₱1,120.00'), findsWidgets);
        // Scrolling to the end loads the next page, then says it is the end.
        await tester.scrollUntilVisible(
          find.text('End of the list.'),
          400,
          scrollable: find
              .byWidgetPredicate(
                (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
              )
              .first,
        );
        await tester.pumpAndSettle();
        expect(server.pages.map((uri) => uri.queryParameters['offset']), [
          '0',
          '25',
        ]);
        expect(find.text('0000030'), findsOneWidget);
      },
    );

    testWidgets(
      'AC2: each filter is applied by the server; the source is a label on every row',
      (tester) async {
        server.rows = [
          _invoice(1),
          _invoice(2, source: 'draft', status: 'draft'),
          _invoice(3, source: 'historical'),
          _invoice(4, source: 'manual'),
        ];
        final (c, _) = await pump(tester);
        for (final label in [
          'Electronic',
          'Draft',
          'Historical import',
          'Paper (manual)',
        ]) {
          expect(
            find.descendant(of: find.byType(Card), matching: find.text(label)),
            findsWidgets,
            reason: label,
          );
        }
        c
            .read(invoiceRegisterFiltersProvider.notifier)
            .set(
              RegisterFilters(
                status: ReportStatus.posted,
                source: InvoiceSource.historical,
                from: BusinessDate.tryParse('2026-11-01'),
                to: BusinessDate.tryParse('2026-11-30'),
              ),
            );
        await tester.pumpAndSettle();
        await tester.enterText(
          find.widgetWithText(TextField, 'Search'),
          '0000',
        );
        await tester.testTextInput.receiveAction(TextInputAction.search);
        await tester.pumpAndSettle();
        expect(server.pages.last.queryParameters, {
          'limit': '25',
          'offset': '0',
          'status': 'posted',
          'source': 'historical',
          'from': '2026-11-01',
          'to': '2026-11-30',
          'search': '0000',
        });
      },
    );

    testWidgets('AC3: only the issued electronic row has an actions menu', (
      tester,
    ) async {
      server.rows = [
        _invoice(1),
        _invoice(2, source: 'draft', status: 'draft'),
        _invoice(3, source: 'historical'),
        _invoice(4, source: 'manual'),
      ];
      await pump(tester);
      expect(find.byType(PopupMenuButton<RowAction>), findsOneWidget);
      expect(find.byTooltip('Actions for invoice 000001'), findsOneWidget);
      await tester.tap(find.byTooltip('Actions for invoice 000001'));
      await tester.pumpAndSettle();
      expect(find.text('New credit memo'), findsOneWidget); // RON-415
      expect(find.text('Share buyer link'), findsOneWidget);
      expect(find.text('Email to buyer'), findsOneWidget);
    });

    for (final status in [404, 403]) {
      testWidgets('AC4: a row from another branch by an old link: the server '
          'refuses ($status), the denied state shows', (tester) async {
        server.openStatus = status;
        await pump(tester, location: '/invoices/99');
        expect(
          server.opened.single.path,
          '/api/v1/sales-invoice-official-receipt/invoices/99',
        );
        expect(find.text('You don’t have access'), findsOneWidget);
        expect(find.textContaining('₱'), findsNothing);
      });
    }

    testWidgets('AC4: an invoice of this workspace opens', (tester) async {
      server.openStatus = 200;
      await pump(tester, location: '/invoices/5');
      expect(find.text('Invoice 000005'), findsOneWidget);
      // RON-420
      expect(
        find.text('No saved invoice PDF is available for this record.'),
        findsOneWidget,
      );
    });

    testWidgets('AC5: without invoice.register.view the server is still asked; '
        'only denied shows', (tester) async {
      await pump(tester, access: _access(register: false));
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(
        server.pages,
        hasLength(1),
        reason: 'the server decides and audits',
      );
      expect(find.text('000001'), findsNothing);
    });

    testWidgets('a 403 never shows the saved first page', (tester) async {
      server.status = 403;
      await pump(
        tester,
        cached: CachedRegisterPage(
          rows: [parseRegisterRow(_invoice(42))],
          savedAt: DateTime.utc(2026, 12, 9),
        ),
      );
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(find.text('0000042'), findsNothing);
    });

    testWidgets(
      'offline: the saved first page shows, marked, without actions',
      (tester) async {
        server.offline = true;
        await pump(
          tester,
          cached: CachedRegisterPage(
            rows: [parseRegisterRow(_invoice(42))],
            savedAt: DateTime.utc(2026, 12, 9, 2),
          ),
        );
        expect(find.text('0000042'), findsOneWidget);
        expect(
          find.textContaining(
            'You’re offline. Showing the first page saved Dec 9, 2026',
          ),
          findsOneWidget,
        );
        expect(find.byType(PopupMenuButton<RowAction>), findsNothing);
      },
    );

    testWidgets('empty: says so', (tester) async {
      server.rows = [];
      await pump(tester);
      expect(
        find.text('There are no invoices in this workspace yet.'),
        findsOneWidget,
      );
    });

    testWidgets(
      'All branches shows each row’s branch from the branch directory',
      (tester) async {
        server.rows = [_invoice(1, branchId: 2)];
        await pump(tester, workspace: _workspace(branchId: null));
        // UX-002: the date and branch share the row's third line.
        expect(find.textContaining('· 00001 · North Branch'), findsOneWidget);
      },
    );

    testWidgets(
      'accessible: rows read as one sentence, labelled filters, no overflow '
      'at 320 px with 200 % text, keyboard reaches search',
      (tester) async {
        final semantics = tester.ensureSemantics();
        server.rows = [_invoice(1, invoiceNo: '0000123', balance: '50.25')];
        await pump(tester, size: const Size(320, 5000), textScale: 2);
        expect(tester.takeException(), isNull);
        expect(
          find.semantics.byLabel(
            'Invoice 0000123, Dec 1, 2026, ACME Trading, North Branch, Electronic, '
            'Posted, Total ₱1,120.00, Balance ₱50.25',
          ),
          findsOne,
        );
        // T2: Status and Source are sections of the filter sheet.
        expect(find.text('Search'), findsWidgets, reason: 'Search');
        await tester.tap(find.byTooltip('Filters'));
        await tester.pumpAndSettle();
        for (final label in ['Status', 'Source']) {
          expect(find.text(label), findsWidgets, reason: label);
        }
        await tester.tap(find.byTooltip('Close'));
        await tester.pumpAndSettle();
        expect(
          find.semantics.byLabel('Invoice dates, Any date. Change'),
          findsOne,
        );
        var reached = false;
        for (var i = 0; i < 20 && !reached; i++) {
          await tester.sendKeyEvent(LogicalKeyboardKey.tab);
          await tester.pump();
          final focused = FocusManager.instance.primaryFocus?.context;
          reached =
              focused != null &&
              find
                  .ancestor(
                    of: find.byElementPredicate((e) => identical(e, focused)),
                    matching: find.widgetWithText(TextField, 'Search'),
                  )
                  .evaluate()
                  .isNotEmpty;
        }
        expect(reached, isTrue);
        semantics.dispose();
      },
    );
  });
}

class _Server implements HttpClientAdapter {
  final pages = <Uri>[];
  final opened = <Uri>[];
  int status = 200;
  int openStatus = 200;
  bool offline = false;
  int total = 3;
  List<Map<String, Object?>>? rows;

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
    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    // A ready seller's setup state (WSP-3 gates issuing on it).
    if (uri.path.endsWith('/setup/state')) {
      return _json({
        'companyId': 'c',
        'isComplete': true,
        'onboardingFinished': true,
        'requirements': const <String, Object?>{},
        'setupSteps': const {'company': true, 'tax': true, 'template': true},
        'skippedSteps': const <Object?>[],
      });
    }
    if (uri.path.endsWith('/branch-workspaces')) {
      return _json({
        'companyId': 'north',
        'isAdmin': true,
        'assignedBranchId': null,
        'branches': [
          {
            'id': 1,
            'name': 'Head Office',
            'code': '00000',
            'isHeadOffice': true,
          },
          {
            'id': 2,
            'name': 'North Branch',
            'code': '00001',
            'isHeadOffice': false,
          },
        ],
      });
    }
    if (RegExp(r'/invoices/\d+$').hasMatch(uri.path)) {
      opened.add(uri);
      if (openStatus != 200) {
        return _json({'message': 'not here'}, status: openStatus);
      }
      final id = int.parse(uri.pathSegments.last);
      // `salesInvoices.get` carries the saved amounts and lines (INV-2).
      final json = _invoice(id)
        ..remove('source')
        ..addAll({
          'documentLabel': 'Invoice',
          'status': 'posted',
          'paymentStatus': 'paid',
          'customerId': 3,
          'grossAmount': '1120.00',
          'discountAmount': '0.00',
          'outputVatAmount': '120.00',
          'netAmount': '1000.00',
          'withholdingTax': '0.00',
          'amountPaid': '1120.00',
          'lineItems': const <Object?>[],
        });
      return _json(json);
    }
    if (uri.path.endsWith('/accounting/documents')) {
      return _json({'documents': const <Object?>[]});
    }
    pages.add(uri);
    if (status != 200) return _json({'message': 'refused'}, status: status);
    final all = rows ?? [for (var i = 1; i <= total; i++) _invoice(i)];
    final limit = int.parse(uri.queryParameters['limit'] ?? '25');
    final offset = int.parse(uri.queryParameters['offset'] ?? '0');
    return _json(all.skip(offset).take(limit).toList());
  }

  @override
  void close({bool force = false}) {}
}
