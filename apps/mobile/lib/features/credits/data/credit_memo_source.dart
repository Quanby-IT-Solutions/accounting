import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';

/// The seller or the buyer as a credit memo prints them.
class PrintedParty {
  const PrintedParty({this.name, this.tradeName, this.tin, this.address});

  /// The registered name.
  final String? name;
  final String? tradeName;
  final String? tin;
  final String? address;
}

/// What a credit memo for an invoice will print, and what its balance is
/// worked out from (`invoiceCredits.creditMemoSource`, RON-406). Read-only.
class CreditMemoSource {
  const CreditMemoSource({
    required this.salesInvoiceId,
    required this.originalDocumentNo,
    required this.transactionNo,
    required this.transactionDate,
    required this.seller,
    required this.customer,
    required this.netAfterCredits,
    required this.amountPaid,
  });

  final int salesInvoiceId;
  final String originalDocumentNo;
  final String transactionNo;
  final String transactionDate;
  final PrintedParty seller;
  final PrintedParty customer;

  /// The invoice total less posted credits and refunds, a decimal string.
  final String netAfterCredits;
  final String amountPaid;

  /// What stays due on the invoice once [credit] (cents) is posted, as the
  /// server works it out; never below zero.
  BigInt balanceAfter(BigInt credit) {
    BigInt floor(BigInt value) => value.isNegative ? BigInt.zero : value;
    // An over-credited invoice answers a negative net, which counts as zero.
    final net = scaledDecimal(netAfterCredits, moneyPlaces) ?? BigInt.zero;
    final paid = scaledDecimal(amountPaid, moneyPlaces) ?? BigInt.zero;
    return floor(floor(net - credit) - paid);
  }
}

CreditMemoSource parseCreditMemoSource(Object? body) {
  if (body is! Map) throw const MalformedCreditHistory();
  String text(String key) {
    final value = body[key];
    return value is String ? value : throw const MalformedCreditHistory();
  }

  String money(String key) {
    final value = text(key);
    return isDecimalString(value)
        ? value
        : throw const MalformedCreditHistory();
  }

  PrintedParty party(String key, String name) {
    final json = body[key];
    if (json is! Map) throw const MalformedCreditHistory();
    String? read(String field) {
      final value = json[field];
      return value is String && value.trim().isNotEmpty ? value.trim() : null;
    }

    return PrintedParty(
      name: read(name),
      tradeName: read('tradeName'),
      tin: read('tin'),
      address: read('address'),
    );
  }

  final id = body['salesInvoiceId'];
  if (id is! int || id <= 0) throw const MalformedCreditHistory();
  return CreditMemoSource(
    salesInvoiceId: id,
    originalDocumentNo: text('originalDocumentNo'),
    transactionNo: text('transactionNo'),
    transactionDate: text('transactionDate'),
    seller: party('seller', 'registeredName'),
    customer: party('customer', 'name'),
    netAfterCredits: money('netAfterCredits'),
    amountPaid: money('amountPaid'),
  );
}

/// A credit memo as drawn before it is issued: the web's
/// `buildCreditMemoMarkup`. The issued PDF always comes from the server,
/// which sets the number, the date and the VAT.
class CreditMemoPreviewData {
  const CreditMemoPreviewData({
    required this.kind,
    required this.reason,
    required this.quantity,
    required this.amount,
    required this.vat,
    this.source,
    this.line,
    this.invoiceNo = '',
    this.invoiceDate = '',
    this.issueDate = '',
    this.showBalance = true,
  });

  final CreditMemoSource? source;
  final InvoiceLine? line;

  /// The invoice's own number and date, shown while [source] is not loaded.
  final String invoiceNo;
  final String invoiceDate;
  final CreditKind kind;
  final String reason;

  /// The returned quantity with its unit; `0` for a price reduction.
  final String quantity;

  /// Cents, VAT included.
  final BigInt amount;
  final BigInt vat;

  /// `YYYY-MM-DD`, or empty while the memo is not posted.
  final String issueDate;

  /// A rejected memo leaves the invoice's balance alone, so shows none.
  final bool showBalance;

  /// The credit by tax class, as posting splits it
  /// (`taxSplitForReturnedLine`).
  List<(String, BigInt)> get taxRows {
    final type =
        line?.taxType ??
        (vat > BigInt.zero || line == null ? 'vatable' : 'vat_exempt');
    final vatable = type == 'vatable';
    final zeroRated = type == 'zero_rated';
    return [
      ('VATable amount credited', vatable ? amount - vat : BigInt.zero),
      ('VAT credited', vatable ? vat : BigInt.zero),
      (
        'VAT-exempt amount credited',
        vatable || zeroRated ? BigInt.zero : amount,
      ),
      ('Zero-rated amount credited', zeroRated ? amount : BigInt.zero),
    ];
  }

  BigInt? get resultingBalance =>
      showBalance ? source?.balanceAfter(amount) : null;
}

/// A document date as printed: `2026-12-01…` → `12/01/2026`, else empty.
String printedDate(String value) {
  final parts = RegExp(r'^(\d{4})-(\d{2})-(\d{2})').firstMatch(value);
  return parts == null ? '' : '${parts[2]}/${parts[3]}/${parts[1]}';
}
