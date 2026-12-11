// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'buyer_link.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(buyerLinkRepository)
const buyerLinkRepositoryProvider = BuyerLinkRepositoryProvider._();

final class BuyerLinkRepositoryProvider
    extends
        $FunctionalProvider<
          BuyerLinkRepository,
          BuyerLinkRepository,
          BuyerLinkRepository
        >
    with $Provider<BuyerLinkRepository> {
  const BuyerLinkRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'buyerLinkRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$buyerLinkRepositoryHash();

  @$internal
  @override
  $ProviderElement<BuyerLinkRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  BuyerLinkRepository create(Ref ref) {
    return buyerLinkRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(BuyerLinkRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<BuyerLinkRepository>(value),
    );
  }
}

String _$buyerLinkRepositoryHash() =>
    r'a42a609c183155c4e021d13cdbed70f08a482ba2';

@ProviderFor(buyerLinkSharer)
const buyerLinkSharerProvider = BuyerLinkSharerProvider._();

final class BuyerLinkSharerProvider
    extends
        $FunctionalProvider<BuyerLinkSharer, BuyerLinkSharer, BuyerLinkSharer>
    with $Provider<BuyerLinkSharer> {
  const BuyerLinkSharerProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'buyerLinkSharerProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$buyerLinkSharerHash();

  @$internal
  @override
  $ProviderElement<BuyerLinkSharer> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  BuyerLinkSharer create(Ref ref) {
    return buyerLinkSharer(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(BuyerLinkSharer value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<BuyerLinkSharer>(value),
    );
  }
}

String _$buyerLinkSharerHash() => r'a2cabe8fa47602c6abd33b866a94cab2d7ce58a8';
