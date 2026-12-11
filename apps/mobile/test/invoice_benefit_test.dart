// INV-10: apply a verified statutory benefit on a new invoice (M09, guide
// §6, P05). The phone asks for the verification each programme needs, sends
// it with the preview, and shows only the server's decision and figures.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_benefit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_benefit_section.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';

Workspace _workspace({String company = 'c1'}) => Workspace(
  userId: 'u1',
  companyId: company,
  companyName: company == 'c1' ? 'North' : 'South',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

/// A catalog item; [codes] is its reviewed statutory classification.
CatalogItem _item(
  String id,
  String name, {
  String price = '100.00',
  List<String>? codes,
}) => CatalogItem({
  'id': id,
  'status': 'Active',
  'sku': 'SKU-$id',
  'name': name,
  'type': 'Product',
  'unit': '',
  'unitPrice': price,
  if (codes != null)
    'statutoryDiscountClassification': {
      'version': 1,
      'categoryCodes': codes,
      'evidence': 'Synthetic review',
      'reviewedById': 'reviewer',
      'reviewedAt': '2026-11-28',
    },
});

Set<String> _keys(BenefitDraft draft, Set<String> codes) => {
  for (final field in benefitFields(draft, codes)) field.key,
};

const _common = {
  BenefitKey.identityVerified,
  BenefitKey.personalUseVerified,
  BenefitKey.evidenceReference,
};

Directory get _fixtureDir {
  final dir = Directory('../../packages/contracts/fixtures/calculation');
  if (!dir.existsSync()) fail('Calculation fixtures not found');
  return dir;
}

List<Map<String, Object?>> _cases() {
  final json =
      jsonDecode(
            File(
              '${_fixtureDir.path}/statutory-benefits.json',
            ).readAsStringSync(),
          )
          as Map<String, Object?>;
  return [
    for (final c in json['cases'] as List)
      if ((c as Map)['kind'] == 'invoice') c.cast<String, Object?>(),
  ];
}

Map<String, Object?> _invoiceInput(Map<String, Object?> c) =>
    ((c['input'] as Map)['invoice'] as Map).cast<String, Object?>();

Map<String, Object?> _header(Map<String, Object?> c) =>
    (_invoiceInput(c)['header'] as Map).cast<String, Object?>();

/// A preview answer carrying a fixture's expected server figures.
Map<String, Object?> _previewJson(
  Map<String, Object?> c, {
  String date = '2026-12-11',
}) {
  final expected = (c['expected'] as Map).cast<String, Object?>();
  final invoice = (expected['invoice'] as Map).cast<String, Object?>();
  return {
    'preview': true,
    'transactionDate': date,
    'sellerVatRegistrationType': invoice['sellerVatRegistrationType'],
    for (final key in [
      'grossAmount',
      'discountAmount',
      'vatableAmount',
      'vatExemptAmount',
      'zeroRatedAmount',
      'outputVatAmount',
      'netAmount',
      'withholdingTax',
    ])
      key: invoice[key],
    'statutoryDiscountAmount': invoice['scPwdDiscount'],
    'amountDue': invoice['totalAmountDue'],
    'lines': expected['lines'],
  };
}

/// Enters a fixture's lines and beneficiary the way the editor's fields do.
void _enter(InvoiceDraftController draft, Map<String, Object?> c) {
  draft.setBuyer(const BuyerPick(name: 'Synthetic buyer'));
  final lines = (_invoiceInput(c)['lines'] as List).cast<Map>();
  for (final (index, line) in lines.indexed) {
    final product = line['product'];
    draft.addItem(
      _item(
        '${index + 1}',
        line['description'] as String,
        codes: product is String && statutoryCategoryCodes.contains(product)
            ? [product]
            : null,
      ),
    );
    draft.setQuantity(index, line['quantity'] as String);
    draft.setUnitPrice(index, line['unitPrice'] as String);
  }
  final header = _header(c);
  draft.setBeneficiaryType(header['beneficiaryIdType'] as String);
  draft.setBeneficiaryIdNo(header['beneficiaryIdNo'] as String);
  draft.setBeneficiaryName(header['discountBeneficiaryName'] as String? ?? '');
  draft.setBeneficiaryAddress(
    header['discountBeneficiaryAddress'] as String? ?? '',
  );
  final verification = (header['statutoryBenefitVerification'] as Map)
      .cast<String, Object?>();
  draft.setBenefitText(
    BenefitKey.evidenceReference,
    verification['evidenceReference'] as String,
  );
  for (final key in [
    BenefitKey.identityVerified,
    BenefitKey.personalUseVerified,
    BenefitKey.scPwdDocuments,
  ]) {
    if (verification[key] == true) draft.setBenefitFlag(key, true);
  }
}

InvoicePreviewRefused _refused(List<Map<String, Object?>> fieldErrors) =>
    previewRefusalOf(
      DioException(
        requestOptions: RequestOptions(path: '/totals-preview'),
        type: DioExceptionType.badResponse,
        response: Response(
          requestOptions: RequestOptions(path: '/totals-preview'),
          statusCode: 400,
          data: {
            'message': fieldErrors.first['message'],
            'data': {'fieldErrors': fieldErrors},
          },
        ),
      ),
    )!;

Future<void> _settle() =>
    Future<void>.delayed(const Duration(milliseconds: 60));

void main() {
  group('programme fields (AC1)', () {
    const none = BenefitDraft();
    const senior = BenefitDraft(type: 'senior_citizen');

    test('no beneficiary asks for nothing', () {
      expect(benefitFields(none, {'sc_pwd_20'}), isEmpty);
      expect(benefitPayload(none, {'sc_pwd_20'}), isEmpty);
      expect(benefitCue(none, const {}), isNull);
    });

    test('every programme asks for identity, personal use and evidence', () {
      for (final (type, _) in beneficiaryTypes) {
        expect(
          _keys(BenefitDraft(type: type), const {}),
          _common,
          reason: type,
        );
      }
    });

    test('SC/PWD 20% asks for the covered-purchase documents', () {
      expect(_keys(senior, {'sc_pwd_20'}), {
        ..._common,
        BenefitKey.scPwdDocuments,
      });
      expect(
        _keys(const BenefitDraft(type: 'pwd'), {'sc_pwd_20'}),
        contains(BenefitKey.scPwdDocuments),
      );
    });

    test('SC/PWD BNPC asks for the booklet, conditions and allowances', () {
      expect(_keys(senior, {'bnpc_general_5'}), {
        ..._common,
        BenefitKey.bnpcBooklet,
        BenefitKey.bnpcRequirements,
        BenefitKey.bnpcRemainingWeekly,
      });
      expect(_keys(senior, {'bnpc_lpg_5'}), {
        ..._common,
        BenefitKey.bnpcBooklet,
        BenefitKey.bnpcRequirements,
        BenefitKey.bnpcRemainingWeekly,
        BenefitKey.lpgNoPrevious,
        BenefitKey.lpgLastPurchase,
      });
      // No previous purchase: no last purchase date to give.
      expect(
        _keys(senior.withFlag(BenefitKey.lpgNoPrevious, true), {'bnpc_lpg_5'}),
        isNot(contains(BenefitKey.lpgLastPurchase)),
      );
      expect(
        _keys(senior, {'bnpc_kerosene_5'}),
        contains(BenefitKey.keroseneRemaining),
      );
    });

    test('solo parent, athlete or coach and Medal of Valor fields', () {
      expect(
        _keys(const BenefitDraft(type: 'solo_parent'), {
          'solo_parent_child_goods_10',
        }),
        {
          ..._common,
          BenefitKey.soloIncome,
          BenefitKey.soloChildBirth,
          BenefitKey.soloBooklet,
        },
      );
      // An item outside the programme asks for nothing more.
      expect(
        _keys(const BenefitDraft(type: 'solo_parent'), {'sc_pwd_20'}),
        _common,
      );
      expect(
        _keys(const BenefitDraft(type: 'national_athlete_coach'), {'naac_20'}),
        {..._common, BenefitKey.naacBooklet},
      );
      expect(
        _keys(const BenefitDraft(type: 'national_athlete_coach'), {
          'naac_sports_equipment_20',
        }),
        {..._common, BenefitKey.naacBooklet, BenefitKey.naacEquipment},
      );
      expect(
        _keys(const BenefitDraft(type: 'medal_of_valor_awardee'), {'mov_20'}),
        {..._common, BenefitKey.movEntitlement},
      );
      expect(
        _keys(const BenefitDraft(type: 'medal_of_valor_dependent'), {'mov_20'}),
        {..._common, BenefitKey.movEntitlement, BenefitKey.movDependent},
      );
    });

    test('an item\u2019s reviewed codes come from its classification', () {
      expect(
        itemStatutoryCodes(_item('1', 'Meal', codes: ['sc_pwd_20', 'bogus'])),
        {'sc_pwd_20'},
      );
      expect(itemStatutoryCodes(_item('2', 'Plain')), isEmpty);
      expect(itemStatutoryCodes(_item('3', 'Reviewed', codes: [])), isEmpty);
      expect(
        lineStatutoryCodes([
          LinePick(_item('1', 'Meal', codes: ['sc_pwd_20'])),
          LinePick(_item('2', 'Rice', codes: ['bnpc_general_5'])),
        ]),
        {'sc_pwd_20', 'bnpc_general_5'},
      );
      expect(beneficiaryIdLabel('senior_citizen'), 'OSCA or SC ID No.');
      expect(beneficiaryIdLabel('pwd'), 'PWD ID No.');
    });
  });

  group('the benefit body', () {
    test('matches the FND-5 senior citizen case header exactly', () {
      final c = _cases().firstWhere((c) => c['id'] == 'senior-citizen-meal');
      final header = _header(c);
      final verification = (header['statutoryBenefitVerification'] as Map)
          .cast<String, Object?>();
      final draft = BenefitDraft(
        type: header['beneficiaryIdType'] as String,
        idNo: header['beneficiaryIdNo'] as String,
        name: header['discountBeneficiaryName'] as String,
        address: header['discountBeneficiaryAddress'] as String,
        flags: {
          BenefitKey.identityVerified: true,
          BenefitKey.personalUseVerified: true,
          BenefitKey.scPwdDocuments: true,
        },
        texts: {
          BenefitKey.evidenceReference:
              verification['evidenceReference'] as String,
        },
      );
      expect(benefitPayload(draft, {'sc_pwd_20'}), header);
      expect(benefitCue(draft, {'sc_pwd_20'}), isNull);
    });

    test('ID goes only as a pair; verification only with evidence', () {
      const draft = BenefitDraft(type: 'senior_citizen', name: 'Lola');
      expect(benefitPayload(draft, {'sc_pwd_20'}), {
        'discountBeneficiaryName': 'Lola',
      });
      expect(benefitCue(draft, {'sc_pwd_20'}), contains('ID number'));
      final withId = draft.withIdNo(' SC-1 ').withAddress('Legazpi');
      expect(benefitPayload(withId, {'sc_pwd_20'}), {
        'beneficiaryIdType': 'senior_citizen',
        'beneficiaryIdNo': 'SC-1',
        'discountBeneficiaryName': 'Lola',
        'discountBeneficiaryAddress': 'Legazpi',
      });
      expect(benefitCue(withId, {'sc_pwd_20'}), contains('evidence'));
      final evidence = withId.withText(BenefitKey.evidenceReference, 'ID');
      expect(benefitCue(evidence, const {}), contains('reviewed statutory'));
    });

    test('BNPC LPG with no previous purchase sends a null date', () {
      final draft = const BenefitDraft(type: 'pwd', idNo: 'PWD-1')
          .withText(BenefitKey.evidenceReference, 'Booklet 7')
          .withText(BenefitKey.bnpcRemainingWeekly, ' 2500.00 ')
          .withText(BenefitKey.lpgLastPurchase, '2026-01-01')
          .withFlag(BenefitKey.lpgNoPrevious, true)
          .withFlag(BenefitKey.bnpcBooklet, true);
      final sent =
          benefitPayload(draft, {'bnpc_lpg_5'})['statutoryBenefitVerification']
              as Map;
      expect(sent['bnpc'], {
        'bookletVerified': true,
        'requirementsVerified': false,
        'remainingWeeklyAmount': '2500.00',
        'lpgNoPreviousPurchase': true,
        'lpgLastPurchaseDate': null,
      });
      expect(sent['scPwd20DocumentsVerified'], false);
    });

    test('solo parent, athlete and Medal of Valor parts', () {
      Map verification(BenefitDraft draft, Set<String> codes) =>
          benefitPayload(
                draft.withIdNo('X').withText(BenefitKey.evidenceReference, 'E'),
                codes,
              )['statutoryBenefitVerification']
              as Map;
      expect(
        verification(
          const BenefitDraft(type: 'solo_parent')
              .withText(BenefitKey.soloIncome, '120000.00')
              .withText(BenefitKey.soloChildBirth, '2022-05-01'),
          {'solo_parent_child_goods_10'},
        )['soloParent'],
        {
          'annualIncome': '120000.00',
          'childBirthDate': '2022-05-01',
          'bookletVerified': false,
        },
      );
      expect(
        verification(const BenefitDraft(type: 'national_athlete_coach'), {
          'naac_20',
        })['naac'],
        {'bookletVerified': false},
      );
      expect(
        verification(
          const BenefitDraft(
            type: 'medal_of_valor_dependent',
          ).withFlag(BenefitKey.movEntitlement, true),
          {'mov_20'},
        )['mov'],
        {'entitlementVerified': true, 'dependentEligibilityVerified': false},
      );
      // A programme's part goes only for its own beneficiary type.
      expect(
        verification(const BenefitDraft(type: 'senior_citizen'), {'mov_20'}),
        isNot(contains('mov')),
      );
    });

    test('previewBody carries the benefit part', () {
      final body = previewBody(
        companyId: 'c1',
        branchId: 1,
        buyer: const BuyerPick(name: 'Juan'),
        lines: [LinePick(_item('1', 'Meal'))],
        notes: '',
        now: DateTime(2026, 12, 11),
        benefit: const {'beneficiaryIdType': 'pwd', 'beneficiaryIdNo': 'P-1'},
      );
      expect(body['beneficiaryIdType'], 'pwd');
      expect(body['beneficiaryIdNo'], 'P-1');
      final plain = previewBody(
        companyId: 'c1',
        branchId: 1,
        buyer: const BuyerPick(name: 'Juan'),
        lines: [LinePick(_item('1', 'Meal'))],
        notes: '',
        now: DateTime(2026, 12, 11),
      );
      expect(plain.keys, isNot(contains('beneficiaryIdType')));
      expect(plain.keys, isNot(contains('statutoryBenefitVerification')));
    });
  });

  group('the editor controller', () {
    late List<Map<String, Object?>> sent;
    late List<Object> answers;
    late InvoiceDraftController draft;

    setUp(() {
      sent = [];
      answers = [];
      draft = InvoiceDraftController(
        send: (body) async {
          sent.add(body);
          final answer = answers.isEmpty
              ? Completer<InvoicePreview>()
              : answers.removeAt(0);
          if (answer is Completer<InvoicePreview>) return answer.future;
          if (answer is Exception) throw answer;
          return parseInvoicePreview(answer);
        },
        workspace: _workspace(),
        debounce: const Duration(milliseconds: 20),
      );
    });
    tearDown(() => draft.dispose());

    test('FND-5 statutory cases send the benefit and show the server '
        'figures to the cent (AC4)', () async {
      for (final c in _cases()) {
        if (c['error'] == true || c['expected'] == null) continue;
        draft.switchedTo(_workspace(company: 'reset'));
        draft.switchedTo(_workspace());
        sent.clear();
        answers.add(_previewJson(c));
        _enter(draft, c);
        await _settle();
        expect(sent, hasLength(1), reason: '${c['id']}');
        final header = _header(c);
        for (final key in header.keys) {
          expect(sent.single[key], header[key], reason: '${c['id']} $key');
        }
        expect(draft.phase, PreviewPhase.ready, reason: '${c['id']}');
        final invoice = ((c['expected'] as Map)['invoice'] as Map)
            .cast<String, Object?>();
        final totals = Map.fromEntries(
          draft.preview!.totals.map((t) => MapEntry(t.$1, t.$2)),
        );
        expect(totals['Gross amount'], invoice['grossAmount']);
        expect(totals['Discount'], invoice['discountAmount']);
        expect(totals['VATable sales'], invoice['vatableAmount']);
        expect(totals['VAT-exempt sales'], invoice['vatExemptAmount']);
        expect(totals['VAT'], invoice['outputVatAmount']);
        expect(totals['Net amount'], invoice['netAmount']);
        expect(totals['SC/PWD discount'], invoice['scPwdDiscount']);
        expect(totals['Amount due'], invoice['totalAmountDue']);
        final expectedLines = ((c['expected'] as Map)['lines'] as List)
            .cast<Map>();
        for (final (i, line) in draft.preview!.lines.indexed) {
          expect(line.taxType, expectedLines[i]['taxType']);
          expect(line.discountAmount, expectedLines[i]['discountAmount']);
          expect(line.netAmount, expectedLines[i]['netAmount']);
        }
      }
    });

    test('a refused beneficiary shows its reason in the benefit section, '
        'not the invoice (FND-5 missing address)', () async {
      final c = _cases().firstWhere(
        (c) => c['id'] == 'senior-citizen-missing-address',
      );
      final message = (c['refused'] as Map)['message'] as String;
      answers.add(
        _refused([
          {
            'line': null,
            'field': 'statutoryBenefitVerification',
            'message': message,
          },
        ]),
      );
      _enter(draft, c);
      await _settle();
      expect(sent.single.keys, isNot(contains('discountBeneficiaryAddress')));
      expect(draft.phase, PreviewPhase.refused);
      expect(draft.benefitErrors, [message]);
      expect(draft.invoiceErrors, isEmpty);
      expect(draft.preview, isNull);
      expect(draft.canCreateAndPost, isFalse);
    });

    test('unverified eligibility: no benefit, and the server\u2019s reason '
        'shows on the line (AC2)', () async {
      const reason =
          'Line 1: Verify beneficiary identity, personal use and the '
          'evidence reference.';
      answers.add(
        _refused([
          {'line': 1, 'field': null, 'message': reason},
        ]),
      );
      draft.setBuyer(const BuyerPick(name: 'Lola'));
      draft.addItem(_item('1', 'Meal', codes: ['sc_pwd_20']));
      draft.setBeneficiaryType('senior_citizen');
      draft.setBeneficiaryIdNo('SC-1');
      draft.setBeneficiaryName('Lola');
      draft.setBeneficiaryAddress('Legazpi');
      draft.setBenefitText(BenefitKey.evidenceReference, 'ID sighted');
      await _settle();
      final verification = sent.single['statutoryBenefitVerification'] as Map;
      expect(verification['identityVerified'], isFalse);
      expect(draft.lineErrors(0), [reason]);
      expect(draft.preview, isNull);
      expect(draft.canCreateAndPost, isFalse);
    });

    void verified() {
      draft.setBuyer(const BuyerPick(name: 'Lola'));
      draft.addItem(_item('1', 'Meal', codes: ['sc_pwd_20']));
      draft.setBeneficiaryType('senior_citizen');
      draft.setBeneficiaryIdNo('SC-1');
      draft.setBeneficiaryName('Lola');
      draft.setBeneficiaryAddress('Legazpi');
      draft.setBenefitText(BenefitKey.evidenceReference, 'ID sighted');
      draft.setBenefitFlag(BenefitKey.identityVerified, true);
      draft.setBenefitFlag(BenefitKey.personalUseVerified, true);
      draft.setBenefitFlag(BenefitKey.scPwdDocuments, true);
    }

    final meal = _cases().firstWhere((c) => c['id'] == 'senior-citizen-meal');

    test('a line change after verification asks for it again (AC3)', () async {
      answers.addAll([_previewJson(meal), _previewJson(meal)]);
      verified();
      await _settle();
      expect(draft.reverificationRequired, isFalse);
      expect(draft.benefit.anyVerified, isTrue);
      draft.setQuantity(0, '2');
      expect(draft.reverificationRequired, isTrue);
      expect(draft.benefit.anyVerified, isFalse);
      // What was typed stays.
      expect(draft.benefit.text(BenefitKey.evidenceReference), 'ID sighted');
      await _settle();
      final again = sent.last['statutoryBenefitVerification'] as Map;
      expect(again['identityVerified'], isFalse);
      expect(again['scPwd20DocumentsVerified'], isFalse);
      draft.setBenefitFlag(BenefitKey.identityVerified, true);
      expect(draft.reverificationRequired, isFalse);
    });

    test('adding or removing a line also asks again (AC3)', () {
      verified();
      draft.addItem(_item('2', 'Rice'));
      expect(draft.reverificationRequired, isTrue);
      draft.setBenefitFlag(BenefitKey.identityVerified, true);
      draft.removeLine(1);
      expect(draft.reverificationRequired, isTrue);
    });

    test('a beneficiary change after verification asks again (AC3)', () {
      verified();
      draft.setBeneficiaryIdNo('SC-2');
      expect(draft.reverificationRequired, isTrue);
      expect(draft.benefit.anyVerified, isFalse);
      draft.setBenefitFlag(BenefitKey.identityVerified, true);
      draft.setBeneficiaryName('Lolo');
      expect(draft.reverificationRequired, isTrue);
      draft.setBenefitFlag(BenefitKey.identityVerified, true);
      draft.setBeneficiaryType('pwd');
      expect(draft.reverificationRequired, isTrue);
    });

    test('the evidence text or the buyer\u2019s notes do not ask again', () {
      verified();
      draft.setBenefitText(BenefitKey.evidenceReference, 'ID sighted, OSCA');
      draft.setNotes('Table 4');
      expect(draft.reverificationRequired, isFalse);
      expect(draft.benefit.anyVerified, isTrue);
    });

    test('a new server business date after verification asks again and '
        'previews again (AC3)', () async {
      answers.addAll([
        _previewJson(meal),
        _previewJson(meal, date: '2026-12-12'),
      ]);
      verified();
      await _settle();
      expect(draft.phase, PreviewPhase.ready);
      expect(draft.reverificationRequired, isFalse);
      draft.setNotes('later');
      await _settle();
      expect(draft.reverificationRequired, isTrue);
      expect(draft.benefit.anyVerified, isFalse);
      // The dated answer is not used for posting; a new preview is asked
      // at once, without the ticks.
      expect(sent, hasLength(3));
      expect(draft.phase, PreviewPhase.loading);
      expect(draft.canCreateAndPost, isFalse);
      final third = sent.last['statutoryBenefitVerification'] as Map;
      expect(third['identityVerified'], isFalse);
    });

    test(
      'no benefit, a switch or Start over clears it; it counts as input',
      () {
        draft.setBeneficiaryType('pwd');
        expect(draft.hasInput, isTrue);
        draft.setBeneficiaryType('');
        expect(draft.benefit.selected, isFalse);
        expect(draft.hasInput, isFalse);
        verified();
        draft.switchedTo(_workspace(company: 'c2'));
        expect(draft.benefit.selected, isFalse);
        expect(draft.reverificationRequired, isFalse);
      },
    );
  });

  group('the screen', () {
    Future<InvoiceDraftController> pump(WidgetTester tester) async {
      final draft = InvoiceDraftController(
        send: (_) => Completer<InvoicePreview>().future,
        workspace: _workspace(),
        debounce: const Duration(milliseconds: 1),
      );
      addTearDown(draft.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListenableBuilder(
              listenable: draft,
              builder: (context, _) => SingleChildScrollView(
                child: InvoiceBenefitSection(controller: draft),
              ),
            ),
          ),
        ),
      );
      return draft;
    }

    testWidgets('a programme shows its own fields and a change asks to '
        'verify again (AC1, AC3)', (tester) async {
      final draft = await pump(tester);
      expect(find.text('Statutory benefit'), findsOneWidget);
      expect(find.text('No statutory benefit'), findsOneWidget);
      expect(find.text('OSCA or SC ID No.'), findsNothing);
      draft.setBuyer(const BuyerPick(name: 'Lola'));
      draft.addItem(_item('1', 'Meal', codes: ['sc_pwd_20']));
      draft.setBeneficiaryType('senior_citizen');
      await tester.pump();
      expect(find.text('OSCA or SC ID No.'), findsOneWidget);
      expect(
        find.text(
          'Required SC/PWD documents for the covered goods or services '
          'verified',
        ),
        findsOneWidget,
      );
      expect(find.text('Solo parent verification'), findsNothing);
      expect(
        find.textContaining('Line 1, Meal: Reviewed eligible: sc_pwd_20'),
        findsOneWidget,
      );
      expect(find.textContaining('Enter the beneficiary ID'), findsOneWidget);
      await tester.tap(
        find.byKey(const ValueKey('benefit-${BenefitKey.identityVerified}')),
      );
      await tester.pump();
      expect(draft.benefit.flag(BenefitKey.identityVerified), isTrue);
      await tester.enterText(find.byKey(const ValueKey('benefit-id')), 'SC-9');
      await tester.pump();
      expect(draft.benefit.idNo, 'SC-9');
      expect(find.text(reverifyText), findsOneWidget);
      expect(draft.benefit.flag(BenefitKey.identityVerified), isFalse);
      await tester.pump(const Duration(milliseconds: 5));
    });

    testWidgets('a solo parent with covered child goods is asked for the '
        'booklet, income and birth date', (tester) async {
      final draft = await pump(tester);
      draft.addItem(
        _item('1', 'Diapers', codes: ['solo_parent_child_goods_10']),
      );
      draft.setBeneficiaryType('solo_parent');
      await tester.pump();
      expect(find.text('Solo parent verification'), findsOneWidget);
      expect(find.text('Verified annual income (\u20b1)'), findsOneWidget);
      expect(
        find.text('Solo parent purchase booklet verified'),
        findsOneWidget,
      );
      expect(find.textContaining('SC/PWD documents'), findsNothing);
      await tester.pump(const Duration(milliseconds: 5));
    });
  });
}
