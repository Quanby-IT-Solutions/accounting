// INV-13: what an OCR result proposes, when it may be applied without
// review, and how the editor applies it (M10, M08, P05).
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/ocr_review.dart';
import 'package:mobile/features/invoices/data/ocr_upload.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';

const _advisory =
    '$ocrStandingAdvisoryPrefix Handwriting recognition may be incomplete.';

Map<String, Object?> _strongJson({
  double confidence = 92,
  List<String> warnings = const [_advisory],
  bool handwriting = false,
  Map<String, Object?>? fields,
  List<Object?>? tables,
}) => {
  'documentType': 'invoices',
  'fields':
      fields ??
      {
        'invoice_number': {
          'value': 'SI-0042',
          'confidence': 95,
          'source': 'text',
        },
        'document_date': {
          'value': '2026-12-01',
          'confidence': 90,
          'source': 'text',
        },
        'customer_name': {
          'value': 'Beta Trading',
          'confidence': 91,
          'source': 'text',
        },
        'customer_tin': {
          'value': '999-888-777-00000',
          'confidence': 88,
          'source': 'text',
        },
        'total_amount_due': {
          'value': 'PHP 1,120.00',
          'confidence': 93,
          'source': 'text',
        },
      },
  'tables':
      tables ??
      [
        {
          'headers': ['Description', 'Quantity', 'Unit price', 'Amount'],
          'rows': [
            ['Rice 5kg', '2', '500.00', '1,000.00'],
            ['Delivery', '1', '120.00', '120.00'],
          ],
        },
      ],
  'extractedText': 'SALES INVOICE',
  'overallConfidence': confidence,
  'hasHandwriting': handwriting,
  'warnings': warnings,
};

OcrInvoiceProposal _propose([Map<String, Object?>? json]) =>
    proposeInvoice(parseOcrResult(json ?? _strongJson()));

CatalogItem _rice() => CatalogItem({
  'id': '1',
  'name': 'Rice 5kg',
  'type': 'Product',
  'unitPrice': '120.00',
  'status': 'Active',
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

InvoiceDraftController _controller() => InvoiceDraftController(
  send: (_) async => throw StateError('no preview in these tests'),
  workspace: _workspace(),
  debounce: const Duration(days: 1),
);

void main() {
  group('the proposal', () {
    test('reads the invoice fields, total and lines', () {
      final p = _propose();
      expect(p.invoiceNumber.value, 'SI-0042');
      expect(p.invoiceNumber.confidence, 95);
      expect(p.documentDate.value, '2026-12-01');
      expect(p.buyerName.value, 'Beta Trading');
      expect(p.buyerTin.value, '999-888-777-00000');
      expect(p.totalAmount, '1120.00');
      expect(p.lines, hasLength(2));
      expect(p.lines.first.description, 'Rice 5kg');
      expect(p.lines.first.quantity, '2');
      expect(p.lines.first.unitPrice, '500.00');
      expect(p.lines.first.amount, '1000.00');
      expect(p.missing, isEmpty);
      expect(
        p.sourceNote,
        'Scanned source document: invoice no. SI-0042, dated 2026-12-01.',
      );
    });

    test('the total falls back from amount due to the total amount', () {
      final p = _propose(
        _strongJson(
          fields: {
            'total_amount': {'value': '₱ 99.50', 'confidence': 90},
          },
        ),
      );
      expect(p.totalAmount, '99.50');
      expect(p.missing, ['Invoice number', 'Buyer name']);
      expect(p.sourceNote, isNull);
    });

    test('amounts are normalised, never computed (P05)', () {
      expect(normalizeOcrAmount('1,234.50'), '1234.50');
      expect(normalizeOcrAmount('PHP 12'), '12');
      expect(normalizeOcrAmount('₱1 000.00'), '1000.00');
      expect(normalizeOcrAmount('-5.00'), '-5.00');
      expect(normalizeOcrAmount('12.5O'), isNull);
      expect(normalizeOcrAmount('abc'), isNull);
      expect(normalizeOcrAmount(''), isNull);
      expect(normalizeOcrAmount(null), isNull);
    });

    test('a line is usable with an amount, or a quantity and a price', () {
      final p = _propose(
        _strongJson(
          tables: [
            {
              'headers': ['Description', 'Quantity', 'Unit price', 'Amount'],
              'rows': [
                ['A', '', '', '10.00'],
                ['B', '2', '5.00', ''],
                ['C', '2', '', ''],
                ['', '1', '1.00', '1.00'],
              ],
            },
          ],
        ),
      );
      expect(p.lines.map((l) => l.description), ['A', 'B', 'C']);
      expect(p.lines.map((l) => l.usable), [true, true, false]);
      expect(p.missing, ['Line amounts']);
    });

    test('a table without a description column gives no lines', () {
      final p = _propose(
        _strongJson(
          tables: [
            {
              'headers': ['Column 1', 'Column 2'],
              'rows': [
                ['x', 'y'],
              ],
            },
          ],
        ),
      );
      expect(p.lines, isEmpty);
      expect(p.missing, ['Lines']);
    });
  });

  group('strong results (AC1)', () {
    test('85 or more, every required field, usable lines, no warning', () {
      expect(_propose().strong, isTrue);
      expect(_propose(_strongJson(confidence: 85)).strong, isTrue);
    });

    test('the standing advisory alone does not block', () {
      expect(_propose().blockingWarnings, isEmpty);
    });

    test('below 85 is not strong', () {
      expect(_propose(_strongJson(confidence: 84.9)).strong, isFalse);
    });

    test('a low-confidence required field is not strong', () {
      final json = _strongJson();
      (json['fields'] as Map)['customer_name'] = {
        'value': 'Beta Trading',
        'confidence': 70,
      };
      expect(_propose(json).strong, isFalse);
    });

    test('an ambiguity warning or handwriting is not strong', () {
      expect(
        _propose(
          _strongJson(
            warnings: [
              _advisory,
              'Multiple values were found for total amount. Choose the '
                  'correct value during review.',
            ],
          ),
        ).strong,
        isFalse,
      );
      expect(_propose(_strongJson(handwriting: true)).strong, isFalse);
    });

    test('a missing number, buyer, total or line amount is not strong', () {
      for (final key in [
        'invoice_number',
        'customer_name',
        'total_amount_due',
      ]) {
        final json = _strongJson();
        (json['fields'] as Map).remove(key);
        expect(_propose(json).strong, isFalse, reason: key);
      }
      expect(_propose(_strongJson(tables: const [])).strong, isFalse);
    });

    test('auto-apply fills the typed buyer name and the source note only', () {
      final choice = OcrApplyChoice.auto(_propose());
      expect(choice.buyer!.name, 'Beta Trading');
      // Never a customer record (M08).
      expect(choice.buyer!.customer, isNull);
      expect(choice.notes, startsWith('Scanned source document'));
      expect(choice.lines, isEmpty);
    });
  });

  group('replacing current entries (AC3)', () {
    test('only entries that hold something different are listed', () {
      const choice = OcrApplyChoice(
        buyer: BuyerPick(name: 'Beta Trading'),
        notes: 'Scanned source document: invoice no. SI-0042.',
      );
      expect(
        ocrReplacements(choice, buyer: BuyerPick.empty, notes: ''),
        isEmpty,
      );
      final listed = ocrReplacements(
        choice,
        buyer: const BuyerPick(name: 'Acme Corp'),
        notes: 'Deliver Monday',
      );
      expect(listed.map((r) => (r.label, r.current, r.next)), [
        ('Buyer', 'Acme Corp', 'Beta Trading'),
        ('Notes', 'Deliver Monday', choice.notes),
      ]);
      expect(
        ocrReplacements(
          const OcrApplyChoice(lines: []),
          buyer: const BuyerPick(name: 'Acme Corp'),
          notes: 'x',
        ),
        isEmpty,
      );
    });

    test('a picked customer with the same name still counts as a change', () {
      final picked = BuyerPick.empty.pick(
        const Customer({'id': '7', 'name': 'Acme Corp', 'type': 'Company'}),
      );
      expect(
        ocrReplacements(
          OcrApplyChoice(buyer: picked),
          buyer: const BuyerPick(name: 'Acme Corp'),
          notes: '',
        ),
        hasLength(1),
      );
    });
  });

  test('TINs compare on the 9-digit TIN only (AC5 cue)', () {
    expect(ocrTinDiffers('999-888-777-00000', '999888777'), isFalse);
    expect(ocrTinDiffers('999-888-777', '123-456-789-00000'), isTrue);
    expect(ocrTinDiffers(null, '123-456-789'), isFalse);
    expect(ocrTinDiffers('999-888-777', ''), isFalse);
  });

  group('the editor applies a choice', () {
    test('buyer and notes are replaced, lines are added, all marked', () {
      final c = _controller();
      addTearDown(c.dispose);
      c.addItem(_rice());
      expect(
        c.applyOcr(
          OcrApplyChoice(
            buyer: const BuyerPick(name: 'Beta Trading'),
            notes: 'Scanned',
            lines: [LinePick(_rice(), quantity: '2', unitPrice: '500.00')],
          ),
        ),
        isTrue,
      );
      expect(c.buyer.name, 'Beta Trading');
      expect(c.buyer.customer, isNull);
      expect(c.notes, 'Scanned');
      expect(c.lines, hasLength(2));
      expect(c.lines.last.quantity, '2');
      expect(c.lines.last.unitPrice, '500.00');
      expect(c.buyerFromOcr, isTrue);
      expect(c.notesFromOcr, isTrue);
      expect(c.lineFromOcr(0), isFalse);
      expect(c.lineFromOcr(1), isTrue);
      expect(c.dirty, isTrue);
    });

    test('a null buyer or notes leaves the current entry as it is', () {
      final c = _controller();
      addTearDown(c.dispose);
      c
        ..setBuyer(const BuyerPick(name: 'Acme Corp'))
        ..setNotes('Deliver Monday')
        ..applyOcr(OcrApplyChoice(lines: [LinePick(_rice())]));
      expect(c.buyer.name, 'Acme Corp');
      expect(c.notes, 'Deliver Monday');
      expect(c.buyerFromOcr, isFalse);
      expect(c.lines, hasLength(1));
    });

    test('an edit drops the mark; a switch drops them all', () {
      final c = _controller();
      addTearDown(c.dispose);
      c.applyOcr(
        OcrApplyChoice(
          buyer: const BuyerPick(name: 'Beta'),
          notes: 'Scanned',
          lines: [LinePick(_rice())],
        ),
      );
      c.setBuyer(c.buyer.typed('Beta Co'));
      expect(c.buyerFromOcr, isFalse);
      expect(c.notesFromOcr, isTrue);
      c.removeLine(0);
      expect(c.hasOcrEntries, isTrue);
      c.setNotes('Mine');
      expect(c.hasOcrEntries, isFalse);
      c.applyOcr(const OcrApplyChoice(notes: 'Scanned'));
      c.switchedTo(_workspace().rebound(1));
      expect(c.hasOcrEntries, isFalse);
      expect(c.notes, isEmpty);
    });

    test('an empty choice changes nothing; startOver clears the marks', () {
      final c = _controller();
      addTearDown(c.dispose);
      expect(c.applyOcr(const OcrApplyChoice()), isFalse);
      expect(c.dirty, isFalse);
      c.applyOcr(const OcrApplyChoice(notes: 'Scanned'));
      c.startOver();
      expect(c.hasOcrEntries, isFalse);
      expect(c.notes, isEmpty);
    });
  });
}
