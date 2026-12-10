// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_tax.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(invoiceTaxRepository)
const invoiceTaxRepositoryProvider = InvoiceTaxRepositoryProvider._();

final class InvoiceTaxRepositoryProvider
    extends
        $FunctionalProvider<
          InvoiceTaxRepository,
          InvoiceTaxRepository,
          InvoiceTaxRepository
        >
    with $Provider<InvoiceTaxRepository> {
  const InvoiceTaxRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'invoiceTaxRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceTaxRepositoryHash();

  @$internal
  @override
  $ProviderElement<InvoiceTaxRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  InvoiceTaxRepository create(Ref ref) {
    return invoiceTaxRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(InvoiceTaxRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<InvoiceTaxRepository>(value),
    );
  }
}

String _$invoiceTaxRepositoryHash() =>
    r'1c37b410a114a52d1d28571ad910c81f9e41b76a';

/// The current company's tax treatments. A switch starts from loading, so
/// another company's treatments are never offered (P03).

@ProviderFor(invoiceTaxOptions)
const invoiceTaxOptionsProvider = InvoiceTaxOptionsProvider._();

/// The current company's tax treatments. A switch starts from loading, so
/// another company's treatments are never offered (P03).

final class InvoiceTaxOptionsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<TaxOption>>,
          List<TaxOption>,
          FutureOr<List<TaxOption>>
        >
    with $FutureModifier<List<TaxOption>>, $FutureProvider<List<TaxOption>> {
  /// The current company's tax treatments. A switch starts from loading, so
  /// another company's treatments are never offered (P03).
  const InvoiceTaxOptionsProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'invoiceTaxOptionsProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$invoiceTaxOptionsHash();

  @$internal
  @override
  $FutureProviderElement<List<TaxOption>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<TaxOption>> create(Ref ref) {
    return invoiceTaxOptions(ref);
  }
}

String _$invoiceTaxOptionsHash() => r'35503f493580264da1591b83ca15adfc2f671c85';
