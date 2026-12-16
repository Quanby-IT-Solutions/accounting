// Release 2 Pass 6 UX polish on the credit memo request: P6-N1 (no inflated
// cap or VAT hint for an invalid quantity) and P6-N2 (Back and ← ask before
// edits are thrown away).
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/credits/presentation/screens/credit_request_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

Map<String, Object?> _memo(
  int id, {
  String kind = 'price_reduction',
  String approval = 'posted',
  String quantity = '0.0000',
  String amount = '112.00',
  String vat = '12.00',
  int line = 70,
}) => {
  'id': id,
  'returnNo': 'SR-00000$id',
  'memoKind': kind,
  'salesInvoiceId': 7,
  'salesInvoiceLineId': line,
  'originalReceiptNo': '0000770007',
  'originalInvoiceDate': '2026-12-01T00:00:00.000Z',
  'originalSaleReference': 'T-7',
  'customerName': 'ACME Trading',
  'terminalId': null,
  'branchId': 1,
  'itemName': 'Synthetic item',
  'quantitySold': '2.0000',
  'quantityReturned': quantity,
  'eligibleQuantity': '2.0000',
  'itemCondition': 'good',
  'restock': false,
  'returnReason': 'Earlier credit',
  'returnAmount': amount,
  'outputVatAmount': vat,
  'linkedRefundId': null,
  'linkedRefundRef': null,
  'creditMemoRef': null,
  'requestedById': 'u1',
  'approvedById': null,
  'approvalStatus': approval,
  'postingStatus': approval == 'posted' ? 'posted' : 'unposted',
  'reversalJournalEntryId': null,
  'reversalJournalRef': null,
  'adjustmentDocumentId': null,
  'adjustmentDocumentNo': null,
  'originalNetAmount': '1000.00',
  'returnableAmount': '1120.00',
  'notes': null,
  'createdAt': '2026-12-02T01:00:00.000Z',
  'returnedAt': '1970-01-01T00:00:00.000Z',
};

/// Line 70: 2 items, ₱1,000.00 net plus ₱120.00 VAT (price without VAT), so
/// ₱1,120.00 to credit. A posted price reduction (₱112.00, VAT ₱12.00) and a
/// pending return of one item (₱560.00, VAT ₱60.00) reserve part of it; a
/// rejected one (₱300.00) releases its reservation. Remaining: 1 item,
/// ₱448.00, VAT ₱48.00.
final _history = [
  _memo(1),
  _memo(
    2,
    kind: 'quantity_return',
    approval: 'pending',
    quantity: '1.0000',
    amount: '560.00',
    vat: '60.00',
  ),
  _memo(3, approval: 'rejected', amount: '300.00', vat: '30.00'),
  _memo(4, line: 71, amount: '50.00', vat: '5.00'),
];

Map<String, Object?> _invoice({
  String status = 'posted',
  Object? recordOrigin,
}) => {
  'id': 7,
  'invoiceNo': '0000770007',
  'status': status,
  'recordOrigin': recordOrigin,
  'paymentStatus': 'paid',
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
  'grossAmount': '1232.00',
  'discountAmount': '0.00',
  'outputVatAmount': '132.00',
  'netAmount': '1232.00',
  'withholdingTax': '0.00',
  'totalAmountDue': '1232.00',
  'amountPaid': '1232.00',
  'balanceDue': '0.00',
};

Workspace _workspace() => const Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access(Set<String> routes, {bool readOnly = false}) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', ...routes},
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

/// Branch staff with the invoice grant only: the server's rule.
final _staff = _access({'/accounting/sales-invoice'});

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

void main() {
  late _Server server;
  late LocalDatabase db;
  late OperationRecordStore records;
  late ProviderContainer container;

  setUp(() {
    server = _Server();
    db = LocalDatabase(NativeDatabase.memory());
    records = OperationRecordStore(database: (_) async => db);
    server.records = records;
  });
  tearDown(() => db.close());

  /// The request form inside the real app shell, opened from the invoice's
  /// credit history like the History button does.
  Future<void> openForm(WidgetTester tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        accessProvider.overrideWith((ref) async => _staff),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        sharedPreferencesProvider.overrideWithValue(prefs),
        currentWorkspaceProvider.overrideWithValue(_workspace()),
        operationRecordStoreProvider.overrideWithValue(records),
      ],
    );
    addTearDown(container.dispose);
    // Unmount first (teardowns run last-in first-out): the guard clears its
    // entry after the frame, while the container is still alive.
    addTearDown(() => tester.pumpWidget(const SizedBox()));
    final forms = ShellFormObserver();
    final router = GoRouter(
      initialLocation: '/credit-memos/invoices/7',
      routes: [
        ShellRoute(
          observers: [forms],
          builder: (context, state, child) =>
              AppShell(formOpen: forms, child: child),
          routes: [
            GoRoute(
              path: '/dashboard',
              builder: (context, state) => const Text('Dashboard page'),
            ),
            GoRoute(
              path: '/credit-memos',
              builder: (context, state) => const Text('Credit memo list'),
            ),
            GoRoute(
              path: '/credit-memos/invoices/:id',
              builder: (context, state) => Center(
                child: TextButton(
                  onPressed: () =>
                      context.go('/credit-memos/invoices/7/request'),
                  child: const Text('History'),
                ),
              ),
              routes: [
                GoRoute(
                  path: 'request',
                  builder: (context, state) =>
                      const CreditRequestScreen(invoiceId: 7),
                ),
              ],
            ),
          ],
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('History'));
    await tester.pumpAndSettle();
    expect(find.byType(CreditRequestScreen), findsOneWidget);
  }

  Finder quantity() => find.widgetWithText(TextField, 'Quantity returned');
  Finder amount() =>
      find.widgetWithText(TextField, 'Credit amount (including any VAT)');
  Finder reason() => find.widgetWithText(TextField, 'Reason');
  // RON-406: the most allowed is the amount itself until one is typed.
  Finder prefilled(String text) =>
      find.descendant(of: amount(), matching: find.text(text));
  Finder vatLine() => find.textContaining('VAT in this credit');

  // RON-406: the type and the item are menus, as on the web. The preview
  // may say the same words below the form.
  Future<void> choose(WidgetTester tester, String from, String to) async {
    await tester.tap(find.text(from).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text(to).last);
    await tester.pumpAndSettle();
  }

  Future<void> priceReduction(WidgetTester tester) =>
      choose(tester, 'Quantity return', 'Price reduction (no goods returned)');

  Future<void> type(WidgetTester tester, Finder field, String text) async {
    await tester.enterText(field, text);
    await tester.pumpAndSettle();
  }

  group('P6-N1 the cap and VAT hints follow a valid quantity', () {
    testWidgets('a valid quantity shows the cap and its VAT', (tester) async {
      await openForm(tester);
      expect(prefilled('448.00'), findsOneWidget); // RON-406
      await type(tester, amount(), '224.00');
      expect(vatLine(), findsOneWidget);
      expect(find.textContaining('₱24.00'), findsOneWidget);
    });

    for (final bad in ['2', '1300', '0', '-1', 'abc', '']) {
      testWidgets('quantity "$bad" shows no inflated cap or VAT', (
        tester,
      ) async {
        await openForm(tester);
        await type(tester, quantity(), bad);
        expect(prefilled('448.00'), findsNothing); // RON-406
        expect(vatLine(), findsNothing);
        expect(find.textContaining('896'), findsNothing);
        // Correcting the quantity brings the real cap back.
        await type(tester, quantity(), '1');
        expect(prefilled('448.00'), findsOneWidget); // RON-406
      });
    }

    testWidgets('an amount over the cap shows no VAT figure', (tester) async {
      await openForm(tester);
      await type(tester, amount(), '500.00');
      expect(
        find.text('Remaining quantity 1; remaining credit ₱448.00.'),
        findsOneWidget, // RON-406
      );
      expect(vatLine(), findsNothing);
    });

    testWidgets('a price reduction shows the remaining value as its cap', (
      tester,
    ) async {
      await openForm(tester);
      await type(tester, quantity(), '5');
      expect(prefilled('448.00'), findsNothing); // RON-406
      await priceReduction(tester);
      expect(prefilled('448.00'), findsOneWidget); // RON-406
    });
  });

  group('P6-N2 unsaved-changes guard on the credit memo request', () {
    Future<void> expectKeepThenDiscard(WidgetTester tester) async {
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsOneWidget);
      await tester.tap(find.text('Keep editing'));
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.byType(CreditRequestScreen), findsOneWidget);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsOneWidget);
      await tester.tap(find.text('Discard'));
      await tester.pumpAndSettle();
      expect(find.byType(CreditRequestScreen), findsNothing);
      expect(find.text('History'), findsOneWidget);
      expect(container.read(unsavedChangesProvider), isEmpty);
    }

    testWidgets('an untouched form leaves silently on Android Back', (
      tester,
    ) async {
      await openForm(tester);
      expect(await tester.binding.handlePopRoute(), isTrue);
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.text('History'), findsOneWidget);
    });

    testWidgets('an untouched form leaves silently on the shell ←', (
      tester,
    ) async {
      await openForm(tester);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.text('History'), findsOneWidget);
    });

    testWidgets('editing the quantity asks on Back and ←', (tester) async {
      await openForm(tester);
      await type(tester, quantity(), '1.5');
      await expectKeepThenDiscard(tester);
    });

    testWidgets('typing a reason asks on Back and ←', (tester) async {
      await openForm(tester);
      await type(tester, reason(), 'Damaged in transit');
      await expectKeepThenDiscard(tester);
    });

    testWidgets('typing an amount asks on Back and ←', (tester) async {
      await openForm(tester);
      await type(tester, amount(), '100.00');
      await expectKeepThenDiscard(tester);
    });

    testWidgets('switching on the restock asks on Back and ←', (tester) async {
      await openForm(tester);
      await tester.tap(
        find.text('Restore returned goods to stock'), // RON-406
      );
      await tester.pumpAndSettle();
      await expectKeepThenDiscard(tester);
    });

    testWidgets('choosing a price reduction asks on Back and ←', (
      tester,
    ) async {
      await openForm(tester);
      await priceReduction(tester); // RON-406
      await expectKeepThenDiscard(tester);
    });

    testWidgets('choosing the other line asks on Back and ←', (tester) async {
      await openForm(tester);
      await choose(tester, '1. Synthetic item', '2. Second item'); // RON-406
      await expectKeepThenDiscard(tester);
    });

    testWidgets('an edit put back as it was leaves silently', (tester) async {
      await openForm(tester);
      await type(tester, reason(), 'x');
      await type(tester, reason(), '');
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.text('History'), findsOneWidget);
    });

    testWidgets('after the request went through the form leaves without '
        'asking', (tester) async {
      await openForm(tester);
      await type(tester, amount(), '224.00');
      await type(tester, reason(), 'Item returned');
      await tester.tap(
        find.widgetWithText(
          FilledButton,
          'Create & Post Credit Memo',
        ), // RON-406
      );
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.byType(CreditRequestScreen), findsNothing);
      // RON-406: posted in one step, back on the list.
      expect(find.text('Credit memo list'), findsOneWidget);
      expect(
        find.text('Credit memo CM-000009 was created and posted.'),
        findsOneWidget,
      );
    });
  });
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  Map<String, Object?> invoice = _invoice();
  int refundStatus = 200;

  /// Answers for successive POSTs: a status, or `null` for a lost answer.
  List<int?> postStatus = [];
  late OperationRecordStore records;
  OperationRecord? recordAtPost;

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
    final refused = {
      'success': false,
      'error': {'code': 'BAD_REQUEST', 'message': 'anything'},
    };
    if (path.endsWith('/sales-invoice-official-receipt/invoices/7')) {
      return _json(invoice);
    }
    if (path.endsWith('/invoice-credits/refunds')) {
      if (refundStatus != 200) return _json(refused, status: refundStatus);
      return _json(<Object>[]);
    }
    if (path.endsWith('/invoice-credits') && options.method == 'GET') {
      return _json(_history);
    }
    if (path.endsWith('/invoice-credits/issue') && options.method == 'POST') {
      final key = options.headers['Idempotency-Key'] as String;
      recordAtPost ??= await records.find(CacheContext.of(_workspace()), key);
      final status = postStatus.isEmpty ? 200 : postStatus.removeAt(0);
      if (status == null) {
        throw DioException(
          requestOptions: options,
          type: DioExceptionType.connectionError,
        );
      }
      if (status != 200) return _json(refused, status: status);
      final body = options.data as Map;
      return _json({
        ..._memo(9, amount: '224.00', vat: '24.00'), // RON-406: posted
        'memoKind': body['memoKind'],
        'adjustmentDocumentNo': 'CM-000009',
      });
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}
