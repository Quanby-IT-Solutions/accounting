// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'buyer_delivery.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(buyerDeliveryRepository)
const buyerDeliveryRepositoryProvider = BuyerDeliveryRepositoryProvider._();

final class BuyerDeliveryRepositoryProvider
    extends
        $FunctionalProvider<
          BuyerDeliveryRepository,
          BuyerDeliveryRepository,
          BuyerDeliveryRepository
        >
    with $Provider<BuyerDeliveryRepository> {
  const BuyerDeliveryRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'buyerDeliveryRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$buyerDeliveryRepositoryHash();

  @$internal
  @override
  $ProviderElement<BuyerDeliveryRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  BuyerDeliveryRepository create(Ref ref) {
    return buyerDeliveryRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(BuyerDeliveryRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<BuyerDeliveryRepository>(value),
    );
  }
}

String _$buyerDeliveryRepositoryHash() =>
    r'b96ad9110baa3a9b6e1859bf7d09aec169389d7c';
