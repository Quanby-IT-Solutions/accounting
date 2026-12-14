// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'offline_draft.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(offlineDraftStore)
const offlineDraftStoreProvider = OfflineDraftStoreProvider._();

final class OfflineDraftStoreProvider
    extends
        $FunctionalProvider<
          OfflineDraftStore,
          OfflineDraftStore,
          OfflineDraftStore
        >
    with $Provider<OfflineDraftStore> {
  const OfflineDraftStoreProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'offlineDraftStoreProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlineDraftStoreHash();

  @$internal
  @override
  $ProviderElement<OfflineDraftStore> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  OfflineDraftStore create(Ref ref) {
    return offlineDraftStore(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(OfflineDraftStore value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<OfflineDraftStore>(value),
    );
  }
}

String _$offlineDraftStoreHash() => r'66947f16bf0fa4dfcbe997333b87b56bb2ff314e';

/// The cached customers of the current workspace, or an empty list.

@ProviderFor(offlineCustomers)
const offlineCustomersProvider = OfflineCustomersProvider._();

/// The cached customers of the current workspace, or an empty list.

final class OfflineCustomersProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<OfflineCustomer>>,
          List<OfflineCustomer>,
          FutureOr<List<OfflineCustomer>>
        >
    with
        $FutureModifier<List<OfflineCustomer>>,
        $FutureProvider<List<OfflineCustomer>> {
  /// The cached customers of the current workspace, or an empty list.
  const OfflineCustomersProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'offlineCustomersProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlineCustomersHash();

  @$internal
  @override
  $FutureProviderElement<List<OfflineCustomer>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<OfflineCustomer>> create(Ref ref) {
    return offlineCustomers(ref);
  }
}

String _$offlineCustomersHash() => r'c88ae73b9ee408df464581e5deb3441bef8ae24e';

/// The cached items of the current workspace, or an empty list.

@ProviderFor(offlineItems)
const offlineItemsProvider = OfflineItemsProvider._();

/// The cached items of the current workspace, or an empty list.

final class OfflineItemsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<OfflineItem>>,
          List<OfflineItem>,
          FutureOr<List<OfflineItem>>
        >
    with
        $FutureModifier<List<OfflineItem>>,
        $FutureProvider<List<OfflineItem>> {
  /// The cached items of the current workspace, or an empty list.
  const OfflineItemsProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'offlineItemsProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlineItemsHash();

  @$internal
  @override
  $FutureProviderElement<List<OfflineItem>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<OfflineItem>> create(Ref ref) {
    return offlineItems(ref);
  }
}

String _$offlineItemsHash() => r'c54ea4dbf18d47cc3bc076e606e543bb8be7ed5c';
