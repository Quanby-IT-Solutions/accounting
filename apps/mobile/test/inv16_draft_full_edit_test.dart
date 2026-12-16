// INV-16: every draft the web edits opens in the phone's editor, Post from
// the detail exactly when the web's canPost holds, and the register's
// "Submitted" and "Incomplete drafts" filters.
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/invoice_benefit.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_draft_review.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_draft_post.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';

Workspace _workspace() => const Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

Map<String, Object?> _line({
  int lineNo = 1,
  int? productServiceId = 3,
  String description = 'Rice 5kg',
  String quantity = '2.0000',
  String unitPrice = '120.00',
  String discount = '0.00',
  int? taxConfigId,
  String taxType = 'vatable',
  String vatAmount = '25.71',
  bool vatInclusive = true,
  bool? exclude,
}) => {
  'id': lineNo,
  'lineNo': lineNo,
  'productServiceId': productServiceId,
  'unit': 'piece',
  'description': description,
  'quantity': quantity,
  'unitPrice': unitPrice,
  'discountAmount': discount,
  'taxConfigId': taxConfigId,
  'taxType': taxType,
  'vatInclusive': vatInclusive,
  'vatAmount': vatAmount,
  'netAmount': '240.00',
  'grossAmount': '240.00',
  'excludeFromStatutoryBenefit': ?exclude,
};

Map<String, Object?> _draftJson({
  List<Map<String, Object?>>? lines,
  Map<String, Object?> extra = const {},
}) => {
  'id': 41,
  'companyId': 'c1',
  'branchId': 1,
  'terminalId': null,
  'status': 'draft',
  'postingStatus': 'not_posted',
  'postedAt': null,
  'canonicalJournalEntryId': null,
  'recordOrigin': 'system_issued',
  'customerId': 7,
  'transactionDate': '2026-12-14',
  'salesType': 'cash',
  'documentType': 'sales_invoice',
  'invoiceNo': null,
  'dueDate': null,
  'terms': null,
  'oscaPwdIdNo': null,
  'statutoryBenefitVerification': null,
  'statutoryDiscountBreakdown': null,
  'scPwdDiscount': '0.00',
  'withholdingTax': '0.00',
  'withholdingTaxAllocation': null,
  'additionalVat': '0.00',
  'manualSerial': null,
  'offlineReference': null,
  'sellerVatRegistrationType': 'vat',
  'netAmount': '240.00',
  'grossAmount': '240.00',
  'discountAmount': '0.00',
  'totalAmountDue': '240.00',
  'amountPaid': '0.00',
  'balanceDue': '240.00',
  'paymentStatus': 'unpaid',
  'vatableAmount': '214.29',
  'vatExemptAmount': '0.00',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '25.71',
  'notes': 'Deliver Monday',
  'lineItems': lines ?? [_line(taxConfigId: 5)],
  ...extra,
};

Map<String, Object?> _previewJson({String date = '2026-12-14'}) => {
  'preview': true,
  'transactionDate': date,
  'sellerVatRegistrationType': 'vat',
  'grossAmount': '240.00',
  'discountAmount': '0.00',
  'vatableAmount': '214.29',
  'vatExemptAmount': '0.00',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '25.71',
  'netAmount': '214.29',
  'statutoryDiscountAmount': '0.00',
  'withholdingTax': '0.00',
  'amountDue': '240.00',
  'lines': <Object?>[],
};

DraftEditBlock? _block(Map<String, Object?> json) =>
    draftEditBlock(json, companyId: 'c1', branchId: 1);

Access _access({bool post = true}) {
  final facts = AccessFacts(
    allowedRoutes: {if (post) '/accounting/sales-invoice'},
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

void main() {
  group('eligibility (the web edits every draft of this workspace)', () {
    test('charge sales, terms, discounts, CWT, benefits, other types and '
        'free-text lines all open', () {
      for (final extra in <Map<String, Object?>>[
        {'salesType': 'credit', 'dueDate': '2026-12-31', 'terms': 'Net 30'},
        {'withholdingTax': '10.00'},
        {'scPwdDiscount': '5.00'},
        {'oscaPwdIdNo': 'PWD-1'},
        {'documentType': 'service_invoice'},
        {'additionalVat': '1.00'},
      ]) {
        expect(_block(_draftJson(extra: extra)), isNull, reason: '$extra');
      }
      expect(
        _block(_draftJson(lines: [_line(productServiceId: null)])),
        isNull,
      );
      expect(_block(_draftJson(lines: [])), isNull);
      // The INV-8 rule is unchanged.
      expect(
        draftEditBlockOf(
          _draftJson(extra: {'withholdingTax': '10.00'}),
          companyId: 'c1',
          branchId: 1,
        ),
        DraftEditBlock.unsupported,
      );
    });

    test('posted, historical, paper, offline, another workspace and a group '
        'discount stay out', () {
      expect(
        _block(_draftJson(extra: {'status': 'posted'})),
        DraftEditBlock.posted,
      );
      expect(
        _block(_draftJson(extra: {'recordOrigin': 'historical'})),
        DraftEditBlock.historical,
      );
      expect(
        _block(_draftJson(extra: {'manualSerial': 'P-1'})),
        DraftEditBlock.manual,
      );
      expect(
        _block(_draftJson(extra: {'offlineProvisionalNumber': 'OFF-9'})),
        DraftEditBlock.offline,
      );
      expect(
        _block(_draftJson(extra: {'branchId': 2})),
        DraftEditBlock.otherWorkspace,
      );
      expect(
        _block(
          _draftJson(
            extra: {
              'groupDiscountAllocation': {
                'headCount': 2,
                'allocations': [
                  {'name': 'A'},
                ],
              },
            },
          ),
        ),
        DraftEditBlock.groupDiscount,
      );
    });
  });

  group('loading every saved fact', () {
    test('charge, type, CWT split, benefit, recorded proof, carried facts '
        'and a free-text line', () {
      final draft = parseEditableDraft(
        _draftJson(
          lines: [
            _line(taxConfigId: 5, discount: '10.00', exclude: true),
            _line(lineNo: 2, productServiceId: null, description: 'Delivery'),
          ],
          extra: {
            'salesType': 'credit',
            'dueDate': '2026-12-31',
            'terms': 'Net 30',
            'documentType': 'commercial_invoice',
            'invoiceNo': 'CI-0001',
            'withholdingTax': '4.00',
            'withholdingTaxAllocation': {
              'vatable': '3.00',
              'vat_exempt': '1.00',
            },
            'terminalId': 9,
            'businessStyle': 'Retail',
            'buyerEmail': 'buyer@example.test',
            'sendToBuyerOnPost': true,
            'cardholderSignature': 'J. Cruz',
            'beneficiaryIdType': 'senior_citizen',
            'beneficiaryIdNo': 'SC-1',
            'discountBeneficiaryName': 'Lola',
            'discountBeneficiaryAddress': 'Cebu',
            'statutoryBenefitVerification': {
              'identityVerified': true,
              'evidenceReference': 'OSCA ID seen',
              'bnpc': {
                'bookletVerified': true,
                'remainingWeeklyAmount': '1.00',
              },
            },
            'scPwdDiscount': '20.00',
            'statutoryDiscountBreakdown': [
              {
                'lineNo': 1,
                'originalTaxType': 'vatable',
                'originalTaxRate': '0.12',
                'originalDiscountAmount': '0.00',
              },
            ],
          },
        ),
      );
      expect(draft.saleType, SaleType.charge);
      expect(draft.dueDate, '2026-12-31');
      expect(draft.terms, 'Net 30');
      expect(draft.documentType, InvoiceDocumentType.commercialInvoice);
      expect(draft.numbered, isTrue);
      expect(draft.withholdingTax, '4.00');
      expect(draft.withholdingTaxAllocation, {
        'vatable': '3.00',
        'vat_exempt': '1.00',
      });
      expect(draft.benefit.type, 'senior_citizen');
      expect(draft.benefit.flag(BenefitKey.identityVerified), isTrue);
      expect(draft.benefit.text('evidenceReference'), 'OSCA ID seen');
      expect(draft.benefit.flag('bnpc.bookletVerified'), isTrue);
      expect(draft.benefit.text('bnpc.remainingWeeklyAmount'), '1.00');
      expect(draft.hadBenefit, isTrue);
      expect(draft.recordedBenefit, isTrue);
      expect(draft.scPwdDiscount, '20.00');
      expect(draft.proofs.single.originalTaxRate, '0.12');
      expect(draft.carry, {
        'terminalId': 9,
        'businessStyle': 'Retail',
        'buyerEmail': 'buyer@example.test',
        'sendToBuyerOnPost': true,
        'cardholderSignature': 'J. Cruz',
      });
      final first = draft.lines.first.toPick();
      expect(first.taxConfigId, '5');
      expect(first.discountAmount, '10.00');
      expect(first.carry, {'excludeFromStatutoryBenefit': true});
      final free = draft.lines.last.toPick();
      expect(free.isFreeText, isTrue);
      expect(free.label, 'Delivery');
    });
  });

  group('review and Post (the web’s canPost)', () {
    test(
      'a complete draft may post; an incomplete one lists what it needs',
      () {
        expect(incompleteDraftFields(_draftJson()), isEmpty);
        expect(draftPostAllowed(_draftJson()), isTrue);
        final missing = _draftJson(
          lines: [
            _line(
              productServiceId: null,
              description: ' ',
              quantity: '0',
              unitPrice: 'x',
              vatAmount: '1.00',
            ),
          ],
          // RON-405: only a charge sale needs a customer.
          extra: {
            'customerId': null,
            'salesType': 'credit',
            'transactionDate': null,
          },
        );
        expect(incompleteDraftFields(missing), [
          'Customer',
          'Invoice date',
          'Item description',
          'Positive quantity',
          'Unit price',
          'Tax treatment',
        ]);
        expect(draftPostAllowed(missing), isFalse);
        expect(incompleteDraftFields(_draftJson(lines: [])), ['Line items']);
        // Posted, paper and historical records are not reviewed.
        expect(
          incompleteDraftFields(_draftJson(extra: {'status': 'posted'})),
          isEmpty,
        );
        expect(
          draftPostAllowed(_draftJson(extra: {'manualSerial': 'P-1'})),
          isFalse,
        );
      },
    );

    test('a zero-VAT exempt free-text line needs no treatment', () {
      final json = _draftJson(
        lines: [
          _line(
            productServiceId: null,
            taxType: 'vat_exempt',
            vatAmount: '0.00',
          ),
        ],
      );
      expect(incompleteDraftFields(json), isEmpty);
    });

    test('a historical draft posts only with confirmed original-invoice '
        'evidence', () {
      final base = _draftJson(extra: {'recordOrigin': 'historical'});
      expect(draftPostAllowed(base), isFalse);
      expect(
        draftPostAllowed({
          ...base,
          'historicalFactsConfirmed': true,
          'historicalReceivableConfirmed': true,
          'evidenceType': 'original_invoice',
          'originalInvoiceNo': '0001',
        }),
        isTrue,
      );
      expect(
        draftPostAllowed({
          ...base,
          'historicalFactsConfirmed': true,
          'historicalReceivableConfirmed': true,
          'evidenceType': 'client_ledger_extract',
          'originalInvoiceNo': '0001',
        }),
        isFalse,
      );
    });

    test('the detail offers Post with invoice.post.write only', () {
      final detail = parseInvoiceDetail(_draftJson());
      expect(detail.postAllowed, isTrue);
      expect(canPostDraft(detail, _access()), isTrue);
      expect(canPostDraft(detail, _access(post: false)), isFalse);
      final incomplete = parseInvoiceDetail(
        // RON-405
        _draftJson(extra: {'customerId': null, 'salesType': 'credit'}),
      );
      expect(incomplete.incompleteFields, ['Customer']);
      expect(canPostDraft(incomplete, _access()), isFalse);
    });
  });

  group('the editor', () {
    late LocalDatabase db;
    late OperationRecordStore records;
    late List<Map<String, Object?>> previews;
    late List<(int, Map<String, Object?>, String)> updates;
    late InvoiceDraftController draft;

    setUp(() {
      db = LocalDatabase(NativeDatabase.memory());
      records = OperationRecordStore(database: (_) async => db);
      previews = [];
      updates = [];
      draft = InvoiceDraftController(
        send: (body) async {
          previews.add(body);
          return parseInvoicePreview(_previewJson());
        },
        workspace: _workspace(),
        debounce: const Duration(milliseconds: 10),
        records: () => records,
        update: (id, body, key) async {
          updates.add((id, body, key));
          return SavedDraft(id: id, status: 'draft');
        },
        post: (id, key) async => parsePostedInvoice({
          'id': id,
          'invoiceNo': 'SI-1',
          'status': 'posted',
          'transactionDate': '2026-12-14',
          'totalAmountDue': '240.00',
        }),
      );
    });

    tearDown(() async {
      draft.dispose();
      await db.close();
    });

    Future<void> settle() =>
        Future<void>.delayed(const Duration(milliseconds: 40));

    BuyerPick buyer() => BuyerPick(
      name: 'Acme',
      customer: Customer({'id': '7', 'name': 'Acme', 'status': 'Active'}),
    );

    test('a charge draft opens with its sale, type, CWT and carried facts; '
        'a save sends them back', () async {
      draft.loadDraft(
        parseEditableDraft(
          _draftJson(
            extra: {
              'salesType': 'credit',
              'dueDate': '2026-12-31',
              'terms': 'Net 30',
              'documentType': 'service_invoice',
              'withholdingTax': '2.00',
              'terminalId': 9,
              'buyerEmail': 'buyer@example.test',
            },
          ),
        ),
        buyer(),
      );
      await settle();
      expect(draft.phase, PreviewPhase.ready);
      expect(draft.saleType, SaleType.charge); // RON-405
      expect(draft.documentType, InvoiceDocumentType.serviceInvoice);
      expect(draft.withholdingTax, '2.00');
      expect(draft.canSaveDraft, isFalse);
      final preview = previews.last;
      expect(preview['documentType'], 'service_invoice');
      expect(preview['salesType'], 'credit');
      expect(preview.containsKey('terminalId'), isFalse);
      draft.setNotes('Changed');
      await settle();
      await draft.saveDraft();
      final body = updates.single.$2;
      expect(body['id'], 41);
      expect(body['salesType'], 'credit');
      expect(body['dueDate'], '2026-12-31');
      expect(body['terms'], 'Net 30');
      expect(body['withholdingTax'], '2.00');
      expect(body['terminalId'], 9);
      expect(body['buyerEmail'], 'buyer@example.test');
      // The verification is named (none), and so is the CWT split.
      expect(body.containsKey('statutoryBenefitVerification'), isTrue);
      expect(body['statutoryBenefitVerification'], isNull);
      expect(body.containsKey('withholdingTaxAllocation'), isTrue);
      expect(
        (body['lineItems'] as List).single,
        containsPair('taxConfigId', 5),
      );
    });

    final recorded = _draftJson(
      lines: [_line(taxConfigId: 8, discount: '0.00')],
      extra: {
        'transactionDate': '2026-12-14',
        'beneficiaryIdType': 'senior_citizen',
        'beneficiaryIdNo': 'SC-1',
        'discountBeneficiaryName': 'Lola',
        'discountBeneficiaryAddress': 'Cebu',
        'statutoryBenefitVerification': {
          'identityVerified': true,
          'evidenceReference': 'OSCA',
        },
        'scPwdDiscount': '48.00',
        'statutoryDiscountBreakdown': [
          {
            'lineNo': 1,
            'originalTaxType': 'vatable',
            'originalTaxRate': '0.12',
            'originalDiscountAmount': '5.00',
          },
        ],
      },
    );

    test('a recorded benefit is kept as saved: no preview, locked lines, and '
        'a save without a verification key', () async {
      draft.loadDraft(parseEditableDraft(recorded), buyer());
      await settle();
      expect(draft.recordedBenefitKept, isTrue);
      expect(previews, isEmpty);
      expect(draft.canSaveAndPost, isTrue);
      draft.setQuantity(0, '9');
      expect(draft.lines.single.quantity, '2.0000');
      draft.setNotes('Changed');
      await draft.saveDraft();
      final body = updates.single.$2;
      expect(body.containsKey('statutoryBenefitVerification'), isFalse);
      expect(body.containsKey('oscaPwdIdNo'), isFalse);
      expect(body['transactionDate'], '2026-12-14');
      expect(body['scPwdDiscount'], '48.00');
      expect(body['beneficiaryIdType'], 'senior_citizen');
      expect(body['beneficiaryIdNo'], 'SC-1');
      expect(body['discountBeneficiaryName'], 'Lola');
    });

    test('Review without statutory benefits restores the proof’s tax and '
        'discount and needs the confirmation', () async {
      draft.loadDraft(parseEditableDraft(recorded), buyer());
      await settle();
      draft.reviewRecordedBenefit(BenefitReview.none, const [
        TaxOption(
          id: '12',
          code: 'VAT12',
          name: 'VAT 12%',
          taxType: 'vatable',
          rate: '0.120000',
        ),
        TaxOption(
          id: '13',
          code: 'EX',
          name: 'Exempt',
          taxType: 'vat_exempt',
          rate: '0',
        ),
      ]);
      expect(draft.recordedBenefitKept, isFalse);
      expect(draft.lines.single.taxConfigId, '12');
      expect(draft.lines.single.discountAmount, '5.00');
      expect(draft.benefit.selected, isFalse);
      await settle();
      expect(draft.phase, PreviewPhase.ready);
      expect(draft.needsOrdinaryReview, isTrue);
      expect(draft.canSaveDraft, isFalse);
      draft.setOrdinaryInputsReviewed(true);
      await settle();
      expect(draft.canSaveDraft, isTrue);
      await draft.saveDraft();
      final body = updates.single.$2;
      expect(body['statutoryBenefitVerification'], isNull);
      expect(body['statutoryBenefitClearConfirmed'], isTrue);
      expect(body['oscaPwdIdNo'], '');
      expect(body['beneficiaryIdType'], isNull);
      final line = (body['lineItems'] as List).single as Map;
      expect(line['taxConfigId'], 12);
      expect(line['discountAmount'], '5.00');
    });
  });

  group('register review filters', () {
    RegisterRow row(Map<String, Object?> extra) => parseRegisterRow({
      'id': 1,
      'source': 'electronic',
      'status': 'posted',
      'paymentStatus': 'unpaid',
      'totalAmountDue': '10.00',
      'balanceDue': '10.00',
      ...extra,
    });

    // RON-418: "Posted" is the web's one filter for every issued invoice.
    test('Posted asks for every status and keeps the issued rows', () {
      const filters = RegisterFilters(view: RegisterView.submitted);
      expect(filters.toQuery(limit: 25, offset: 0)['status'], isNull);
      expect(filters.cacheKey, contains('view=submitted'));
      expect(filters.isDefault, isFalse);
      final rows = filters.narrow([
        row({}),
        row({'id': 2, 'paymentStatus': 'partially_paid'}),
      ]);
      expect(rows.map((r) => r.id), [1, 2]);
    });

    test('Incomplete drafts asks for drafts and keeps those the review '
        'flags', () {
      const filters = RegisterFilters(view: RegisterView.incompleteDrafts);
      expect(filters.toQuery(limit: 25, offset: 0)['status'], 'draft');
      final complete = row({..._draftJson(), 'source': 'draft'});
      final incomplete = row({
        // RON-405
        ..._draftJson(extra: {'customerId': null, 'salesType': 'credit'}),
        'id': 2,
        'source': 'draft',
      });
      expect(incomplete.incompleteFields, ['Customer']);
      expect(filters.narrow([complete, incomplete]).map((r) => r.id), [2]);
      expect(RegisterView.fromWire('incomplete_drafts'), filters.view);
    });

    test('without a review filter the query and key are unchanged', () {
      expect(const RegisterFilters().cacheKey, 'invoice-register?');
      expect(
        const RegisterFilters()
            .toQuery(limit: 25, offset: 0)
            .containsKey('status'),
        isFalse,
      );
    });
  });
}
