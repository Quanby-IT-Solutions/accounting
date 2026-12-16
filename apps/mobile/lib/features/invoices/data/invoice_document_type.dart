import 'package:mobile/features/setup/data/products_services.dart';

/// INV-17: the invoice types the web editor offers
/// (`invoiceDocumentTypeOptions` in the web's sales-invoice page), with its
/// labels and help. The server keeps the type as `documentType`
/// (`InvoiceDocumentTypeSchema`); it decides the heading printed and the
/// document series.
enum InvoiceDocumentType {
  salesInvoice(
    'sales_invoice',
    'Sales Invoice',
    'For goods and merchandise sales.',
  ),
  serviceInvoice(
    'service_invoice',
    'Service Invoice',
    'For rendered services and professional fees.',
  ),
  commercialInvoice(
    'commercial_invoice',
    'Commercial Invoice',
    'For commercial sales. Prints COMMERCIAL above INVOICE.',
  );

  const InvoiceDocumentType(this.wire, this.label, this.description);

  /// The `documentType` value sent.
  final String wire;
  final String label;
  final String description;

  /// The type [value] names; anything else is a sales invoice, as the web
  /// reads a saved invoice (`buildFormFromInvoice`).
  static InvoiceDocumentType fromWire(Object? value) {
    for (final type in values) {
      if (type.wire == value) return type;
    }
    return salesInvoice;
  }
}

/// The help under the type, as the web words it.
const documentTypeHelpText =
    'This prints as the prominent invoice heading and determines the '
    'document series.';

/// The types a company's issuing scope allows, as the web filters them
/// (`allowedDocumentTypes`): goods and services may use every type, goods
/// only a sales or commercial invoice, services only a service invoice. A
/// historical record may record any type. An unknown scope allows none, so
/// nothing is offered until the server says.
List<InvoiceDocumentType> allowedDocumentTypes(
  String issuingScope, {
  bool historical = false,
}) => [
  for (final type in InvoiceDocumentType.values)
    if (historical ||
        issuingScope == 'goods_and_services' ||
        (issuingScope == 'goods_only' &&
            type != InvoiceDocumentType.serviceInvoice) ||
        (issuingScope == 'services_only' &&
            type == InvoiceDocumentType.serviceInvoice))
      type,
];

/// The type a new invoice starts with for [issuingScope] (the web's
/// `openCreateDialog`): a service invoice for a services-only company,
/// otherwise a sales invoice.
InvoiceDocumentType defaultDocumentType(String issuingScope) =>
    issuingScope == 'services_only'
    ? InvoiceDocumentType.serviceInvoice
    : InvoiceDocumentType.salesInvoice;

/// Whether a catalog item of [item]'s type may be a line of a [type]
/// invoice (the web's `itemMatchesDocumentType`): a service invoice takes
/// services and fees; a sales or commercial invoice takes products and
/// fees.
bool itemMatchesDocumentType(CatalogItem item, InvoiceDocumentType type) {
  final itemType = item.type.trim().toLowerCase();
  return type == InvoiceDocumentType.serviceInvoice
      ? itemType == 'service' || itemType == 'fee'
      : itemType == 'product' || itemType == 'fee';
}
