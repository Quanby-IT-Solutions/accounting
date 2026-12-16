// INV-9: review VAT, discounts and withholding on a new invoice (M09,
// guide §6, P05). The phone offers the treatments the seller may use, sends
// the picks, and shows only the server's figures.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_sections.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_tax_section.dart';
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

CatalogItem _item(
  String id,
  String name, {
  String price = '100.00',
  String taxCode = '',
}) => CatalogItem({
  'id': id,
  'status': 'Active',
  'taxCode': taxCode,
  'sku': 'SKU-$id',
  'name': name,
  'type': 'Product',
  'unit': '',
  'unitPrice': price,
});

/// The FND-5 fixtures' tax codes, as the products-services read lists them.
const _taxOptionsJson = {
  'taxOptions': [
    {
      'id': 1,
      'code': 'VAT12',
      'name': 'VAT 12%',
      'taxType': 'vatable',
      'rate': '0.12',
    },
    {
      'id': 2,
      'code': 'VATEX',
      'name': 'VAT exempt',
      'taxType': 'vat_exempt',
      'rate': '0',
    },
    {
      'id': 3,
      'code': 'ZERO',
      'name': 'Zero-rated',
      'taxType': 'zero_rated',
      'rate': '0.00',
    },
    {
      'id': 4,
      'code': 'NONVAT',
      'name': 'Non-VAT',
      'taxType': 'non_vat',
      'rate': '0',
    },
    {
      'id': 5,
      'code': 'OOS',
      'name': 'Out of scope',
      'taxType': 'out_of_scope',
      'rate': '0',
    },
    {
      'id': 6,
      'code': 'PT3',
      'name': 'Odd non-VAT at a rate',
      'taxType': 'non_vat',
      'rate': '0.03',
    },
    {'id': 7, 'code': 'BAD', 'name': 'Unknown', 'taxType': 'mystery'},
  ],
};

final _taxes = parseTaxOptions(_taxOptionsJson);

String _taxId(String code) => _taxes.firstWhere((t) => t.code == code).id;

Directory get _fixtureDir {
  final dir = Directory('../../packages/contracts/fixtures/calculation');
  if (!dir.existsSync()) fail('Calculation fixtures not found');
  return dir;
}

List<Map<String, Object?>> _cases(String file) {
  final json =
      jsonDecode(File('${_fixtureDir.path}/$file').readAsStringSync())
          as Map<String, Object?>;
  return [
    for (final c in json['cases'] as List)
      if ((c as Map)['kind'] == 'invoice') c.cast<String, Object?>(),
  ];
}

/// The guide §6 files INV-9 covers (statutory benefits are INV-10).
const _files = [
  'vat-inclusive.json',
  'vat-exclusive.json',
  'vat-exempt-zero-rated.json',
  'non-vat-split.json',
  'mixed-treatment.json',
  'ordinary-discounts.json',
  'cwt.json',
];

Map<String, Object?> _invoiceInput(Map<String, Object?> c) =>
    ((c['input'] as Map)['invoice'] as Map).cast<String, Object?>();

/// A preview answer carrying a fixture's expected server figures.
Map<String, Object?> _previewJson(Map<String, Object?> c) {
  final expected = (c['expected'] as Map).cast<String, Object?>();
  final invoice = (expected['invoice'] as Map).cast<String, Object?>();
  return {
    'preview': true,
    'transactionDate': '2026-12-11',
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

/// Enters a fixture's lines and CWT the way the editor's fields do.
void _enter(InvoiceDraftController draft, Map<String, Object?> c) {
  final input = _invoiceInput(c);
  draft.setBuyer(const BuyerPick(name: 'Synthetic buyer'));
  final lines = (input['lines'] as List).cast<Map>();
  for (final (index, line) in lines.indexed) {
    draft.addItem(
      _item('${index + 1}', line['description'] as String),
      taxConfigId: _taxId(line['tax'] as String),
    );
    draft.setQuantity(index, line['quantity'] as String);
    draft.setUnitPrice(index, line['unitPrice'] as String);
    if (line['discountAmount'] is String) {
      draft.setLineDiscount(index, line['discountAmount'] as String);
    }
    if (line['vatInclusive'] == false) draft.setLineVatInclusive(index, false);
  }
  final header = input['header'];
  if (header is Map && header['withholdingTax'] is String) {
    draft.setWithholdingTax(header['withholdingTax'] as String);
  }
}

DioException _refusal(String message) => DioException(
  requestOptions: RequestOptions(path: '/totals-preview'),
  type: DioExceptionType.badResponse,
  response: Response(
    requestOptions: RequestOptions(path: '/totals-preview'),
    statusCode: 400,
    data: {'message': message},
  ),
);

Future<void> _settle() =>
    Future<void>.delayed(const Duration(milliseconds: 60));

/// The value on the totals row labelled [label].
Finder _total(String label, String value) => find.descendant(
  of: find.ancestor(of: find.text(label), matching: find.byType(Row)).first,
  matching: find.text(value),
);

void main() {
  group('tax treatments (AC1)', () {
    test('reads the active treatments, skipping unknown types', () {
      expect(_taxes.map((t) => t.code), [
        'VAT12',
        'VATEX',
        'ZERO',
        'NONVAT',
        'OOS',
        'PT3',
      ]);
      expect(_taxes.first.id, '1');
      expect(_taxes.first.rate, '0.12');
      expect(() => parseTaxOptions({'items': []}), throwsA(isA<Object>()));
    });

    test('a VAT seller is offered every active treatment', () {
      expect(allowedTaxOptions(_taxes, 'vat'), hasLength(6));
      expect(allowedTaxOptions(_taxes, ''), hasLength(6));
    });

    test('a non-VAT seller is offered only zero-rate non-VAT treatments', () {
      expect(allowedTaxOptions(_taxes, 'non_vat').map((t) => t.code), [
        'VATEX',
        'NONVAT',
        'OOS',
      ]);
    });

    test('labels follow the web editor', () {
      String label(String code, {bool nonVat = false}) => taxOptionLabel(
        _taxes.firstWhere((t) => t.code == code),
        nonVatSeller: nonVat,
      );
      expect(label('VAT12'), 'VATable (12% VAT)');
      expect(label('VATEX'), 'VAT Exempt Sales (exempt)');
      expect(label('ZERO'), 'Zero-Rated Sale (0% VAT)');
      expect(label('NONVAT'), 'Non-VAT');
      expect(label('OOS'), 'Out of Scope');
      expect(
        label('NONVAT', nonVat: true),
        'Sales Subject to Percentage Tax (SSPT)',
      );
      expect(label('VATEX', nonVat: true), 'Exempt sales');
      expect(ratePercent('0.12'), '12');
      expect(ratePercent('0.125'), '12.5');
      expect(ratePercent('0'), '0');
      expect(ratePercent('1'), '100');
    });

    test('a new line starts at its item\u2019s saved tax code if allowed', () {
      final vat = _item('1', 'Rice', taxCode: 'VAT12 - VAT 12%');
      expect(defaultTaxFor(vat, allowedTaxOptions(_taxes, 'vat')), '1');
      expect(defaultTaxFor(vat, allowedTaxOptions(_taxes, 'non_vat')), isNull);
      expect(defaultTaxFor(_item('2', 'Svc'), _taxes), isNull);
    });
  });

  group('the preview body', () {
    final buyer = const BuyerPick(name: 'Juan');
    Map<String, Object?> body(List<LinePick> lines, {String cwt = ''}) =>
        previewBody(
          companyId: 'c1',
          branchId: 1,
          buyer: buyer,
          lines: lines,
          notes: '',
          now: DateTime(2026, 12, 11),
          withholdingTax: cwt,
        );

    test('an untouched line sends the INV-6 body unchanged', () {
      final line =
          (body([LinePick(_item('1', 'Rice'))])['lineItems'] as List).single;
      expect(line, {
        'productServiceId': 1,
        'description': 'Rice',
        'quantity': '1',
        'unitPrice': '100.00',
        'vatInclusive': true,
      });
      expect(
        body([LinePick(_item('1', 'Rice'))]),
        isNot(contains('withholdingTax')),
      );
    });

    test('sends the picked treatment, discount, price basis and CWT', () {
      final pick = LinePick(_item('1', 'Rice'))
          .withTaxConfig('2')
          .withDiscount(' 50.00 ')
          .withVatInclusive(false)
          .withQuantity('2');
      expect(pick.taxConfigId, '2');
      expect(pick.withUnitPrice('9').discountAmount, ' 50.00 ');
      final sent = body([pick], cwt: ' 10.00 ');
      expect(sent['withholdingTax'], '10.00');
      expect((sent['lineItems'] as List).single, {
        'productServiceId': 1,
        'description': 'Rice',
        'quantity': '2',
        'unitPrice': '100.00',
        'discountAmount': '50.00',
        'taxConfigId': 2,
        'vatInclusive': false,
      });
      expect(pick.withTaxConfig(null).taxConfigId, isNull);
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
          final answer = answers.removeAt(0);
          if (answer is Completer<InvoicePreview>) return answer.future;
          if (answer is Exception) throw answer;
          return parseInvoicePreview(answer);
        },
        workspace: _workspace(),
        debounce: const Duration(milliseconds: 20),
      );
    });
    tearDown(() => draft.dispose());

    test('every fixture case sends its picks and shows the server figures '
        '(AC2, AC3)', () async {
      for (final file in _files) {
        for (final c in _cases(file)) {
          if (c['error'] == true) continue;
          draft.switchedTo(_workspace(company: 'reset'));
          draft.switchedTo(_workspace());
          sent.clear();
          answers.add(_previewJson(c));
          _enter(draft, c);
          await _settle();
          expect(sent, hasLength(1), reason: '${c['id']}');
          final input = _invoiceInput(c);
          final lines = (input['lines'] as List).cast<Map>();
          final body = sent.single;
          for (final (i, line) in lines.indexed) {
            final out = (body['lineItems'] as List)[i] as Map;
            expect(
              out['taxConfigId'],
              int.parse(_taxId(line['tax'] as String)),
            );
            expect(out['vatInclusive'], line['vatInclusive'] != false);
            expect(out['discountAmount'], line['discountAmount']);
          }
          final header = input['header'];
          expect(
            body['withholdingTax'],
            header is Map ? header['withholdingTax'] : null,
          );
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
          expect(totals['Zero-rated sales'], invoice['zeroRatedAmount']);
          expect(totals['VAT'], invoice['outputVatAmount']);
          expect(totals['Net amount'], invoice['netAmount']);
          expect(totals['Withholding tax'], invoice['withholdingTax']);
          expect(totals['Amount due'], invoice['totalAmountDue']);
          final expectedLines = ((c['expected'] as Map)['lines'] as List)
              .cast<Map>();
          for (final (i, line) in draft.preview!.lines.indexed) {
            expect(line.taxType, expectedLines[i]['taxType']);
            expect(line.discountAmount, expectedLines[i]['discountAmount']);
            expect(line.vatAmount, expectedLines[i]['vatAmount']);
          }
        }
      }
    });

    test('CWT lowers the amount due; sales and VAT stay the same (AC3)', () {
      final plain =
          (_cases('vat-inclusive.json').first['expected'] as Map)['invoice']
              as Map;
      final cwt =
          (_cases('cwt.json').first['expected'] as Map)['invoice'] as Map;
      for (final key in [
        'grossAmount',
        'vatableAmount',
        'outputVatAmount',
        'netAmount',
      ]) {
        expect(cwt[key], plain[key], reason: key);
      }
      expect(plain['totalAmountDue'], '1120.00');
      expect(cwt['totalAmountDue'], '1110.00');
    });

    test(
      'the fixtures\u2019 refusals are shown as the server words them',
      () async {
        for (final file in _files) {
          for (final c in _cases(file)) {
            if (c['error'] != true) continue;
            draft.switchedTo(_workspace(company: 'reset'));
            draft.switchedTo(_workspace());
            final message = (c['refused'] as Map)['message'] as String;
            answers.add(previewRefusalOf(_refusal(message))!);
            _enter(draft, c);
            await _settle();
            expect(draft.phase, PreviewPhase.refused, reason: '${c['id']}');
            expect(draft.invoiceErrors, [message]);
            expect(draft.canCreateAndPost, isFalse);
          }
        }
      },
    );

    test('a CWT reason shows under the CWT entry, not the invoice', () async {
      answers.add(
        previewRefusalOf(
          DioException(
            requestOptions: RequestOptions(path: '/p'),
            type: DioExceptionType.badResponse,
            response: Response(
              requestOptions: RequestOptions(path: '/p'),
              statusCode: 400,
              data: {
                'data': {
                  'fieldErrors': [
                    {'field': 'withholdingTax', 'message': 'Too much CWT.'},
                    {
                      'line': 1,
                      'field': 'discountAmount',
                      'message': 'Too big.',
                    },
                  ],
                },
              },
            ),
          ),
        )!,
      );
      draft.setBuyer(const BuyerPick(name: 'Juan'));
      draft.addItem(_item('1', 'Rice'));
      draft.setWithholdingTax('999');
      await _settle();
      expect(draft.withholdingErrors, ['Too much CWT.']);
      expect(draft.invoiceErrors, isEmpty);
      expect(draft.lineFieldErrors(0, 'discountAmount'), ['Too big.']);
    });

    test('totals for earlier entries are an estimate until the server '
        'answers (AC4)', () async {
      final c = _cases('vat-inclusive.json').first;
      answers.add(_previewJson(c));
      draft.setBuyer(const BuyerPick(name: 'Juan'));
      draft.addItem(_item('1', 'Rice'));
      await _settle();
      expect(draft.previewStale, isFalse);
      final later = Completer<InvoicePreview>();
      answers.add(later);
      draft.setLineDiscount(0, '5');
      expect(draft.previewStale, isTrue);
      expect(draft.canCreateAndPost, isFalse);
      await _settle();
      expect(draft.phase, PreviewPhase.loading);
      expect(draft.previewStale, isTrue);
      later.complete(parseInvoicePreview(_previewJson(c)));
      await _settle();
      expect(draft.previewStale, isFalse);
    });

    test('a switch or Clear drops the CWT; it counts as input', () {
      final changes = <bool>[];
      final d = InvoiceDraftController(
        send: (_) async => throw StateError('not asked'),
        workspace: _workspace(),
        onDirtyChanged: changes.add,
      );
      d.setWithholdingTax('10');
      expect(d.hasInput, isTrue);
      expect(changes, [true]);
      d.switchedTo(_workspace(company: 'c2'));
      expect(d.withholdingTax, '');
      d.setWithholdingTax('10');
      d.startOver();
      expect(d.withholdingTax, '');
      d.dispose();
    });

    test('line tax setters change only that line', () {
      draft.addItem(_item('1', 'Rice'), taxConfigId: '1');
      draft.addItem(_item('2', 'Svc'));
      draft.setLineTax(1, '2');
      draft.setLineDiscount(1, '5');
      draft.setLineVatInclusive(1, false);
      draft.setQuantity(1, '3');
      expect(draft.lines[0].taxConfigId, '1');
      expect(draft.lines[0].vatInclusive, isTrue);
      expect(draft.lines[1].taxConfigId, '2');
      expect(draft.lines[1].discountAmount, '5');
      expect(draft.lines[1].vatInclusive, isFalse);
      expect(draft.lines[1].quantity, '3');
    });
  });

  group('the screen', () {
    Future<InvoiceDraftController> pump(
      WidgetTester tester, {
      required String seller,
      Object? answer,
    }) async {
      final draft = InvoiceDraftController(
        send: (_) async => answer == null
            ? Completer<InvoicePreview>().future
            : parseInvoicePreview(answer),
        workspace: _workspace(),
        debounce: const Duration(milliseconds: 1),
      );
      addTearDown(draft.dispose);
      final cwt = TextEditingController();
      addTearDown(cwt.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListenableBuilder(
              listenable: draft,
              builder: (context, _) => SingleChildScrollView(
                child: Column(
                  children: [
                    InvoiceTaxReviewSection(
                      controller: draft,
                      withholdingController: cwt,
                      taxOptions: _taxes,
                      sellerVatRegistrationType: seller,
                    ),
                    InvoicePreviewSection(controller: draft),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
      return draft;
    }

    testWidgets('a non-VAT seller sees only its treatments, no VAT switch', (
      tester,
    ) async {
      final draft = await pump(tester, seller: 'non_vat');
      draft.addItem(_item('1', 'Rice'));
      await tester.pump();
      expect(find.byKey(const ValueKey('line-0-vat-inclusive')), findsNothing);
      await tester.tap(find.byKey(const ValueKey('line-0-tax')));
      // RON-405: the preview is being asked, so it never settles.
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      expect(find.text('Sales Subject to Percentage Tax (SSPT)'), findsWidgets);
      expect(find.text('Exempt sales'), findsWidgets);
      expect(find.text('Out of Scope'), findsWidgets);
      expect(find.text('VATable (12% VAT)'), findsNothing);
      expect(find.text('Zero-Rated Sale (0% VAT)'), findsNothing);
      await tester.tap(find.text('Exempt sales').last);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      expect(draft.lines.single.taxConfigId, '2');
    });

    testWidgets('a VAT seller picks the price basis, discount and CWT', (
      tester,
    ) async {
      final draft = await pump(tester, seller: 'vat');
      draft.addItem(_item('1', 'Rice'), taxConfigId: '1');
      await tester.pump();
      expect(find.text('VATable (12% VAT)'), findsWidgets);
      await tester.tap(find.byKey(const ValueKey('line-0-vat-inclusive')));
      await tester.pump();
      expect(draft.lines.single.vatInclusive, isFalse);
      await tester.enterText(
        find.byKey(const ValueKey('line-0-discount')),
        '12.50',
      );
      expect(draft.lines.single.discountAmount, '12.50');
      await tester.enterText(
        find.byKey(const ValueKey('invoice-withholding')),
        '10',
      );
      expect(draft.withholdingTax, '10');
      expect(find.text(withholdingHelpText), findsOneWidget);
      // RON-405: priced without a buyer; let the debounced ask run.
      await tester.pump(const Duration(milliseconds: 5));
    });

    testWidgets('a treatment the seller may not use is flagged', (
      tester,
    ) async {
      final draft = await pump(tester, seller: 'non_vat');
      draft.addItem(_item('1', 'Rice'), taxConfigId: '1');
      await tester.pump();
      expect(
        find.textContaining('isn\u2019t allowed for this seller'),
        findsOneWidget,
      );
      // RON-405: priced without a buyer; let the debounced ask run.
      await tester.pump(const Duration(milliseconds: 5));
    });

    testWidgets('the server\u2019s figures and line treatment are shown '
        '(AC2)', (tester) async {
      final c = _cases('ordinary-discounts.json').first;
      final draft = await pump(tester, seller: 'vat', answer: _previewJson(c));
      await tester.runAsync(() async {
        _enter(draft, c);
        await _settle();
      });
      await tester.pump();
      expect(draft.phase, PreviewPhase.ready);
      final invoice = ((c['expected'] as Map)['invoice'] as Map)
          .cast<String, Object?>();
      expect(
        _total('VATable sales', invoice['vatableAmount'] as String),
        findsOneWidget,
      );
      expect(
        _total('VAT', invoice['outputVatAmount'] as String),
        findsOneWidget,
      );
      expect(
        _total('Amount due', invoice['totalAmountDue'] as String),
        findsOneWidget,
      );
      expect(find.byKey(const ValueKey('line-0-server-tax')), findsOneWidget);
      expect(find.textContaining('Server: VATable'), findsOneWidget);
      expect(find.textContaining('discount 112.00'), findsOneWidget);
      expect(find.text(previewStaleText), findsNothing);
      draft.setLineDiscount(0, '1');
      await tester.pump();
      expect(find.text(previewStaleText), findsOneWidget);
      // Let the debounced ask run, so no timer is left behind.
      await tester.pump(const Duration(milliseconds: 5));
      await tester.pump();
    });
  });
}
