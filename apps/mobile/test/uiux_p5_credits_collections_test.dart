// UIUX-P5, area D: the rebuilt credit memo, refund, collection and receipt
// screens. Each layout's main elements are there, its primary action sits in
// the bottom bar, and 360x640 at 200 % text draws without overflow in the
// light and dark brand themes.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/collections/data/collection.dart';
import 'package:mobile/features/collections/presentation/providers/collection_history_provider.dart';
import 'package:mobile/features/collections/presentation/providers/collection_provider.dart';
import 'package:mobile/features/collections/presentation/screens/collection_history_screen.dart';
import 'package:mobile/features/collections/presentation/screens/collection_screen.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/refund_request.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/credits/presentation/providers/credit_request_provider.dart';
import 'package:mobile/features/credits/presentation/providers/refund_request_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/credits/presentation/screens/credit_request_screen.dart';
import 'package:mobile/features/credits/presentation/screens/invoice_credits_screen.dart';
import 'package:mobile/features/credits/presentation/screens/refund_detail_screen.dart';
import 'package:mobile/features/credits/presentation/screens/refund_request_screen.dart';
import 'package:mobile/features/credits/presentation/widgets/record_widgets.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/display/summary_header.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {
      '/dashboard',
      '/accounting/sales-invoice',
      '/accounting/credit-memo',
    },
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

CreditMemo _memo(
  int id, {
  CreditStatus status = CreditStatus.pending,
  bool posted = false,
  int line = 70,
  String amount = '224.00',
  String vat = '24.00',
}) => CreditMemo(
  id: id,
  returnNo: 'SR-00000$id',
  priceReduction: true,
  salesInvoiceId: 7,
  sourceInvoiceNo: '0000770007',
  customerName: 'ACME Trading',
  itemName: 'Synthetic item',
  quantityReturned: '0.0000',
  itemCondition: 'good',
  restock: false,
  reason: 'Price agreed after delivery',
  amount: amount,
  vat: vat,
  status: status,
  posted: posted,
  documentNo: posted ? 'CM-00000$id' : null,
  hasDocument: posted,
  linkedRefundRef: null,
  requestedAt: DateTime.utc(2026, 12, 2, 3),
  postedAt: posted ? DateTime.utc(2026, 12, 3, 3) : null,
  lineId: line,
);

CreditRefund _refund(int id, CreditStatus status) => CreditRefund(
  id: id,
  refundNo: 'RF-00000$id',
  salesInvoiceId: 7,
  sourceInvoiceNo: '0000770007',
  method: 'cash',
  amount: '100.00',
  linkedReturnRef: 'SR-000004',
  reason: 'Buyer returned the item',
  status: status,
  posted: false,
  requestedAt: DateTime.utc(2026, 12, 4, 3),
);

Map<String, Object?> _invoiceJson({String balance = '1254.40'}) => {
  'id': 7,
  'invoiceNo': '0000770007',
  'status': 'posted',
  'paymentStatus': 'unpaid',
  'salesType': 'credit',
  'transactionDate': '2026-12-01',
  'buyerName': 'ACME Trading',
  'lineItems': [
    {
      'id': 70,
      'lineNo': 1,
      'description': 'Synthetic item',
      'quantity': '2.00',
      'unitPrice': '500.00',
      'netAmount': '1000.00',
      'vatAmount': '120.00',
      'vatInclusive': false,
      'grossAmount': '1120.00',
      'discountAmount': '0.00',
    },
    {
      'id': 71,
      'lineNo': 2,
      'description': 'Second item',
      'quantity': '1.00',
      'unitPrice': '100.00',
      'netAmount': '100.00',
      'vatAmount': '12.00',
      'vatInclusive': false,
      'grossAmount': '112.00',
      'discountAmount': '0.00',
    },
  ],
  'grossAmount': '1254.40',
  'discountAmount': '0.00',
  'outputVatAmount': '134.40',
  'netAmount': '1254.40',
  'withholdingTax': '20.00',
  'totalAmountDue': '1254.40',
  'amountPaid': '0.00',
  'balanceDue': balance,
  'payments': [
    {
      'id': 3,
      'paymentMethod': 'cash',
      'amount': '100.00',
      'referenceNo': null,
      'receivedAt': '2026-12-02T03:00:00.000Z',
      'receivedById': 'u1',
    },
  ],
};

CollectionEntry _payment(int id, String applied, String after) =>
    CollectionEntry(
      id: id,
      receiptNo: 'CR-000004$id',
      receiptType: 'collection_receipt',
      tender: id.isEven ? 'bank_transfer' : 'cash',
      amountTendered: applied,
      amountApplied: applied,
      withholdingApplied: '0.00',
      changeAmount: '0.00',
      balanceDueAfter: after,
      referenceNo: id.isEven ? 'BT-7781' : null,
      status: 'posted',
      receivedAt: DateTime.utc(2026, 12, 2 + id, 3),
    );

/// Answers the source-invoice register and nothing else.
class _Register implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async => ResponseBody.fromString(
    jsonEncode([
      for (final id in [1, 2])
        {
          'id': id,
          'invoiceNo': '00000$id',
          'primaryDocumentNo': '00000$id',
          'receiptNo': 'R-$id',
          'transactionNo': 'T-$id',
          'transactionDate': '2026-12-01',
          'buyerName': id == 1 ? 'ACME Trading' : 'Northwind Supply Co.',
          'branchId': 1,
          'status': id == 1 ? 'posted' : 'paid',
          'source': 'electronic',
          'totalAmountDue': '1120.00',
          'balanceDue': '0.00',
        },
    ]),
    200,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );

  @override
  void close({bool force = false}) {}
}

void main() {
  late LocalDatabase db;

  setUp(() => db = LocalDatabase(NativeDatabase.memory()));
  tearDown(() => db.close());

  final memos = [
    _memo(1, status: CreditStatus.posted, posted: true),
    _memo(2),
    _memo(3, status: CreditStatus.rejected),
    // Line 2 is fully credited.
    _memo(
      4,
      status: CreditStatus.approved,
      line: 71,
      amount: '112.00',
      vat: '12.00',
    ),
  ];
  final refunds = [
    _refund(5, CreditStatus.approved),
    _refund(6, CreditStatus.pending),
  ];

  Future<void> pump(
    WidgetTester tester,
    Widget screen, {
    Size size = const Size(430, 1800),
    double textScale = 1,
    bool dark = false,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final source = parseCollectionSource(_invoiceJson());
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = _Register(),
        ),
        accessProvider.overrideWith((ref) async => _access()),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        operationRecordStoreProvider.overrideWithValue(
          OperationRecordStore(database: (_) async => db),
        ),
        creditMemoRegisterProvider.overrideWith((ref) async => memos),
        invoiceCreditMemosProvider(7).overrideWith((ref) async => memos),
        invoiceRefundsProvider(7).overrideWith((ref) async => refunds),
        creditRequestSourceProvider(
          7,
        ).overrideWith((ref) async => source.invoice),
        refundSourceInvoiceProvider(
          7,
        ).overrideWith((ref) async => source.invoice),
        refundCapProvider(7, 'SR-000001').overrideWith(
          (ref) async => const RefundCap(
            maximum: '112.00',
            creditRemaining: '224.00',
            refundableTender: '112.00',
          ),
        ),
        collectionSourceProvider(7).overrideWith((ref) async => source),
        collectionHistoryProvider(7).overrideWith(
          (ref) async => [
            _payment(1, '400.00', '854.40'),
            _payment(2, '300.00', '554.40'),
          ],
        ),
        collectionEntryProvider(
          1,
        ).overrideWith((ref) async => _payment(1, '400.00', '854.40')),
        receiptDocumentsProvider(1).overrideWith(
          (ref) async => [
            SavedDocument(
              id: 'doc-ready',
              event: 'payment_recorded',
              status: DocumentStatus.ready,
              documentNumber: 'CR-0000041',
              createdAt: DateTime.utc(2026, 12, 3, 3),
            ),
            SavedDocument(
              id: 'doc-pending',
              event: 'payment_recorded',
              status: DocumentStatus.pending,
              documentNumber: 'CR-0000041-B',
              createdAt: DateTime.utc(2026, 12, 3, 4),
            ),
          ],
        ),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          theme: FlexThemeConfig.light(AppColorScheme.brand),
          darkTheme: FlexThemeConfig.dark(AppColorScheme.brand),
          themeMode: dark ? ThemeMode.dark : ThemeMode.light,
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

  Finder inBar(Finder target) =>
      find.ancestor(of: target, matching: find.byType(StickyActionBar));

  final screens = <String, Widget>{
    'credit memos tab': const CreditMemosScreen(),
    'invoice credits': const InvoiceCreditsScreen(
      invoiceId: 7,
      invoiceNo: '0000770007',
    ),
    'pending memo': const CreditMemoDetailScreen(invoiceId: 7, memoId: 2),
    'posted memo': const CreditMemoDetailScreen(invoiceId: 7, memoId: 1),
    'approved refund': const RefundDetailScreen(invoiceId: 7, refundId: 5),
    'credit request': const CreditRequestScreen(invoiceId: 7),
    'refund request': const RefundRequestScreen(invoiceId: 7, memoId: 1),
    'collect': const CollectionScreen(invoiceId: 7),
    'payments': const CollectionHistoryScreen(invoiceId: 7),
    'receipt': const CollectionReceiptScreen(invoiceId: 7, paymentId: 1),
  };

  group('360x640 at 200 % text', () {
    for (final entry in screens.entries) {
      for (final dark in [false, true]) {
        testWidgets('${entry.key} draws without overflow in '
            '${dark ? 'dark' : 'light'}', (tester) async {
          await pump(
            tester,
            entry.value,
            size: const Size(360, 640),
            textScale: 2,
            dark: dark,
          );
          expect(tester.takeException(), isNull);
          // The whole screen scrolls through without an overflow.
          final list = find.byType(Scrollable).first;
          await tester.drag(list, const Offset(0, -3000));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
        });
      }
    }

    testWidgets('the primary action joins the scroll and stays reachable', (
      tester,
    ) async {
      for (final (screen, label) in [
        (screens['invoice credits']!, 'New credit memo'), // RON-415
        (screens['pending memo']!, 'Post credit memo'), // RON-406
        (screens['approved refund']!, 'Post refund'),
        // RON-406: create and post in one step.
        (screens['credit request']!, 'Create & Post Credit Memo'),
        (screens['refund request']!, 'Request refund'),
        (screens['collect']!, 'Collect payment'),
      ]) {
        await tester.pumpWidget(const SizedBox());
        await pump(tester, screen, size: const Size(360, 640), textScale: 2);
        final action = find.widgetWithText(FilledButton, label);
        await tester.scrollUntilVisible(
          action,
          200,
          scrollable: find.byType(Scrollable).first,
        );
        expect(action, findsOneWidget, reason: label);
        expect(tester.takeException(), isNull, reason: label);
      }
    });
  });

  // RON-415: the tab is the register, with one main button at the bottom.
  testWidgets('Credit Memos: one group of flat rows; the main button is on '
      'the page, above the list', (tester) async {
    await pump(tester, const CreditMemosScreen());
    expect(find.byType(GroupSlice), findsNWidgets(4));
    expect(find.widgetWithText(StatusPill, 'Posted'), findsOneWidget);
    expect(find.widgetWithText(StatusPill, 'Not posted'), findsNWidgets(2));
    expect(find.widgetWithText(StatusPill, 'Rejected'), findsOneWidget);
    expect(find.byType(FilledButton), findsOneWidget);
    expect(
      find.widgetWithText(FilledButton, 'New credit memo'),
      findsOneWidget,
    );
  });

  testWidgets('invoice credits: the invoice, two groups of rows with status '
      'pills; the request is in the bottom bar and Record refund is not', (
    tester,
  ) async {
    await pump(tester, screens['invoice credits']!);
    expect(find.text('Invoice 0000770007'), findsOneWidget);
    expect(find.text('ACME Trading'), findsOneWidget);
    expect(find.text('Credit memos'), findsOneWidget);
    expect(find.text('Refunds'), findsOneWidget);
    expect(find.byType(StatusPill), findsNWidgets(6));
    expect(inBar(find.text('New credit memo')), findsOneWidget); // RON-415
    await tester.scrollUntilVisible(
      find.text('Record refund'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(inBar(find.text('Record refund')), findsNothing);
  });

  // RON-406: no separate approval, so no step track on a credit memo.
  testWidgets('an unposted memo: summary, facts; Post filled and Reject '
      'outlined in the bottom bar', (tester) async {
    await pump(tester, screens['pending memo']!);
    expect(find.byType(SummaryHeader), findsOneWidget);
    expect(find.text('Credit memo SR-000002'), findsOneWidget);
    expect(find.byType(StepTrack), findsNothing);
    expect(find.byType(FactGroup), findsNWidgets(2));
    expect(find.widgetWithText(FilledButton, 'Approve'), findsNothing);
    expect(
      inBar(find.widgetWithText(FilledButton, 'Post credit memo')),
      findsOneWidget,
    );
    expect(
      inBar(find.widgetWithText(OutlinedButton, 'Reject')),
      findsOneWidget,
    );
  });

  // RON-406: the status word stands in for the memo's step track.
  testWidgets('a rejected memo says Rejected and offers nothing; a posted '
      'one opens its PDF', (tester) async {
    final handle = tester.ensureSemantics();
    await pump(tester, const CreditMemoDetailScreen(invoiceId: 7, memoId: 3));
    expect(find.bySemanticsLabel('Status, Rejected'), findsOneWidget);
    expect(find.byType(FilledButton), findsNothing);
    expect(find.widgetWithText(OutlinedButton, 'Reject'), findsNothing);

    await tester.pumpWidget(const SizedBox());
    await pump(tester, screens['posted memo']!);
    expect(find.bySemanticsLabel('Status, Posted'), findsOneWidget);
    expect(
      inBar(find.widgetWithText(FilledButton, 'Open credit memo PDF')),
      findsOneWidget,
    );
    handle.dispose();
  });

  testWidgets('an approved refund: summary, steps; Post filled and Reject '
      'outlined in the bottom bar', (tester) async {
    await pump(tester, screens['approved refund']!);
    expect(find.byType(SummaryHeader), findsOneWidget);
    expect(find.text('Refund RF-000005'), findsOneWidget);
    expect(tester.widget<StepTrack>(find.byType(StepTrack)).reached, 2);
    expect(
      inBar(find.widgetWithText(FilledButton, 'Post refund')),
      findsOneWidget,
    );
    expect(
      inBar(find.widgetWithText(OutlinedButton, 'Reject')),
      findsOneWidget,
    );
    expect(find.widgetWithText(FilledButton, 'Approve'), findsNothing);
  });

  // RON-406: the lines are a menu, as on the web.
  testWidgets('new credit memo: the items are a menu; a fully credited one '
      'takes nothing and says so', (tester) async {
    await pump(tester, screens['credit request']!);
    expect(
      find.text('Remaining quantity 2; remaining credit ₱672.00.'),
      findsOneWidget,
    );
    final submit = find.widgetWithText(
      FilledButton,
      'Create & Post Credit Memo',
    );
    expect(inBar(submit), findsOneWidget);
    expect(tester.widget<FilledButton>(submit).onPressed, isNotNull);

    await tester.tap(find.text('1. Synthetic item').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('2. Second item').last);
    await tester.pumpAndSettle();
    expect(
      find.text('Choose an item that still has something to credit.'),
      findsOneWidget,
    );
    expect(
      tester
          .widget<TextField>(
            find.widgetWithText(TextField, 'Credit amount (including any VAT)'),
          )
          .enabled,
      isFalse,
    );
    expect(tester.widget<FilledButton>(submit).onPressed, isNull);
  });

  testWidgets('refund request: the server\'s maximum first, then the '
      'fields; the request is in the bottom bar', (tester) async {
    final handle = tester.ensureSemantics();
    await pump(tester, screens['refund request']!);
    expect(find.bySemanticsLabel('Maximum refund ₱112.00'), findsOneWidget);
    expect(
      tester.getTopLeft(find.byType(SummaryHeader)).dy,
      lessThan(
        tester.getTopLeft(find.widgetWithText(TextField, 'Refund amount')).dy,
      ),
    );
    expect(
      inBar(find.widgetWithText(FilledButton, 'Request refund')),
      findsOneWidget,
    );
    handle.dispose();
  });

  testWidgets('collect: the invoice and its balance, the amount received as '
      'the largest field, tender chips; the action is in the bottom bar', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await pump(tester, screens['collect']!);
    expect(find.bySemanticsLabel('Balance due ₱1,254.40'), findsOneWidget);
    expect(find.text('ACME Trading'), findsOneWidget);
    final received = tester.widget<TextField>(
      find.widgetWithText(TextField, 'Cash received'),
    );
    final applied = tester.widget<TextField>(
      find.widgetWithText(TextField, 'Amount applied to the invoice'),
    );
    expect(received.style!.fontSize, greaterThanOrEqualTo(30));
    expect(applied.style, isNull);
    expect(received.keyboardType.decimal, isTrue);
    expect(
      find.byType(ChoiceChip),
      findsNWidgets(CollectionTender.values.length),
    );
    await tester.tap(find.widgetWithText(ChoiceChip, 'Bank transfer'));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(TextField, 'Amount received'), findsOneWidget);
    expect(find.widgetWithText(TextField, 'Reference number'), findsOneWidget);
    expect(
      inBar(find.widgetWithText(FilledButton, 'Collect payment')),
      findsOneWidget,
    );
    handle.dispose();
  });

  testWidgets('payments: a summary, then rows oldest first with the '
      'server\'s balance after each', (tester) async {
    await pump(tester, screens['payments']!);
    expect(find.byType(SummaryHeader), findsOneWidget);
    expect(find.byType(AppAvatar), findsNWidgets(2));
    // UIUX-P5: the tender is the title and the receipt number has a line
    // of its own, whole (was one "Cash · CR-0000041" text).
    expect(find.text('Cash'), findsOneWidget); // UIUX-P5
    expect(find.text('CR-0000041'), findsOneWidget); // UIUX-P5
    expect(find.text('Bank transfer'), findsOneWidget); // UIUX-P5
    expect(find.text('Balance after ₱854.40'), findsOneWidget);
    expect(find.text('Balance after ₱554.40'), findsOneWidget);
    expect(
      tester.getTopLeft(find.text('CR-0000041')).dy, // UIUX-P5
      lessThan(tester.getTopLeft(find.text('CR-0000042')).dy), // UIUX-P5
    );
    expect(
      find.ancestor(
        of: find.text('CR-0000041'),
        matching: find.byType(FittedBox),
      ),
      findsOneWidget,
      reason: 'scaled down, never broken or cut',
    );
  });

  testWidgets('receipt: the figure centred, two fact groups, the PDFs with '
      'their status, and no payment action', (tester) async {
    await pump(tester, screens['receipt']!);
    expect(
      tester.widget<SummaryHeader>(find.byType(SummaryHeader)).centered,
      isTrue,
    );
    expect(find.text('Collection receipt CR-0000041'), findsOneWidget);
    expect(find.byType(FactGroup), findsNWidgets(2));
    expect(find.widgetWithText(TextButton, 'Open'), findsOneWidget);
    expect(find.textContaining('PDF being prepared'), findsOneWidget);
    expect(find.byType(FilledButton), findsNothing);
    expect(find.byType(StickyActionBar), findsNothing);
  });
}
