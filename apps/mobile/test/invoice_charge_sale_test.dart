// INV-7: charge invoices with terms, on the INV-6 editor and create route.
import 'dart:convert';

import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_charge_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_submit_section.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

Map<String, Object?> _previewJson() => {
  'preview': true,
  'transactionDate': '2026-12-11',
  'sellerVatRegistrationType': 'vat',
  'grossAmount': '300.00',
  'discountAmount': '0.00',
  'vatableAmount': '267.86',
  'vatExemptAmount': '0.00',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '32.14',
  'netAmount': '300.00',
  'statutoryDiscountAmount': '0.00',
  'withholdingTax': '0.00',
  'amountDue': '300.00',
  'lines': <Object?>[],
};

Map<String, Object?> _chargeJson({int id = 51}) => {
  'id': id,
  'invoiceNo': 'SI-B001-0000000$id',
  'status': 'posted',
  'transactionDate': '2026-12-11',
  'salesType': 'credit',
  'dueDate': '2027-01-10',
  'terms': 'Net 30',
  'totalAmountDue': '300.00',
  'balanceDue': '300.00',
  'amountPaid': '0.00',
  'paymentStatus': 'unpaid',
};

Customer _customer({
  String id = '9',
  String name = 'Acme Trading',
  String arStatus = 'Good Standing',
  String customerNo = 'C-0009',
  bool walkIn = false,
}) => Customer({
  'id': id,
  'customerNo': customerNo,
  'name': name,
  'type': walkIn ? 'Walk-in' : 'Company',
  'status': 'Active',
  'tin': '123-456-789-00000',
  'address': 'Charge Street',
  'creditLimit': '50000.00',
  'arStatus': arStatus,
  'isProtected': walkIn ? 'Yes' : 'No',
});

CatalogItem _rice() => CatalogItem({
  'id': '1',
  'referenceNo': 'PS-2026-0001',
  'status': 'Active',
  'taxCode': '',
  'sku': 'RICE-5',
  'barcode': '01234567891',
  'name': 'Rice 5kg',
  'description': 'Rice 5kg',
  'type': 'Product',
  'unit': 'piece',
  'unitPrice': '150.00',
  'cost': '0.00',
  'discountable': 'No',
  'isFood': 'No',
  'statutoryDiscountClassification': null,
  'notes': '',
});

Workspace _workspace({String company = 'c1'}) => Workspace(
  userId: 'u1',
  companyId: company,
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

void main() {
  group('the charge body', () {
    final rice = LinePick(_rice()).withQuantity('2');
    final buyer = BuyerPick.empty.pick(_customer());

    test('a cash sale body is unchanged: no due date or terms', () {
      final body = previewBody(
        companyId: 'c1',
        branchId: 1,
        buyer: buyer,
        lines: [rice],
        notes: '',
        now: DateTime(2026, 12, 11),
        dueDate: '2027-01-10',
        terms: 'Net 30',
      );
      expect(body['salesType'], 'cash');
      expect(body.containsKey('dueDate'), isFalse);
      expect(body.containsKey('terms'), isFalse);
      expect(
        jsonEncode(body),
        jsonEncode(
          previewBody(
            companyId: 'c1',
            branchId: 1,
            buyer: buyer,
            lines: [rice],
            notes: '',
            now: DateTime(2026, 12, 11),
          ),
        ),
      );
    });

    test('a charge sale sends credit with its due date and trimmed terms', () {
      final body = previewBody(
        companyId: 'c1',
        branchId: 1,
        buyer: buyer,
        lines: [rice],
        notes: '',
        now: DateTime(2026, 12, 11),
        saleType: SaleType.charge,
        dueDate: '2027-01-10',
        terms: '  Net 30 ',
      );
      expect(body['salesType'], 'credit');
      expect(body['dueDate'], '2027-01-10');
      expect(body['terms'], 'Net 30');
      expect(body['customerId'], 9);
    });

    test('empty due date and terms are left out', () {
      final body = previewBody(
        companyId: 'c1',
        branchId: 1,
        buyer: buyer,
        lines: [rice],
        notes: '',
        now: DateTime(2026, 12, 11),
        saleType: SaleType.charge,
      );
      expect(body['salesType'], 'credit');
      expect(body.containsKey('dueDate'), isFalse);
      expect(body.containsKey('terms'), isFalse);
    });

    test('the posted answer carries the charge fields', () {
      final posted = parsePostedInvoice(_chargeJson());
      expect(posted.isCharge, isTrue);
      expect(posted.balanceDue, posted.totalAmountDue);
      expect(posted.amountPaid, '0.00');
      expect(posted.dueDate, '2027-01-10');
      expect(posted.terms, 'Net 30');
      expect(
        parsePostedInvoice({'id': 3, 'invoiceNo': 'SI-3'}).isCharge,
        isFalse,
      );
    });

    test('a charge sale uses the invoice.create register row', () {
      // Same route as the cash invoice: no new register entry (INV-7).
      expect(WriteOperation.invoiceCreate.id, 'invoice.create');
      expect(WriteOperation.invoiceCreate.replaySafe, isFalse);
    });
  });

  group('the editor controller', () {
    late LocalDatabase db;
    late OperationRecordStore records;
    late List<Map<String, Object?>> sent;
    late List<(Map<String, Object?>, String)> creates;
    late Future<InvoicePreview> Function(Map<String, Object?>) preview;
    late Future<PostedInvoice> Function(Map<String, Object?>, String) answer;
    late InvoiceDraftController draft;

    CacheContext ctx() => CacheContext.of(_workspace());

    setUp(() {
      db = LocalDatabase(NativeDatabase.memory());
      records = OperationRecordStore(database: (_) async => db);
      sent = [];
      creates = [];
      preview = (_) async => parseInvoicePreview(_previewJson());
      answer = (_, _) async => parsePostedInvoice(_chargeJson());
      draft = InvoiceDraftController(
        send: (body) {
          sent.add(body);
          return preview(body);
        },
        workspace: _workspace(),
        debounce: const Duration(milliseconds: 10),
        create: (body, key) {
          creates.add((body, key));
          return answer(body, key);
        },
        records: () => records,
      );
    });

    tearDown(() async {
      draft.dispose();
      await db.close();
    });

    Future<void> settle() =>
        Future<void>.delayed(const Duration(milliseconds: 40));

    Future<void> chargeReady({Customer? customer}) async {
      draft
        ..setBuyer(BuyerPick.empty.pick(customer ?? _customer()))
        ..addItem(_rice())
        ..setSaleType(SaleType.charge)
        ..setDueDate('2027-01-10')
        ..setTerms('Net 30');
      await settle();
      expect(draft.phase, PreviewPhase.ready);
    }

    test('AC1: charge needs a picked customer; a typed name or the walk-in '
        'stays a cash sale', () async {
      draft.setBuyer(const BuyerPick(name: 'Juan'));
      expect(draft.canCharge, isFalse);
      draft.setSaleType(SaleType.charge);
      expect(draft.effectiveSaleType, SaleType.cash);
      expect(draft.showsChargeFields, isFalse);
      draft.setBuyer(
        BuyerPick.empty.pick(
          _customer(
            id: '1',
            name: 'Walk-in Customer',
            customerNo: 'WALK-IN',
            walkIn: true,
          ),
        ),
      );
      expect(draft.buyer.locked, isTrue);
      expect(draft.canCharge, isFalse);
      expect(draft.effectiveSaleType, SaleType.cash);
      draft.setBuyer(BuyerPick.empty.pick(_customer()));
      expect(draft.canCharge, isTrue);
      expect(draft.effectiveSaleType, SaleType.charge);
      expect(draft.showsChargeFields, isTrue);
    });

    test('AC1: the preview asks with the charge fields', () async {
      await chargeReady();
      final body = sent.last;
      expect(body['salesType'], 'credit');
      expect(body['dueDate'], '2027-01-10');
      expect(body['terms'], 'Net 30');
    });

    test('the charge choice counts as input and is cleared by a workspace '
        'switch', () async {
      draft.setSaleType(SaleType.charge);
      expect(draft.dirty, isTrue);
      draft.switchedTo(_workspace(company: 'c2'));
      expect(draft.saleType, SaleType.cash);
      expect(draft.dueDate, isEmpty);
      expect(draft.terms, isEmpty);
    });

    test('AC2: a Cash Only or Blocked refusal in the preview is shown and the '
        'entries stay', () async {
      const reason =
          'This customer is Cash Only. Record a cash sale, or change the '
          'customer\u2019s credit status before charging.';
      preview = (_) async => throw const InvoicePreviewRefused([
        PreviewFieldError(message: reason),
      ]);
      draft
        ..setBuyer(BuyerPick.empty.pick(_customer(arStatus: 'Cash Only')))
        ..addItem(_rice())
        ..setSaleType(SaleType.charge)
        ..setTerms('Net 30');
      await settle();
      expect(draft.phase, PreviewPhase.refused);
      expect(draft.invoiceErrors, [reason]);
      expect(draft.canCreateAndPost, isFalse);
      expect(draft.saleType, SaleType.charge);
      expect(draft.terms, 'Net 30');
      expect(draft.lines, hasLength(1));
    });

    test('AC2: a refusal on Create & Post is shown; entries stay; the next '
        'attempt is a new operation', () async {
      await chargeReady();
      answer = (_, _) async => throw const InvoicePreviewRefused([
        PreviewFieldError(
          message: 'Cannot create invoice for blocked customer.',
        ),
      ]);
      await draft.createAndPost();
      expect(draft.submitPhase, SubmitPhase.refused);
      expect(draft.submitErrors, [
        'Cannot create invoice for blocked customer.',
      ]);
      expect(draft.terms, 'Net 30');
      expect(draft.dueDate, '2027-01-10');
      expect((await records.find(ctx(), creates.single.$2))!.state, 'refused');
    });

    test('a due date or terms reason shows under its field', () async {
      preview = (_) async => throw const InvoicePreviewRefused([
        PreviewFieldError(field: 'terms', message: 'Too long.'),
        PreviewFieldError(field: 'dueDate', message: 'Invalid date.'),
      ]);
      await chargeReady().catchError((_) {});
      expect(draft.chargeFieldErrors('terms'), ['Too long.']);
      expect(draft.chargeFieldErrors('dueDate'), ['Invalid date.']);
      expect(draft.invoiceErrors, isEmpty);
    });

    test('AC3: Create & Post saves the charge operation as invoice.create and '
        'shows the posted receivable', () async {
      await chargeReady();
      await draft.createAndPost();
      final (body, key) = creates.single;
      expect(body['salesType'], 'credit');
      expect(body['dueDate'], '2027-01-10');
      expect(body['transactionDate'], '2026-12-11');
      final saved = (await records.find(ctx(), key))!;
      expect(saved.kind, WriteOperation.invoiceCreate.id);
      expect(saved.payloadJson, jsonEncode(body));
      expect(saved.state, 'confirmed');
      expect(draft.posted!.isCharge, isTrue);
      expect(draft.posted!.balanceDue, draft.posted!.totalAmountDue);
      draft.startOver();
      expect(draft.saleType, SaleType.cash);
      expect(draft.terms, isEmpty);
    });

    test('a lost answer resends the same charge payload with the same key on '
        'Try again only', () async {
      await chargeReady();
      answer = (_, _) async => throw StateError('lost');
      await draft.createAndPost();
      expect(draft.submitPhase, SubmitPhase.unknown);
      draft.setTerms('Net 60');
      expect(draft.terms, 'Net 30');
      answer = (_, _) async => parsePostedInvoice(_chargeJson());
      await draft.retryCreate();
      expect(creates, hasLength(2));
      expect(creates[1].$2, creates[0].$2);
      expect(jsonEncode(creates[1].$1), jsonEncode(creates[0].$1));
    });
  });

  group('the screens', () {
    late InvoiceDraftController draft;
    final terms = TextEditingController();

    setUp(() {
      draft = InvoiceDraftController(
        send: (_) async => parseInvoicePreview(_previewJson()),
        workspace: _workspace(),
        debounce: const Duration(milliseconds: 10),
      );
    });

    tearDown(() => draft.dispose());

    Future<void> pump(WidgetTester tester) => tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ListenableBuilder(
            listenable: draft,
            builder: (context, _) => SingleChildScrollView(
              child: InvoiceSaleSection(
                controller: draft,
                termsController: terms,
                onPickDueDate: () => draft.setDueDate('2027-01-10'),
              ),
            ),
          ),
        ),
      ),
    );

    testWidgets('AC1: without a picked customer charge is off with the '
        'reason; with one the due date and terms show', (tester) async {
      await pump(tester);
      expect(find.text(chargeNeedsCustomerText), findsOneWidget);
      expect(find.byKey(const ValueKey('invoice-terms')), findsNothing);
      draft.setBuyer(BuyerPick.empty.pick(_customer(arStatus: 'Watchlist')));
      await tester.pump();
      await tester.tap(find.text('Charge sale'));
      await tester.pump();
      expect(draft.saleType, SaleType.charge);
      expect(find.byKey(const ValueKey('invoice-due-date')), findsOneWidget);
      expect(find.byKey(const ValueKey('invoice-terms')), findsOneWidget);
      expect(find.text('Customer credit status: Watchlist'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('invoice-due-date-pick')));
      await tester.pump();
      expect(draft.dueDate, '2027-01-10');
      expect(find.text('2027-01-10'), findsOneWidget);
      await tester.enterText(
        find.byKey(const ValueKey('invoice-terms')),
        'Net 30',
      );
      expect(draft.terms, 'Net 30');
      await tester.tap(find.text('Cash sale'));
      await tester.pump();
      expect(find.byKey(const ValueKey('invoice-terms')), findsNothing);
    });

    testWidgets('AC3: the posted view shows a charge sale with balance equal '
        'to total and nothing paid', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: InvoicePostedView(
              invoice: parsePostedInvoice(_chargeJson()),
              onOpen: () {},
              onNew: () {},
            ),
          ),
        ),
      );
      expect(
        find.byKey(const ValueKey('invoice-posted-charge')),
        findsOneWidget,
      );
      expect(find.text('Charge sale'), findsOneWidget);
      expect(find.text('Net 30'), findsOneWidget);
      expect(find.text('300.00 \u00b7 Paid 0.00'), findsOneWidget);
    });

    test('AC3: the invoice detail reads the charge sale and terms', () {
      final detail = parseInvoiceDetail({
        'id': 51,
        'invoiceNo': 'SI-51',
        'status': 'posted',
        'transactionDate': '2026-12-11',
        'dueDate': '2027-01-10',
        'salesType': 'credit',
        'terms': 'Net 30',
        'paymentStatus': 'unpaid',
        'customerId': 9,
        'lineItems': <Object?>[],
        'grossAmount': '300.00',
        'discountAmount': '0.00',
        'outputVatAmount': '32.14',
        'netAmount': '300.00',
        'withholdingTax': '0.00',
        'totalAmountDue': '300.00',
        'amountPaid': '0.00',
        'balanceDue': '300.00',
      });
      expect(detail.isCharge, isTrue);
      expect(detail.terms, 'Net 30');
      expect(detail.balance, detail.totalDue);
      expect(detail.paymentStatus, 'unpaid');
    });
  });
}
