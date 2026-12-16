// INV-4: the invoice's customer and item pickers (M08, P03, P05).
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_numbering_section.dart';
import 'package:mobile/features/setup/data/invoice_numbering.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

Map<String, Object?> _customer(
  String id,
  String no,
  String name, {
  String type = 'Company',
  String status = 'Active',
  bool protected = false,
  String tin = '123-456-789-00000',
  String ar = 'Good Standing',
}) => {
  'id': id,
  'referenceNo': 'CUST-2026-000$id',
  'status': status,
  'customerNo': no,
  'type': type,
  'name': name,
  'tin': tin,
  'email': '',
  'phone': '',
  'address': 'Somewhere',
  'creditLimit': '0.00',
  'arStatus': ar,
  'isProtected': protected ? 'Yes' : 'No',
  'notes': '',
};

Map<String, Object?> _item(
  String id,
  String sku,
  String name, {
  String type = 'Product',
  String status = 'Active',
  String price = '120.00',
  String unit = 'piece',
}) => {
  'id': id,
  'referenceNo': 'PS-2026-000$id',
  'status': status,
  'taxCode': '',
  'sku': sku,
  'barcode': '0123456789$id',
  'name': name,
  'description': name,
  'type': type,
  'unit': unit,
  'unitPrice': price,
  'cost': '0.00',
  'discountable': 'No',
  'isFood': 'No',
  'statutoryDiscountClassification': null,
  'notes': '',
};

final _customers = [
  _customer('1', 'CUST-0001', 'Acme Corp'),
  _customer(
    '2',
    'WALK-IN',
    'Walk-in Customer',
    type: 'Walk-in',
    protected: true,
    tin: '',
  ),
  _customer('3', 'CUST-0003', 'Old Buyer', status: 'Archived'),
  _customer('4', 'CUST-0004', 'Pending Buyer', status: 'For Review'),
  _customer('5', 'CUST-0005', 'Beta Trading', tin: '999-888-777-00000'),
];

final _items = [
  _item('1', 'RICE-5', 'Rice 5kg'),
  _item('2', 'SVC-1', 'Consulting hour', type: 'Service', price: '1500.50'),
  _item('3', 'OLD-1', 'Old soap', status: 'Archived'),
  _item('4', 'DRAFT-1', 'Draft soap', status: 'Draft'),
  _item('5', 'FEE-1', 'Processing fee', type: 'Fee', price: '0.10'),
];

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  List<String> allowed = ['Product', 'Service'];

  /// When set, the customers answer waits for it.
  Completer<void>? holdCustomers;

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
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (options.method == 'GET' && path.endsWith('/workspace-data/customers')) {
      final hold = holdCustomers;
      if (hold != null) await hold.future;
      return _json({'records': _customers});
    }
    if (options.method == 'GET' &&
        path.endsWith('/workspace-data/products-services')) {
      return _json({'records': _items, 'allowedItemTypes': allowed});
    }
    return _json({'message': 'unexpected'}, status: 404);
  }

  Iterable<String> get paths => requests.map((r) => r.uri.path);
  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

  @override
  void close({bool force = false}) {}
}

Workspace _workspace({String company = 'c1', int generation = 0}) => Workspace(
  userId: 'u1',
  companyId: company,
  companyName: company == 'c1' ? 'North' : 'South',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
  generation: generation,
);

class _Ws extends Notifier<Workspace> {
  _Ws(this.initial);

  final Workspace initial;

  @override
  Workspace build() => initial;

  void set(Workspace next) => state = next;
}

final _workspaceState = NotifierProvider<_Ws, Workspace>(
  () => _Ws(_workspace()),
);

AccessFacts _facts({
  bool invoiceGrant = true,
  bool readOnly = false,
  bool concreteBranch = true,
}) => AccessFacts(
  allowedRoutes: {if (invoiceGrant) GrantRoutes.salesInvoice},
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: true,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: concreteBranch,
);

void main() {
  group('what the pickers offer', () {
    final customers = parseCustomers({'records': _customers});
    final catalog = parseCatalog({
      'records': _items,
      'allowedItemTypes': ['Product', 'Service'],
    });

    // RON-405: the walk-in record is not offered.
    test('customers: active only, never the walk-in (AC1)', () {
      expect(pickableCustomers(customers).map((c) => c.name), [
        'Acme Corp',
        'Beta Trading',
      ]);
    });

    test('a search matches name, number or TIN', () {
      final pickable = pickableCustomers(customers);
      expect(searchCustomers(pickable, 'acme').map((c) => c.name), [
        'Acme Corp',
      ]);
      expect(searchCustomers(pickable, 'cust-0005').map((c) => c.name), [
        'Beta Trading',
      ]);
      expect(searchCustomers(pickable, '999-888').map((c) => c.name), [
        'Beta Trading',
      ]);
      // Archived and for-review records stay out even when they match.
      expect(searchCustomers(pickable, 'old'), isEmpty);
    });

    test('only a protected record is the walk-in', () {
      final typedOnly = parseCustomers({
        'records': [_customer('9', 'C-9', 'Typed walk-in', type: 'Walk-in')],
      });
      expect(isWalkIn(typedOnly.single), isFalse);
      expect(searchCustomers(pickableCustomers(typedOnly), 'zzz'), isEmpty);
    });

    test('items: active and sellable only, searched by name, SKU or barcode '
        '(AC3)', () {
      expect(searchItems(catalog, '').map((i) => i.sku), ['RICE-5', 'SVC-1']);
      expect(searchItems(catalog, 'svc').map((i) => i.name), [
        'Consulting hour',
      ]);
      expect(searchItems(catalog, '01234567891').map((i) => i.sku), ['RICE-5']);
      expect(searchItems(catalog, 'soap'), isEmpty);
      expect(searchItems(catalog, 'fee'), isEmpty);
    });

    test(
      'SKU and unit price read as the server\u2019s decimal string (P05)',
      () {
        final items = {for (final i in catalog.items) i.sku: i};
        expect(
          itemPriceLabel(items['RICE-5']!),
          'SKU RICE-5 · 120.00 per piece',
        );
        expect(
          itemPriceLabel(items['SVC-1']!),
          'SKU SVC-1 · 1500.50 per piece',
        );
        final odd = CatalogItem(
          _item('7', '', 'No SKU', price: '0.10', unit: '')
            ..['sku'] = ''
            ..['unit'] = '',
        );
        expect(itemPriceLabel(odd), 'No SKU · 0.10');
      },
    );

    test('changing the buyer name drops the picked customer (AC2)', () {
      final acme = customers.firstWhere((c) => c.name == 'Acme Corp');
      final picked = BuyerPick.empty.pick(acme);
      expect(picked.customerId, '1');
      expect(picked.name, 'Acme Corp');
      expect(picked.label, 'CUST-0001 · Company');
      expect(picked.typed('Acme Corp'), same(picked));
      final edited = picked.typed('Acme Corp.');
      expect(edited.customerId, isNull);
      expect(edited.name, 'Acme Corp.');
      expect(edited.label, noCustomerSelected);
      expect(BuyerPick.empty.label, noCustomerSelected);
    });

    test('the walk-in is locked on the invoice', () {
      final walkIn = customers.firstWhere(isWalkIn);
      expect(BuyerPick.empty.pick(walkIn).locked, isTrue);
      expect(BuyerPick.empty.pick(customers.first).locked, isFalse);
    });

    test('a company, branch or generation change is a switch (P03)', () {
      final a = _workspace();
      expect(sameWorkspace(a, a), isTrue);
      expect(sameWorkspace(a, _workspace()), isTrue);
      expect(sameWorkspace(a, _workspace(company: 'c2')), isFalse);
      expect(sameWorkspace(a, a.rebound(1)), isFalse);
      expect(sameWorkspace(a, null), isFalse);
    });

    test('New invoice opens the editor', () {
      final invoices = shellDestinations.firstWhere((d) => d.id == 'invoices');
      final newInvoice = invoices.actions.firstWhere(
        (a) => a.label == 'New invoice',
      );
      expect(newInvoice.capability, Capability.invoiceDraftWrite);
      expect(newInvoice.route, '/invoices/new');
    });
  });

  group('the editor and its pickers', () {
    late _Server server;
    late ProviderContainer container;
    setUp(() => server = _Server());

    Future<void> pump(
      WidgetTester tester, {
      AccessFacts? facts,
      Widget home = const InvoiceDraftScreen(),
    }) async {
      tester.view.physicalSize = const Size(800, 4200);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final f = facts ?? _facts();
      container = ProviderContainer(
        overrides: [
          // RON-414: this seller has a number range.
          invoiceNumberingProvider.overrideWith(
            (ref, _) async => const InvoiceNumberingSaved(),
          ),
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith(
            (ref) async => Access(f, computeCapabilities(f)),
          ),
          currentWorkspaceProvider.overrideWith(
            (ref) => ref.watch(_workspaceState),
          ),
        ],
      );
      addTearDown(container.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(home: Scaffold(body: home)),
        ),
      );
      await tester.pumpAndSettle();
    }

    String selection(WidgetTester tester) => tester
        .widget<Text>(find.byKey(const ValueKey('buyer-selection')))
        .data!;

    // RON-419: the buyer and lines are the one-page form's own fields.
    TextField buyerField(WidgetTester tester) => tester.widget<TextField>(
      find.descendant(
        of: find.byKey(const ValueKey('buyer-name')),
        matching: find.byType(TextField),
      ),
    );

    /// What the first line is linked to.
    Finder firstLine(String text) => find.descendant(
      of: find.byKey(const ValueKey('line-0-catalog')),
      matching: find.text(text),
    );

    testWidgets('AC1: active customers from GET /workspace-data/customers, '
        'without the walk-in (RON-405)', (tester) async {
      await pump(tester);
      // RON-419: only the company's items and taxes are read on opening.
      expect(
        server.paths.where((p) => p.endsWith('/workspace-data/customers')),
        isEmpty,
      );
      expect(selection(tester), noCustomerSelected);
      await tester.tap(find.byKey(const ValueKey('buyer-choose')));
      await tester.pumpAndSettle();
      expect(
        server.paths.where((p) => p.endsWith('/workspace-data/customers')),
        hasLength(1),
      );
      expect(find.text('Walk-in Customer'), findsNothing);
      expect(find.text('Acme Corp'), findsOneWidget);
      expect(find.text('Beta Trading'), findsOneWidget);
      expect(find.text('Old Buyer'), findsNothing);
      expect(find.text('Pending Buyer'), findsNothing);
      // A search that matches nobody offers nobody.
      await tester.enterText(
        find.widgetWithText(TextField, 'Search customers'),
        'zzz',
      );
      await tester.pumpAndSettle();
      expect(find.text('No active customers match.'), findsOneWidget);
      expect(find.text('Acme Corp'), findsNothing);
      // Clear brings everyone back.
      await tester.tap(find.byTooltip('Clear search'));
      await tester.pumpAndSettle();
      expect(find.text('Acme Corp'), findsOneWidget);
      await tester.tap(find.text('Acme Corp'));
      await tester.pumpAndSettle();
      expect(selection(tester), 'CUST-0001 · Company');
      expect(server.writes, isEmpty);
      await tester.tap(find.text('Clear buyer'));
      await tester.pumpAndSettle();
      expect(selection(tester), noCustomerSelected);
      expect(buyerField(tester).readOnly, isFalse);
    });

    testWidgets('AC2: editing the buyer name clears the picked customer', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(find.byKey(const ValueKey('buyer-choose')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Acme Corp'));
      await tester.pumpAndSettle();
      expect(selection(tester), 'CUST-0001 · Company');
      expect(buyerField(tester).controller!.text, 'Acme Corp');
      await tester.enterText(
        find.byKey(const ValueKey('buyer-name')),
        'Acme Corporation',
      );
      await tester.pump();
      expect(selection(tester), noCustomerSelected);
      // Re-picking brings the record back.
      await tester.tap(find.byKey(const ValueKey('buyer-choose')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Beta Trading'));
      await tester.pumpAndSettle();
      expect(selection(tester), 'CUST-0005 · Company');
      expect(buyerField(tester).controller!.text, 'Beta Trading');
    });

    testWidgets('AC3: only active sellable items, with SKU and decimal price', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(find.byKey(const ValueKey('line-0-catalog')));
      await tester.pumpAndSettle();
      expect(
        server.paths.where(
          (p) => p.endsWith('/workspace-data/products-services'),
        ),
        // RON-419: the form reads the items and the tax treatments when it
        // opens; the picker asks for nothing more.
        hasLength(2),
      );
      expect(find.text('Rice 5kg'), findsOneWidget);
      expect(find.text('SKU RICE-5 · 120.00 per piece'), findsOneWidget);
      // RON-419: a Sales Invoice picks products, as on the web (INV-17).
      expect(find.text('SKU SVC-1 · 1500.50 per piece'), findsNothing);
      expect(find.text('Old soap'), findsNothing);
      expect(find.text('Draft soap'), findsNothing);
      expect(find.text('Processing fee'), findsNothing);
      await tester.enterText(
        find.widgetWithText(TextField, 'Search items'),
        'rice',
      );
      await tester.pumpAndSettle();
      expect(find.text('Consulting hour'), findsNothing);
      await tester.tap(find.text('Rice 5kg'));
      await tester.pumpAndSettle();
      expect(firstLine('Rice 5kg'), findsOneWidget);
      // RON-419: a line is unlinked from the same picker, as on the web.
      await tester.tap(find.byKey(const ValueKey('line-0-catalog')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('item-description-only')));
      await tester.pumpAndSettle();
      expect(firstLine(descriptionOnlyText), findsOneWidget);
      // RON-405: a line alone is priced; nothing is saved.
      expect(
        server.writes.where((r) => !r.uri.path.contains('preview')),
        isEmpty,
      );
    });

    testWidgets('AC4: a company switch closes an open picker and drops its '
        'results (P03)', (tester) async {
      await pump(tester);
      server.holdCustomers = Completer<void>();
      await tester.tap(find.byKey(const ValueKey('buyer-choose')));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      expect(find.text('Pick a customer'), findsOneWidget);
      container.read(_workspaceState.notifier).set(_workspace(company: 'c2'));
      await tester.pump();
      await tester.pumpAndSettle();
      expect(find.text('Pick a customer'), findsNothing);
      // The first company's answer arrives late: nothing shows it.
      server.holdCustomers!.complete();
      server.holdCustomers = null;
      await tester.pumpAndSettle();
      expect(find.text('Acme Corp'), findsNothing);
      expect(selection(tester), noCustomerSelected);
      container.read(_workspaceState.notifier).set(_workspace());
      await tester.pumpAndSettle();
    });

    testWidgets('AC4: a switch drops the buyer and lines picked before it', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(find.byKey(const ValueKey('buyer-choose')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Acme Corp'));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('line-0-catalog')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Rice 5kg'));
      await tester.pumpAndSettle();
      expect(selection(tester), 'CUST-0001 · Company');
      container.read(_workspaceState.notifier).set(_workspace(company: 'c2'));
      await tester.pumpAndSettle();
      expect(selection(tester), noCustomerSelected);
      expect(buyerField(tester).controller!.text, isEmpty);
      expect(firstLine(descriptionOnlyText), findsOneWidget);
      container.read(_workspaceState.notifier).set(_workspace());
      await tester.pumpAndSettle();
    });

    testWidgets('AC4: an item picker open during a switch closes too', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(find.byKey(const ValueKey('line-0-catalog')));
      await tester.pumpAndSettle();
      expect(find.text('Pick an item'), findsOneWidget);
      container.read(_workspaceState.notifier).set(_workspace(company: 'c2'));
      await tester.pumpAndSettle();
      expect(find.text('Pick an item'), findsNothing);
      expect(firstLine(descriptionOnlyText), findsOneWidget);
      container.read(_workspaceState.notifier).set(_workspace());
      await tester.pumpAndSettle();
    });

    testWidgets('AC5: without invoice.draft.write a forced open is denied and '
        'loads nothing', (tester) async {
      await pump(tester, facts: _facts(invoiceGrant: false));
      expect(find.text('You don\u2019t have access'), findsOneWidget);
      expect(find.text(draftDeniedMessage), findsOneWidget);
      expect(find.byKey(const ValueKey('buyer-choose')), findsNothing);
      expect(find.byKey(const ValueKey('line-0-catalog')), findsNothing);
      expect(server.requests, isEmpty);
    });

    testWidgets('AC5: a read-only workspace or All branches is denied with '
        'the reason', (tester) async {
      await pump(tester, facts: _facts(readOnly: true));
      expect(find.text('You don\u2019t have access'), findsOneWidget);
      expect(find.text(readOnlyReason), findsOneWidget);
      expect(server.requests, isEmpty);
    });

    testWidgets('AC5: All branches is denied with the reason', (tester) async {
      await pump(tester, facts: _facts(concreteBranch: false));
      expect(find.text(allBranchesReason), findsOneWidget);
      expect(server.requests, isEmpty);
    });

    for (final (name, sheet) in [
      ('customer', const CustomerPickerSheet()),
      ('item', const ItemPickerSheet()),
    ]) {
      testWidgets('AC5: a forced $name picker without the key is denied', (
        tester,
      ) async {
        await pump(tester, facts: _facts(invoiceGrant: false), home: sheet);
        expect(find.text('You don\u2019t have access'), findsOneWidget);
        expect(server.requests, isEmpty);
      });
    }
  });
}
