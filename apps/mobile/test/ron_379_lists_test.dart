// RON-379: the Credit Memos, Customers and Products & Services lists in the
// new look, and beside their open record on a wide window. Everything runs on
// the app's own router.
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
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/shell/app_navigation_rail.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/credit_memo_summary.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/credits/presentation/screens/invoice_credits_screen.dart';
import 'package:mobile/features/credits/presentation/widgets/all_credit_memos.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/setup/presentation/screens/customers_screen.dart';
import 'package:mobile/features/setup/presentation/screens/products_services_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/cards/count_card_row.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, Object?> memoJson(
  int id, {
  String approval = 'posted',
  bool posted = true,
  int invoice = 7,
  String amount = '112.10',
  String createdAt = '2026-12-02T04:00:00.000Z',
}) => {
  'id': id,
  'returnNo': 'SR-00000$id',
  'memoKind': 'price_reduction',
  'salesInvoiceId': invoice,
  'salesInvoiceLineId': 70,
  'originalReceiptNo': '000077000$invoice',
  'originalInvoiceDate': '2026-11-01T00:00:00.000Z',
  'originalSaleReference': 'T-$invoice',
  'customerName': 'Example Buyer $invoice',
  'terminalId': null,
  'branchId': 1,
  'itemName': 'Example item',
  'quantitySold': '2.0000',
  'quantityReturned': '0.0000',
  'eligibleQuantity': '2.0000',
  'itemCondition': 'good',
  'restock': false,
  'returnReason': 'Price corrected',
  'returnAmount': amount,
  'outputVatAmount': '12.00',
  'linkedRefundId': null,
  'linkedRefundRef': null,
  'creditMemoRef': null,
  'requestedById': 'u1',
  'approvedById': null,
  'approvalStatus': approval,
  'postingStatus': posted ? 'posted' : 'unposted',
  'reversalJournalEntryId': null,
  'reversalJournalRef': null,
  'adjustmentDocumentId': posted ? 90 + id : null,
  'adjustmentDocumentNo': posted ? 'CM-000$id' : null,
  'originalNetAmount': '1000.00',
  'returnableAmount': '1120.00',
  'notes': null,
  'createdAt': createdAt,
  'returnedAt': '1970-01-01T00:00:00.000Z',
};

/// Two posted in December and one in November, one requested, one approved,
/// one rejected.
List<Map<String, Object?>> get memosJson => [
  memoJson(6, approval: 'pending', posted: false, amount: '250.50'),
  memoJson(5, approval: 'approved', posted: false, invoice: 8),
  memoJson(4, amount: '0.20'),
  memoJson(3, amount: '0.10'),
  memoJson(2, approval: 'rejected', posted: false),
  // 17:00 UTC on 31 October is 1 November in Manila.
  memoJson(1, amount: '999.00', createdAt: '2026-10-31T17:00:00.000Z'),
];

Map<String, Object?> _customer(
  int id,
  String name, {
  String status = 'Active',
  String type = 'Company',
  String standing = 'Good Standing',
}) => {
  'id': '$id',
  'referenceNo': 'CUST-2026-000$id',
  'status': status,
  'customerNo': 'CUST-$id',
  'type': type,
  'name': name,
  'tin': '000-000-00$id',
  'email': '',
  'phone': '',
  'address': 'Example City',
  'creditLimit': '150000.00',
  'arStatus': standing,
  'isProtected': 'No',
  'notes': '',
};

Map<String, Object?> _item(
  int id,
  String name, {
  String type = 'Product',
  String taxCode = '',
}) => {
  'id': '$id',
  'referenceNo': 'PS-2026-000$id',
  'status': 'Active',
  'taxCode': taxCode,
  'sku': 'SKU-$id',
  'barcode': '',
  'name': name,
  'description': '',
  'type': type,
  'unit': 'piece',
  'unitPrice': '120.00',
  'cost': '80.00',
  'discountable': 'No',
  'isFood': 'No',
  'statutoryDiscountClassification': null,
  'notes': '',
  'salesAccount': '4000 - Sales',
  'inventoryAccount': '',
  'cogsAccount': '',
};

Map<String, Object?> _invoice(int id) => {
  'id': id,
  'invoiceNo': '000077000$id',
  'primaryDocumentNo': '000077000$id',
  'receiptNo': 'R-$id',
  'transactionNo': 'T-$id',
  'transactionDate': '2026-12-01',
  'buyerName': 'Example Buyer $id',
  'branchId': 1,
  'status': 'posted',
  'source': 'electronic',
  'totalAmountDue': '1120.00',
  'balanceDue': '0.00',
};

class ListServer implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  int status = 200;
  List<Map<String, Object?>> memos = memosJson;
  List<Map<String, Object?>> customers = [
    _customer(1, 'Example Supply Corp.'),
    _customer(2, 'Bright Sample Clinic', standing: 'Blocked'),
    _customer(3, 'Ada Example', type: 'Individual', standing: 'Cash Only'),
    _customer(4, 'Closed Sample Store', status: 'Archived'),
  ];
  List<Map<String, Object?>> items = [
    _item(1, 'Sample rice sack', taxCode: 'VAT12 - Output VAT'),
    _item(2, 'Sample paper ream'),
    _item(3, 'Sample design work', type: 'Service'),
  ];

  int count(String end) =>
      requests.where((r) => r.uri.path.endsWith(end)).length;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    var code = 200;
    Object? body = const <Object?>[];
    if (path.endsWith('/setup/state')) {
      body = {
        'companyId': 'c1',
        'isComplete': true,
        'onboardingFinished': true,
        'requirements': const <String, Object?>{},
        'setupSteps': const {'company': true, 'tax': true, 'template': true},
        'skippedSteps': const <Object?>[],
      };
    } else if (path.endsWith('/workspace-data/customers')) {
      code = status;
      body = {'records': customers};
    } else if (path.endsWith('/workspace-data/products-services')) {
      code = status;
      body = {
        'records': items,
        'allowedItemTypes': ['Product', 'Service'],
      };
    } else if (path.endsWith('/invoice-credits')) {
      final invoice = options.uri.queryParameters['salesInvoiceId'];
      code = status;
      body = [
        for (final memo in memos)
          if (invoice == null || '${memo['salesInvoiceId']}' == invoice) memo,
      ];
    } else if (path.endsWith('/invoices')) {
      final offset = int.parse(options.uri.queryParameters['offset'] ?? '0');
      body = [_invoice(7), _invoice(8)].skip(offset).toList();
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      code,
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

class _Auth extends AuthState {
  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {'id': 'u1', 'name': 'Staff', 'email': 's@x.test'},
  });
}

class _Workspaces extends WorkspaceController {
  @override
  Future<WorkspaceStep> build() async => const WorkspaceReady(
    Workspace(
      userId: 'u1',
      companyId: 'c1',
      companyName: 'Example Trading',
      branchId: 1,
      branchName: 'Head Office',
      canSwitchCompany: false,
      canSwitchBranch: false,
    ),
  );
}

AccessFacts _facts({bool readOnly = false}) => AccessFacts(
  allowedRoutes: const {
    '/dashboard',
    '/accounting/sales-invoice',
    '/accounting/credit-memo',
    GrantRoutes.customers,
    GrantRoutes.productsServices,
  },
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: false,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

const phone = Size(360, 640);
const medium = Size(600, 960);
const tablet = Size(800, 1280);
const wide = Size(1280, 800);

void resize(WidgetTester tester, Size size) {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
}

/// The whole app at [path].
Future<GoRouter> pumpApp(
  WidgetTester tester,
  ListServer server,
  String path, {
  Size size = phone,
  double textScale = 1,
  Brightness brightness = Brightness.light,
  bool readOnly = false,
}) async {
  // One app at a time: the last one goes with its router first.
  await tester.pumpWidget(const SizedBox());
  resize(tester, size);
  addTearDown(tester.view.reset);
  SharedPreferences.setMockInitialValues({});
  final prefs = await SharedPreferences.getInstance();
  final facts = _facts(readOnly: readOnly);
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server,
      ),
      authStateProvider.overrideWith(_Auth.new),
      workspaceControllerProvider.overrideWith(_Workspaces.new),
      accessProvider.overrideWith(
        (ref) async => Access(facts, computeCapabilities(facts)),
      ),
      resumeRevalidationProvider.overrideWith(_Idle.new),
      sharedPreferencesProvider.overrideWithValue(prefs),
      dashboardClockProvider.overrideWithValue(
        () => DateTime.utc(2026, 12, 16, 4),
      ),
    ],
  );
  addTearDown(container.dispose);
  addTearDown(() => tester.pumpWidget(const SizedBox()));
  final router = container.read(appRouterProvider);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp.router(
        debugShowCheckedModeBanner: false,
        routerConfig: router,
        theme: brightness == Brightness.dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pump(const Duration(seconds: 1));
  router.go(path);
  await tester.pumpAndSettle();
  return router;
}

/// The app's own fonts, so that widths and heights are the real ones.
Future<void> loadAppFonts() async {
  for (final (family, files) in [
    ('Inter', ['Regular', 'Medium', 'SemiBold', 'Bold']),
    ('Parkinsans', ['Bold']),
  ]) {
    final loader = FontLoader(family);
    for (final weight in files) {
      loader.addFont(
        File(
          'assets/fonts/$family-$weight.ttf',
        ).readAsBytes().then(ByteData.sublistView),
      );
    }
    await loader.load();
  }
}

void main() {
  setUpAll(loadAppFonts);
  late ListServer server;
  setUp(() => server = ListServer());

  String location(GoRouter router) =>
      router.routerDelegate.currentConfiguration.uri.path;

  Future<void> openAllMemos(WidgetTester tester) async {
    await tester.tap(find.text('All memos'));
    await tester.pumpAndSettle();
  }

  Future<void> reveal(WidgetTester tester, Finder row) =>
      tester.scrollUntilVisible(
        row,
        80,
        scrollable: find
            .descendant(
              of: find.byType(ListView).first,
              matching: find.byType(Scrollable),
            )
            .first,
      );

  List<String> titles(WidgetTester tester) => [
    for (final row in tester.widgetList<EntityRowTile>(
      find.byType(EntityRowTile, skipOffstage: false),
    ))
      row.title,
  ];

  Finder card(String label) => find.descendant(
    of: find.byType(CountCardRow),
    matching: find.bySemanticsLabel(RegExp('^$label, ')),
  );

  group('credit memo summary', () {
    final memos = [for (final json in memosJson) parseCreditMemo(json)];

    test('adds exact cents over this Manila month only', () {
      final summary = CreditMemoSummary.of(
        memos,
        BusinessDate.todayInManila(DateTime.utc(2026, 12, 16)),
      );
      expect(summary.postedCount, 2);
      expect(summary.postedTotal, '0.30');
      expect(summary.awaitingCount, 1);
      expect(summary.awaitingTotal, '250.50');
    });

    test('groups by the Manila month, keeping the order', () {
      final groups = memosByMonth(memos);
      expect(
        [for (final g in groups) g.$1],
        ['December 2026', 'November 2026'],
      );
      expect([for (final m in groups.first.$2) m.id], [6, 5, 4, 3, 2]);
      expect([for (final m in groups.last.$2) m.id], [1]);
    });
  });

  group('Credit Memos', () {
    testWidgets('By invoice first; every memo is read only when asked for', (
      tester,
    ) async {
      await pumpApp(tester, server, '/credit-memos', size: tablet);
      expect(find.textContaining('Example Buyer 7'), findsOneWidget);
      expect(server.count('/invoice-credits'), 0);
      // The server has no list of every refund, so no such view.
      expect(find.text('Refunds'), findsNothing);
      await openAllMemos(tester);
      expect(server.count('/invoice-credits'), 1);
      expect(find.byType(AllCreditMemos), findsOneWidget);
    });

    testWidgets('All memos: the figures, the chips, and the memos by month', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pumpApp(tester, server, '/credit-memos', size: tablet);
      await openAllMemos(tester);
      expect(
        find.bySemanticsLabel('Posted credits · Dec, ₱0.30, 2 credit memos'),
        findsOneWidget,
      );
      expect(
        find.bySemanticsLabel('Awaiting approval, 1, ₱250.50 requested'),
        findsOneWidget,
      );
      expect(titles(tester), [
        'SR-000006',
        'SR-000005',
        'CM-0004',
        'CM-0003',
        'SR-000002',
        'CM-0001',
      ]);
      expect(find.widgetWithText(AppGroupLabel, 'December 2026'), findsOne);
      expect(find.widgetWithText(AppGroupLabel, 'November 2026'), findsOne);
      expect(find.text('For 0000770008'), findsOneWidget);
      expect(find.textContaining('−₱250.50'), findsOneWidget);
      expect(find.widgetWithText(StatusPill, 'Requested'), findsOneWidget);

      for (final (chip, shown) in [
        ('Requested', ['SR-000006']),
        ('Approved', ['SR-000005']),
        ('Posted', ['CM-0004', 'CM-0003', 'CM-0001']),
      ]) {
        await tester.tap(find.widgetWithText(ChoiceChip, chip));
        await tester.pumpAndSettle();
        expect(titles(tester), shown, reason: chip);
        // The figures stay those of the whole list.
        expect(card('Awaiting approval'), findsOneWidget);
        expect(
          find.bySemanticsLabel('Awaiting approval, 1, ₱250.50 requested'),
          findsOneWidget,
        );
      }
      semantics.dispose();
    });

    testWidgets('a search with no match clears; a refusal and a failure are '
        'told apart and show no figures', (tester) async {
      await pumpApp(tester, server, '/credit-memos', size: tablet);
      await openAllMemos(tester);
      await tester.enterText(
        find.widgetWithText(TextField, 'Search credit memos'),
        'nothing like it',
      );
      await tester.pumpAndSettle();
      expect(find.text('No credit memos match.'), findsOneWidget);
      await tester.tap(find.text('Clear filters'));
      await tester.pumpAndSettle();
      expect(titles(tester), hasLength(6));

      for (final status in [403, 500]) {
        final failing = ListServer()..status = status;
        await pumpApp(tester, failing, '/credit-memos', size: tablet);
        await openAllMemos(tester);
        expect(find.byType(CountCardRow), findsNothing);
        expect(find.byType(EntityRowTile), findsNothing);
        expect(
          find.text('Retry'),
          status == 403 ? findsNothing : findsOneWidget,
        );
        await tester.pumpWidget(const SizedBox());
      }
    });

    testWidgets('the request button is pinned, and only with the grant', (
      tester,
    ) async {
      await pumpApp(
        tester,
        server,
        '/credit-memos',
        size: const Size(390, 844),
      );
      await openAllMemos(tester);
      expect(
        find.descendant(
          of: find.byType(StickyActionBar),
          matching: find.widgetWithText(FilledButton, 'Request credit memo'),
        ),
        findsOneWidget,
      );
      await tester.pumpWidget(const SizedBox());
      await pumpApp(tester, server, '/credit-memos', readOnly: true);
      await openAllMemos(tester);
      final request = find.widgetWithText(FilledButton, 'Request credit memo');
      expect(
        request.evaluate().isEmpty ||
            tester.widget<FilledButton>(request).onPressed == null,
        isTrue,
      );
    });

    for (final size in [phone, medium, tablet]) {
      testWidgets('a memo is its own screen at ${size.width.toInt()}, and '
          'Back returns to All memos', (tester) async {
        final router = await pumpApp(
          tester,
          server,
          '/credit-memos',
          size: size,
        );
        await openAllMemos(tester);
        await reveal(tester, find.text('SR-000005'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('SR-000005'));
        await tester.pumpAndSettle();
        expect(location(router), '/credit-memos/invoices/8/memos/5');
        expect(find.byType(CreditMemoDetailScreen), findsOneWidget);
        expect(find.byType(CreditMemosScreen), findsNothing);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();
        expect(location(router), '/credit-memos');
        expect(find.byType(AllCreditMemos), findsOneWidget);
      });
    }

    testWidgets('wide: the open memo, then an invoice, beside the list', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      final router = await pumpApp(tester, server, '/credit-memos', size: wide);
      expect(find.text('Nothing open'), findsOneWidget);
      await openAllMemos(tester);
      for (final id in [5, 2]) {
        await reveal(tester, find.text('SR-00000$id').first);
        await tester.pumpAndSettle();
        await tester.tap(find.text('SR-00000$id').first);
        await tester.pumpAndSettle();
        final memo = find.byType(CreditMemoDetailScreen);
        expect(tester.widget<CreditMemoDetailScreen>(memo).memoId, id);
        expect(
          tester.getSize(find.byType(CreditMemosScreen)).width,
          AppLayout.listPaneWidth,
        );
        expect(
          [
            for (final row in tester.widgetList<EntityRowTile>(
              find.byType(EntityRowTile),
            ))
              if (row.selected) row.title,
          ],
          ['SR-00000$id'],
        );
      }
      expect(find.byType(BackButton), findsNothing);
      await tester.tap(find.text('By invoice'));
      await tester.pumpAndSettle();
      await reveal(tester, find.textContaining('Example Buyer 8'));
      await tester.pumpAndSettle();
      await tester.tap(find.textContaining('Example Buyer 8'));
      await tester.pumpAndSettle();
      expect(location(router), '/credit-memos/invoices/8');
      expect(find.byType(InvoiceCreditsScreen), findsOneWidget);
      expect(find.byType(CreditMemosScreen), findsOneWidget);
      expect(tester.takeException(), isNull);
      semantics.dispose();
    });

    testWidgets('wide: a memo pushed over another page is a full screen', (
      tester,
    ) async {
      final router = await pumpApp(tester, server, '/dashboard', size: wide);
      router.push('/credit-memos/invoices/8/memos/5');
      await tester.pumpAndSettle();
      expect(find.byType(CreditMemoDetailScreen), findsOneWidget);
      expect(find.byType(CreditMemosScreen), findsNothing);
      expect(find.byType(BackButton), findsOneWidget);
    });
  });

  group('Customers', () {
    testWidgets('the figures are of the whole list; rows are A–Z', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pumpApp(tester, server, '/more/customers', size: tablet);
      for (final label in [
        'Total, 4',
        'Active, 3',
        'Cash only, 1',
        'Blocked, 1',
      ]) {
        expect(find.bySemanticsLabel(label), findsOneWidget, reason: label);
      }
      expect(find.text('3 customers · A–Z'), findsOneWidget);
      expect(titles(tester), [
        'Ada Example',
        'Bright Sample Clinic',
        'Example Supply Corp.',
      ]);
      expect(
        tester
            .widget<StatusPill>(
              find.widgetWithText(StatusPill, 'Good Standing'),
            )
            .tone,
        StatusTone.strong,
      );
      expect(
        tester
            .widget<StatusPill>(find.widgetWithText(StatusPill, 'Blocked'))
            .tone,
        StatusTone.danger,
      );
      semantics.dispose();
    });

    testWidgets('the type chips narrow the list', (tester) async {
      await pumpApp(tester, server, '/more/customers', size: tablet);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Individuals'));
      await tester.pumpAndSettle();
      expect(titles(tester), ['Ada Example']);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Companies'));
      await tester.pumpAndSettle();
      expect(titles(tester), ['Bright Sample Clinic', 'Example Supply Corp.']);
      await tester.tap(find.text('Clear filters'));
      await tester.pumpAndSettle();
      expect(titles(tester), hasLength(3));
    });

    testWidgets('the figures make room while a long list is scrolled', (
      tester,
    ) async {
      server.customers = [
        for (var i = 10; i < 50; i++) _customer(i, 'Example Buyer $i'),
      ];
      await pumpApp(
        tester,
        server,
        '/more/customers',
        size: const Size(390, 844),
      );
      final cards = find.byType(CountCardRow);
      final height = tester.getSize(cards).height;
      expect(height, greaterThan(40));
      final list = find.byType(ListView);
      await tester.drag(list, const Offset(0, -300));
      await tester.pumpAndSettle();
      expect(tester.getSize(cards).height, 0);
      await tester.fling(list, const Offset(0, 2000), 4000);
      await tester.pumpAndSettle();
      expect(tester.getSize(cards).height, height);
    });

    testWidgets('wide: the form opens beside the list, another row replaces '
        'it, and unsaved input is asked about', (tester) async {
      await pumpApp(tester, server, '/more/customers', size: wide);
      final form = find.byType(CustomerFormScreen);
      Finder row(String name) => find.descendant(
        of: find.byType(CustomersScreen),
        matching: find.text(name),
      );
      expect(find.text('No customer open'), findsOneWidget);
      await tester.tap(row('Ada Example'));
      await tester.pumpAndSettle();
      expect(form, findsOneWidget);
      expect(find.byType(CustomersScreen), findsOneWidget);
      expect(find.byType(AppNavigationRail), findsOneWidget);
      expect(
        tester.getRect(form).left,
        greaterThanOrEqualTo(AppLayout.navRailWidth + AppLayout.listPaneWidth),
      );
      expect(
        tester
            .widgetList<EntityRowTile>(find.byType(EntityRowTile))
            .singleWhere((r) => r.selected)
            .title,
        'Ada Example',
      );
      expect(tester.widget<CustomerFormScreen>(form).customer!.id, '3');

      await tester.tap(row('Bright Sample Clinic'));
      await tester.pumpAndSettle();
      expect(form, findsOneWidget);
      expect(tester.widget<CustomerFormScreen>(form).customer!.id, '2');

      await tester.enterText(
        find.widgetWithText(TextField, 'Customer name'),
        'Typed name',
      );
      await tester.pumpAndSettle();
      await tester.tap(row('Ada Example'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);
      await tester.tap(find.text('Keep editing'));
      await tester.pumpAndSettle();
      expect(tester.widget<CustomerFormScreen>(form).customer!.id, '2');
      expect(find.text('Typed name'), findsOneWidget);

      // Turning the window keeps the form and what was typed.
      final state = tester.state(form);
      for (final size in [tablet, phone, wide]) {
        resize(tester, size);
        await tester.pumpAndSettle();
        expect(tester.state(form), same(state), reason: '$size');
        expect(find.text('Typed name'), findsOneWidget, reason: '$size');
        expect(
          find.byType(CustomersScreen),
          size == wide ? findsOneWidget : findsNothing,
        );
        expect(tester.takeException(), isNull, reason: '$size');
      }
      await tester.tap(row('Ada Example'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Discard'));
      await tester.pumpAndSettle();
      expect(tester.widget<CustomerFormScreen>(form).customer!.id, '3');
      await tester.tap(find.byType(CloseButton));
      await tester.pumpAndSettle();
      expect(form, findsNothing);
      expect(find.text('No customer open'), findsOneWidget);
    });

    testWidgets('a phone and a tablet upright show the form alone', (
      tester,
    ) async {
      for (final size in [phone, medium, tablet]) {
        await pumpApp(tester, server, '/more/customers', size: size);
        await reveal(tester, find.text('Ada Example'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Ada Example'));
        await tester.pumpAndSettle();
        expect(find.byType(CustomerFormScreen), findsOneWidget);
        expect(find.byType(CustomersScreen), findsNothing);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();
        expect(find.byType(CustomersScreen), findsOneWidget);
        await tester.pumpWidget(const SizedBox());
      }
    });
  });

  group('Products & Services', () {
    testWidgets('the segments count the list; All groups it by kind', (
      tester,
    ) async {
      await pumpApp(tester, server, '/more/products-services', size: tablet);
      expect(titles(tester), ['Sample rice sack', 'Sample paper ream']);
      expect(find.text(' · 2'), findsOneWidget);
      expect(find.text(' · 1'), findsOneWidget);
      expect(find.text(' · 3'), findsOneWidget);
      expect(find.text('Fees'), findsNothing);
      // The tax code of the item that names one, and no chip otherwise.
      expect(find.widgetWithText(StatusPill, 'VAT12'), findsOneWidget);
      expect(find.byType(StatusPill), findsOneWidget);
      await tester.tap(find.text('All'));
      await tester.pumpAndSettle();
      expect(titles(tester), [
        'Sample design work',
        'Sample rice sack',
        'Sample paper ream',
      ]);
      expect(find.widgetWithText(AppGroupLabel, 'Services'), findsOneWidget);
      expect(find.widgetWithText(AppGroupLabel, 'Products'), findsOneWidget);
    });

    testWidgets('wide: the item form opens beside the list', (tester) async {
      await pumpApp(tester, server, '/more/products-services', size: wide);
      expect(find.text('No item open'), findsOneWidget);
      await tester.tap(find.text('Sample rice sack'));
      await tester.pumpAndSettle();
      expect(find.byType(ItemFormScreen), findsOneWidget);
      expect(find.byType(ProductsServicesScreen), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  test('the new pairs of panes, and nothing under them', () {
    expect(listPaneRoot('/credit-memos/invoices/2'), '/credit-memos');
    expect(listPaneRoot('/credit-memos/invoices/2/memos/3'), '/credit-memos');
    expect(listPaneRoot('/more/customers'), '/more/customers');
    for (final path in [
      '/credit-memos/register',
      '/credit-memos/invoices/2/request',
      '/credit-memos/invoices/2/refund',
      '/credit-memos/invoices/2/refunds/3',
      '/more/tax-settings',
    ]) {
      expect(listPaneRoot(path), isNull, reason: path);
    }
  });

  for (final size in [phone, medium, tablet, wide]) {
    for (final brightness in Brightness.values) {
      for (final scale in [1.0, 2.0]) {
        testWidgets('no overflow at ${size.width.toInt()}x'
            '${size.height.toInt()}, ${brightness.name}, ${scale}x text', (
          tester,
        ) async {
          for (final (path, tap) in [
            ('/credit-memos', 'All memos'),
            ('/more/customers', null),
            ('/more/products-services', 'All'),
          ]) {
            await pumpApp(
              tester,
              server,
              path,
              size: size,
              brightness: brightness,
              textScale: scale,
            );
            expect(tester.takeException(), isNull, reason: path);
            if (tap != null) {
              await tester.ensureVisible(find.text(tap).first);
              await tester.pumpAndSettle();
              await tester.tap(find.text(tap).first);
              await tester.pumpAndSettle();
            }
            expect(tester.takeException(), isNull, reason: path);
            // A row can be reached and opened, and its target is large enough.
            final list = find.byType(ListView).last;
            final rows = find.byType(EntityRowTile, skipOffstage: false);
            for (
              var i = 0;
              i < 30 && rows.hitTestable().evaluate().isEmpty;
              i++
            ) {
              final area = tester.getRect(list);
              await tester.dragFrom(
                area.topCenter + const Offset(0, 24),
                const Offset(0, -60),
              );
              await tester.pumpAndSettle();
            }
            expect(rows.hitTestable(), findsWidgets, reason: path);
            expect(tester.getSize(rows.first).height, greaterThanOrEqualTo(48));
            await tester.tapAt(
              tester.getTopLeft(rows.hitTestable().first) +
                  const Offset(24, 40),
            );
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull, reason: '$path, open');
            await tester.pumpWidget(const SizedBox());
          }
        });
      }
    }
  }
}
