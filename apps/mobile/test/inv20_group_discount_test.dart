// INV-20: a draft with a group (shared-bill) statutory discount opens in the
// phone's editor with the web's form, and a save sends the group back as the
// web does. The server allocates and prices it; the phone works out no
// share, rate or amount (P05).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/invoices/data/invoice_benefit.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_group_discount.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_group_discount_section.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

/// 14 Dec 2026, 10:00 in Manila.
final _now = DateTime.utc(2026, 12, 14, 2);
const _today = '2026-12-14';

const _remarks =
    'Group bill: 4 persons, 1 SC, 1 PWD; discount allocated by number of '
    'persons (RMC 38-2012)';

/// One allocation row as the server stores it
/// (`allocateGroupStatutoryDiscount`): a 300.00 share, 32.14 VAT removed,
/// 20 % of 267.86.
Map<String, Object?> _allocation(
  String classification,
  String name,
  String idNo, {
  String? signature,
}) => {
  'name': name,
  'idNo': idNo,
  'tin': null,
  'signature': signature,
  'classification': classification,
  'shareInclusive': '300.00',
  'vatExclusive': '267.86',
  'vatExemptAmount': '267.86',
  'vatExemption': '32.14',
  'vatAmount': '32.14',
  'vatTreatment': 'exempt',
  'rate': '0.20',
  'discount': '53.57',
  'amountDue': '214.29',
  'net': '214.29',
};

Map<String, Object?> _group() => {
  'mode': 'per_person',
  'headCount': 4,
  'qualifiedCount': 2,
  'vatRate': '0.12',
  'ordinaryDiscount': '0.00',
  'remarks': _remarks,
  'allocations': [
    _allocation('senior_citizen', 'Lola Cruz', 'SC-1', signature: 'L. Cruz'),
    _allocation('pwd', 'Juan Reyes', 'PWD-2'),
  ],
  'totalDiscount': '107.14',
  'totalVatExempt': '535.72',
  'totalVatExemption': '64.28',
  'totalNet': '428.58',
  'totalDue': '428.58',
};

Map<String, Object?> _draftJson({
  String date = _today,
  Map<String, Object?>? group,
  Map<String, Object?> extra = const {},
}) => {
  'id': 41,
  'companyId': 'c1',
  'branchId': 1,
  'terminalId': 9,
  'status': 'draft',
  'recordOrigin': 'system_issued',
  'customerId': 7,
  'transactionDate': date,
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
  'notes': 'Table 4\n$_remarks',
  'lineItems': [
    {
      'id': 1,
      'lineNo': 1,
      'productServiceId': 3,
      'unit': 'meal',
      'description': 'Family meal',
      'quantity': '4.0000',
      'unitPrice': '300.00',
      'discountAmount': '0.00',
      'taxConfigId': 5,
      'taxType': 'vatable',
      'vatInclusive': true,
      'vatAmount': '128.57',
      'netAmount': '1200.00',
      'grossAmount': '1200.00',
    },
  ],
  'groupDiscountAllocation': group ?? _group(),
  ...extra,
};

Map<String, Object?> _previewJson({String statutory = '107.14'}) => {
  'preview': true,
  'transactionDate': _today,
  'sellerVatRegistrationType': 'vat',
  'grossAmount': '1200.00',
  'discountAmount': '0.00',
  'vatableAmount': '535.71',
  'vatExemptAmount': '535.72',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '64.29',
  'netAmount': '1071.43',
  'statutoryDiscountAmount': statutory,
  'withholdingTax': '0.00',
  'amountDue': '1028.58',
  'lines': <Object?>[],
};

BuyerPick _buyer() => BuyerPick(
  name: 'Acme',
  customer: Customer({'id': '7', 'name': 'Acme', 'status': 'Active'}),
);

/// The web's group fields for the saved draft above.
const _webGroupFields = {
  'groupHeadCount': 4,
  'groupDiscountMode': 'per_person',
  'groupBeneficiaries': [
    {
      'classification': 'senior_citizen',
      'name': 'Lola Cruz',
      'idNo': 'SC-1',
      'signature': 'L. Cruz',
    },
    {'classification': 'pwd', 'name': 'Juan Reyes', 'idNo': 'PWD-2'},
  ],
};

void main() {
  group('the saved group and the web’s payload', () {
    test('a group draft opens in the editor; the INV-16 rule is kept', () {
      final json = _draftJson();
      expect(
        draftEditBlock(json, companyId: 'c1', branchId: 1),
        DraftEditBlock.groupDiscount,
      );
      expect(editorDraftBlock(json, companyId: 'c1', branchId: 1), isNull);
      // Every other refusal still applies.
      expect(
        editorDraftBlock(
          {...json, 'status': 'posted'},
          companyId: 'c1',
          branchId: 1,
        ),
        DraftEditBlock.posted,
      );
      expect(
        editorDraftBlock(json, companyId: 'c2', branchId: 1),
        DraftEditBlock.otherWorkspace,
      );
    });

    test('the form loads as the web’s buildFormFromInvoice', () {
      final draft = parseEditableDraft(_draftJson()).groupDiscount!;
      expect(draft.headCount, '4');
      expect(draft.mode, GroupDiscountMode.perPerson);
      expect(draft.rows, hasLength(2));
      expect(draft.rows.first.classification, 'senior_citizen');
      expect(draft.rows.first.name, 'Lola Cruz');
      expect(draft.rows.first.idNo, 'SC-1');
      expect(draft.rows.first.signature, 'L. Cruz');
      // The web shows the saved share in the field (exact string).
      expect(draft.rows.first.exclusiveShare, '300.00');
      expect(draft.rows.last.signature, '');
      expect(draft.ready, isTrue);
      expect(
        parseEditableDraft(_draftJson(group: {})).groupDiscount,
        isNotNull,
      );
    });

    test('the payload is the web’s: complete rows, trimmed, shares only for '
        'exclusive items', () {
      final saved = parseEditableDraft(_draftJson()).groupDiscount!;
      expect(groupDiscountPayload(saved, hasFoodLine: true), _webGroupFields);
      // No food line: no group fields at all (the web's hasFoodLine).
      expect(groupDiscountPayload(saved, hasFoodLine: false), isEmpty);
      final exclusive = saved.copyWith(
        mode: GroupDiscountMode.exclusiveItems,
        rows: [
          saved.rows.first.copyWith(name: '  Lola Cruz  '),
          saved.rows.last.copyWith(exclusiveShare: '450.50'),
          const GroupBeneficiaryRow(),
        ],
      );
      expect(groupDiscountPayload(exclusive, hasFoodLine: true), {
        'groupHeadCount': 4,
        'groupDiscountMode': 'exclusive_items',
        'groupBeneficiaries': [
          {
            'classification': 'senior_citizen',
            'name': 'Lola Cruz',
            'idNo': 'SC-1',
            'signature': 'L. Cruz',
            // Number("300.00") is 300 on the web's wire.
            'exclusiveShare': 300,
          },
          {
            'classification': 'pwd',
            'name': 'Juan Reyes',
            'idNo': 'PWD-2',
            'exclusiveShare': 450.5,
          },
        ],
      });
      // JSON as the web writes it.
      expect(
        jsonEncode(groupDiscountPayload(exclusive, hasFoodLine: true)),
        contains('"exclusiveShare":300}'),
      );
    });

    test('ready, incomplete and empty follow the web', () {
      const row = GroupBeneficiaryRow(
        classification: 'pwd',
        name: 'A',
        idNo: '1',
      );
      expect(const GroupDiscountDraft().isEmpty, isTrue);
      expect(
        const GroupDiscountDraft(headCount: '1', rows: [row]).ready,
        isTrue,
      );
      // The head count can't be smaller than the complete rows.
      expect(
        const GroupDiscountDraft(headCount: '1', rows: [row, row]).ready,
        isFalse,
      );
      const started = GroupBeneficiaryRow(signature: 'x');
      expect(started.started, isTrue);
      expect(
        const GroupDiscountDraft(
          headCount: '3',
          rows: [row, started],
        ).hasIncompleteRow,
        isTrue,
      );
      expect(
        const GroupDiscountDraft(headCount: '3', rows: [row, started]).ready,
        isFalse,
      );
    });

    test('the remarks are the contract’s groupDiscountRemarks', () {
      expect(
        groupDiscountRemarks(
          mode: GroupDiscountMode.perPerson,
          headCount: 4,
          classifications: ['senior_citizen', 'pwd'],
        ),
        _remarks,
      );
      expect(
        groupDiscountRemarks(
          mode: GroupDiscountMode.exclusiveItems,
          headCount: 5,
          classifications: [
            'medal_of_valor_awardee',
            'medal_of_valor_dependent',
            'solo_parent',
            'national_athlete_coach',
          ],
        ),
        'Group bill: 5 persons, 2 MOV, 1 Solo Parent, 1 NAAC; discount '
        'allocated by exclusive items / most expensive meal combo '
        '(RMC 38-2012)',
      );
      expect(
        groupDiscountRemarks(
          mode: GroupDiscountMode.separateInvoice,
          headCount: 1,
          classifications: ['senior_citizen'],
        ),
        'Group bill: 1 persons, 1 SC; separate invoice per beneficiary '
        '(RMC 38-2012)',
      );
      // Notes get the remarks once, on their own line.
      expect(notesWithGroupRemarks('Table 4', _remarks), 'Table 4\n$_remarks');
      expect(
        notesWithGroupRemarks('Table 4\n$_remarks', _remarks),
        'Table 4\n$_remarks',
      );
      expect(notesWithGroupRemarks('', _remarks), _remarks);
    });

    test('a food item is the catalog’s isFood, as the web reads it', () {
      expect(
        isFoodItem(const CatalogItem({'id': '3', 'isFood': 'Yes'})),
        isTrue,
      );
      expect(
        isFoodItem(const CatalogItem({'id': '3', 'isFood': true})),
        isTrue,
      );
      expect(
        isFoodItem(const CatalogItem({'id': '3', 'isFood': 'No'})),
        isFalse,
      );
      final saved = LinePick(const CatalogItem({'id': '3', 'name': 'Meal'}));
      expect(isFoodLine(saved, null), isFalse);
      expect(isFoodLine(saved, {'3'}), isTrue);
      final free = LinePick(const CatalogItem({'id': '', 'isFood': 'Yes'}));
      expect(isFoodLine(free, {''}), isFalse);
    });
  });

  group('the editor', () {
    late LocalDatabase db;
    late OperationRecordStore records;
    late List<Map<String, Object?>> previews;
    late List<(int, Map<String, Object?>, String)> updates;
    late InvoiceDraftController draft;
    Object? Function() previewAnswer = () => _previewJson();

    setUp(() {
      db = LocalDatabase(NativeDatabase.memory());
      records = OperationRecordStore(database: (_) async => db);
      previews = [];
      updates = [];
      previewAnswer = () => _previewJson();
      draft = InvoiceDraftController(
        send: (body) async {
          previews.add(body);
          final answer = previewAnswer();
          if (answer is Exception) throw answer;
          return parseInvoicePreview(answer);
        },
        workspace: _workspace,
        clock: () => _now,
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
          'transactionDate': _today,
          'totalAmountDue': '1028.58',
        }),
      );
    });

    tearDown(() async {
      draft.dispose();
      await db.close();
    });

    Future<void> settle() =>
        Future<void>.delayed(const Duration(milliseconds: 40));

    Future<void> open([Map<String, Object?>? json]) async {
      draft.loadDraft(parseEditableDraft(json ?? _draftJson()), _buyer());
      await settle();
    }

    test('it waits for the item list before previewing or saving', () async {
      await open();
      expect(previews, isEmpty);
      expect(draft.groupWaitingForItems, isTrue);
      expect(draft.showsGroupDiscount, isTrue);
      expect(draft.groupSaveBlock, groupWaitingText);
      expect(draft.canSaveAndPost, isFalse);
      draft.setFoodItemIds({'3'});
      await settle();
      expect(draft.groupWaitingForItems, isFalse);
      expect(draft.phase, PreviewPhase.ready);
      // Knowing the food lines changed nothing that was saved.
      expect(draft.dirty, isFalse);
      expect(draft.canSaveDraft, isFalse);
      expect(draft.canSaveAndPost, isTrue);
    });

    test('the preview and the save carry the web’s group fields, and every '
        'loaded fact', () async {
      await open();
      draft.setFoodItemIds({'3'});
      await settle();
      final preview = previews.last;
      for (final entry in _webGroupFields.entries) {
        expect(preview[entry.key], entry.value, reason: entry.key);
      }
      // A ready group sends no single-beneficiary verification.
      expect(preview.containsKey('statutoryBenefitVerification'), isFalse);
      expect(preview.containsKey('groupDiscountReviewedForDate'), isFalse);
      expect(preview['notes'], 'Table 4\n$_remarks');
      // The server's figure, digit for digit (P05).
      expect(draft.groupStatus, '$_remarks Statutory discount ₱107.14.');

      draft.setGroupHeadCount('5');
      await settle();
      expect(draft.dirty, isTrue);
      await draft.saveDraft();
      final body = updates.single.$2;
      expect(body['id'], 41);
      expect(body['groupHeadCount'], 5);
      expect(body['groupDiscountMode'], 'per_person');
      expect(body['groupBeneficiaries'], _webGroupFields['groupBeneficiaries']);
      // The new head count's remarks are added, the saved ones kept (web).
      expect(
        body['notes'],
        'Table 4\n$_remarks\n${_remarks.replaceFirst('4 persons', '5 persons')}',
      );
      // INV-16's carried facts and named keys come along.
      expect(body['terminalId'], 9);
      expect(body['statutoryBenefitVerification'], isNull);
      expect(body['beneficiaryIdType'], isNull);
      expect(body.containsKey('withholdingTaxAllocation'), isTrue);
      expect(
        (body['lineItems'] as List).single,
        containsPair('productServiceId', 3),
      );
      // The write is an operation record first, its UUID the key.
      final key = updates.single.$3;
      expect(key, isNotEmpty);
    });

    test('a beneficiary is added, edited and removed as on the web', () async {
      await open();
      draft.setFoodItemIds({'3'});
      await settle();
      draft.addGroupBeneficiary();
      expect(draft.groupDiscount.rows, hasLength(3));
      // An empty row is not started: nothing blocks.
      expect(draft.groupSaveBlock, isNull);
      draft.setGroupBeneficiary(2, const GroupBeneficiaryRow(name: 'Ana'));
      await settle();
      // Refusal: an unfinished row, in the web's words.
      expect(draft.groupSaveBlock, groupIncompleteRowText);
      expect(draft.canSaveDraft, isFalse);
      expect(draft.canSaveAndPost, isFalse);
      draft.setGroupBeneficiary(
        2,
        const GroupBeneficiaryRow(
          classification: 'solo_parent',
          name: 'Ana',
          idNo: 'SP-3',
        ),
      );
      await settle();
      expect(draft.groupSaveBlock, isNull);
      expect((previews.last['groupBeneficiaries'] as List).last, {
        'classification': 'solo_parent',
        'name': 'Ana',
        'idNo': 'SP-3',
      });
      draft.removeGroupBeneficiary(0);
      await settle();
      expect(
        (previews.last['groupBeneficiaries'] as List).map(
          (row) => (row as Map)['idNo'],
        ),
        ['PWD-2', 'SP-3'],
      );
      draft.setGroupMode(GroupDiscountMode.separateInvoice);
      await settle();
      expect(previews.last['groupDiscountMode'], 'separate_invoice');
    });

    test('a group and one verified beneficiary are refused together', () async {
      await open();
      draft.setFoodItemIds({'3'});
      await settle();
      draft.setBeneficiaryType('senior_citizen');
      draft.setBeneficiaryIdNo('SC-9');
      await settle();
      expect(draft.groupSaveBlock, groupAndSingleText);
      expect(draft.canSaveAndPost, isFalse);
    });

    test(
      'the server’s refusal of the allocation is shown in the group',
      () async {
        previewAnswer = () => const InvoicePreviewRefused([
          PreviewFieldError(
            field: 'statutoryBenefitVerification',
            message:
                'Each beneficiary needs a seat, and the head count cannot be '
                'smaller than the beneficiary list.',
          ),
        ]);
        await open();
        draft.setFoodItemIds({'3'});
        await settle();
        expect(draft.phase, PreviewPhase.refused);
        expect(draft.groupErrors, [
          'Each beneficiary needs a seat, and the head count cannot be smaller '
              'than the beneficiary list.',
        ]);
        expect(draft.groupStatus, isNull);
        expect(draft.canSaveAndPost, isFalse);
      },
    );

    test(
      'without a food line the group is cleared, as the web clears it',
      () async {
        await open();
        draft.setFoodItemIds(<String>{});
        await settle();
        expect(draft.hasFoodLine, isFalse);
        expect(draft.groupDiscount.isEmpty, isTrue);
        expect(draft.showsGroupDiscount, isFalse);
        expect(previews.last.containsKey('groupBeneficiaries'), isFalse);
      },
    );

    test('a group prepared on another day is reverified for today before a '
        'save, and again after any change', () async {
      await open(_draftJson(date: '2026-12-10'));
      draft.setFoodItemIds({'3'});
      await settle();
      expect(draft.groupDateReviewRequired, isTrue);
      expect(draft.groupSaveBlock, groupDateReviewText);
      expect(draft.canSaveAndPost, isFalse);
      expect(draft.canReverifyGroup, isTrue);
      draft.reverifyGroupForToday();
      await settle();
      expect(draft.groupReviewedToday, isTrue);
      expect(draft.groupReviewedFor, _today);
      expect(draft.groupSaveBlock, isNull);
      expect(previews.last['groupDiscountReviewedForDate'], _today);
      expect(draft.canSaveAndPost, isTrue);
      // A changed line asks for it again (the web's groupReviewInputs).
      draft.setQuantity(0, '5');
      await settle();
      expect(draft.groupReviewedToday, isFalse);
      expect(draft.groupSaveBlock, groupDateReviewText);
      expect(
        previews.last.containsKey('groupDiscountReviewedForDate'),
        isFalse,
      );
    });

    test('a new invoice takes a group once a food item is picked', () async {
      final fresh = InvoiceDraftController(
        send: (body) async {
          previews.add(body);
          return parseInvoicePreview(_previewJson(statutory: '53.57'));
        },
        workspace: _workspace,
        clock: () => _now,
        debounce: const Duration(milliseconds: 10),
      );
      addTearDown(fresh.dispose);
      fresh.setBuyer(_buyer());
      fresh.addItem(
        const CatalogItem({
          'id': '3',
          'name': 'Family meal',
          'unit': 'meal',
          'unitPrice': '300.00',
          'status': 'Active',
          'isFood': 'Yes',
        }),
      );
      expect(fresh.showsGroupDiscount, isTrue);
      fresh
        ..setGroupHeadCount('2')
        ..addGroupBeneficiary()
        ..setGroupBeneficiary(
          0,
          const GroupBeneficiaryRow(
            classification: 'senior_citizen',
            name: 'Lola',
            idNo: 'SC-1',
          ),
        );
      await settle();
      expect(previews.last['groupHeadCount'], 2);
      expect(previews.last['groupBeneficiaries'], [
        {'classification': 'senior_citizen', 'name': 'Lola', 'idNo': 'SC-1'},
      ]);
      expect(
        previews.last['notes'],
        'Group bill: 2 persons, 1 SC; discount allocated by number of '
        'persons (RMC 38-2012)',
      );
      expect(fresh.groupStatus, endsWith('Statutory discount ₱53.57.'));
      expect(fresh.canCreateAndPost, isFalse); // no create callback here
      expect(benefitPreviewFields, contains('statutoryBenefitVerification'));
    });
  });

  group('the form on a small phone', () {
    final today = BusinessDate.todayInManila(DateTime.now()).toIso();
    for (final brightness in Brightness.values) {
      for (final (label, date) in [
        ('same day', today),
        ('earlier', '2020-01-02'),
      ]) {
        testWidgets(
          '360x640 at 200 % text, ${brightness.name}, $label: the group '
          'loads, fits and edits',
          (tester) async {
            await _pump(tester, _draftJson(date: date), brightness);
            final section = find.byType(InvoiceGroupDiscountSection);
            await tester.scrollUntilVisible(
              find.byKey(const ValueKey('group-head-count')),
              200,
              scrollable: find.byType(Scrollable).first,
            );
            await tester.pumpAndSettle();
            expect(section, findsOneWidget);
            expect(find.text(groupDiscountTitle), findsOneWidget);
            expect(
              tester
                  .widget<TextField>(
                    find.byKey(const ValueKey('group-head-count')),
                  )
                  .controller!
                  .text,
              '4',
            );
            expect(find.text('Lola Cruz'), findsOneWidget);
            expect(find.text('PWD-2'), findsOneWidget);
            if (date != today) {
              expect(
                find.byKey(const ValueKey('group-date-review')),
                findsOneWidget,
              );
              expect(find.text(groupDateReviewIntro(date)), findsOneWidget);
            } else {
              expect(
                find.byKey(const ValueKey('group-date-review')),
                findsNothing,
              );
            }
            // Remove the first beneficiary: the second moves up.
            final remove = find.byKey(const ValueKey('group-remove-0'));
            await tester.ensureVisible(remove);
            await tester.pumpAndSettle();
            expect(tester.getSize(remove).height, greaterThanOrEqualTo(48));
            await tester.tap(remove);
            await tester.pump(
              previewDebounce + const Duration(milliseconds: 50),
            );
            await tester.pumpAndSettle();
            expect(find.text('Lola Cruz'), findsNothing);
            expect(find.text('Juan Reyes'), findsOneWidget);
            final add = find.byKey(const ValueKey('group-add'));
            await tester.ensureVisible(add);
            await tester.pumpAndSettle();
            await tester.tap(add);
            await tester.pumpAndSettle();
            expect(find.byKey(const ValueKey('group-name-1')), findsOneWidget);
            expect(tester.takeException(), isNull);
          },
        );
      }
    }
  });
}

class _Server implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    final Object? body;
    if (path.endsWith('/workspace-data/products-services')) {
      body = {
        'records': [
          {
            'id': '3',
            'status': 'Active',
            'name': 'Family meal',
            'type': 'Product',
            'unit': 'meal',
            'unitPrice': '300.00',
            'isFood': 'Yes',
          },
        ],
        'allowedItemTypes': ['Product', 'Service'],
      };
    } else if (path.endsWith('/totals-preview')) {
      body = _previewJson();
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

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {'/dashboard', '/accounting/sales-invoice'},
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

Future<void> _pump(
  WidgetTester tester,
  Map<String, Object?> json,
  Brightness brightness,
) async {
  tester.view.physicalSize = const Size(360, 640);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final access = _access();
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = _Server(),
      ),
      accessProvider.overrideWith((ref) async => access),
      resumeRevalidationProvider.overrideWith(_Idle.new),
      currentWorkspaceProvider.overrideWithValue(_workspace),
    ],
  );
  addTearDown(container.dispose);
  addTearDown(() => tester.pumpWidget(const SizedBox()));
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: brightness == Brightness.dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: const TextScaler.linear(2)),
          child: child!,
        ),
        home: Scaffold(
          body: InvoiceDraftScreen(
            draft: parseEditableDraft(json),
            draftBuyer: _buyer(),
          ),
        ),
      ),
    ),
  );
  await tester.pump(previewDebounce + const Duration(milliseconds: 50));
  await tester.pumpAndSettle();
}
