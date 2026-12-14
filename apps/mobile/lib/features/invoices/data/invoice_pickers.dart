import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';

/// INV-4 (M08): what the invoice's customer and item pickers offer, and how a
/// picked buyer behaves. Everything here comes from the SET-7 and SET-8 reads
/// (`GET /workspace-data/customers`, `GET /workspace-data/products-services`),
/// which the server already scopes to the current company.

/// The company's protected walk-in record (SET-7): offered first in every
/// search, and never edited from the invoice.
bool isWalkIn(Customer customer) => customer.protected && customer.walkIn;

/// The customers the picker offers: the protected walk-in first, then the
/// active customers in the server's order. Archived, draft and for-review
/// customers never appear.
List<Customer> pickableCustomers(List<Customer> all) => [
  ...all.where(isWalkIn),
  for (final customer in all)
    if (!isWalkIn(customer) && customer.active) customer,
];

/// [pickable] narrowed by [query] (name, customer number or TIN, any case).
/// The walk-in stays offered whatever the query (AC1).
List<Customer> searchCustomers(List<Customer> pickable, String query) {
  final q = query.trim().toLowerCase();
  if (q.isEmpty) return pickable;
  return [
    for (final customer in pickable)
      if (isWalkIn(customer) ||
          customer.name.toLowerCase().contains(q) ||
          customer.customerNo.toLowerCase().contains(q) ||
          customer.text('tin').toLowerCase().contains(q))
        customer,
  ];
}

/// The items the picker offers: SET-8's [sellableItems] (active, and of a
/// type the issuing scope allows), narrowed by [query] (name, SKU or
/// barcode, any case). INV-17: with a [documentType], only the items that
/// type takes ([itemMatchesDocumentType]), as the web's picker offers them.
List<CatalogItem> searchItems(
  Catalog catalog,
  String query, {
  InvoiceDocumentType? documentType,
}) {
  final q = query.trim().toLowerCase();
  return [
    for (final item in sellableItems(catalog))
      if ((documentType == null ||
              itemMatchesDocumentType(item, documentType)) &&
          (q.isEmpty ||
              item.name.toLowerCase().contains(q) ||
              item.sku.toLowerCase().contains(q) ||
              item.barcode.toLowerCase().contains(q)))
        item,
  ];
}

/// INV-17: the type the item picker filters by: the one picked, or, before
/// any was, the company's default once its issuing scope is known; `null`
/// (no filter) while it isn't.
InvoiceDocumentType? pickerDocumentType(
  Catalog catalog, {
  required InvoiceDocumentType current,
  required bool chosen,
}) {
  if (chosen) return current;
  if (catalog.issuingScope.isEmpty) return null;
  return defaultDocumentType(catalog.issuingScope);
}

/// How an item reads in the picker and on a line: SKU and the unit price
/// exactly as the server sent it, a decimal string (P05). Nothing is
/// rounded or recomputed on the phone.
String itemPriceLabel(CatalogItem item) {
  final sku = item.sku.isEmpty ? 'No SKU' : 'SKU ${item.sku}';
  final unit = item.unit.isEmpty ? '' : ' per ${item.unit}';
  return '$sku · ${item.unitPrice}$unit';
}

/// The text shown while no customer record is selected (AC2).
const noCustomerSelected = 'No customer selected';

/// The invoice's buyer: the typed name and, when one was picked, the
/// customer record it came from.
class BuyerPick {
  const BuyerPick({this.name = '', this.customer});

  /// The buyer name as shown in the field.
  final String name;

  /// The picked record, or `null`.
  final Customer? customer;

  /// The ID a draft would send, or `null`: never a hidden earlier pick.
  String? get customerId => customer?.id;

  /// The walk-in is protected: its name can't be edited on the invoice;
  /// clear it to type another buyer.
  bool get locked => customer != null && isWalkIn(customer!);

  /// The line under the buyer name.
  String get label => customer == null
      ? noCustomerSelected
      : '${customer!.customerNo} · ${customer!.type}';

  /// [picked] as the buyer, with its saved name.
  BuyerPick pick(Customer picked) =>
      BuyerPick(name: picked.name, customer: picked);

  /// The name typed by the user. Any change to the text drops the picked
  /// record, so the ID can't stay behind a different name (AC2).
  BuyerPick typed(String text) => text == name ? this : BuyerPick(name: text);

  /// No buyer.
  static const empty = BuyerPick();
}

/// How a free-text line reads under its description (INV-11 AC1).
const freeTextLineLabel = 'Free text \u00b7 not a catalog item';

/// One invoice line picked from the catalog (INV-4), with the quantity and
/// unit price typed on the editor (INV-5). Both stay the strings the user
/// typed: the server accepts or refuses them, and prices the line (P05).
///
/// INV-11: a free-text line has no catalog record (an empty item ID), so it
/// is sent with no `productServiceId`.
class LinePick {
  const LinePick(
    this.item, {
    this.quantity = '1',
    String? unitPrice,
    this.taxConfigId,
    this.discountAmount = '',
    this.vatInclusive = true,
    this.carry = const {},
  }) : _unitPrice = unitPrice;

  /// A typed line that is not a catalog item. Nothing is saved to the
  /// catalog for it.
  factory LinePick.freeText({
    required String description,
    String unit = '',
    String unitPrice = '',
  }) => LinePick(
    CatalogItem({
      'id': '',
      'name': description.trim(),
      'unit': unit.trim(),
      'unitPrice': unitPrice.trim(),
    }),
  );

  final CatalogItem item;

  /// The quantity as typed; a new line starts at 1.
  final String quantity;
  final String? _unitPrice;

  /// INV-9: the tax treatment picked (a `tax_configurations` ID), or `null`
  /// to leave it to the server's item setting.
  final String? taxConfigId;

  /// INV-9: the ordinary discount as typed; empty for none.
  final String discountAmount;

  /// INV-9: whether the unit price includes VAT (a new line does).
  final bool vatInclusive;

  /// INV-16: facts of a saved line the phone does not show (for example
  /// `excludeFromStatutoryBenefit`), sent back as saved so a save can't drop
  /// them. Empty for a new line.
  final Map<String, Object?> carry;

  /// The unit price as typed; a new line starts at the item's saved price.
  String get unitPrice => _unitPrice ?? item.unitPrice;

  String get itemId => item.id;
  String get label => item.name;

  /// Whether this line is free text (no catalog record).
  bool get isFreeText => item.id.isEmpty;
  String get detail => isFreeText ? freeTextLineLabel : itemPriceLabel(item);

  LinePick _copy({
    String? quantity,
    String? unitPrice,
    String? Function()? taxConfigId,
    String? discountAmount,
    bool? vatInclusive,
  }) => LinePick(
    item,
    quantity: quantity ?? this.quantity,
    unitPrice: unitPrice ?? this.unitPrice,
    taxConfigId: taxConfigId != null ? taxConfigId() : this.taxConfigId,
    discountAmount: discountAmount ?? this.discountAmount,
    vatInclusive: vatInclusive ?? this.vatInclusive,
    carry: carry,
  );

  LinePick withQuantity(String value) => _copy(quantity: value);

  LinePick withUnitPrice(String value) => _copy(unitPrice: value);

  LinePick withTaxConfig(String? id) => _copy(taxConfigId: () => id);

  LinePick withDiscount(String value) => _copy(discountAmount: value);

  LinePick withVatInclusive(bool value) => _copy(vatInclusive: value);
}

/// Whether [a] and [b] are the same workspace context: same user, company,
/// branch and context generation. Anything else is a switch (P03): an open
/// picker closes and what it loaded is dropped.
bool sameWorkspace(Workspace? a, Workspace? b) {
  if (identical(a, b)) return true;
  if (a == null || b == null) return false;
  return a.userId == b.userId &&
      a.companyId == b.companyId &&
      a.branchId == b.branchId &&
      a.generation == b.generation;
}
