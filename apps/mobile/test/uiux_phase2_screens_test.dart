// UIUX phase 2: layout of the redesigned screens (More, customers, products,
// invoice detail, editor, historical record, scan, pickers, credits), and
// no overflow on small phones, at large text or in the dark theme.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/credits/presentation/screens/invoice_credits_screen.dart';
import 'package:mobile/features/delivery/presentation/invoice_scan_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/historical_record_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/features/setup/presentation/screens/customers_screen.dart';
import 'package:mobile/features/setup/presentation/screens/products_services_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';

const _doc = '6f1b6a8e-1d2c-4a5b-9c3d-000000000001';

Map<String, Object?> _customer(
  int id,
  String name, {
  String type = 'Company',
}) => {
  'id': '$id',
  'customerNo': 'C-$id',
  'status': 'Active',
  'name': name,
  'type': type,
  'tin': '123-456-789-00000',
  'email': 'a@b.c',
  'phone': '1',
  'address': 'Manila',
  'creditLimit': '0.00',
  'balance': '0.00',
  'arStatus': 'Current',
  'protected': 'No',
  'notes': '',
};

final _item = {
  'id': '1',
  'referenceNo': 'PS-2026-0001',
  'status': 'Active',
  'taxCode': '',
  'sku': 'RICE-5',
  'barcode': '',
  'name': 'Rice 5kg',
  'description': 'Rice',
  'type': 'Product',
  'unit': 'piece',
  'unitPrice': '120.00',
  'cost': '80.00',
  'discountable': 'No',
  'isFood': 'No',
  'statutoryDiscountClassification': null,
  'notes': '',
  'salesAccount': '',
  'inventoryAccount': '',
  'cogsAccount': '',
};

final _invoice = {
  'id': 1,
  'invoiceNo': '0000770001',
  'primaryDocumentNo': '0000770001',
  'receiptNo': 'R-1',
  'documentLabel': 'Sales Invoice',
  'transactionDate': '2026-11-15',
  'dueDate': null,
  'status': 'posted',
  'paymentStatus': 'unpaid',
  'recordOrigin': 'system_issued',
  'manualSerial': null,
  'customerId': 3,
  'sourceCustomerName': null,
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
      'description': 'A rather long item description that wraps onto lines',
      'quantity': '1.0000',
      'unitPrice': '1000.00',
      'netAmount': '1000.00',
      'discountAmount': '0.00',
      'grossAmount': '1120.00',
      'vatAmount': '120.00',
    },
  ],
};

class _Server implements HttpClientAdapter {
  List<Map<String, Object?>> customers = [
    _customer(1, 'Walk-in Customer', type: 'Walk-in'),
    _customer(2, 'North Buyer'),
  ];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    final Object? body;
    if (path.endsWith('/workspace-data/customers')) {
      body = {'records': customers};
    } else if (path.endsWith('/workspace-data/products-services')) {
      body = {
        'records': [_item],
        'allowedItemTypes': ['Product', 'Service', 'Fee'],
      };
    } else if (path.endsWith('/invoices/1')) {
      body = _invoice;
    } else if (path.endsWith('/accounting/documents')) {
      body = {
        'documents': [
          {
            'id': _doc,
            'kind': 'invoice',
            'event': 'invoice_posted',
            'status': 'pending',
            'documentNumber': '0000770001',
            'invoiceId': 1,
            'paymentId': null,
            'createdAt': '2026-11-15T02:05:00.000Z',
            'readyAt': null,
            'attempts': 0,
            'lastErrorCode': null,
            'retention': null,
          },
        ],
      };
    } else if (path.endsWith('/invoice-credits') ||
        path.endsWith('/invoice-credits/refunds')) {
      body = <Object?>[];
    } else {
      return ResponseBody.fromString('{}', 404);
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

const _routes = {
  '/dashboard',
  '/accounting/sales-invoice',
  '/accounting/credit-memo',
  '/accounting/customers',
  '/accounting/products-services',
};

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: _routes,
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

/// The phones the spec checks: (size, text scale).
const _phones = [
  (Size(360, 800), 1.0),
  (Size(390, 844), 1.0),
  (Size(320, 700), 2.0),
];

void main() {
  late _Server server;
  setUp(() => server = _Server());

  Future<void> pump(
    WidgetTester tester,
    Widget screen, {
    Size size = const Size(390, 844),
    double textScale = 1,
    Brightness brightness = Brightness.light,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final access = _access();
    // The last screen leaves first, while its providers are still alive.
    await tester.pumpWidget(const SizedBox());
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith((ref) async => access),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        currentWorkspaceProvider.overrideWithValue(
          const Workspace(
            userId: 'u1',
            companyId: 'c1',
            companyName: 'Example',
            branchId: 1,
            branchName: 'Head Office',
            canSwitchCompany: false,
            canSwitchBranch: false,
          ),
        ),
        qrCameraProvider.overrideWithValue(
          (context, onCode, onDenied) => const ColoredBox(color: Colors.teal),
        ),
      ],
    );
    addTearDown(container.dispose);
    addTearDown(() => tester.pumpWidget(const SizedBox()));
    await tester.pumpWidget(
      UncontrolledProviderScope(
        key: UniqueKey(),
        container: container,
        child: MaterialApp(
          theme: ThemeData(brightness: brightness),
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
  }

  final screens = <String, Widget Function()>{
    'More': () => const MoreScreen(),
    'customers': () => const CustomersScreen(),
    'products and services': () => const ProductsServicesScreen(),
    'invoice detail': () => const InvoiceDetailScreen(id: 1),
    'invoice editor': () => const InvoiceDraftScreen(),
    'historical record': () => const HistoricalRecordScreen(),
    'invoice scan': () => const InvoiceScanScreen(),
    'invoice credits': () => const InvoiceCreditsScreen(invoiceId: 1),
  };

  group('no overflow', () {
    for (final entry in screens.entries) {
      testWidgets('${entry.key} fits small phones and large text', (
        tester,
      ) async {
        for (final (size, scale) in _phones) {
          await pump(tester, entry.value(), size: size, textScale: scale);
          expect(tester.takeException(), isNull, reason: '$size x$scale');
        }
      });

      testWidgets('${entry.key} draws in the dark theme', (tester) async {
        await pump(tester, entry.value(), brightness: Brightness.dark);
        expect(tester.takeException(), isNull);
      });
    }
  });

  testWidgets('More groups its destinations into sections of rows', (
    tester,
  ) async {
    await pump(tester, const MoreScreen());
    // RON-416: the tab's title says Setup; the groups below it are labelled.
    expect(find.text('Support'), findsWidgets);
    expect(find.byType(EntityRowTile), findsWidgets);
    // SUP-1 (owner decision 2026-12-14): Support sits above About, so
    // Sign out, still the last row, is scrolled to first.
    await tester.scrollUntilVisible(
      find.text('Sign out'),
      300,
      scrollable: find.byType(Scrollable).last,
    );
    expect(find.text('Sign out'), findsOneWidget);
  });

  testWidgets('invoice detail: summary first, then the PDF notice, '
      'facts and lines', (tester) async {
    await pump(
      tester,
      const InvoiceDetailScreen(id: 1),
      size: const Size(390, 2000),
    );
    double top(Finder f) => tester.getTopLeft(f).dy;
    final number = find.text('Invoice 0000770001');
    final notice = find.text(
      'The saved invoice PDF is being prepared.', // RON-420
    );
    expect(notice, findsOneWidget);
    expect(top(number), lessThan(top(notice)));
    expect(top(notice), lessThan(top(find.text('Lines (1)'))));
  });

  testWidgets('invoice editor pins Save as Draft below the scrolling form', (
    tester,
  ) async {
    await pump(tester, const InvoiceDraftScreen());
    final post = find.byKey(const ValueKey('invoice-save-as-draft'));
    expect(
      find.ancestor(of: post, matching: find.byType(StickyActionBar)),
      findsOneWidget,
    );
    // Owner, 2026-12-17: never greyed out; a press says what is missing.
    tester.widget<FilledButton>(post).onPressed!();
    await tester.pump();
    expect(find.byType(SnackBar), findsOneWidget);
  });

  testWidgets('the pinned action joins the scroll at large text', (
    tester,
  ) async {
    await pump(tester, const InvoiceDraftScreen(), textScale: 2);
    expect(find.byType(StickyActionBar), findsNothing);
  });

  testWidgets('historical record groups its fields and pins Save', (
    tester,
  ) async {
    await pump(tester, const HistoricalRecordScreen());
    expect(find.byType(FormSection), findsWidgets);
    expect(
      find.ancestor(
        of: find.byKey(const ValueKey('historical-save')),
        matching: find.byType(StickyActionBar),
      ),
      findsOneWidget,
    );
  });

  testWidgets('scan: framed camera, a hint and the way to type the number', (
    tester,
  ) async {
    await pump(tester, const InvoiceScanScreen());
    expect(find.text(scanHintText), findsOneWidget);
    await tester.tap(find.text(enterNumberLabel));
    await tester.pump();
    final number = tester.widget<EditableText>(find.byType(EditableText));
    expect(number.focusNode.hasFocus, isTrue);
  });

  testWidgets('the customer picker lists 50 matches and says to narrow', (
    tester,
  ) async {
    server.customers = [for (var i = 1; i <= 60; i++) _customer(i, 'Buyer $i')];
    await pump(
      tester,
      Consumer(
        builder: (context, ref, _) => TextButton(
          onPressed: () => pickCustomer(context, ref),
          child: const Text('open'),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    expect(find.text(pickerNarrowText), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'Buyer 60');
    await tester.pumpAndSettle();
    expect(find.text(pickerNarrowText), findsNothing);
    expect(find.byKey(const ValueKey('customer-60')), findsOneWidget);
  });

  testWidgets('invoice credits pins the request and keeps both histories', (
    tester,
  ) async {
    await pump(tester, const InvoiceCreditsScreen(invoiceId: 1));
    expect(
      find.ancestor(
        of: find.text('New credit memo'), // RON-415
        matching: find.byType(StickyActionBar),
      ),
      findsOneWidget,
    );
    expect(find.text('No credit memos for this invoice.'), findsOneWidget);
    expect(find.text('No refunds for this invoice.'), findsOneWidget);
  });
}
