// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'credit_history.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(creditHistoryRepository)
const creditHistoryRepositoryProvider = CreditHistoryRepositoryProvider._();

final class CreditHistoryRepositoryProvider
    extends
        $FunctionalProvider<
          CreditHistoryRepository,
          CreditHistoryRepository,
          CreditHistoryRepository
        >
    with $Provider<CreditHistoryRepository> {
  const CreditHistoryRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'creditHistoryRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$creditHistoryRepositoryHash();

  @$internal
  @override
  $ProviderElement<CreditHistoryRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  CreditHistoryRepository create(Ref ref) {
    return creditHistoryRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CreditHistoryRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CreditHistoryRepository>(value),
    );
  }
}

String _$creditHistoryRepositoryHash() =>
    r'ea2e259922cd818d7dcb7ff092a02103b8fa28f5';
