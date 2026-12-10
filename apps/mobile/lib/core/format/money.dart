/// Money display from decimal strings (P05, DSH-1).
///
/// Amounts arrive from the server as decimal strings (`"12345.60"`). They are
/// shown digit for digit: never parsed into a `double`, never rounded, never
/// summed on the device. Totals always come from the server.
library;

/// A decimal amount as the API sends it: optional minus, digits, and an
/// optional fraction.
final _decimal = RegExp(r'^(-?)(\d+)(?:\.(\d+))?$');

/// Whether [value] is a decimal string this kit can display.
bool isDecimalString(String value) => _decimal.hasMatch(value);

/// `"1234567.5"` → `"₱1,234,567.50"`; `"-12.00"` → `"-₱12.00"`.
///
/// The fraction keeps every digit the server sent and is padded to at least
/// two. Anything that is not a decimal string throws [FormatException], so a
/// malformed amount fails loudly instead of showing a wrong number.
String formatMoney(String value, {String symbol = '₱'}) {
  final match = _decimal.firstMatch(value.trim());
  if (match == null) throw FormatException('Not a decimal amount', value);
  final negative = match.group(1) == '-';
  final whole = _groupThousands(_stripLeadingZeros(match.group(2)!));
  var fraction = match.group(3) ?? '';
  if (fraction.length < 2) fraction = fraction.padRight(2, '0');
  final isZero =
      RegExp(r'^[0,]+$').hasMatch(whole) && !fraction.contains(RegExp('[1-9]'));
  final sign = negative && !isZero ? '-' : '';
  return '$sign$symbol$whole.$fraction';
}

String _stripLeadingZeros(String digits) {
  final stripped = digits.replaceFirst(RegExp(r'^0+'), '');
  return stripped.isEmpty ? '0' : stripped;
}

String _groupThousands(String digits) {
  final out = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) out.write(',');
    out.write(digits[i]);
  }
  return out.toString();
}

/// A count from the server, grouped: `12345` → `"12,345"`.
String formatCount(int value) =>
    value < 0 ? '-${_groupThousands('${-value}')}' : _groupThousands('$value');
