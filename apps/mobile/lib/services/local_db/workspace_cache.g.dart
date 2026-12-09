// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'workspace_cache.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The cache store. Overridden in main.dart with the instance started there.

@ProviderFor(workspaceCacheStore)
const workspaceCacheStoreProvider = WorkspaceCacheStoreProvider._();

/// The cache store. Overridden in main.dart with the instance started there.

final class WorkspaceCacheStoreProvider
    extends
        $FunctionalProvider<
          WorkspaceCacheStore,
          WorkspaceCacheStore,
          WorkspaceCacheStore
        >
    with $Provider<WorkspaceCacheStore> {
  /// The cache store. Overridden in main.dart with the instance started there.
  const WorkspaceCacheStoreProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'workspaceCacheStoreProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$workspaceCacheStoreHash();

  @$internal
  @override
  $ProviderElement<WorkspaceCacheStore> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  WorkspaceCacheStore create(Ref ref) {
    return workspaceCacheStore(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(WorkspaceCacheStore value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<WorkspaceCacheStore>(value),
    );
  }
}

String _$workspaceCacheStoreHash() =>
    r'2d670d76e15fa0c89f91fd8673bf750ded4a2699';

/// The purge service. main.dart overrides it with the real one; unit tests
/// that do not touch the cache get the inactive one.

@ProviderFor(workspacePurge)
const workspacePurgeProvider = WorkspacePurgeProvider._();

/// The purge service. main.dart overrides it with the real one; unit tests
/// that do not touch the cache get the inactive one.

final class WorkspacePurgeProvider
    extends $FunctionalProvider<WorkspacePurge, WorkspacePurge, WorkspacePurge>
    with $Provider<WorkspacePurge> {
  /// The purge service. main.dart overrides it with the real one; unit tests
  /// that do not touch the cache get the inactive one.
  const WorkspacePurgeProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'workspacePurgeProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$workspacePurgeHash();

  @$internal
  @override
  $ProviderElement<WorkspacePurge> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  WorkspacePurge create(Ref ref) {
    return workspacePurge(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(WorkspacePurge value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<WorkspacePurge>(value),
    );
  }
}

String _$workspacePurgeHash() => r'646bb9cb9344fdf014179d97bef55cb0bd76a66e';
