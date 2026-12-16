// RON-405: a cash sale may have no buyer, a charge sale needs a customer, and
// the old "Walk-in Customer" record is no longer offered or shown (the web's
// `resolveCustomerForSubmit`, `isAutomaticWalkIn` and `buyerOptional`).
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_buyer.dart';
import 'package:mobile/features/invoices/data/invoice_draft_review.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';

import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_sections.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';

Customer _customer(
  String id,
  String name, {
  String type = 'Company',
  bool protected = false,
}) => Customer({
  'id': id,
  'customerNo': 'C-$id',
  'name': name,
  'type': type,
  'status': 'Active',
  'arStatus': 'Good Standing',
  'isProtected': protected ? 'Yes' : 'No',
  'tin': '',
  'address': '',
  'email': '',
});

final _walkIn = _customer(
  '1',
  'Walk-in Customer',
  type: 'Walk-in',
  protected: true,
);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

InvoicePreview _preview() => parseInvoicePreview(const {
  'preview': true,
  'transactionDate': '2026-12-17',
  'sellerVatRegistrationType': 'vat',
  'grossAmount': '120.00',
  'discountAmount': '0.00',
  'vatableAmount': '107.14',
  'vatExemptAmount': '0.00',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '12.86',
  'netAmount': '107.14',
  'statutoryDiscountAmount': '0.00',
  'withholdingTax': '0.00',
  'amountDue': '120.00',
  'lines': <Object?>[],
});

void main() {
  group('the buyer rules, the web\'s words', () {
    String? refusal(BuyerPick buyer, [SaleType sale = SaleType.cash]) =>
        buyerRefusal(buyer, sale);

    test('a cash sale may leave name, TIN and address blank', () {
      expect(refusal(BuyerPick.empty), isNull);
      expect(refusal(const BuyerPick(name: 'Juan')), isNull);
    });

    test('a TIN or address needs a name', () {
      const text =
          'Enter the registered name for this TIN or address, or clear them.';
      expect(refusal(const BuyerPick(tin: '123-456-789')), text);
      expect(refusal(const BuyerPick(address: 'Daraga')), text);
      expect(refusal(const BuyerPick(tin: '1'), SaleType.charge), text);
    });

    test('a charge sale needs a customer, picked or typed', () {
      expect(
        refusal(BuyerPick.empty, SaleType.charge),
        'Choose or enter a customer for a charge sale.',
      );
      expect(refusal(const BuyerPick(name: 'Juan'), SaleType.charge), isNull);
      expect(
        refusal(BuyerPick.empty.pick(_customer('2', 'Acme')), SaleType.charge),
        isNull,
      );
    });

    test('"Walk-in Customer" is never a typed name', () {
      const text =
          'Enter the buyer\u2019s registered name. If the buyer gives no '
          'details on a cash sale, leave the name, TIN and address blank.';
      expect(refusal(const BuyerPick(name: ' walk-in customer ')), text);
      // An old draft that saved the record keeps it.
      expect(refusal(BuyerPick.empty.pick(_walkIn)), isNull);
    });
  });

  test('the walk-in record is not offered, whatever is searched', () {
    final all = [_walkIn, _customer('2', 'Acme'), _customer('3', 'Beta')];
    expect(pickableCustomers(all).map((c) => c.name), ['Acme', 'Beta']);
    expect(searchCustomers(pickableCustomers(all), 'walk'), isEmpty);
    expect(offlineCustomersOf(all).map((c) => c.name), ['Acme', 'Beta']);
    // A customer who only has the type is an ordinary record.
    expect(
      pickableCustomers([_customer('4', 'Ana', type: 'Walk-in')]),
      hasLength(1),
    );
  });

  test('a typed buyer is a Company only with both TIN and address', () {
    String type(BuyerPick buyer) =>
        '${manualCustomerDraft(buyer, 'MAN-1')['type']}';
    expect(type(const BuyerPick(name: 'A')), 'Walk-in');
    expect(type(const BuyerPick(name: 'A', tin: '1')), 'Walk-in');
    expect(type(const BuyerPick(name: 'A', address: 'x')), 'Walk-in');
    expect(type(const BuyerPick(name: 'A', tin: '1', address: 'x')), 'Company');
  });

  test('only a charge draft is missing its customer', () {
    Map<String, Object?> draft(String salesType) => {
      'id': 5,
      'status': 'draft',
      'companyId': 'c1',
      'branchId': 1,
      'customerId': null,
      'salesType': salesType,
      'transactionDate': '2026-12-17',
      'lineItems': [
        {
          'description': 'Rice',
          'quantity': '1.00',
          'unitPrice': '120.00',
          'taxConfigId': 1,
        },
      ],
    };
    expect(incompleteDraftFields(draft('cash')), isEmpty);
    expect(draftPostAllowed(draft('cash')), isTrue);
    expect(incompleteDraftFields(draft('credit')), ['Customer']);
  });

  test('a register row with no customer has no buyer name', () {
    RegisterRow row(Object? customerId) => parseRegisterRow({
      'id': 5,
      'source': 'electronic',
      'status': 'posted',
      'customerId': customerId,
      'buyerName': 'Walk-in Customer',
      'totalAmountDue': '120.00',
      'balanceDue': '0.00',
    });
    expect(row(null).buyer, isNull);
    // An old invoice that names the saved record keeps its name.
    expect(row(1).buyer, 'Walk-in Customer');
  });

  group('the editor', () {
    late LocalDatabase db;
    late List<Map<String, Object?>> previews;
    late List<Map<String, Object?>> creates;
    late int resolved;
    late InvoiceDraftController draft;

    setUp(() {
      db = LocalDatabase(NativeDatabase.memory());
      final records = OperationRecordStore(database: (_) async => db);
      previews = [];
      creates = [];
      resolved = 0;
      draft = InvoiceDraftController(
        send: (body) async {
          previews.add(body);
          return _preview();
        },
        workspace: _workspace,
        debounce: const Duration(milliseconds: 5),
        create: (body, key) async {
          creates.add(body);
          return parsePostedInvoice(const {
            'id': 41,
            'invoiceNo': '00000041',
            'status': 'posted',
            'transactionDate': '2026-12-17',
            'totalAmountDue': '120.00',
          });
        },
        records: () => records,
        resolveBuyer: (buyer) async {
          resolved++;
          return _customer('9', buyer.name);
        },
      );
    });
    tearDown(() async {
      draft.dispose();
      await db.close();
    });

    Future<void> settle() =>
        Future<void>.delayed(const Duration(milliseconds: 30));
    final line = LinePick.freeText(description: 'Rice', unitPrice: '120.00');

    test('a cash sale with no buyer is priced and sent without one', () async {
      draft.addLine(line);
      await settle();
      expect(draft.phase, PreviewPhase.ready);
      expect(draft.canCreateAndPost, isTrue);
      await draft.createAndPost();
      expect(resolved, 0);
      expect(creates.single.containsKey('customerId'), isFalse);
      expect(creates.single['salesType'], 'cash');
      expect('${creates.single['notes']}', isNot(contains('Sold to')));
    });

    test('a charge sale without a customer is priced but not sent, and never '
        'becomes a cash sale', () async {
      draft
        ..addLine(line)
        ..setSaleType(SaleType.charge)
        ..setDueDate('2027-01-10');
      await settle();
      expect(draft.phase, PreviewPhase.ready);
      expect(previews.last['salesType'], 'credit');
      expect(draft.showsChargeFields, isTrue);
      expect(draft.buyerRefusalText, chargeNeedsCustomerText);
      expect(draft.canCreateAndPost, isFalse);
      // A typed customer carries it: saved first, then the invoice.
      draft.setBuyer(const BuyerPick(name: 'Juan dela Cruz'));
      await settle();
      expect(draft.canCreateAndPost, isTrue);
      await draft.createAndPost();
      expect(resolved, 1);
      expect(creates.single['customerId'], 9);
      expect(creates.single['salesType'], 'credit');
      expect(creates.single['dueDate'], '2027-01-10');
    });

    testWidgets('the buyer section says what may be left blank and what is '
        'wrong', (tester) async {
      final name = TextEditingController();
      addTearDown(name.dispose);
      final form = InvoiceDraftController(
        send: (_) async => _preview(),
        workspace: _workspace,
        previews: false,
      );
      addTearDown(form.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListenableBuilder(
              listenable: form,
              builder: (context, _) => ListView(
                children: [
                  InvoiceBuyerSection(
                    controller: form,
                    nameController: name,
                    onPickCustomer: () {},
                  ),
                ],
              ),
            ),
          ),
        ),
      );
      expect(find.text(buyerOptionalHelpText), findsOneWidget);
      // TIN and address are offered before a name is typed.
      await tester.enterText(
        find.descendant(
          of: find.byKey(const ValueKey('buyer-typed-tin')),
          matching: find.byType(TextField),
        ),
        '123-456-789',
      );
      await tester.pump();
      expect(find.text(buyerNameMissingText), findsOneWidget);
      form
        ..setBuyer(BuyerPick.empty)
        ..setSaleType(SaleType.charge);
      await tester.pump();
      expect(find.text(chargeNeedsCustomerText), findsOneWidget);
      expect(find.text(buyerOptionalHelpText), findsNothing);
    });
  });
}
