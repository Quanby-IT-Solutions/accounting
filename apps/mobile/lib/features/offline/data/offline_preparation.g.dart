// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'offline_preparation.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(offlinePreparationRepository)
const offlinePreparationRepositoryProvider =
    OfflinePreparationRepositoryProvider._();

final class OfflinePreparationRepositoryProvider
    extends
        $FunctionalProvider<
          OfflinePreparationRepository,
          OfflinePreparationRepository,
          OfflinePreparationRepository
        >
    with $Provider<OfflinePreparationRepository> {
  const OfflinePreparationRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'offlinePreparationRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlinePreparationRepositoryHash();

  @$internal
  @override
  $ProviderElement<OfflinePreparationRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  OfflinePreparationRepository create(Ref ref) {
    return offlinePreparationRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(OfflinePreparationRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<OfflinePreparationRepository>(value),
    );
  }
}

String _$offlinePreparationRepositoryHash() =>
    r'ae68f47bf8443227342e606b0ea523aad64ed9a9';

@ProviderFor(preparedSnapshotStore)
const preparedSnapshotStoreProvider = PreparedSnapshotStoreProvider._();

final class PreparedSnapshotStoreProvider
    extends
        $FunctionalProvider<
          PreparedSnapshotStore,
          PreparedSnapshotStore,
          PreparedSnapshotStore
        >
    with $Provider<PreparedSnapshotStore> {
  const PreparedSnapshotStoreProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'preparedSnapshotStoreProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$preparedSnapshotStoreHash();

  @$internal
  @override
  $ProviderElement<PreparedSnapshotStore> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  PreparedSnapshotStore create(Ref ref) {
    return preparedSnapshotStore(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(PreparedSnapshotStore value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<PreparedSnapshotStore>(value),
    );
  }
}

String _$preparedSnapshotStoreHash() =>
    r'49c891f3e6caad83faef29fca0f04e5d1e543a8c';
