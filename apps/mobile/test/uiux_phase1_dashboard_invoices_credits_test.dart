// UI/UX phase 1: Dashboard, Invoices register and Credit Memos.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_summary.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/screens/dashboard_screen.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/lists/filter_bottom_sheet.dart'; // UIUX-P5
import 'package:mobile/shared/widgets/cards/unified_kpi_card.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';

import 'support/dashboard_harness.dart';

const _sizes = [
  (Size(360, 800), 1.0),
  (Size(390, 844), 1.0),
  (Size(320, 720), 2.0),
];

Map<String, Object?> _invoice(int id) => {
  'id': id,
  'invoiceNo': '00000$id',
  'primaryDocumentNo': '00000$id',
  'receiptNo': 'R-$id',
  'transactionNo': 'T-$id',
  'transactionDate': '2026-12-01',
  'buyerName': 'ACME Trading',
  'branchId': 1,
  'status': 'posted',
  'source': 'electronic',
  'totalAmountDue': '1120.00',
  'balanceDue': '0.00',
};

/// Answers the register, the setup state and nothing else.
class _Invoices implements HttpClientAdapter {
  final pages = <Uri>[];
  List<Map<String, Object?>> rows = [_invoice(1), _invoice(2)];

  ResponseBody _json(Object? body) => ResponseBody.fromString(
    jsonEncode(body),
    200,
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
    if (options.uri.path.endsWith('/setup/state')) {
      return _json({
        'companyId': 'north',
        'isComplete': true,
        'onboardingFinished': true,
        'requirements': const <String, Object?>{},
        'setupSteps': const {'company': true, 'tax': true, 'template': true},
        'skippedSteps': const <Object?>[],
      });
    }
    pages.add(options.uri);
    final search = options.uri.queryParameters['search'];
    final offset = int.parse(options.uri.queryParameters['offset'] ?? '0');
    return _json(
      search == 'none' ? const [] : rows.skip(offset).take(25).toList(),
    );
  }

  @override
  void close({bool force = false}) {}
}

CreditMemo _memo(int id) => CreditMemo(
  id: id,
  returnNo: 'SR-00000$id',
  priceReduction: true,
  salesInvoiceId: 7,
  sourceInvoiceNo: '000001',
  customerName: 'ACME Trading',
  itemName: 'Example item',
  quantityReturned: '0.0000',
  itemCondition: 'good',
  restock: false,
  reason: 'Price corrected',
  amount: '112.00',
  vat: '12.00',
  status: CreditStatus.posted,
  posted: true,
  documentNo: 'CM-000$id',
  hasDocument: true,
  linkedRefundRef: null,
  requestedAt: DateTime.utc(2026, 12, 1, 1),
  postedAt: DateTime.utc(2026, 12, 1, 1),
);

class _SlowReports extends ReportServer {
  _SlowReports(this.gate);

  final Future<void> gate;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    await gate;
    return super.fetch(options, requestStream, cancelFuture);
  }
}

Future<ProviderContainer> _pumpList(
  WidgetTester tester,
  _Invoices server,
  Widget screen, {
  Size size = const Size(390, 844),
  double textScale = 1,
  ThemeData? theme,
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
      accessProvider.overrideWith((ref) async => testAccess()),
      currentWorkspaceProvider.overrideWithValue(testWorkspace()),
      cachedRegisterPageProvider.overrideWith((ref) async => null),
      // RON-415: the Credit Memos tab lists the memos.
      creditMemoRegisterProvider.overrideWith(
        (ref) async => [_memo(1), _memo(2)],
      ),
    ],
  );
  addTearDown(c.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: c,
      child: MaterialApp(
        theme: theme,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
        home: Scaffold(body: screen),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return c;
}

Future<void> _choose(WidgetTester tester, String option) async {
  // UIUX-P5: the sheet's options are radio rows, not chips.
  final chip = find.widgetWithText(FilterOptionRow, option);
  await tester.ensureVisible(chip);
  await tester.pumpAndSettle();
  await tester.tap(chip);
  await tester.pumpAndSettle();
}

void main() {
  group('Dashboard', () {
    late ReportServer server;
    late Directory dir;

    setUp(() {
      server = ReportServer();
      dir = Directory.systemTemp.createTempSync('uiux-p1');
    });
    tearDown(() => dir.deleteSync(recursive: true));

    testWidgets('the date kicker is the Manila day of the injected clock', (
      tester,
    ) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            accessProvider.overrideWith((ref) async => testAccess()),
            // 16:30 UTC is already the next day in Manila.
            dashboardClockProvider.overrideWithValue(
              () => DateTime.utc(2026, 12, 11, 16, 30),
            ),
          ],
          child: const MaterialApp(
            home: Scaffold(body: TabRootTitleSlot('/dashboard')),
          ),
        ),
      );
      expect(find.text('Saturday, December 12'), findsOneWidget);
      expect(
        find.text('Invoice dashboard', findRichText: true),
        findsOneWidget,
      );
    });

    // UIUX-P5: the figure first; the search sits with the invoices it finds.
    testWidgets('summary cards, then sales movement with the search', (
      tester,
    ) async {
      await pumpDashboard(tester, server, exportDir: dir);
      double top(Finder f) => tester.getTopLeft(f).dy;
      final order = [
        top(find.byType(DashboardSummary)),
        top(find.text('Sales movement')), // RON-423
        top(find.byType(TextField)), // UIUX-P5
        top(find.byType(UnifiedKpiCard)),
      ];
      expect(order, [...order]..sort());
      expect(find.text('Export CSV'), findsOneWidget);
    });

    testWidgets('Apply asks once for every change; the badge counts them; '
        'Reset and a chip clear', (tester) async {
      await pumpDashboard(tester, server, exportDir: dir);
      await tester.tap(find.byTooltip('Filters'));
      await tester.pumpAndSettle();
      await _choose(tester, 'Posted');
      await _choose(tester, 'Send failed');
      expect(server.overviews, hasLength(1), reason: 'nothing before Apply');
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();
      var filtered = filteredReports(server.overviews);
      expect(filtered, hasLength(1));
      expect(filtered.single.queryParameters['status'], 'posted');
      expect(filtered.single.queryParameters['deliveryStatus'], 'failed');
      expect(find.byTooltip('Filters, 2 active'), findsOneWidget);

      await tester.tap(find.byTooltip('Remove Status: Posted'));
      await tester.pumpAndSettle();
      filtered = filteredReports(server.overviews);
      expect(filtered.last.queryParameters.containsKey('status'), isFalse);
      expect(find.byTooltip('Filters, 1 active'), findsOneWidget);

      await tester.tap(find.byTooltip('Filters, 1 active'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Reset'));
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();
      expect(find.byTooltip('Filters'), findsOneWidget);
      expect(
        server.overviews.last.queryParameters.containsKey('deliveryStatus'),
        isFalse,
      );
    });

    testWidgets('no match: Export is off and Clear filters resets', (
      tester,
    ) async {
      server.rows = [];
      server.totals = {...reportTotals, 'recordCount': 0, 'issuedCount': 0};
      final c = await pumpDashboard(tester, server, exportDir: dir);
      c.read(dashboardFiltersProvider.notifier).setSearch('zzz');
      await tester.pumpAndSettle();
      // RON-423: the web's words.
      expect(
        find.text('No posted sales match the selected period and filters.'),
        findsOneWidget,
      );
      await tester.tap(find.text('Clear filters'));
      await tester.pumpAndSettle();
      expect(c.read(dashboardFiltersProvider).search, isEmpty);
    });

    testWidgets('first load: skeleton, filters usable, no numbers', (
      tester,
    ) async {
      final gate = Completer<void>();
      // Not pumpDashboard: it waits to settle, and the shimmer never does.
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            dioProvider.overrideWithValue(
              Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
                ..httpClientAdapter = _SlowReports(gate.future),
            ),
            accessProvider.overrideWith((ref) async => testAccess()),
            currentWorkspaceProvider.overrideWithValue(testWorkspace()),
          ],
          child: const MaterialApp(home: Scaffold(body: DashboardScreen())),
        ),
      );
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.byType(AppLoadingSkeleton), findsOneWidget);
      expect(find.byType(TextField), findsOneWidget);
      expect(find.textContaining('₱'), findsNothing);
      gate.complete();
      await tester.pumpAndSettle();
      expect(find.byType(AppLoadingSkeleton), findsNothing);
    });

    testWidgets('a filter change shows no earlier numbers while loading', (
      tester,
    ) async {
      final c = await pumpDashboard(tester, server, exportDir: dir);
      c.read(dashboardFiltersProvider.notifier).setSearch('next');
      await tester.pump();
      expect(find.byType(AppLoadingSkeleton), findsOneWidget);
      expect(find.textContaining('₱'), findsNothing);
      await tester.pumpAndSettle();
      expect(find.byType(UnifiedKpiCard), findsOneWidget);
    });

    testWidgets('denied: a lock card, no filters or numbers', (tester) async {
      await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        access: testAccess(dashboard: false),
      );
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      expect(find.textContaining('₱'), findsNothing);
    });

    for (final (size, scale) in _sizes) {
      testWidgets('no overflow at ${size.width.toInt()} px, ${scale}x', (
        tester,
      ) async {
        await pumpDashboard(
          tester,
          server,
          exportDir: dir,
          size: size,
          textScale: scale,
        );
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('Invoices', () {
    testWidgets('a filter from the sheet shows as a chip and clears', (
      tester,
    ) async {
      final server = _Invoices();
      await _pumpList(tester, server, const InvoiceRegisterScreen());
      await tester.tap(find.byTooltip('Filters'));
      await tester.pumpAndSettle();
      // RON-418: Posted is a quick chip now; Voided is only in the sheet.
      await _choose(tester, 'Voided');
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();
      expect(find.text('Status: Voided'), findsOneWidget);
      expect(server.pages.last.queryParameters['status'], 'voided');
      await tester.tap(find.byTooltip('Remove Status: Voided'));
      await tester.pumpAndSettle();
      expect(server.pages.last.queryParameters.containsKey('status'), isFalse);
    });

    testWidgets('pages are still 25, at offsets 0 and 25', (tester) async {
      final server = _Invoices()
        ..rows = [for (var i = 1; i <= 30; i++) _invoice(i)];
      await _pumpList(
        tester,
        server,
        const InvoiceRegisterScreen(),
        size: const Size(800, 6000),
      );
      expect(server.pages.map((u) => u.queryParameters['offset']), ['0', '25']);
      expect(find.text('End of the list.'), findsOneWidget);
    });

    testWidgets('the title menu offers Scan invoice QR', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [accessProvider.overrideWith((ref) async => testAccess())],
          child: const MaterialApp(
            home: Scaffold(body: TabRootTitleSlot('/invoices')),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('More actions'));
      await tester.pumpAndSettle();
      expect(find.text('Scan invoice QR'), findsOneWidget);
    });

    for (final (size, scale) in _sizes) {
      testWidgets('no overflow at ${size.width.toInt()} px, ${scale}x', (
        tester,
      ) async {
        await _pumpList(
          tester,
          _Invoices(),
          const InvoiceRegisterScreen(),
          size: size,
          textScale: scale,
        );
        expect(find.textContaining('Something went wrong'), findsNothing);
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('Credit Memos', () {
    testWidgets('rows and footer', (tester) async {
      await _pumpList(tester, _Invoices(), const CreditMemosScreen());
      // RON-415: credit memos, not their source invoices.
      expect(find.text('CM-0001'), findsOneWidget);
      expect(find.text('ACME Trading'), findsNWidgets(2));
      expect(find.text('Invoice 000001 · Dec 1, 2026'), findsNWidgets(2));
      expect(find.text('All 2 shown'), findsOneWidget);
      expect(find.byTooltip('Filters'), findsNothing);
    });

    for (final (size, scale) in _sizes) {
      testWidgets('no overflow at ${size.width.toInt()} px, ${scale}x', (
        tester,
      ) async {
        await _pumpList(
          tester,
          _Invoices(),
          const CreditMemosScreen(),
          size: size,
          textScale: scale,
        );
        expect(tester.takeException(), isNull);
      });
    }
  });

  for (final screen in const [InvoiceRegisterScreen(), CreditMemosScreen()]) {
    testWidgets('dark theme smoke: ${screen.runtimeType}', (tester) async {
      await _pumpList(
        tester,
        _Invoices(),
        screen,
        theme: ThemeData.dark(useMaterial3: true),
      );
      expect(find.textContaining('ACME Trading'), findsWidgets);
      expect(tester.takeException(), isNull);
    });
  }
}
