// RON-308, RON-311, RON-312 and RON-315: web parity on the invoice editor,
// draft editing, historical records, the register and the email history.
import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/delivery/data/buyer_delivery.dart';
import 'package:mobile/features/invoices/data/historical_record.dart';
import 'package:mobile/features/invoices/data/invoice_benefit.dart';
import 'package:mobile/features/invoices/data/invoice_buyer.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_sections.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';

Customer _customer(
  String id,
  String name, {
  String tin = '',
  String address = '',
  String email = '',
  String status = 'Active',
  String customerNo = 'C-1',
}) => Customer({
  'id': id,
  'name': name,
  'customerNo': customerNo,
  'tin': tin,
  'address': address,
  'email': email,
  'status': status,
  'arStatus': 'Cash Only',
});

DioException _lost() => DioException(
  requestOptions: RequestOptions(path: '/customers'),
  type: DioExceptionType.connectionError,
);

/// A stand-in for the server's customer list.
class _Directory {
  _Directory([List<Customer> initial = const []]) : customers = [...initial];

  final List<Customer> customers;
  final saves = <(Map<String, Object?>, String)>[];

  /// The next save stores the record and then loses its answer.
  bool loseAnswer = false;

  /// The next save never reaches the server.
  bool loseRequest = false;

  Future<List<Customer>> load() async => [...customers];

  Future<void> save(Map<String, Object?> draft, String key) async {
    saves.add((draft, key));
    if (loseRequest) {
      loseRequest = false;
      throw _lost();
    }
    customers.add(Customer({...draft, 'id': '${100 + customers.length}'}));
    if (loseAnswer) {
      loseAnswer = false;
      throw _lost();
    }
  }
}

Map<String, Object?> _previewJson() => {
  'preview': true,
  'transactionDate': '2026-12-14',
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
};

PostedInvoice _posted() => parsePostedInvoice({
  'id': 41,
  'invoiceNo': 'SI-1',
  'status': 'posted',
  'transactionDate': '2026-12-14',
  'totalAmountDue': '120.00',
});

CatalogItem _rice() => CatalogItem({
  'id': '1',
  'name': 'Rice 5kg',
  'unit': 'piece',
  'unitPrice': '120.00',
  'status': 'Active',
  'statutoryDiscountClassification': {
    'categoryCodes': ['sc_pwd_20'],
  },
});

Workspace _workspace() => Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

/// A draft saved offline, synced, and missing its date.
Map<String, Object?> _draftJson([Map<String, Object?> extra = const {}]) => {
  'id': 41,
  'status': 'draft',
  'companyId': 'c1',
  'branchId': 1,
  'customerId': 7,
  'buyerName': 'Acme',
  'transactionDate': '2026-12-01',
  'lineItems': [
    {
      'productServiceId': 1,
      'description': 'Rice 5kg',
      'unit': 'piece',
      'quantity': '1.0000',
      'unitPrice': '120.00',
      'vatInclusive': true,
    },
  ],
  ...extra,
};

Future<void> _settle() =>
    Future<void>.delayed(const Duration(milliseconds: 40));

void main() {
  group('RON-308 typed buyer', () {
    test('matches as the web does', () {
      final acme = _customer('1', 'Acme', tin: '123-456-789-000');
      expect(
        matchTypedBuyer(const BuyerPick(name: ' acme ', tin: '123456789000'), [
          acme,
        ]).customer,
        same(acme),
      );
      // Same name, another TIN: ambiguous, never a second record.
      final other = matchTypedBuyer(const BuyerPick(name: 'Acme', tin: '999'), [
        acme,
      ]);
      expect(other.customer, isNull);
      expect(other.ambiguous, isTrue);
      expect(
        matchTypedBuyer(const BuyerPick(name: 'Acme'), [
          _customer('2', 'Acme', status: 'Archived'),
        ]).ambiguous,
        isTrue,
      );
      expect(
        matchTypedBuyer(const BuyerPick(name: 'New'), [acme]).ambiguous,
        isFalse,
      );
    });

    test('saves a new customer once, with the web record', () async {
      final directory = _Directory();
      final resolver = BuyerResolver(
        load: directory.load,
        save: directory.save,
      );
      const buyer = BuyerPick(name: ' New Co ', tin: '111', address: 'Cebu');
      final first = await resolver.resolve(buyer);
      final second = await resolver.resolve(buyer);
      expect(second.id, first.id);
      expect(directory.saves, hasLength(1));
      final draft = directory.saves.single.$1;
      expect(draft['name'], 'New Co');
      expect(draft['tin'], '111');
      expect(draft['address'], 'Cebu');
      expect(draft['type'], 'Company');
      expect(draft['arStatus'], 'Cash Only');
      expect(draft['notes'], manualCustomerNote);
      expect('${draft['customerNo']}', startsWith('MAN-'));
    });

    test('a lost answer never makes a second customer', () async {
      final directory = _Directory()..loseAnswer = true;
      final resolver = BuyerResolver(
        load: directory.load,
        save: directory.save,
      );
      const buyer = BuyerPick(name: 'New Co');
      await expectLater(resolver.resolve(buyer), throwsA(isA<DioException>()));
      final customer = await resolver.resolve(buyer);
      expect(customer.name, 'New Co');
      expect(directory.saves, hasLength(1));
      expect(directory.customers, hasLength(1));
    });

    test('a lost request is sent again with the same number and key', () async {
      final directory = _Directory()..loseRequest = true;
      final resolver = BuyerResolver(
        load: directory.load,
        save: directory.save,
      );
      const buyer = BuyerPick(name: 'New Co');
      await expectLater(resolver.resolve(buyer), throwsA(isA<DioException>()));
      await resolver.resolve(buyer);
      expect(directory.saves, hasLength(2));
      expect(directory.saves[1].$2, directory.saves[0].$2);
      expect(
        directory.saves[1].$1['customerNo'],
        directory.saves[0].$1['customerNo'],
      );
    });
  });

  group('editor', () {
    late LocalDatabase db;
    late OperationRecordStore records;
    late _Directory directory;
    late List<Map<String, Object?>> creates;
    late List<Map<String, Object?>> updates;
    late InvoiceDraftController draft;

    setUp(() {
      db = LocalDatabase(NativeDatabase.memory());
      records = OperationRecordStore(database: (_) async => db);
      directory = _Directory();
      creates = [];
      updates = [];
      final resolver = BuyerResolver(
        load: directory.load,
        save: directory.save,
      );
      draft = InvoiceDraftController(
        send: (_) async => parseInvoicePreview(_previewJson()),
        workspace: _workspace(),
        debounce: const Duration(milliseconds: 5),
        create: (body, key) async {
          creates.add(body);
          return _posted();
        },
        update: (id, body, key) async {
          updates.add(body);
          return SavedDraft(id: id, status: 'draft');
        },
        post: (id, key) async => _posted(),
        records: () => records,
        resolveBuyer: resolver.resolve,
      );
    });

    tearDown(() async {
      draft.dispose();
      await db.close();
    });

    test('a typed buyer is saved, then its ID is sent', () async {
      draft
        ..setBuyer(const BuyerPick(name: 'New Co', tin: '111'))
        ..addItem(_rice());
      await _settle();
      await draft.createAndPost();
      expect(directory.saves, hasLength(1));
      expect(creates.single['customerId'], 100);
      expect(draft.buyer.customerId, '100');
      expect(draft.submitPhase, SubmitPhase.posted);
    });

    test('a buyer that can’t be saved sends no invoice', () async {
      directory.loseRequest = true;
      draft
        ..setBuyer(const BuyerPick(name: 'New Co'))
        ..addItem(_rice());
      await _settle();
      await draft.createAndPost();
      expect(creates, isEmpty);
      expect(draft.submitPhase, SubmitPhase.refused);
      expect(draft.submitErrors, [buyerSaveFailedText]);
      expect(draft.buyer.name, 'New Co');
    });

    test('RON-311: the added entries are sent as the web sends them', () async {
      draft
        ..setBuyer(
          BuyerPick.empty.pick(_customer('7', 'Acme', email: 'a@acme.ph')),
        )
        ..addItem(_rice())
        ..setLineDescription(0, 'Jasmine rice')
        ..setLineUnit(0, 'pcs')
        ..setLineBenefitExcluded(0, true)
        ..setSendToBuyerOnPost(true)
        ..setReferenceInvoiceNo(' SI-9 ')
        ..setOwnBilling(true);
      await _settle();
      await draft.createAndPost();
      final body = creates.single;
      // The saved customer's email while none is typed.
      expect(body['buyerEmail'], 'a@acme.ph');
      expect(body['sendToBuyerOnPost'], isTrue);
      expect(body['referenceInvoiceNo'], 'SI-9');
      expect(body['ownBilling'], isTrue);
      final line = (body['lineItems'] as List).single as Map;
      expect(line['description'], 'Jasmine rice');
      expect(line['unit'], 'pcs');
      expect(line['excludeFromStatutoryBenefit'], isTrue);
      expect(lineStatutoryCodes(draft.lines), isEmpty);
    });

    test('nothing added is sent when nothing is entered', () async {
      draft
        ..setBuyer(BuyerPick.empty.pick(_customer('7', 'Acme')))
        ..addItem(_rice());
      await _settle();
      await draft.createAndPost();
      for (final key in [
        'buyerEmail',
        'sendToBuyerOnPost',
        'referenceInvoiceNo',
        'ownBilling',
      ]) {
        expect(creates.single.containsKey(key), isFalse, reason: key);
      }
    });

    test('RON-312: an incomplete draft is saved as it stands', () async {
      final loaded = parseEditableDraft(_draftJson({'transactionDate': null}));
      expect(loaded.incompleteFields, ['Invoice date']);
      draft.loadDraft(loaded, buyerOf(loaded, [_customer('7', 'Acme')]));
      await _settle();
      expect(draft.correctingDraft, isTrue);
      expect(draft.hasUnsavedEdits, isFalse);
      expect(draft.canSaveDraft, isTrue);
      await draft.saveDraft();
      expect(updates.single['id'], 41);
      expect(updates.single['transactionDate'], '2026-12-14');
      expect(draft.correctingDraft, isFalse);
    });
  });

  test('RON-312: a synced offline draft opens; paper and unsynced don’t', () {
    DraftEditBlock? block(Map<String, Object?> extra) =>
        editorDraftBlock(_draftJson(extra), companyId: 'c1', branchId: 1);
    expect(block({'offlineReference': 'OFF-1'}), isNull);
    expect(block({'offlineProvisionalNumber': 'OFF-2'}), isNull);
    expect(
      block({'offlineReference': 'OFF-1', 'pendingSync': true}),
      DraftEditBlock.offline,
    );
    expect(block({'manualSerial': 'P-1'}), DraftEditBlock.manual);
    expect(
      block({'offlineReference': 'OFF-1', 'branchId': 2}),
      DraftEditBlock.otherWorkspace,
    );
  });

  test('RON-315: a historical charge sale keeps its facts', () {
    const draft = HistoricalDraft(
      customerName: 'Old Co',
      saleType: SaleType.charge,
      dueDate: '2026-01-31',
      beneficiaryType: 'pwd',
      beneficiaryIdNo: 'PWD-1',
      referenceInvoiceNo: 'SI-9',
      buyerEmail: 'old@co.ph',
    );
    final body = historicalSaveBody(companyId: 'c1', branchId: 1, draft: draft);
    expect(body['salesType'], 'credit');
    expect(body['dueDate'], '2026-01-31');
    expect(body['beneficiaryIdType'], 'pwd');
    expect(body['beneficiaryIdNo'], 'PWD-1');
    expect(body['referenceInvoiceNo'], 'SI-9');
    expect(body['buyerEmail'], 'old@co.ph');
    final saved = parseHistoricalDraft({
      'id': 5,
      'lineItems': <Object?>[],
      ...body,
    });
    expect(saved.saleType, SaleType.charge);
    expect(saved.dueDate, '2026-01-31');
    expect(saved.beneficiaryType, 'pwd');
    expect(saved.beneficiaryIdNo, 'PWD-1');
    expect(saved.buyerEmail, 'old@co.ph');
    expect(
      historicalMissing(const HistoricalDraft(beneficiaryType: 'pwd')),
      contains('Beneficiary type and ID number (or neither)'),
    );
    expect(
      historicalUpdateBody(
        id: 5,
        body: body,
        json: {'sendToBuyerOnPost': true},
      )['sendToBuyerOnPost'],
      isTrue,
    );
  });

  test('RON-315: a register row reads the web’s columns', () {
    final row = parseRegisterRow({
      'id': 1,
      'source': 'electronic',
      'status': 'posted',
      'totalAmountDue': '1.00',
      'balanceDue': '0.00',
      'documentLabel': 'Service Invoice',
      'transactionNo': 'TXN-1',
      'buyerDeliveryStatus': 'sent',
      'lineItems': [
        {'description': 'Audit'},
        {'description': ' '},
        {'description': 'Filing'},
      ],
    });
    expect(row.itemDescription, 'Audit · Filing');
    expect(row.documentLabel, 'Service Invoice');
    expect(row.transactionNo, 'TXN-1');
    expect(row.emailDelivery, 'Email accepted');
  });

  test('RON-315: an email event carries what was sent', () {
    final event = parseDeliveryEvent({
      'id': 1,
      'status': 'sent',
      'occurredAt': '2026-12-14T00:00:00Z',
      'attemptId': 1,
      'channel': 'smtp',
      'messageId': '<m@x>',
      'emailMessage': {
        'subject': 'Your invoice',
        'body': 'Attached.',
        'attachmentName': 'SI-1.pdf',
      },
    });
    expect(event.messageId, '<m@x>');
    expect(event.message?.subject, 'Your invoice');
    expect(event.message?.body, 'Attached.');
    expect(event.message?.attachmentName, 'SI-1.pdf');
  });

  testWidgets('the editor shows the typed buyer, email and line entries', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(400, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final draft = InvoiceDraftController(
      send: (_) async => parseInvoicePreview(_previewJson()),
      workspace: _workspace(),
      debounce: const Duration(milliseconds: 5),
    );
    addTearDown(draft.dispose);
    final name = TextEditingController();
    addTearDown(name.dispose);
    draft.addItem(_rice());
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ListenableBuilder(
            listenable: draft,
            builder: (context, _) => ListView(
              children: [
                InvoiceBuyerSection(
                  controller: draft,
                  nameController: name,
                  onPickCustomer: () {},
                ),
                InvoiceLinesSection(controller: draft, onAddItem: () {}),
                InvoiceReferenceSection(controller: draft),
              ],
            ),
          ),
        ),
      ),
    );
    // RON-405: TIN and address are offered before a name, as on the web.
    expect(find.byKey(const ValueKey('buyer-typed-tin')), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Buyer name'), 'New');
    await tester.pump(const Duration(milliseconds: 20));
    await tester.enterText(
      find.byKey(const ValueKey('buyer-typed-tin')),
      '111',
    );
    await tester.enterText(
      find.byKey(const ValueKey('buyer-email')),
      'n@new.ph',
    );
    await tester.tap(find.byKey(const ValueKey('send-buyer-on-post')));
    await tester.enterText(
      find.byKey(const ValueKey('invoice-reference')),
      'SI-9',
    );
    await tester.tap(find.byKey(const ValueKey('invoice-own-billing')));
    await tester.pump(const Duration(milliseconds: 20));
    expect(draft.buyer.tin, '111');
    expect(draft.buyerEmail, 'n@new.ph');
    expect(draft.sendToBuyerOnPost, isTrue);
    expect(draft.referenceInvoiceNo, 'SI-9');
    expect(draft.ownBilling, isTrue);

    // Exclusion is offered only once a benefit is chosen.
    expect(find.byKey(const ValueKey('line-0-exclude-benefit')), findsNothing);
    draft.setBeneficiaryType('pwd');
    await tester.pump(const Duration(milliseconds: 20));
    await tester.tap(find.byKey(const ValueKey('line-0-exclude-benefit')));
    await tester.pump(const Duration(milliseconds: 20));
    expect(draft.lines.single.excludedFromBenefit, isTrue);

    await tester.tap(find.byKey(const ValueKey('line-0-edit')));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const ValueKey('line-description')),
      'Jasmine rice',
    );
    await tester.tap(find.byKey(const ValueKey('line-text-save')));
    await tester.pumpAndSettle();
    await tester.pump(const Duration(milliseconds: 20));
    expect(draft.lines.single.label, 'Jasmine rice');
    expect(draft.lines.single.unit, 'piece');
  });
}
