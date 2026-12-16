import 'package:mobile/features/invoices/data/invoice_editor.dart';

/// INV-18: the creditable withholding tax (CWT) split across an invoice's
/// tax classes, as the web's `resolveInvoiceWithholdingAllocation`
/// (`sales-invoice-form-model.ts`) works it out. Money is held in cents as
/// a [BigInt], read with the contract's own rule
/// (`parseInvoiceMoneyCents`), never as a `double` (P05).

final _money = RegExp(r'^\d+(?:\.\d{1,2})?$');

/// [value] in cents, or `null` when it is not what the contract's
/// `parseInvoiceMoneyCents` accepts: a non-negative decimal with at most two
/// fraction digits and at most 14 whole digits.
BigInt? invoiceMoneyCents(String? value) {
  final text = (value ?? '').trim();
  if (!_money.hasMatch(text)) return null;
  final parts = text.split('.');
  if (parts.first.length > 14) return null;
  final fraction = parts.length > 1 ? parts[1] : '';
  return BigInt.parse(parts.first) * BigInt.from(100) +
      BigInt.parse(fraction.padRight(2, '0'));
}

/// [cents] as the contract's `invoiceMoney` writes it: `12345` → `"123.45"`.
String invoiceMoney(BigInt cents) {
  final negative = cents.isNegative;
  final absolute = cents.abs();
  final hundred = BigInt.from(100);
  final whole = absolute ~/ hundred;
  final fraction = (absolute % hundred).toString().padLeft(2, '0');
  return '${negative ? '-' : ''}$whole.$fraction';
}

/// The classes CWT may be split across, in the web's order, with its
/// labels. Non-VAT and out-of-scope sales are not among them.
const withholdingClasses = [
  ('vatable', 'VATable sales'),
  ('vat_exempt', 'VAT-exempt sales'),
  ('zero_rated', 'Zero-rated sales'),
];

const withholdingAllocationRangeError =
    'Use amounts within each invoice tax class’s sales, net of VAT and '
    'discounts.';
const withholdingAllocationSumError =
    'Withholding by tax class must add up to the total withholding tax.';

/// One line's tax class and its sales net of VAT and discounts.
typedef WithholdingLine = ({String taxType, String revenueAmount});

/// The sales net of VAT and discounts of a server-priced line: its net
/// amount, less its VAT when the price included VAT (the contract's
/// `revenueAmount`). `null` when the server's figures can't be read.
String? lineRevenue(PreviewLine line) {
  final net = invoiceMoneyCents(line.netAmount);
  final vat = line.vatInclusive == true
      ? invoiceMoneyCents(line.vatAmount)
      : BigInt.zero;
  if (net == null || vat == null) return null;
  return invoiceMoney(net - vat);
}

/// What the split is: the classes to show (empty when it does not apply),
/// the split to send (`null` for none), and why the entered split can't be
/// sent.
class WithholdingAllocation {
  const WithholdingAllocation({
    this.classes = const [],
    this.allocation,
    this.error,
  });

  /// `(taxType, label)` of each class the invoice has sales in.
  final List<(String, String)> classes;

  /// The `withholdingTaxAllocation` to send, by class: two-place decimal
  /// strings, only the classes with an amount.
  final Map<String, String>? allocation;
  final String? error;

  bool get applies => classes.isNotEmpty;
}

/// The web's rule: a split applies only with a CWT above zero and sales in
/// at least two of the [withholdingClasses]; a line in any other class (or
/// whose figures can't be read) means no split. The entered amounts must
/// each be within their class's sales and add up to the CWT; an empty entry
/// means no split at all.
WithholdingAllocation resolveWithholdingAllocation(
  String withholdingTax,
  List<WithholdingLine> lines,
  Map<String, String> entered,
) {
  const none = WithholdingAllocation();
  final total = invoiceMoneyCents(withholdingTax);
  if (total == null || total == BigInt.zero) return none;
  final known = {for (final (type, _) in withholdingClasses) type};
  final revenue = <String, BigInt>{};
  for (final line in lines) {
    final amount = invoiceMoneyCents(line.revenueAmount);
    if (line.taxType.isEmpty || amount == null) return none;
    if (!known.contains(line.taxType)) return none;
    revenue[line.taxType] = (revenue[line.taxType] ?? BigInt.zero) + amount;
  }
  final classes = [
    for (final entry in withholdingClasses)
      if (revenue.containsKey(entry.$1)) entry,
  ];
  if (classes.length < 2) return none;
  final allocation = <String, String>{};
  var allocated = BigInt.zero;
  for (final MapEntry(:key, :value) in entered.entries) {
    final text = value.trim();
    if (text.isEmpty) continue;
    final amount = invoiceMoneyCents(text);
    final cap = revenue[key];
    if (amount == null ||
        (amount > BigInt.zero && (cap == null || amount > cap))) {
      return WithholdingAllocation(
        classes: classes,
        error: withholdingAllocationRangeError,
      );
    }
    if (amount > BigInt.zero) allocation[key] = invoiceMoney(amount);
    allocated += amount;
  }
  if (allocated == BigInt.zero) return WithholdingAllocation(classes: classes);
  return allocated == total
      ? WithholdingAllocation(classes: classes, allocation: allocation)
      : WithholdingAllocation(
          classes: classes,
          error: withholdingAllocationSumError,
        );
}

/// The classes and amounts of a server preview, for
/// [resolveWithholdingAllocation].
List<WithholdingLine>? previewWithholdingLines(InvoicePreview preview) {
  final lines = <WithholdingLine>[];
  for (final line in preview.lines) {
    final revenue = lineRevenue(line);
    if (revenue == null) return null;
    lines.add((taxType: line.taxType, revenueAmount: revenue));
  }
  return lines;
}
