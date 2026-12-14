// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_editor_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The current seller's invoice template (INV-5 AC1): `vat_invoice`, or
/// `non_vat_invoice` for a non-VAT seller. A switch starts from loading, so
/// another seller's branding is never shown (P03).

@ProviderFor(invoiceTemplate)
const invoiceTemplateProvider = InvoiceTemplateProvider._();

/// The current seller's invoice template (INV-5 AC1): `vat_invoice`, or
/// `non_vat_invoice` for a non-VAT seller. A switch starts from loading, so
/// another seller's branding is never shown (P03).

final class InvoiceTemplateProvider
    extends
        $FunctionalProvider<
          AsyncValue<InvoiceTemplate>,
          InvoiceTemplate,
          FutureOr<InvoiceTemplate>
        >
    with $FutureModifier<InvoiceTemplate>, $FutureProvider<InvoiceTemplate> {
  /// The current seller's invoice template (INV-5 AC1): `vat_invoice`, or
  /// `non_vat_invoice` for a non-VAT seller. A switch starts from loading, so
  /// another seller's branding is never shown (P03).
  const InvoiceTemplateProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'invoiceTemplateProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceTemplateHash();

  @$internal
  @override
  $FutureProviderElement<InvoiceTemplate> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<InvoiceTemplate> create(Ref ref) {
    return invoiceTemplate(ref);
  }
}

String _$invoiceTemplateHash() => r'332636c62000e60ca7e313e4c1bddd4f4b7b7119';
