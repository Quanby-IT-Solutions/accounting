import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/setup/data/company_logo.dart';
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/setup/presentation/providers/company_logo_provider.dart';

/// The saved series as the invoice footer prints it.
typedef PaperSeries = ({String permitNo, String permitIssuedAt, String range});

/// One line of a [PaperSale], as printed.
typedef PaperLine = ({
  String description,
  String unit,
  String quantity,
  String unitPrice,
  String amount,
});

/// A real sale on the paper instead of the web's sample: every value is
/// already worked out and formatted; the paper calculates nothing.
class PaperSale {
  const PaperSale({
    required this.number,
    required this.date,
    required this.charge,
    required this.buyerName,
    required this.buyerTin,
    required this.buyerAddress,
    required this.lines,
    required this.summary,
    required this.totals,
  });

  /// What stands where the invoice number prints.
  final String number;

  /// `YYYY-MM-DD`.
  final String date;
  final bool charge;
  final String buyerName;
  final String buyerTin;
  final String buyerAddress;
  final List<PaperLine> lines;

  /// The sales summary and the totals as label and value.
  final List<(String, String)> summary;
  final List<(String, String)> totals;
}

/// RON-402: the sample invoice as it prints, drawn on the phone from the
/// entries on screen. It follows the web's `buildReceiptDocumentMarkup` and
/// `RECEIPT_DOCUMENT_CSS` (sizes are its CSS pixels) for the web's sample
/// sale. The figures are that fixed sample, never a calculation.
class InvoicePaper extends StatelessWidget {
  const InvoicePaper({
    super.key = const ValueKey('template-paper'),
    required this.draft,
    required this.format,
    required this.vatRegistration,
    required this.footer,
    this.showVatBreakdown = true,
    this.series,
    this.sale,
  });

  /// The sale to print, or `null` for the web's sample.
  final PaperSale? sale;

  final TemplateDraft draft;
  final InvoiceFormat format;

  /// `vat`, `non_vat` or `unconfigured`.
  final String vatRegistration;
  final String footer;
  final bool showVatBreakdown;
  final PaperSeries? series;

  /// The web's preview canvas.
  static const double width = 536;
  static const double minHeight = 781;

  bool get _nonVat => vatRegistration == 'non_vat';
  bool get _vat => vatRegistration == 'vat';
  bool get _exempt => format == InvoiceFormat.vatExempt;
  bool get _zeroRated => !_nonVat && format == InvoiceFormat.vatZeroRated;
  bool get _mixed => _nonVat && format == InvoiceFormat.nonVatMixed;
  bool get _taxable => _vat && !_exempt && !_zeroRated;
  bool get _nonVatLayout =>
      format == InvoiceFormat.nonVat || format == InvoiceFormat.nonVatMixed;
  String get _vatAmount => _taxable ? '171.43' : '0.00';

  /// The sales summary on the left: what the web's sample sale splits into.
  List<(String, String)> get _summary {
    if (sale case final sale?) return sale.summary;
    if (_nonVat) {
      final (percentage, exempt) = _exempt
          ? ('0.00', '1,600.00')
          : _mixed
          ? ('800.00', '800.00')
          : ('1,600.00', '0.00');
      return [
        ('Sales Subject to\nPercentage Tax (SSPT)', percentage),
        ('Exempt Sales', exempt),
      ];
    }
    if (_exempt) return const [('VAT Exempt Sales', '1,600.00')];
    if (_zeroRated) return const [('Zero-Rated Sales', '1,600.00')];
    final show = format == InvoiceFormat.vat && showVatBreakdown;
    return [
      (
        'VATable Sales',
        !show
            ? ''
            : _taxable
            ? '1,428.57'
            : '0.00',
      ),
      ('VAT Amount', show ? _vatAmount : ''),
      ('VAT Exempt Sales', '0.00'),
      ('Zero-Rated Sales', '0.00'),
    ];
  }

  List<(String, String)> get _totals {
    if (sale case final sale?) return sale.totals;
    final simple =
        !_taxable &&
        !(_vat && _zeroRated) &&
        (_nonVat || _nonVatLayout || _exempt || _zeroRated);
    return [
      if (simple)
        (
          _nonVat || _nonVatLayout
              ? 'Total Sales'
              : _exempt
              ? 'VAT Exempt Sales'
              : 'Zero-Rated Sale',
          '1,600.00',
        )
      else ...[
        ('Total Sales\n(VAT Inclusive)', '1,600.00'),
        ('Less: VAT', _vatAmount),
        ('Amount : Net of VAT', _taxable ? '1,428.57' : '1,600.00'),
      ],
      ('Less: Discount\n[SC/PWD/NAAC/MOV/SP]', '0.00'),
      if (!simple && !_zeroRated) ('Add: VAT', _vatAmount),
      ('Less: Creditable Withholding Tax (CWT)', '0.00'),
      ('TOTAL AMOUNT DUE', '1,600.00'),
    ];
  }

  Widget get _seller {
    final name = draft.sellerRegisteredName.trim();
    final address = draft.sellerAddress.trim();
    final registration = _nonVat
        ? 'NON-VAT REG TIN'
        : _vat
        ? 'VAT REG TIN'
        : 'TIN';
    final treatment = _nonVat
        ? ''
        : _exempt
        ? ' · TAX TREATMENT: VAT EXEMPT SALES'
        : _zeroRated
        ? ' · TAX TREATMENT: ZERO-RATED SALE'
        : '';
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (draft.logoUrl.isNotEmpty) ...[
          _PaperLogo(url: draft.logoUrl, alt: draft.logoAlt),
          const SizedBox(width: 10),
        ],
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _text(draft.brandName.trim(), 16),
              _text(
                (name.isEmpty ? draft.brandName.trim() : name).toUpperCase(),
                9,
                weight: FontWeight.w700,
              ),
              _text(
                '$registration ${_tinWithBranch(draft.sellerTin)}$treatment',
                7,
              ),
              _text(address.isEmpty ? '-' : address.toUpperCase(), 7),
            ],
          ),
        ),
      ],
    );
  }

  Widget get _heading {
    final kind = draft.documentTitle
        .toUpperCase()
        .replaceAll('INVOICE', '')
        .trim();
    final subtitle = _mixed
        ? 'MIXED SALES TRANSACTION'
        : _vat && _exempt
        ? 'VAT-EXEMPT SALE'
        : _vat && _zeroRated
        ? 'ZERO-RATED SALE'
        : '';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        const SizedBox(height: 18),
        if (kind.isNotEmpty) _text(kind, 14, weight: FontWeight.w500),
        const SizedBox(height: 2),
        _text('INVOICE', 28, weight: FontWeight.w800),
        if (subtitle.isNotEmpty) ...[
          const SizedBox(height: 4),
          _text(subtitle, 11, weight: FontWeight.w700, align: TextAlign.end),
        ],
        const SizedBox(height: 48),
        _text(
          sale?.number ?? 'Invoice No. ${'1'.padLeft(draft.numberDigits, '0')}',
          15,
          align: TextAlign.end,
        ),
      ],
    );
  }

  Widget get _saleRow => Row(
    crossAxisAlignment: CrossAxisAlignment.end,
    children: [
      Expanded(
        child: Padding(
          padding: const EdgeInsets.only(left: 20),
          child: Column(
            children: [
              _check('CASH SALES', sale?.charge == false),
              _check('CHARGE SALES', sale?.charge ?? true),
            ],
          ),
        ),
      ),
      SizedBox(
        width: 190,
        child: Table(
          border: TableBorder.all(color: _ink),
          columnWidths: const {0: FixedColumnWidth(55)},
          children: [
            TableRow(
              children: [
                _cell('Date:', height: 29),
                _cell(
                  sale == null ? '06/15/2026' : _printedDate(sale!.date),
                  height: 29,
                ),
              ],
            ),
          ],
        ),
      ),
    ],
  );

  Widget get _soldTo => Container(
    constraints: const BoxConstraints(minHeight: 91),
    decoration: BoxDecoration(border: Border.all(color: _ink)),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.fromLTRB(6, 4, 6, 3),
          decoration: const BoxDecoration(
            border: Border(bottom: BorderSide(color: _ink)),
          ),
          child: _text('SOLD TO:', 11, weight: FontWeight.w700),
        ),
        _buyer('Registered Name', sale?.buyerName ?? 'Customer name'),
        _buyer('TIN', _orDash(sale?.buyerTin)),
        _buyer(
          'Business Address',
          sale == null ? 'Customer address' : _orDash(sale!.buyerAddress),
        ),
      ],
    ),
  );

  Widget get _lower => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Expanded(
        flex: 8,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_nonVat || _nonVatLayout || _exempt) ...[
              _text(
                'THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX',
                12,
                weight: FontWeight.w800,
                align: TextAlign.center,
              ),
              const SizedBox(height: 12),
            ],
            _amounts(_summary),
            const SizedBox(height: 34),
            Padding(
              padding: const EdgeInsets.only(left: 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _check('Received the amount of', false),
                  const SizedBox(height: 24),
                  Container(
                    margin: const EdgeInsets.only(left: 18),
                    width: 115,
                    height: 1,
                    color: _ink,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
      const SizedBox(width: 16),
      Expanded(
        flex: 10,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _amounts(_totals, bold: true),
            const SizedBox(height: 12),
            _signature('SC/PWD/NAAC/MOV/\nSolo Parent ID No.:'),
            _signature('SC/PWD/NAAC/MOV/\nSolo Parent Signature:'),
          ],
        ),
      ),
    ],
  );

  Widget get _permits => Container(
    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
    decoration: const BoxDecoration(
      border: Border(top: BorderSide(color: _ink)),
    ),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: _text(
            'PERMIT TO USE LOOSE LEAF NO.: ${series?.permitNo ?? ''}\n'
            'DATE ISSUED: ${_printedDate(series?.permitIssuedAt)}',
            7,
          ),
        ),
        const SizedBox(width: 14),
        Expanded(child: _text('APPROVED SERIES: ${series?.range ?? ''}', 7)),
      ],
    ),
  );

  Widget get _form => Container(
    constraints: const BoxConstraints(minHeight: minHeight),
    decoration: BoxDecoration(border: Border.all(color: _ink)),
    child: Column(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 12, child: ColoredBox(color: _ink)),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(child: _seller),
                  const SizedBox(width: 14),
                  SizedBox(width: 155, child: _heading),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _saleRow,
                  _soldTo,
                  const SizedBox(height: 8),
                  _lines(
                    sale?.lines ??
                        [
                          (
                            description: sampleItemName(
                              format,
                              draft.documentTitle,
                            ),
                            unit: '',
                            quantity: '1',
                            unitPrice: '1,600.00',
                            amount: '1,600.00',
                          ),
                        ],
                  ),
                  const SizedBox(height: 14),
                  _lower,
                ],
              ),
            ),
          ],
        ),
        _permits,
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final note = _plain(footer);
    // A picture of the printed page: its text doesn't grow with the phone's;
    // it opens larger instead.
    return MediaQuery.withNoTextScaling(
      child: Container(
        width: width,
        color: BrandColors.white,
        child: DefaultTextStyle.merge(
          style: const TextStyle(color: _ink, height: 1.15, letterSpacing: 0),
          child: Stack(
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [
                  _form,
                  if (note.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.all(12),
                      child: _text(note, 10),
                    ),
                ],
              ),
              Positioned(
                top: minHeight * 0.43,
                left: 0,
                right: 0,
                child: Transform.rotate(
                  angle: -25 * math.pi / 180,
                  child: const Text(
                    'DRAFT - NOT ISSUED',
                    textAlign: TextAlign.center,
                    softWrap: false,
                    overflow: TextOverflow.visible,
                    style: TextStyle(
                      fontSize: 34,
                      fontWeight: FontWeight.w700,
                      color: BrandColors.paperMark,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

const _ink = BrandColors.paperInk;

Widget _text(
  String value,
  double size, {
  FontWeight weight = FontWeight.w400,
  TextAlign? align,
}) => Text(
  value,
  textAlign: align,
  style: TextStyle(fontSize: size, fontWeight: weight),
);

Widget _cell(
  String value, {
  double height = 24,
  double size = 10,
  FontWeight weight = FontWeight.w400,
  TextAlign align = TextAlign.start,
}) => Container(
  constraints: BoxConstraints(minHeight: height),
  padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
  child: Column(
    mainAxisAlignment: MainAxisAlignment.center,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [_text(value, size, weight: weight, align: align)],
  ),
);

Widget _check(String label, bool checked) => Row(
  children: [
    Container(
      width: 9,
      height: 9,
      alignment: Alignment.center,
      decoration: BoxDecoration(border: Border.all(color: _ink)),
      child: checked ? const Icon(Icons.close, size: 7, color: _ink) : null,
    ),
    const SizedBox(width: 4),
    Flexible(child: _text(label, 9)),
  ],
);

Widget _buyer(String label, String value) => Padding(
  padding: const EdgeInsets.fromLTRB(18, 6, 18, 0),
  child: Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      SizedBox(width: 110, child: _text(label, 10)),
      SizedBox(width: 12, child: _text(':', 10)),
      Expanded(child: _text(value, 10)),
    ],
  ),
);

String _orDash(String? value) =>
    (value ?? '').trim().isEmpty ? '-' : value!.trim();

Widget _lines(List<PaperLine> items) {
  TableRow row(List<String> cells) => TableRow(
    children: [
      for (final (index, value) in cells.indexed)
        _cell(
          value,
          align: index == 0
              ? TextAlign.start
              : index < 3
              ? TextAlign.center
              : TextAlign.end,
        ),
    ],
  );
  return Table(
    border: TableBorder.all(color: _ink),
    columnWidths: const {
      0: FlexColumnWidth(150),
      1: FlexColumnWidth(42),
      2: FlexColumnWidth(54),
      3: FlexColumnWidth(78),
      4: FlexColumnWidth(80),
    },
    defaultVerticalAlignment: TableCellVerticalAlignment.middle,
    children: [
      TableRow(
        decoration: const BoxDecoration(color: BrandColors.paperShade),
        children: [
          for (final heading in [
            'Item Description/\nNature of Service',
            'Unit',
            'Quantity',
            'Unit Price',
            'Amount',
          ])
            _cell(heading, align: TextAlign.center),
        ],
      ),
      for (final item in items)
        row([
          item.description,
          item.unit,
          item.quantity,
          item.unitPrice,
          item.amount,
        ]),
      for (var i = items.length; i < 4; i++) row(['', '', '', '', '']),
    ],
  );
}

Widget _amounts(List<(String, String)> rows, {bool bold = false}) => Table(
  border: TableBorder.all(color: _ink),
  columnWidths: const {0: FlexColumnWidth(58), 1: FlexColumnWidth(42)},
  defaultVerticalAlignment: TableCellVerticalAlignment.middle,
  children: [
    for (final (label, value) in rows)
      TableRow(
        children: [
          _cell(
            label,
            height: 21,
            size: 9,
            weight: bold ? FontWeight.w700 : FontWeight.w400,
            align: TextAlign.end,
          ),
          _cell(value, height: 21, size: 9, align: TextAlign.end),
        ],
      ),
  ],
);

Widget _signature(String label) => Row(
  crossAxisAlignment: CrossAxisAlignment.start,
  children: [
    Expanded(child: _text(label, 10, align: TextAlign.end)),
    const SizedBox(width: 4),
    Container(
      width: 92,
      height: 27,
      decoration: BoxDecoration(border: Border.all(color: _ink)),
    ),
  ],
);

/// The web's `tinWithBranch` for a document with no branch: the head
/// office's 00000, unless the TIN already ends with it.
String _tinWithBranch(String tin) {
  final clean = tin.trim();
  if (clean.isEmpty) return '-';
  return clean.replaceAll(RegExp(r'\D'), '').endsWith('00000')
      ? clean
      : '$clean-00000';
}

/// `YYYY-MM-DD` as the document prints it.
String _printedDate(String? day) {
  final parts = (day ?? '').split('-');
  return parts.length == 3 ? '${parts[1]}/${parts[2]}/${parts[0]}' : '';
}

/// The footer is plain text: breaks and paragraphs become lines, other tags
/// go (the web's `cleanReceiptHtml`).
String _plain(String html) => html
    .replaceAll(RegExp(r'<br\s*/?>|</p>', caseSensitive: false), '\n')
    .replaceAll(RegExp('<[^>]*>'), '')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&')
    .replaceAll(RegExp(r'\n{3,}'), '\n\n')
    .trim();

/// The logo on the paper, from the server's storage; any other address is
/// not fetched. The preview section says when it can't be loaded.
class _PaperLogo extends ConsumerWidget {
  const _PaperLogo({required this.url, required this.alt});

  final String url;
  final String alt;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final key = logoStorageKey(url);
    final bytes = key == null
        ? null
        : ref.watch(companyLogoBytesProvider(key)).value;
    return SizedBox.square(
      dimension: 42,
      child: bytes == null
          ? null
          : Image.memory(
              bytes,
              fit: BoxFit.contain,
              semanticLabel: alt.isEmpty ? 'Receipt logo' : alt,
              errorBuilder: (_, _, _) => const SizedBox.shrink(),
            ),
    );
  }
}
