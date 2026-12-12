import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';

const adjustmentLabel = 'Credits and other adjustments';

/// UX-012: what the shown total and paid amounts leave unexplained against
/// the server's balance, as a signed display string; null when they add up.
/// For display only: the balance is always the server's, and this figure
/// never feeds a check or a request.
String? balanceAdjustment(InvoiceDetail invoice) {
  final total = scaledDecimal(invoice.totalDue, moneyPlaces);
  final paid = scaledDecimal(invoice.paid, moneyPlaces);
  final balance = scaledDecimal(invoice.balance, moneyPlaces);
  final withholding = scaledDecimal(invoice.withholding, moneyPlaces);
  if (total == null || paid == null || balance == null) return null;
  // The server's paid amount counts settled withholding, so the two are not
  // both taken off; a gap that withholding alone explains is no adjustment.
  final gap = total - paid - balance;
  if (gap == BigInt.zero || gap == withholding) return null;
  final amount = formatMoney(unscaled(gap.abs(), moneyPlaces));
  return gap > BigInt.zero ? '−$amount' : amount;
}
