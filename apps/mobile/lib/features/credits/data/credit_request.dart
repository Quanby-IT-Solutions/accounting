import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'credit_request.g.dart';

/// Money is held in cents, quantities in ten-thousandths: the server's own
/// scales (`invoice-credit-policy.ts`). Never a `double` (P05).
const moneyPlaces = 2;
const quantityPlaces = 4;

final _plainDecimal = RegExp(r'^(\d+)(?:\.(\d+))?$');

/// [value] scaled by 10^[places], or `null` when it is not a plain
/// non-negative decimal with at most [places] fraction digits.
BigInt? scaledDecimal(String value, int places) {
  final match = _plainDecimal.firstMatch(value.trim());
  if (match == null) return null;
  final fraction = match.group(2) ?? '';
  if (fraction.length > places) {
    // A stored value may carry trailing zeros past the scale ("2.000000").
    if (fraction.substring(places).contains(RegExp('[1-9]'))) return null;
  }
  final digits = fraction.padRight(places, '0').substring(0, places);
  return BigInt.parse('${match.group(1)}$digits');
}

/// A scaled value as a decimal string: `12345` at 2 places → `"123.45"`.
/// Quantities drop trailing fraction zeros (`20000` at 4 → `"2"`).
String unscaled(BigInt value, int places, {bool trim = false}) {
  final negative = value.isNegative;
  final digits = value.abs().toString().padLeft(places + 1, '0');
  final whole = digits.substring(0, digits.length - places);
  var fraction = digits.substring(digits.length - places);
  if (trim) fraction = fraction.replaceFirst(RegExp(r'0+$'), '');
  final text = fraction.isEmpty ? whole : '$whole.$fraction';
  return negative ? '-$text' : text;
}

/// The JSON number the contract takes (`returnAmount`, `quantityReturned`
/// are numbers): an integer when whole, otherwise the decimal's shortest
/// double, which prints back as exactly that decimal.
num jsonNumber(BigInt scaled, int places) {
  final text = unscaled(scaled, places, trim: true);
  return text.contains('.') ? double.parse(text) : int.parse(text);
}

/// The server's rounding (`ratio`): `amount × numerator ÷ denominator`,
/// half up.
BigInt _ratio(BigInt amount, BigInt numerator, BigInt denominator) =>
    denominator > BigInt.zero
    ? (amount * numerator + denominator ~/ BigInt.two) ~/ denominator
    : BigInt.zero;

/// What the credit is for (`memoKind`), in the web's words (RON-406).
enum CreditKind {
  quantityReturn('quantity_return', 'Quantity return'),
  priceReduction('price_reduction', 'Price reduction (no goods returned)');

  const CreditKind(this.wire, this.label);
  final String wire;
  final String label;
}

/// The returned item's condition (`itemCondition`).
enum ItemCondition {
  good('good', 'Good'),
  damaged('damaged', 'Damaged'),
  defective('defective', 'Defective'),
  expired('expired', 'Expired');

  const ItemCondition(this.wire, this.label);
  final String wire;
  final String label;
}

/// Whether an invoice can carry a credit memo request: issued electronic
/// and in a status the server accepts (`assertInvoiceCanBeReturned`). A
/// draft, historical import or paper record has none.
bool canRequestCredit(InvoiceDetail invoice) =>
    invoice.source == InvoiceSource.electronic &&
    const {
      'posted',
      'paid',
      'partially_paid',
      'refunded',
    }.contains(invoice.status);

/// What remains to credit on one line: its saved facts from
/// `salesInvoices.get`, net of every pending, approved or posted memo on that
/// line from `invoiceCredits.listCreditMemos` (rejected ones release their
/// reservation). The server computes the same and rechecks every request.
class LineRemaining {
  const LineRemaining({
    required this.quantity,
    required this.value,
    required this.vat,
  });

  /// Ten-thousandths of a unit.
  final BigInt quantity;

  /// Cents, VAT included (`invoiceLineGross`).
  final BigInt value;

  /// Cents of output VAT.
  final BigInt vat;

  String get quantityText =>
      unscaled(_atLeastZero(quantity), quantityPlaces, trim: true);
  String get valueText => unscaled(_atLeastZero(value), moneyPlaces);
  String get vatText => unscaled(_atLeastZero(vat), moneyPlaces);

  /// Nothing left to credit on this line.
  bool get exhausted => value <= BigInt.zero || vat < BigInt.zero;

  /// The most a request may credit: the remaining value for a price
  /// reduction, its share for [returned] items for a return.
  BigInt cap(CreditKind kind, BigInt returned) =>
      kind == CreditKind.priceReduction
      ? value
      : _ratio(value, returned, quantity);

  /// The VAT the server will allocate to [amount] (`expectedVat`).
  BigInt vatFor(BigInt amount) => _ratio(vat, amount, value);

  static BigInt _atLeastZero(BigInt value) =>
      value.isNegative ? BigInt.zero : value;
}

/// [line]'s remaining values, or `null` when the server did not send what
/// they are made of (the line can't be credited from the phone).
LineRemaining? remainingFor(InvoiceLine line, List<CreditMemo> memos) {
  final id = line.id;
  final vatText = line.vatAmount;
  final sold = scaledDecimal(line.quantity, quantityPlaces);
  final net = scaledDecimal(line.netAmount, moneyPlaces);
  final vat = vatText == null ? null : scaledDecimal(vatText, moneyPlaces);
  if (id == null || sold == null || net == null || vat == null) return null;
  final gross = net + (line.vatInclusive == false ? vat : BigInt.zero);
  var quantity = sold, value = gross, remainingVat = vat;
  for (final memo in memos) {
    if (memo.lineId != id || memo.status == CreditStatus.rejected) continue;
    final amount = scaledDecimal(memo.amount, moneyPlaces);
    final memoVat = scaledDecimal(memo.vat, moneyPlaces);
    final returned = scaledDecimal(memo.quantityReturned, quantityPlaces);
    if (amount == null || memoVat == null || returned == null) return null;
    value -= amount;
    remainingVat -= memoVat;
    if (!memo.priceReduction) quantity -= returned;
  }
  return LineRemaining(quantity: quantity, value: value, vat: remainingVat);
}

/// Why the form can't be sent yet; each message is fixed.
enum CreditDraftProblem {
  quantity(
    "Enter a positive returned quantity within the selected line's remaining "
    'quantity.',
  ),
  amount(
    "Enter a positive credit amount within this line's remaining value for "
    'the selected quantity.',
  ),
  reason('Enter a reason for the credit memo.'),
  exhausted('Nothing remains to credit on this line.');

  const CreditDraftProblem(this.message);
  final String message;
}

/// The form as entered. [amount] blank means the most allowed ([LineRemaining.cap]).
class CreditDraft {
  const CreditDraft({
    required this.invoiceId,
    required this.line,
    required this.remaining,
    required this.kind,
    required this.quantity,
    required this.amount,
    required this.reason,
    required this.condition,
    required this.restock,
  });

  final int invoiceId;
  final InvoiceLine line;
  final LineRemaining remaining;
  final CreditKind kind;
  final String quantity;
  final String amount;
  final String reason;
  final ItemCondition condition;
  final bool restock;

  /// Only returned goods may go back to stock, in any condition, as on the
  /// web (RON-406); a price reduction never restocks.
  static bool restockOffered(CreditKind kind) =>
      kind == CreditKind.quantityReturn;

  /// Returned quantity, scaled; zero for a price reduction.
  BigInt? get returned => kind == CreditKind.priceReduction
      ? BigInt.zero
      : scaledDecimal(quantity, quantityPlaces);

  /// The most this request may credit, or `null` while the quantity is not
  /// valid.
  BigInt? get cap {
    final q = returned;
    return q == null ? null : remaining.cap(kind, q);
  }

  /// Whether the returned quantity is one the line can take: above zero and
  /// within what remains (a price reduction returns nothing).
  bool get quantityValid {
    final q = returned;
    if (q == null) return false;
    return kind == CreditKind.priceReduction ||
        (q > BigInt.zero && q <= remaining.quantity);
  }

  /// The cap to show as a hint (P6-N1): [cap] only for a quantity the line
  /// can take. An invalid quantity would scale the remaining value into a
  /// figure the line can never credit, so no hint is shown for it.
  BigInt? get hintCap => quantityValid ? cap : null;

  /// The credit amount, in cents: the entered one, or the cap when blank.
  BigInt? get creditAmount =>
      amount.trim().isEmpty ? cap : scaledDecimal(amount, moneyPlaces);

  List<CreditDraftProblem> get problems {
    if (remaining.exhausted) return const [CreditDraftProblem.exhausted];
    final out = <CreditDraftProblem>[];
    final q = returned;
    if (q == null ||
        (kind == CreditKind.quantityReturn &&
            (q <= BigInt.zero || q > remaining.quantity))) {
      out.add(CreditDraftProblem.quantity);
    }
    final value = creditAmount;
    final limit = cap;
    if (value == null ||
        value <= BigInt.zero ||
        limit == null ||
        value > limit) {
      out.add(CreditDraftProblem.amount);
    }
    if (reason.trim().isEmpty) out.add(CreditDraftProblem.reason);
    return out;
  }

  /// The exact body of `invoiceCredits.issueCreditMemo`, with [requestId]
  /// (the `operation_record` UUID). VAT is left to the server, which
  /// allocates it from the saved line ("VAT follows the saved allocation").
  /// Call only when [problems] is empty.
  Map<String, Object?> payload(String requestId) => {
    'requestId': requestId,
    'salesInvoiceId': invoiceId,
    'salesInvoiceLineId': line.id,
    'memoKind': kind.wire,
    'quantityReturned': jsonNumber(returned!, quantityPlaces),
    'returnAmount': jsonNumber(creditAmount!, moneyPlaces),
    'returnReason': reason.trim(),
    'itemCondition': condition.wire,
    'restock': restock && restockOffered(kind),
  };
}

/// `invoiceCredits.issueCreditMemo` (`POST /invoice-credits/issue`): creates
/// and posts the memo in one step, sent as the registered write
/// `credit.issue` with its `Idempotency-Key` (RON-406).
class CreditRequestRepository {
  CreditRequestRepository(this._dio);

  final Dio _dio;

  Future<CreditMemo> issue(Map<String, Object?> payload, String key) async {
    final response = await sendWrite(
      WriteOperation.creditMemoIssue,
      (options) => _dio.post<Object?>(
        '${ApiConstants.invoiceCredits}/issue',
        data: payload,
        options: options,
      ),
      key: key,
    );
    return parseCreditMemo(response.data);
  }
}

@riverpod
CreditRequestRepository creditRequestRepository(Ref ref) =>
    CreditRequestRepository(ref.watch(dioProvider));

/// The server's own reason for refusing a credit memo, as the web shows it:
/// the message only, and never one that is long or carries an address
/// (P14). Null means show the app's own words.
String? creditRefusalReason(Object? body) {
  if (body is! Map) return null;
  final nested = body['error'];
  final message = body['message'] ?? (nested is Map ? nested['message'] : null);
  if (message is! String) return null;
  final text = message.trim();
  final unusable =
      text.isEmpty ||
      text.length > 300 ||
      text == 'Input validation failed' ||
      RegExp(r'://|www\.', caseSensitive: false).hasMatch(text);
  return unusable ? null : text;
}
