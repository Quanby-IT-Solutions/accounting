// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'refund_request.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(refundRequestRepository)
const refundRequestRepositoryProvider = RefundRequestRepositoryProvider._();

final class RefundRequestRepositoryProvider
    extends
        $FunctionalProvider<
          RefundRequestRepository,
          RefundRequestRepository,
          RefundRequestRepository
        >
    with $Provider<RefundRequestRepository> {
  const RefundRequestRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'refundRequestRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$refundRequestRepositoryHash();

  @$internal
  @override
  $ProviderElement<RefundRequestRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  RefundRequestRepository create(Ref ref) {
    return refundRequestRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(RefundRequestRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<RefundRequestRepository>(value),
    );
  }
}

String _$refundRequestRepositoryHash() =>
    r'65482ad90a9d644c63ee011cea7772d2dbb6402f';
