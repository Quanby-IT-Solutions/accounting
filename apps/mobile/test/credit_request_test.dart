// CRD-2, RON-406: create and post a credit memo for an issued invoice line.
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/credits/presentation/providers/credit_request_provider.dart';
import 'package:mobile/features/credits/presentation/screens/credit_request_screen.dart';
import 'package:mobile/features/credits/presentation/widgets/credit_memo_paper.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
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

/// What `GET /invoice-credits/source` answers for the invoice (RON-406).
const _source = <String, Object?>{
  'salesInvoiceId': 7,
  'originalDocumentNo': '0000770007',
  'transactionNo': 'T-7',
  'transactionDate': '2026-12-01',
  'seller': {
    'registeredName': 'North Trading Corp',
    'tradeName': 'North Trading',
    'tin': '123-456-789-00000',
    'address': '1 Sample St',
  },
  'customer': {'name': 'ACME Trading', 'tin': null, 'address': 'Manila'},
  'netAfterCredits': '1120.00',
  'amountPaid': '500.00',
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

InvoiceLine _line(Map<String, Object?> invoice, int index) =>
    parseInvoiceDetail(invoice).lines[index];

List<CreditMemo> _memos() => [for (final m in _history) parseCreditMemo(m)];

const _postedText = 'Credit memo CM-000009 was created and posted.';

void main() {
  group('access (AC5)', () {
    test('credit.memo.request follows the server: write with either invoice '
        'grant; the credit-memo grant alone or a read-only workspace has '
        'none', () {
      expect(_staff.can(Capability.creditMemoRequest), isTrue);
      expect(
        _access({
          '/accounting/sales-invoice-official-receipt',
        }).can(Capability.creditMemoRequest),
        isTrue,
      );
      expect(
        _access({'/accounting/credit-memo'}).can(Capability.creditMemoRequest),
        isFalse,
      );
      expect(
        _access({
          '/accounting/sales-invoice',
        }, readOnly: true).can(Capability.creditMemoRequest),
        isFalse,
      );
    });
  });

  group('remaining values (AC1)', () {
    test('net of pending, approved and posted credits on that line; a '
        'rejected one and other lines do not count', () {
      final r = remainingFor(_line(_invoice(), 0), _memos())!;
      expect(r.quantityText, '1');
      expect(r.valueText, '448.00');
      expect(r.vatText, '48.00');
      // The server's caps (`creditAllocation`), in exact cents.
      expect(
        r.cap(CreditKind.quantityReturn, scaledDecimal('1', 4)!),
        BigInt.from(44800),
      );
      expect(r.cap(CreditKind.priceReduction, BigInt.zero), BigInt.from(44800));
      expect(r.vatFor(BigInt.from(22400)), BigInt.from(2400));
      // Half up, as the server rounds: 48.00 × 100.01 ÷ 448.00 = 10.7153…
      expect(r.vatFor(BigInt.from(10001)), BigInt.from(1072));
    });

    test('decimals never pass through a double (P05)', () {
      expect(scaledDecimal('0.1', 2), BigInt.from(10));
      expect(scaledDecimal('1.0000', 4), BigInt.from(10000));
      expect(scaledDecimal('1.005', 2), isNull);
      expect(scaledDecimal('-1', 2), isNull);
      expect(scaledDecimal('1e3', 2), isNull);
      expect(unscaled(BigInt.from(123456789012345), 2), '1234567890123.45');
      expect(jsonEncode(jsonNumber(BigInt.from(10001), 2)), '100.01');
      expect(jsonEncode(jsonNumber(BigInt.from(20000), 4)), '2');
    });
  });

  group('draft (AC2)', () {
    CreditDraft draft({
      CreditKind kind = CreditKind.quantityReturn,
      String quantity = '1',
      String amount = '',
      ItemCondition condition = ItemCondition.good,
      bool restock = true,
    }) => CreditDraft(
      invoiceId: 7,
      line: _line(_invoice(), 0),
      remaining: remainingFor(_line(_invoice(), 0), _memos())!,
      kind: kind,
      quantity: quantity,
      amount: amount,
      reason: 'Returned',
      condition: condition,
      restock: restock,
    );

    test('a price reduction sends zero quantity and never restocks', () {
      final d = draft(kind: CreditKind.priceReduction, quantity: '5');
      expect(d.problems, isEmpty);
      expect(d.payload('k'), {
        'requestId': 'k',
        'salesInvoiceId': 7,
        'salesInvoiceLineId': 70,
        'memoKind': 'price_reduction',
        'quantityReturned': 0,
        'returnAmount': 448,
        'returnReason': 'Returned',
        'itemCondition': 'good',
        'restock': false,
      });
      expect(
        CreditDraft.restockOffered(CreditKind.priceReduction), // RON-406
        isFalse,
      );
    });

    // RON-406: the web offers it for any condition of a quantity return.
    test('restock is offered for returned goods in any condition', () {
      expect(
        draft(condition: ItemCondition.damaged).payload('k')['restock'],
        isTrue, // RON-406
      );
      expect(draft().payload('k')['restock'], isTrue);
    });

    test('over the remaining quantity or value is caught before sending', () {
      expect(
        draft(quantity: '2').problems,
        contains(CreditDraftProblem.quantity),
      );
      expect(
        draft(amount: '448.01').problems,
        contains(CreditDraftProblem.amount),
      );
      expect(draft(amount: '448.00').problems, isEmpty);
      expect(draft(amount: '0').problems, contains(CreditDraftProblem.amount));
    });
  });

  group('screen', () {
    late _Server server;
    late LocalDatabase db;
    late OperationRecordStore records;

    setUp(() {
      server = _Server();
      db = LocalDatabase(NativeDatabase.memory());
      records = OperationRecordStore(database: (_) async => db);
      server.records = records;
    });
    tearDown(() => db.close());

    Future<ProviderContainer> pump(
      WidgetTester tester, {
      Access? access,
      Size size = const Size(800, 2400),
      double textScale = 1,
      bool shellBackground = false,
      String opens = '/credit-memos/invoices/7/request',
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server
              ..interceptors.add(IdempotencyInterceptor()),
          ),
          accessProvider.overrideWith((ref) async => access ?? _staff),
          currentWorkspaceProvider.overrideWithValue(_workspace()),
          operationRecordStoreProvider.overrideWithValue(records),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: '/credit-memos/invoices/7',
        routes: [
          // RON-406: where a posted credit memo returns to.
          GoRoute(
            path: '/credit-memos',
            builder: (context, state) =>
                const Scaffold(body: Text('Credit memo list')),
          ),
          GoRoute(
            path: '/credit-memos/new',
            builder: (context, state) =>
                const Scaffold(body: CreditRequestScreen()),
          ),
          GoRoute(
            path: '/credit-memos/invoices/:id',
            builder: (context, state) => Scaffold(
              body: Center(
                child: TextButton(
                  onPressed: () => context.push(opens),
                  child: const Text('History'),
                ),
              ),
            ),
          ),
          GoRoute(
            path: '/credit-memos/invoices/:id/request',
            builder: (context, state) {
              final screen = CreditRequestScreen(
                invoiceId: int.parse(state.pathParameters['id']!),
              );
              // The app shell paints a background above its pages.
              return Scaffold(
                body: shellBackground
                    ? ColoredBox(color: Colors.white, child: screen)
                    : screen,
              );
            },
          ),
        ],
      );
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MediaQuery(
            data: MediaQueryData(textScaler: TextScaler.linear(textScale)),
            child: MaterialApp.router(routerConfig: router),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('History'));
      await tester.pumpAndSettle();
      return c;
    }

    Future<void> fill(WidgetTester tester, {String amount = '224.00'}) async {
      await tester.enterText(
        find.widgetWithText(TextField, 'Credit amount (including any VAT)'),
        amount,
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Reason'),
        'Item returned',
      );
      await tester.pump();
    }

    Finder submit() =>
        find.widgetWithText(FilledButton, 'Create & Post Credit Memo');
    Future<void> choose(WidgetTester tester, String from, String to) async {
      // The memo preview may say the same words below the form.
      await tester.tap(find.text(from).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text(to).last);
      await tester.pumpAndSettle();
    }

    Future<void> priceReduction(WidgetTester tester) => choose(
      tester,
      CreditKind.quantityReturn.label,
      CreditKind.priceReduction.label,
    );
    List<RequestOptions> posts() =>
        server.requests.where((r) => r.method == 'POST').toList();

    testWidgets('AC1: the line, its invoice and both histories are read fresh '
        'and the remaining values shown are net of credits', (tester) async {
      await pump(tester);
      final reads = server.requests.map((r) => r.uri.path).toSet();
      expect(reads, {
        '/api/v1/sales-invoice-official-receipt/invoices/7',
        '/api/v1/invoice-credits',
        '/api/v1/invoice-credits/refunds',
        // RON-406: what the preview prints, and the template with the logo.
        '/api/v1/invoice-credits/source',
        '/api/v1/sales-invoice-official-receipt/receipt-template/north',
      });
      for (final r in server.requests) {
        expect(r.headers['Cache-Control'], 'no-store');
      }
      // RON-406: the web's words, under the item.
      expect(
        find.text('Remaining quantity 1; remaining credit ₱448.00.'),
        findsOneWidget,
      );
      expect(find.widgetWithText(TextField, '448.00'), findsOneWidget);
      expect(find.textContaining('VAT in this credit: ₱48.00'), findsOneWidget);

      // The second line has its own remaining values.
      await choose(tester, '1. Synthetic item', '2. Second item');
      expect(
        find.text('Remaining quantity 1; remaining credit ₱62.00.'),
        findsOneWidget,
      );
      expect(find.widgetWithText(TextField, '62.00'), findsOneWidget);
    });

    final spentLine = _memo(
      1,
      kind: 'quantity_return',
      quantity: '2.0000',
      amount: '1120.00',
      vat: '120.00',
    );

    testWidgets('UX-011: a fully credited line takes no quantity or amount '
        'and cannot be sent', (tester) async {
      server.memos = [spentLine];
      await pump(tester);
      expect(
        tester
            .widget<TextField>(
              find.widgetWithText(
                TextField,
                'Credit amount (including any VAT)',
              ),
            )
            .enabled,
        isFalse,
      );
      expect(tester.widget<FilledButton>(submit()).onPressed, isNull);
      expect(
        // RON-406: the web says "item".
        find.text('Choose an item that still has something to credit.'),
        findsOneWidget,
      );
    });

    testWidgets('UX-011: with less than one item left, that is pre-filled', (
      tester,
    ) async {
      server.memos = [
        _memo(
          1,
          kind: 'quantity_return',
          quantity: '1.5000',
          amount: '840.00',
          vat: '90.00',
        ),
      ];
      await pump(tester);
      expect(
        tester
            .widget<TextField>(
              find.widgetWithText(TextField, 'Quantity returned'),
            )
            .controller!
            .text,
        '0.5',
      );
    });

    testWidgets('UX-011: with every line credited the form gives way to the '
        'way back', (tester) async {
      server.memos = [
        spentLine,
        _memo(2, line: 71, amount: '112.00', vat: '12.00'),
      ];
      await pump(tester);
      expect(
        find.text('Nothing left to credit on this invoice.'),
        findsOneWidget,
      );
      expect(find.text('Back to invoice'), findsOneWidget);
      expect(submit(), findsNothing);
    });

    testWidgets('AC2: a price reduction has no quantity and offers no '
        'restock; zero quantity is sent', (tester) async {
      await pump(tester);
      const restock = 'Restore returned goods to stock'; // RON-406
      expect(find.text(restock), findsOneWidget);
      expect(find.text('Item condition'), findsOneWidget);
      await priceReduction(tester);
      expect(find.widgetWithText(TextField, 'Quantity returned'), findsNothing);
      expect(find.text(restock), findsNothing);
      expect(find.text('Item condition'), findsNothing); // RON-406
      expect(
        find.text(
          'Returned quantity is zero. This amount reduction does not restore '
          'stock.',
        ),
        findsOneWidget,
      );
      await fill(tester, amount: '100.00');
      await tester.tap(submit());
      await tester.pumpAndSettle();
      final body = posts().single.data as Map;
      expect(body['memoKind'], 'price_reduction');
      expect(body['quantityReturned'], 0);
      expect(body['restock'], isFalse);
    });

    testWidgets('AC3: the operation_record (UUID and exact payload) is saved '
        'first; issueCreditMemo uses that UUID as requestId and key', (
      tester,
    ) async {
      await pump(tester);
      await fill(tester);
      await tester.tap(submit());
      await tester.pumpAndSettle();

      final post = posts().single;
      final key = post.headers['Idempotency-Key'] as String;
      final body = post.data as Map<String, Object?>;
      expect(post.uri.path, '/api/v1/invoice-credits/issue'); // RON-406
      expect(body['requestId'], key);
      expect(body, {
        'requestId': key,
        'salesInvoiceId': 7,
        'salesInvoiceLineId': 70,
        'memoKind': 'quantity_return',
        'quantityReturned': 1,
        'returnAmount': 224,
        'returnReason': 'Item returned',
        'itemCondition': 'good',
        'restock': false, // RON-406: off until asked for, as on the web
      });
      // Seen by the server stub as the request arrived: already saved,
      // pending, with exactly the payload sent.
      final atDispatch = server.recordAtPost!;
      expect(atDispatch.operationUuid, key);
      expect(atDispatch.state, OperationState.pending.name);
      expect(atDispatch.kind, 'credit.issue'); // RON-406
      expect(jsonDecode(atDispatch.payloadJson), body);
      expect(
        atDispatch.payloadHash,
        OperationRecordStore.hashOf(atDispatch.payloadJson),
      );
      // Then confirmed with the memo's ID, and back to the list (RON-406).
      final saved = (await records.find(CacheContext.of(_workspace()), key))!;
      expect(saved.state, OperationState.confirmed.name);
      expect(saved.serverRecordId, '9');
      expect(find.text(_postedText), findsOneWidget);
      expect(find.text('Credit memo list'), findsOneWidget);
    }, skip: false);

    testWidgets('AC4: a refusal (over-credit, incompatible, modified replay) '
        'shows the reason, keeps the entries, re-reads the histories and '
        'sends nothing more', (tester) async {
      await pump(tester);
      server.postStatus = [400];
      await fill(tester);
      final readsBefore = server.requests.length;
      await tester.tap(submit());
      await tester.pumpAndSettle();
      // RON-406: the server's own reason, and the entries stay.
      expect(find.text('The credit exceeds what remains.'), findsOneWidget);
      expect(find.widgetWithText(TextField, '224.00'), findsOneWidget);
      expect(find.widgetWithText(TextField, 'Item returned'), findsOneWidget);
      expect(tester.widget<FilledButton>(submit()).onPressed, isNotNull);
      expect(posts(), hasLength(1));
      // Both histories read again.
      final after = server.requests
          .skip(readsBefore)
          .where((r) => r.method == 'GET')
          .map((r) => r.uri.path);
      expect(
        after,
        containsAll([
          '/api/v1/invoice-credits',
          '/api/v1/invoice-credits/refunds',
        ]),
      );
      final key = posts().single.headers['Idempotency-Key'] as String;
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.refused.name,
      );
    });

    // RON-406: posting is not replay-safe, so nothing is resent on its own.
    testWidgets('AC4: after a lost answer the form is locked and only Try '
        'again resends the same request, never a new one', (tester) async {
      await pump(tester);
      server.postStatus = [null];
      await fill(tester);
      await tester.tap(submit());
      await tester.pumpAndSettle();
      expect(posts(), hasLength(1)); // RON-406
      expect(find.text(creditUnknownMessage), findsOneWidget);
      // Locked: no edit can change this intent.
      final reason = tester.widget<TextField>(
        find.widgetWithText(TextField, 'Reason'),
      );
      expect(reason.enabled, isFalse);
      // UIUX-P5: Try again is the bottom bar's filled primary action.
      await tester.tap(find.widgetWithText(FilledButton, 'Try again'));
      await tester.pumpAndSettle();
      expect(posts(), hasLength(2)); // RON-406
      final keys = posts().map((p) => p.headers['Idempotency-Key']).toSet();
      final bodies = posts().map((p) => jsonEncode(p.data)).toSet();
      expect(keys, hasLength(1));
      expect(bodies, hasLength(1));
      expect(find.text(_postedText), findsOneWidget);
    });

    testWidgets('RON-406: reopened after a lost answer, the form shows what '
        'was sent, locked, and Try again sends that', (tester) async {
      await pump(tester);
      server.postStatus = [500];
      await priceReduction(tester);
      await fill(tester, amount: '100.01');
      await tester.tap(submit());
      await tester.pumpAndSettle();
      // Nothing typed is lost, so leaving asks nothing.
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.text('History'), findsOneWidget);

      await tester.tap(find.text('History'));
      await tester.pumpAndSettle();
      expect(find.text(creditUnknownMessage), findsOneWidget);
      expect(find.text(CreditKind.priceReduction.label), findsOneWidget);
      expect(find.widgetWithText(TextField, '100.01'), findsOneWidget);
      expect(find.widgetWithText(TextField, 'Item returned'), findsOneWidget);
      expect(submit(), findsNothing);
      await tester.tap(find.widgetWithText(FilledButton, 'Try again'));
      await tester.pumpAndSettle();
      expect(posts(), hasLength(2));
      expect(posts().map((p) => jsonEncode(p.data)).toSet(), hasLength(1));
      expect(
        posts().map((p) => p.headers['Idempotency-Key']).toSet(),
        hasLength(1),
      );
      expect(find.text(_postedText), findsOneWidget);
    });

    testWidgets('RON-406: after a lost answer, a 403 is not proof that '
        'nothing was posted: the form stays locked', (tester) async {
      await pump(tester);
      server.postStatus = [null, 403];
      await fill(tester);
      await tester.tap(submit());
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Try again'));
      await tester.pumpAndSettle();
      expect(find.text(CreditRequestFailure.denied.message), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'Try again'), findsOneWidget);
      final key = posts().first.headers['Idempotency-Key'] as String;
      expect(
        (await records.find(CacheContext.of(_workspace()), key))!.state,
        OperationState.unknown.name,
      );
    });

    testWidgets('RON-406: an answer that is not a posted memo is not a '
        'success', (tester) async {
      await pump(tester);
      server.answerPosted = false;
      await fill(tester);
      await tester.tap(submit());
      await tester.pumpAndSettle();
      expect(find.text(creditUnknownMessage), findsOneWidget);
      expect(find.text('Credit memo list'), findsNothing);
    });

    testWidgets('RON-406: without an invoice every field is locked until one '
        'is found', (tester) async {
      await pump(tester, opens: '/credit-memos/new');
      expect(
        find.text('Select an invoice above to unlock these fields.'),
        findsOneWidget,
      );
      for (final field in tester.widgetList<TextField>(
        find.byType(TextField),
      )) {
        expect(field.enabled, isFalse);
      }
      expect(tester.widget<FilledButton>(submit()).onPressed, isNull);
      expect(find.text('Credit memo preview'), findsNothing);

      await tester.tap(find.text('Find an invoice'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Invoice 0000770007'));
      await tester.pumpAndSettle();
      expect(
        find.bySemanticsLabel('Original invoice, 0000770007'),
        findsOneWidget,
      );
      expect(
        find.text('Remaining quantity 1; remaining credit ₱448.00.'),
        findsOneWidget,
      );
      await fill(tester);
      await tester.tap(submit());
      await tester.pumpAndSettle();
      expect((posts().single.data as Map)['salesInvoiceId'], 7);
      expect(find.text('Credit memo list'), findsOneWidget);
    });

    testWidgets('RON-406: older unposted memos are named, with the CWT note', (
      tester,
    ) async {
      await pump(tester);
      expect(
        find.text(
          '1 earlier credit memo on this invoice is not posted yet and '
          'already reserves part of its value. Open it from the register to '
          'post or reject it.',
        ),
        findsOneWidget,
      );
      expect(
        find.textContaining('withholding tax (CWT) corrections only'),
        findsOneWidget,
      );
    });

    testWidgets('RON-406: the preview follows the form', (tester) async {
      await pump(tester);
      await fill(tester);
      final paper = find.byType(CreditMemoPaper);
      Finder inPaper(String text) => find.descendant(
        of: paper,
        matching: find.textContaining(text, findRichText: true),
      );
      for (final text in [
        'North Trading Corp',
        'TIN: 123-456-789-00000',
        'Credit Memo No.: Assigned when posted',
        'Registered Name: ACME Trading',
        'TIN: -',
        'Reference Invoice No. 0000770007',
        'Invoice Date: 12/01/2026',
        'Reason for Credit: Item returned',
        '1. Synthetic item',
        'Qty. returned: 1',
        'VAT credited: PHP 24.00',
        'Amount credited: PHP 224.00',
        'VATable amount credited: PHP 200.00',
        'VAT-exempt amount credited: PHP 0.00',
        // 1,120.00 − 224.00 − 500.00 paid.
        'Resulting invoice balance: PHP 396.00',
      ]) {
        expect(inPaper(text), findsWidgets, reason: text);
      }
    });

    testWidgets('RON-406: the preview stays when the buyer and seller fail '
        'to load', (tester) async {
      server.sourceStatus = 500;
      await pump(tester);
      expect(
        find.text('The buyer and seller details could not be loaded.'),
        findsOneWidget,
      );
      expect(find.text('Reference Invoice No. 0000770007'), findsOneWidget);
      server.sourceStatus = 200;
      await tester.tap(find.widgetWithText(TextButton, 'Try again'));
      await tester.pumpAndSettle();
      expect(find.text('North Trading Corp'), findsOneWidget);
    });

    testWidgets('AC4: stale history: while either history reloads or failed, '
        'the request is disabled with the reason', (tester) async {
      server.refundStatus = 500;
      await pump(tester);
      expect(tester.widget<FilledButton>(submit()).onPressed, isNull);
      expect(
        find.text(disabledReason(ActionAvailability.historyFailed)!),
        findsOneWidget,
      );
      expect(
        find.text(
          'This invoice’s credit history could not be loaded.', // RON-406
        ),
        findsOneWidget,
      );
      expect(posts(), isEmpty);
    });

    testWidgets('AC5: without credit.memo.request nothing is asked; a forced '
        'request answered 403 shows denied and is not resent', (tester) async {
      await pump(tester, access: _access({'/accounting/credit-memo'}));
      expect(find.textContaining('can’t create credit memos'), findsOneWidget);
      expect(server.requests, isEmpty);
    });

    testWidgets('AC5: a server 403 shows the denied message, once', (
      tester,
    ) async {
      await pump(tester);
      server.postStatus = [403];
      await fill(tester);
      await tester.tap(submit());
      await tester.pumpAndSettle();
      expect(posts(), hasLength(1));
      expect(find.text(CreditRequestFailure.denied.message), findsOneWidget);
    });

    testWidgets('under the shell\'s background the restock switch raises no '
        'ink assertion', (tester) async {
      await pump(tester, shellBackground: true);
      expect(
        find.text('Restore returned goods to stock'), // RON-406
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('a draft, historical or paper record offers no request', (
      tester,
    ) async {
      server.invoice = _invoice(status: 'draft');
      await pump(tester);
      expect(
        find.textContaining('This invoice is no longer eligible'), // RON-406
        findsOneWidget,
      );
      expect(tester.widget<FilledButton>(submit()).onPressed, isNull);
    });

    testWidgets('a2y: errors are visible, Tab reaches the controls, and 320 '
        'px at 200 % text has no overflow', (tester) async {
      await pump(tester, size: const Size(320, 6000), textScale: 2);
      expect(tester.takeException(), isNull);
      await tester.enterText(find.widgetWithText(TextField, 'Reason'), '');
      await tester.enterText(
        find.widgetWithText(TextField, 'Credit amount (including any VAT)'),
        '9999',
      );
      await tester.tap(submit());
      await tester.pumpAndSettle();
      expect(find.text(CreditDraftProblem.reason.message), findsOneWidget);
      expect(find.text(CreditDraftProblem.amount.message), findsOneWidget);
      expect(posts(), isEmpty);
      expect(tester.takeException(), isNull);

      final handle = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
    });

    testWidgets('Tab reaches the line, the fields and the request button', (
      tester,
    ) async {
      await pump(tester);
      Future<bool> reaches(Finder target) async {
        for (var i = 0; i < 40; i++) {
          await tester.sendKeyEvent(LogicalKeyboardKey.tab);
          await tester.pump();
          final focused = FocusManager.instance.primaryFocus?.context;
          if (focused == null) continue;
          final node = find.byElementPredicate((e) => e == focused);
          if (find
                  .descendant(of: node, matching: target)
                  .evaluate()
                  .isNotEmpty ||
              find.ancestor(of: node, matching: target).evaluate().isNotEmpty) {
            return true;
          }
        }
        return false;
      }

      expect(await reaches(find.widgetWithText(TextField, 'Reason')), isTrue);
      await fill(tester);
      expect(await reaches(submit()), isTrue);
    });
  });
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  Map<String, Object?> invoice = _invoice();
  int refundStatus = 200;
  int sourceStatus = 200;

  /// Whether the answered memo says it is posted.
  bool answerPosted = true;
  List<Map<String, Object?>> memos = _history;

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
      'error': {
        'code': 'BAD_REQUEST',
        'message': 'The credit exceeds what remains.',
      },
    };
    if (path.endsWith('/sales-invoice-official-receipt/invoices/7')) {
      return _json(invoice);
    }
    if (path.endsWith('/invoice-credits/refunds')) {
      if (refundStatus != 200) return _json(refused, status: refundStatus);
      return _json(<Object>[]);
    }
    if (path.endsWith('/invoice-credits') && options.method == 'GET') {
      return _json(memos);
    }
    if (path.endsWith('/invoice-credits/source')) {
      return sourceStatus == 200
          ? _json(_source)
          : _json(refused, status: sourceStatus);
    }
    if (path.endsWith('/sales-invoice-official-receipt/invoices')) {
      return _json([
        {
          ..._invoice(),
          'source': 'electronic',
          'transactionNo': 'T-7',
          'receiptNo': '0000770007',
          'branchId': 1,
          'customerName': 'ACME Trading',
        },
      ]);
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
        ..._memo(
          9,
          approval: answerPosted ? 'posted' : 'pending',
          amount: '224.00',
          vat: '24.00',
        ),
        'memoKind': body['memoKind'],
        if (answerPosted) 'adjustmentDocumentNo': 'CM-000009',
      });
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}
