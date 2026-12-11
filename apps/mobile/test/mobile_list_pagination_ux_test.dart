// List UX Phase 1: pinned search and filters, 25-at-a-time chunks, a
// "Load more" fallback, "Showing X of Y" counts, scroll-to-top, and the
// Credit Memos empty-page auto-load (LIST-PAGINATION-UIUX-SPEC).
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/setup/presentation/screens/customers_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/lists/chunked_list.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';

Map<String, Object?> _customer(int i) => {
  'id': '$i',
  'referenceNo': 'CUST-2026-$i',
  'status': 'Active',
  'customerNo': 'CUST-$i',
  'type': 'Company',
  'name': 'Buyer ${i.toString().padLeft(3, '0')}',
  'tin': '123-456-789-00000',
  'email': 'buyer@example.com',
  'phone': '09170000000',
  'address': 'Legazpi City',
  'creditLimit': '1000.00',
  'arStatus': 'Good Standing',
  'isProtected': 'No',
  'notes': '',
};

Map<String, Object?> _invoice(int id, {String status = 'posted'}) => {
  'id': id,
  'invoiceNo': 'INV-$id',
  'transactionDate': '2026-12-01',
  'buyerName': 'ACME Trading',
  'branchId': 1,
  'status': status,
  'source': 'electronic',
  'totalAmountDue': '1120.00',
  'balanceDue': '0.00',
};

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'Example',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access(Set<String> routes) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', ...routes},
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

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

class _Server implements HttpClientAdapter {
  List<Map<String, Object?>> customers = const [];

  /// Credit source pages by offset: each a list of invoice rows.
  Map<int, List<Map<String, Object?>>> invoicePages = const {};
  final invoiceOffsets = <int>[];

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
    final path = options.uri.path;
    if (path.endsWith('/workspace-data/customers')) {
      return _json({'records': customers});
    }
    if (path.endsWith('/sales-invoice-official-receipt/invoices')) {
      final offset = int.parse(options.uri.queryParameters['offset'] ?? '0');
      invoiceOffsets.add(offset);
      return _json(invoicePages[offset] ?? const <Object?>[]);
    }
    return ResponseBody.fromString('{}', 404);
  }

  @override
  void close({bool force = false}) {}
}

/// A page of 25 rows none of which is issued (drafts).
List<Map<String, Object?>> _draftPage(int start) => [
  for (var i = 0; i < creditSourcePageSize; i++)
    _invoice(start + i, status: 'draft'),
];

void main() {
  group('ChunkedList', () {
    test('reveals 25 at a time and resets on a new key', () {
      final chunks = ChunkedList<int>()
        ..update(List.generate(60, (i) => i), resetKey: 'a');
      expect(chunks.visibleCount, 25);
      expect(chunks.hasMore, isTrue);
      expect(chunks.showMore(), isTrue);
      expect(chunks.visibleCount, 50);
      chunks.showMore();
      expect(chunks.visibleCount, 60);
      expect(chunks.hasMore, isFalse);
      expect(chunks.showMore(), isFalse);
      // Same key keeps the position; a new one starts again.
      chunks.update(List.generate(60, (i) => i), resetKey: 'a');
      expect(chunks.visibleCount, 60);
      chunks.update(List.generate(60, (i) => i), resetKey: 'b');
      expect(chunks.visibleCount, 25);
      chunks
        ..showMore()
        ..reset();
      expect(chunks.visibleCount, 25);
    });
  });

  group('shared widgets', () {
    testWidgets('filter chip shows its value; Clear filters only when set', (
      tester,
    ) async {
      var cleared = 0;
      Widget bar({String? value}) => MaterialApp(
        home: Scaffold(
          body: ListFilterBar(
            search: const TextField(
              decoration: InputDecoration(labelText: 'Search'),
            ),
            filters: [
              ListFilterChip(label: 'Status', value: value, onTap: () {}),
            ],
            onClearFilters: value == null ? null : () => cleared++,
            countText: 'Showing 25 invoices',
          ),
        ),
      );
      await tester.pumpWidget(bar());
      expect(find.text('Status'), findsOneWidget);
      expect(find.text('Clear filters'), findsNothing);
      expect(find.text('Showing 25 invoices'), findsOneWidget);
      await tester.pumpWidget(bar(value: 'Posted'));
      expect(find.text('Status: Posted'), findsOneWidget);
      await tester.tap(find.text('Clear filters'));
      expect(cleared, 1);
    });

    testWidgets('footer states', (tester) async {
      var loads = 0;
      Future<void> show(ListFooterState state) => tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListFooter(
              state: state,
              endText: 'End of the list.',
              onLoadMore: () => loads++,
              onRetry: () => loads++,
            ),
          ),
        ),
      );
      await show(ListFooterState.hasMore);
      await tester.tap(find.text('Load more'));
      expect(loads, 1);
      await show(ListFooterState.error);
      expect(
        find.text('Couldn’t load more. Check your connection.'),
        findsOneWidget,
      );
      await tester.tap(find.text('Retry'));
      expect(loads, 2);
      await show(ListFooterState.loading);
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      await show(ListFooterState.end);
      expect(find.text('End of the list.'), findsOneWidget);
    });
  });

  group('Customers (client mode)', () {
    late _Server server;
    setUp(() => server = _Server());

    Future<void> pump(WidgetTester tester, {Size size = const Size(400, 800)}) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith(
            (ref) async => _access({'/accounting/customers'}),
          ),
          resumeRevalidationProvider.overrideWith(_Idle.new),
          currentWorkspaceProvider.overrideWithValue(_workspace),
        ],
      );
      addTearDown(c.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: const MaterialApp(home: Scaffold(body: CustomersScreen())),
        ),
      );
      await tester.pumpAndSettle();
    }

    Finder list() => find
        .byWidgetPredicate(
          (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
        )
        .first;

    testWidgets('25 at a time with a count; Load more reveals the next 25', (
      tester,
    ) async {
      server.customers = [for (var i = 1; i <= 60; i++) _customer(i)];
      await pump(tester, size: const Size(800, 6000));
      expect(find.text('Showing 25 of 60 customers'), findsOneWidget);
      expect(find.text('Buyer 025'), findsOneWidget);
      expect(find.text('Buyer 026'), findsNothing);
      await tester.tap(find.text('Load more'));
      await tester.pumpAndSettle();
      expect(find.text('Showing 50 of 60 customers'), findsOneWidget);
      expect(find.text('Buyer 050'), findsOneWidget);
      expect(find.text('Buyer 051'), findsNothing);
    });

    testWidgets('scrolling to the end reveals more automatically', (
      tester,
    ) async {
      server.customers = [for (var i = 1; i <= 60; i++) _customer(i)];
      await pump(tester);
      await tester.scrollUntilVisible(
        find.text('All 60 shown'),
        500,
        scrollable: list(),
      );
      await tester.pumpAndSettle();
      expect(find.text('Showing 60 of 60 customers'), findsOneWidget);
    });

    testWidgets('search stays pinned and filters with a matching count', (
      tester,
    ) async {
      server.customers = [for (var i = 1; i <= 60; i++) _customer(i)];
      await pump(tester);
      await tester.drag(list(), const Offset(0, -2000));
      await tester.pumpAndSettle();
      // The search field is above the list, so it never scrolls away.
      expect(
        find.widgetWithText(TextField, 'Search customers').hitTestable(),
        findsOneWidget,
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Search customers'),
        'Buyer 00',
      );
      await tester.pumpAndSettle();
      expect(find.text('Showing 9 of 9 matching customers'), findsOneWidget);
      await tester.tap(find.text('Clear filters'));
      await tester.pumpAndSettle();
      expect(find.text('Showing 25 of 60 customers'), findsOneWidget);
    });

    testWidgets('Back to top shows after about 700 dp and scrolls back', (
      tester,
    ) async {
      server.customers = [for (var i = 1; i <= 60; i++) _customer(i)];
      await pump(tester);
      expect(find.byTooltip('Back to top'), findsNothing);
      await tester.drag(list(), const Offset(0, -300));
      await tester.pumpAndSettle();
      expect(find.byTooltip('Back to top'), findsNothing);
      await tester.drag(list(), const Offset(0, -1200));
      await tester.pumpAndSettle();
      expect(find.byTooltip('Back to top'), findsOneWidget);
      await tester.tap(find.byTooltip('Back to top'));
      await tester.pumpAndSettle();
      final position = tester.state<ScrollableState>(list()).position;
      expect(position.pixels, 0);
      expect(find.byTooltip('Back to top'), findsNothing);
    });
  });

  group('Credit Memos (server mode)', () {
    late _Server server;
    setUp(() => server = _Server());

    Future<void> pump(WidgetTester tester) async {
      tester.view.physicalSize = const Size(800, 3000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith(
            (ref) async => _access({
              '/accounting/sales-invoice',
              '/accounting/credit-memo',
            }),
          ),
          currentWorkspaceProvider.overrideWithValue(_workspace),
        ],
      );
      addTearDown(c.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: const MaterialApp(home: Scaffold(body: CreditMemosScreen())),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('pages with no issued invoice load the next by themselves', (
      tester,
    ) async {
      server.invoicePages = {
        0: _draftPage(1000),
        25: _draftPage(2000),
        50: [_invoice(7), ..._draftPage(3000).skip(1)],
        75: [_invoice(8)],
      };
      await pump(tester);
      expect(server.invoiceOffsets, [0, 25, 50]);
      expect(find.text('Invoice INV-7'), findsOneWidget);
      expect(find.text('Showing 1 invoice'), findsOneWidget);
      expect(find.text('Show more invoices'), findsOneWidget);
      await tester.tap(find.text('Show more invoices'));
      await tester.pumpAndSettle();
      expect(server.invoiceOffsets, [0, 25, 50, 75]);
      expect(find.text('Invoice INV-8'), findsOneWidget);
      expect(find.text('Showing all 2 invoices'), findsOneWidget);
      expect(find.text('All 2 shown'), findsOneWidget);
    });

    testWidgets('at most 3 empty pages load in a row; then the button', (
      tester,
    ) async {
      server.invoicePages = {
        for (var offset = 0; offset <= 200; offset += 25)
          offset: _draftPage(1000 + offset),
      };
      await pump(tester);
      // The first page plus 3 automatic ones, then it waits for the user.
      expect(server.invoiceOffsets, [0, 25, 50, 75]);
      expect(find.text('Show more invoices'), findsOneWidget);
      expect(
        find.widgetWithText(TextField, 'Search invoices'),
        findsOneWidget,
      );
    });
  });
}
