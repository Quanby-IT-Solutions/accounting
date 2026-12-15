/// RON-341: a Dart port of the shared-bill discount in
/// `packages/contracts/src/bir-functional.ts`
/// (`allocateGroupStatutoryDiscount`, `groupInvoiceFigures`). Amounts are
/// integer cents.
library;

import 'package:mobile/features/invoices/data/invoice_withholding.dart'
    show invoiceMoney, invoiceMoneyCents;

const _modes = ['per_person', 'exclusive_items', 'separate_invoice'];

const sharedBillFoodRequired =
    'Shared-bill statutory discount applies only when the invoice includes a '
    'food or restaurant meal.';

// The server computes this VAT and discount with JavaScript numbers, so a tie
// such as 14 x 12/112 = 1.5 falls the way the binary fractions do (here to 1),
// not half up. These reproduce IEEE 754 binary64 with integers: the exact
// mantissa and exponent of 0.12, 1.12, 0.2 and 0.1.
final _d012 = (BigInt.parse('0x1eb851eb851eb8'), 56);
final _d112 = (BigInt.parse('0x11eb851eb851ec'), 52);
final _d02 = (BigInt.parse('0x1999999999999a'), 55);
final _d01 = (BigInt.parse('0x1999999999999a'), 56);

/// [n] / [d] to 53 significant bits, ties to even: `q x 2^-shift`.
(BigInt, int) _round53(BigInt n, BigInt d) {
  var shift = 53 - (n.bitLength - d.bitLength);
  BigInt top() => shift >= 0 ? n << shift : n;
  BigInt bottom() => shift >= 0 ? d : d << -shift;
  var q = top() ~/ bottom();
  while (q.bitLength > 53) {
    shift--;
    q = top() ~/ bottom();
  }
  while (q.bitLength < 53) {
    shift++;
    q = top() ~/ bottom();
  }
  final compared = ((top() - q * bottom()) << 1).compareTo(bottom());
  if (compared > 0 || (compared == 0 && q.isOdd)) q += BigInt.one;
  return (q, shift);
}

/// `Math.round(x * factor)`, or `Math.round((x * factor) / divisor)`, for a
/// nonnegative integer [x].
BigInt _jsRound(BigInt x, (BigInt, int) factor, [(BigInt, int)? divisor]) {
  if (x == BigInt.zero) return x;
  var (q, shift) = _round53(x * factor.$1, BigInt.one);
  shift += factor.$2;
  if (divisor != null) {
    final (quotient, more) = _round53(q, divisor.$1);
    q = quotient;
    shift += more - divisor.$2;
  }
  if (shift <= 0) return q << -shift;
  return (q + (BigInt.one << (shift - 1))) >> shift;
}

/// The VAT inside a VAT-inclusive [cents] at 12%, as the server rounds it.
BigInt groupEmbeddedVat(BigInt cents) => _jsRound(cents, _d012, _d112);

({String label, (BigInt, int) rate, String rateText, bool exempt}) _rule(
  String classification,
) => switch (classification) {
  'solo_parent' => (
    label: 'Solo Parent',
    rate: _d01,
    rateText: '0.10',
    exempt: true,
  ),
  'national_athlete_coach' => (
    label: 'NAAC',
    rate: _d02,
    rateText: '0.20',
    exempt: false,
  ),
  'pwd' => (label: 'PWD', rate: _d02, rateText: '0.20', exempt: true),
  'medal_of_valor_awardee' || 'medal_of_valor_dependent' => (
    label: 'MOV',
    rate: _d02,
    rateText: '0.20',
    exempt: true,
  ),
  _ => (label: 'SC', rate: _d02, rateText: '0.20', exempt: true),
};

const _classifications = [
  'senior_citizen',
  'pwd',
  'national_athlete_coach',
  'solo_parent',
  'medal_of_valor_awardee',
  'medal_of_valor_dependent',
];

/// One qualified diner. [exclusiveShare] is the VAT-inclusive share in cents,
/// or `null` when the bill is split per head.
class GroupBeneficiary {
  const GroupBeneficiary({
    required this.name,
    required this.idNo,
    required this.classification,
    this.tin,
    this.signature,
    this.exclusiveShare,
  });

  final String name;
  final String idNo;
  final String classification;
  final String? tin;
  final String? signature;
  final BigInt? exclusiveShare;
}

/// `StoredGroupDiscountAllocation` in [json], or the server's [error].
typedef GroupAllocationResult = ({Map<String, Object?>? json, String? error});

GroupAllocationResult _fail(String error) => (json: null, error: error);

String? _trimmedOrNull(String? value) {
  final text = value?.trim() ?? '';
  return text.isEmpty ? null : text;
}

String _remarks(String mode, int headCount, List<GroupBeneficiary> rows) {
  final counts = <String, int>{};
  for (final row in rows) {
    final label = _rule(row.classification).label;
    counts[label] = (counts[label] ?? 0) + 1;
  }
  final who = [
    for (final entry in counts.entries) '${entry.value} ${entry.key}',
  ].join(', ');
  final how = mode == 'exclusive_items'
      ? 'discount allocated by exclusive items / most expensive meal combo '
            '(RMC 38-2012)'
      : mode == 'separate_invoice'
      ? 'separate invoice per beneficiary (RMC 38-2012)'
      : 'discount allocated by number of persons (RMC 38-2012)';
  return 'Group bill: $headCount persons, $who; $how';
}

/// The SC/PWD/NAAC/Solo Parent/MOV discount on a shared dining bill. [gross]
/// is the VAT-inclusive food bill in cents after ordinary discounts.
GroupAllocationResult allocateGroupStatutoryDiscount({
  required BigInt gross,
  required bool vatSeller,
  required int headCount,
  required List<GroupBeneficiary> beneficiaries,
  String? mode,
  BigInt? ordinaryDiscount,
}) {
  if (gross <= BigInt.zero) {
    return _fail('Enter the shared bill amount before allocating a discount.');
  }
  if (headCount < 1 || headCount > 100) {
    return _fail('Head count must be a whole number from 1 to 100.');
  }
  if (beneficiaries.isEmpty || beneficiaries.length > headCount) {
    return _fail(
      'Each beneficiary needs a seat, and the head count cannot be smaller '
      'than the beneficiary list.',
    );
  }
  final chosen =
      mode ??
      (beneficiaries.every((row) => row.exclusiveShare != null)
          ? 'exclusive_items'
          : 'per_person');
  if (!_modes.contains(chosen)) {
    return _fail('Choose how the shared bill is allocated.');
  }
  if (chosen == 'separate_invoice' && beneficiaries.length != 1) {
    return _fail(
      'A separate invoice can record only one qualified diner. Issue one '
      'invoice per beneficiary.',
    );
  }
  final flags = [for (final row in beneficiaries) row.exclusiveShare != null];
  if (chosen == 'exclusive_items' && !flags.every((flag) => flag)) {
    return _fail(
      'Enter the exclusive VAT-inclusive share for every beneficiary.',
    );
  }
  if (chosen == 'per_person' &&
      flags.any((flag) => flag) &&
      !flags.every((flag) => flag)) {
    return _fail(
      'Use exclusive shares for every beneficiary, or leave every share blank '
      'to split the bill per head.',
    );
  }
  final bases = <BigInt>[];
  if (chosen == 'separate_invoice') {
    bases.add(gross);
  } else if (chosen == 'exclusive_items' || flags.first) {
    var used = BigInt.zero;
    for (final row in beneficiaries) {
      final share = row.exclusiveShare;
      if (share == null || share <= BigInt.zero) {
        return _fail('Each exclusive share must be greater than zero.');
      }
      used += share;
      bases.add(share);
    }
    if (used > gross) return _fail('Exclusive shares cannot exceed the bill.');
  } else {
    final heads = BigInt.from(headCount);
    final share = (BigInt.two * gross + heads) ~/ (BigInt.two * heads);
    if (share <= BigInt.zero) {
      return _fail('The per-head share is too small to allocate.');
    }
    var used = BigInt.zero;
    for (var index = 0; index < beneficiaries.length; index++) {
      final rest = gross - used;
      final next = index == beneficiaries.length - 1 && rest < share
          ? rest
          : share;
      if (next <= BigInt.zero) {
        return _fail('The per-head share is too small to allocate.');
      }
      used += next;
      bases.add(next);
    }
  }
  final allocations = <Map<String, Object?>>[];
  var totalDiscount = BigInt.zero;
  var totalVatExempt = BigInt.zero;
  var totalVatExemption = BigInt.zero;
  var totalDue = BigInt.zero;
  for (final (index, row) in beneficiaries.indexed) {
    final name = row.name.trim();
    final idNo = row.idNo.trim();
    if (name.isEmpty ||
        name.length > 160 ||
        idNo.isEmpty ||
        idNo.length > 120) {
      return _fail('Each beneficiary needs a name and ID number.');
    }
    if (!_classifications.contains(row.classification)) {
      return _fail('Choose a statutory beneficiary classification.');
    }
    final rule = _rule(row.classification);
    final share = bases[index];
    final vat = vatSeller ? groupEmbeddedVat(share) : BigInt.zero;
    final exclusive = share - vat;
    final discount = _jsRound(exclusive, rule.rate);
    final exemption = rule.exempt ? vat : BigInt.zero;
    final due = (rule.exempt ? exclusive : share) - discount;
    if (discount < BigInt.zero || due < BigInt.zero) {
      return _fail('The statutory discount exceeds the beneficiary share.');
    }
    totalDiscount += discount;
    totalVatExempt += exclusive;
    totalVatExemption += exemption;
    totalDue += due;
    allocations.add({
      'name': name,
      'idNo': idNo,
      'tin': _trimmedOrNull(row.tin),
      'signature': _trimmedOrNull(row.signature),
      'classification': row.classification,
      'shareInclusive': invoiceMoney(share),
      'vatExclusive': invoiceMoney(exclusive),
      'vatExemptAmount': invoiceMoney(exclusive),
      'vatExemption': invoiceMoney(exemption),
      'vatAmount': invoiceMoney(vat),
      'vatTreatment': rule.exempt ? 'exempt' : 'preserve_vat',
      'rate': rule.rateText,
      'discount': invoiceMoney(discount),
      'amountDue': invoiceMoney(due),
      'net': invoiceMoney(due),
    });
  }
  final ordinary = ordinaryDiscount ?? BigInt.zero;
  return (
    json: {
      'mode': chosen,
      'headCount': headCount,
      'qualifiedCount': beneficiaries.length,
      'vatRate': vatSeller ? '0.12' : '0.00',
      'ordinaryDiscount': invoiceMoney(
        ordinary > BigInt.zero ? ordinary : BigInt.zero,
      ),
      'remarks': _remarks(chosen, headCount, beneficiaries),
      'allocations': allocations,
      'totalDiscount': invoiceMoney(totalDiscount),
      'totalVatExempt': invoiceMoney(totalVatExempt),
      'totalVatExemption': invoiceMoney(totalVatExemption),
      'totalNet': invoiceMoney(totalDue),
      'totalDue': invoiceMoney(totalDue),
    },
    error: null,
  );
}

/// `groupInvoiceFigures` in cents.
typedef GroupInvoiceFigures = ({
  BigInt vatableSales,
  BigInt vatExemptSales,
  BigInt outputVat,
  BigInt statutoryDiscount,
  BigInt totalDue,
});

/// The invoice-level figures that reconcile to the amount due, or `null` when
/// the beneficiary shares exceed [gross].
GroupInvoiceFigures? groupInvoiceFigures(
  Map<String, Object?> allocation,
  BigInt gross,
) {
  final vatSeller = allocation['vatRate'] == '0.12';
  var shares = BigInt.zero;
  var discount = BigInt.zero;
  var exemptBase = BigInt.zero;
  var preservedBase = BigInt.zero;
  var preservedVat = BigInt.zero;
  var due = BigInt.zero;
  for (final row in allocation['allocations'] as List) {
    final map = row as Map;
    BigInt read(String key) => invoiceMoneyCents(map[key] as String)!;
    shares += read('shareInclusive');
    discount += read('discount');
    due += read('amountDue');
    if (map['vatTreatment'] == 'preserve_vat') {
      preservedBase += read('vatExclusive');
      preservedVat += read('vatAmount');
    } else {
      exemptBase += read('vatExclusive');
    }
  }
  final other = gross - shares;
  if (other < BigInt.zero) return null;
  final otherVat = vatSeller ? groupEmbeddedVat(other) : BigInt.zero;
  return (
    vatableSales: other - otherVat + preservedBase,
    vatExemptSales: exemptBase,
    outputVat: otherVat + preservedVat,
    statutoryDiscount: discount,
    totalDue: other + due,
  );
}
