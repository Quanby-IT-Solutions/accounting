// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'offline_reconciliation.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(offlineReconciliationRepository)
const offlineReconciliationRepositoryProvider =
    OfflineReconciliationRepositoryProvider._();

final class OfflineReconciliationRepositoryProvider
    extends
        $FunctionalProvider<
          OfflineReconciliationRepository,
          OfflineReconciliationRepository,
          OfflineReconciliationRepository
        >
    with $Provider<OfflineReconciliationRepository> {
  const OfflineReconciliationRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'offlineReconciliationRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlineReconciliationRepositoryHash();

  @$internal
  @override
  $ProviderElement<OfflineReconciliationRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  OfflineReconciliationRepository create(Ref ref) {
    return offlineReconciliationRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(OfflineReconciliationRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<OfflineReconciliationRepository>(
        value,
      ),
    );
  }
}

String _$offlineReconciliationRepositoryHash() =>
    r'410b96a628a6bb5259dbbc530f352952ab850602';
