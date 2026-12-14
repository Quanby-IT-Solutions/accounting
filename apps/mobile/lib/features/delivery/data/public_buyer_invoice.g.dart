// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'public_buyer_invoice.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// A client for the public buyer endpoints only: no cookie jar, no workspace
/// headers, no idempotency or session interceptors. A signed-in staff
/// session is never sent with a buyer token, and the answer is never tied to
/// a workspace (AC1).

@ProviderFor(publicBuyerDio)
const publicBuyerDioProvider = PublicBuyerDioProvider._();

/// A client for the public buyer endpoints only: no cookie jar, no workspace
/// headers, no idempotency or session interceptors. A signed-in staff
/// session is never sent with a buyer token, and the answer is never tied to
/// a workspace (AC1).

final class PublicBuyerDioProvider extends $FunctionalProvider<Dio, Dio, Dio>
    with $Provider<Dio> {
  /// A client for the public buyer endpoints only: no cookie jar, no workspace
  /// headers, no idempotency or session interceptors. A signed-in staff
  /// session is never sent with a buyer token, and the answer is never tied to
  /// a workspace (AC1).
  const PublicBuyerDioProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'publicBuyerDioProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$publicBuyerDioHash();

  @$internal
  @override
  $ProviderElement<Dio> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  Dio create(Ref ref) {
    return publicBuyerDio(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(Dio value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<Dio>(value),
    );
  }
}

String _$publicBuyerDioHash() => r'2c4de4b87e6620c5e3ed9ec5fe02d5b0f6021e51';

@ProviderFor(publicBuyerRepository)
const publicBuyerRepositoryProvider = PublicBuyerRepositoryProvider._();

final class PublicBuyerRepositoryProvider
    extends
        $FunctionalProvider<
          PublicBuyerRepository,
          PublicBuyerRepository,
          PublicBuyerRepository
        >
    with $Provider<PublicBuyerRepository> {
  const PublicBuyerRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'publicBuyerRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$publicBuyerRepositoryHash();

  @$internal
  @override
  $ProviderElement<PublicBuyerRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  PublicBuyerRepository create(Ref ref) {
    return publicBuyerRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(PublicBuyerRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<PublicBuyerRepository>(value),
    );
  }
}

String _$publicBuyerRepositoryHash() =>
    r'3d9ef46641777ae85576a2168eea97009b22b4b2';
