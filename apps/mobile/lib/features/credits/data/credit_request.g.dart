// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'credit_request.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(creditRequestRepository)
const creditRequestRepositoryProvider = CreditRequestRepositoryProvider._();

final class CreditRequestRepositoryProvider
    extends
        $FunctionalProvider<
          CreditRequestRepository,
          CreditRequestRepository,
          CreditRequestRepository
        >
    with $Provider<CreditRequestRepository> {
  const CreditRequestRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'creditRequestRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$creditRequestRepositoryHash();

  @$internal
  @override
  $ProviderElement<CreditRequestRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  CreditRequestRepository create(Ref ref) {
    return creditRequestRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CreditRequestRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CreditRequestRepository>(value),
    );
  }
}

String _$creditRequestRepositoryHash() =>
    r'6a928f343803ad9571e494cb25fdb32fb8b38a8a';
