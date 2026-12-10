// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'products_services_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The current workspace's catalog, fresh from the server. A switch starts
/// from loading, so another company's items are never shown (P03).

@ProviderFor(catalog)
const catalogProvider = CatalogProvider._();

/// The current workspace's catalog, fresh from the server. A switch starts
/// from loading, so another company's items are never shown (P03).

final class CatalogProvider
    extends $FunctionalProvider<AsyncValue<Catalog>, Catalog, FutureOr<Catalog>>
    with $FutureModifier<Catalog>, $FutureProvider<Catalog> {
  /// The current workspace's catalog, fresh from the server. A switch starts
  /// from loading, so another company's items are never shown (P03).
  const CatalogProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'catalogProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$catalogHash();

  @$internal
  @override
  $FutureProviderElement<Catalog> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<Catalog> create(Ref ref) {
    return catalog(ref);
  }
}

String _$catalogHash() => r'c571e4c2074c402f0161be114a1dca0409b7eab2';
