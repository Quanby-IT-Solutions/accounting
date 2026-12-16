import 'package:dio/dio.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

/// RON-308: a buyer typed on an invoice is matched with a saved customer, or
/// saved as one, before the invoice is sent, as the web does
/// (`resolveCustomerForSubmit`). RON-405: a cash sale may have no buyer.

/// RON-405: what a cash sale's buyer needs, the web's words.
const buyerOptionalHelpText =
    'Leave these blank if the buyer gives no details. A VAT-registered buyer '
    'needs all three on a sale of \u20b11,000 or more.';

/// What a charge sale's buyer needs, the web's words.
const buyerRequiredHelpText =
    'Choose a saved customer to fill their TIN and address, or enter a name '
    'manually.';

const chargeNeedsCustomerText = 'Choose or enter a customer for a charge sale.';

const buyerNameMissingText =
    'Enter the registered name for this TIN or address, or clear them.';

const buyerIsWalkInText =
    'Enter the buyer\u2019s registered name. If the buyer gives no details on a '
    'cash sale, leave the name, TIN and address blank.';

/// RON-405: why an invoice can't be saved for [buyer], in the web's order and
/// words, or `null`.
String? buyerRefusal(BuyerPick buyer, SaleType saleType) {
  if (buyer.customer != null) return null;
  if (isAutomaticWalkIn(buyer.name)) return buyerIsWalkInText;
  if (buyer.name.trim().isNotEmpty) return null;
  if (buyer.tin.trim().isNotEmpty || buyer.address.trim().isNotEmpty) {
    return buyerNameMissingText;
  }
  return saleType == SaleType.charge ? chargeNeedsCustomerText : null;
}

/// The web's words when saved customers carry the typed name but none fits.
const ambiguousBuyerText =
    'Choose a matching active customer from the directory, or use a distinct '
    'name for a new customer. Review the saved TIN and address if they differ.';

/// The note on a customer saved from an invoice, the web's words.
const manualCustomerNote = 'Created from Sales Invoice manual customer entry.';

class AmbiguousBuyer implements Exception {
  const AmbiguousBuyer();
}

String _text(String value) => value.trim().toLowerCase();

String _tin(String value) {
  final text = _text(value);
  return RegExp(r'^[\d\s-]+$').hasMatch(text)
      ? text.replaceAll(RegExp(r'\D'), '')
      : text;
}

/// The web's `findInvoiceCustomerForSubmit`: the one active, unblocked
/// customer whose name or number is the typed one and whose TIN and address
/// agree with any typed. Customers with that name of which none, or more
/// than one, fits make the buyer ambiguous.
({Customer? customer, bool ambiguous}) matchTypedBuyer(
  BuyerPick buyer,
  List<Customer> customers,
) {
  final name = _text(buyer.name);
  if (name.isEmpty) return (customer: null, ambiguous: false);
  final named = [
    for (final customer in customers)
      if (_text(customer.name) == name || _text(customer.customerNo) == name)
        customer,
  ];
  final matching = [
    for (final customer in named)
      if (_text(customer.status) == 'active' &&
          _text(customer.arStatus) != 'blocked' &&
          (_text(buyer.tin).isEmpty ||
              _tin(buyer.tin) == _tin(customer.text('tin'))) &&
          (_text(buyer.address).isEmpty ||
              _text(buyer.address) == _text(customer.text('address'))))
        customer,
  ];
  if (matching.length == 1) {
    return (customer: matching.single, ambiguous: false);
  }
  return (customer: null, ambiguous: named.isNotEmpty);
}

/// The record the web saves for a typed buyer. TIN and address are optional on
/// an invoice, and only the `Walk-in` type may go without them.
Map<String, Object?> manualCustomerDraft(BuyerPick buyer, String customerNo) =>
    {
      'status': 'Active',
      'customerNo': customerNo,
      'type': buyer.tin.trim().isNotEmpty && buyer.address.trim().isNotEmpty
          ? 'Company'
          : 'Walk-in',
      'name': buyer.name.trim(),
      'tin': buyer.tin.trim(),
      'email': '',
      'phone': '',
      'address': buyer.address.trim(),
      'creditLimit': '0.00',
      'arStatus': 'Cash Only',
      'isProtected': 'No',
      'notes': manualCustomerNote,
    };

/// The notes the web sends with an invoice: the typed ones, then who it was
/// sold to, with the TIN and business address when there are any. A line the
/// notes already hold is not added again.
String invoiceNotes(String notes, BuyerPick buyer) {
  final name = buyer.name.trim();
  if (name.isEmpty) return notes.trim();
  final tin = (buyer.customer?.text('tin') ?? buyer.tin).trim();
  final address = (buyer.customer?.text('address') ?? buyer.address).trim();
  final held = {for (final line in notes.split('\n')) line.trim()};
  return [
    notes.trim(),
    for (final line in [
      'Sold to: $name',
      if (tin.isNotEmpty) 'TIN: $tin',
      if (address.isNotEmpty) 'Business address: $address',
    ])
      if (!held.contains(line)) line,
  ].where((line) => line.isNotEmpty).join('\n');
}

/// Finds or saves the customer for a typed buyer. The customers are read
/// fresh before anything is created, and the same buyer keeps its customer
/// number and idempotency key until it is found, so a lost answer or a second
/// tap never makes a second record.
class BuyerResolver {
  BuyerResolver({
    required Future<List<Customer>> Function() load,
    required Future<void> Function(Map<String, Object?> draft, String key) save,
    DateTime Function()? clock,
  }) : _load = load,
       _save = save,
       _clock = clock ?? DateTime.now;

  final Future<List<Customer>> Function() _load;
  final Future<void> Function(Map<String, Object?> draft, String key) _save;
  final DateTime Function() _clock;

  ({String identity, String customerNo, String key})? _pending;

  /// [scope] is the company: an unfinished customer of one is never carried
  /// into another. Throws [AmbiguousBuyer], [CustomerRefused], a [DioException] (refusal
  /// or lost answer) or [MalformedCustomers].
  ///
  /// [ids] fixes the number and key a new customer gets (an offline draft
  /// keeps them with its payload, so a later sync finds the same record).
  Future<Customer> resolve(
    BuyerPick buyer, {
    String scope = '',
    ({String customerNo, String key})? ids,
  }) async {
    final identity = [
      scope,
      buyer.name,
      buyer.tin,
      buyer.address,
    ].map((value) => value.trim()).join('\n');
    var pending = ids != null
        ? (identity: identity, customerNo: ids.customerNo, key: ids.key)
        : _pending?.identity == identity
        ? _pending
        : null;
    final customers = await _load();
    if (pending != null) {
      for (final customer in customers) {
        if (customer.customerNo == pending.customerNo) return customer;
      }
    }
    final match = matchTypedBuyer(buyer, customers);
    if (match.customer != null) return match.customer!;
    if (match.ambiguous) throw const AmbiguousBuyer();
    pending ??= (
      identity: identity,
      customerNo: 'MAN-${_clock().millisecondsSinceEpoch}',
      key: newIdempotencyKey(),
    );
    _pending = pending;
    try {
      await _save(manualCustomerDraft(buyer, pending.customerNo), pending.key);
    } on DioException catch (error) {
      final refused = customerRefusalOf(error);
      if (refused != null) throw refused;
      rethrow;
    }
    for (final customer in await _load()) {
      if (customer.customerNo == pending.customerNo) return customer;
    }
    throw const MalformedCustomers();
  }
}
