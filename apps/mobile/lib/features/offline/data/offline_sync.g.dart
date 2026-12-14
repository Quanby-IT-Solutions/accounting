// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'offline_sync.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(offlineSyncRepository)
const offlineSyncRepositoryProvider = OfflineSyncRepositoryProvider._();

final class OfflineSyncRepositoryProvider
    extends
        $FunctionalProvider<
          OfflineSyncRepository,
          OfflineSyncRepository,
          OfflineSyncRepository
        >
    with $Provider<OfflineSyncRepository> {
  const OfflineSyncRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'offlineSyncRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlineSyncRepositoryHash();

  @$internal
  @override
  $ProviderElement<OfflineSyncRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  OfflineSyncRepository create(Ref ref) {
    return offlineSyncRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(OfflineSyncRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<OfflineSyncRepository>(value),
    );
  }
}

String _$offlineSyncRepositoryHash() =>
    r'de2fdb8fdfcc2d696613cac8f81bbce4ce6f8e4b';

/// Foreground sync (OFF-3, F6, RF-5): only the signed-in user's drafts of
/// the current company and branch, in capture order, each its original
/// operation. Never background, never another context's (AC3). In "All
/// branches" it covers every branch of that company: each draft carries its
/// own branch in its payload, which the server accepts from an
/// administrator's `x-workspace-branch-id: all` and checks itself.

@ProviderFor(OfflineSync)
const offlineSyncProvider = OfflineSyncProvider._();

/// Foreground sync (OFF-3, F6, RF-5): only the signed-in user's drafts of
/// the current company and branch, in capture order, each its original
/// operation. Never background, never another context's (AC3). In "All
/// branches" it covers every branch of that company: each draft carries its
/// own branch in its payload, which the server accepts from an
/// administrator's `x-workspace-branch-id: all` and checks itself.
final class OfflineSyncProvider
    extends $NotifierProvider<OfflineSync, OfflineSyncState> {
  /// Foreground sync (OFF-3, F6, RF-5): only the signed-in user's drafts of
  /// the current company and branch, in capture order, each its original
  /// operation. Never background, never another context's (AC3). In "All
  /// branches" it covers every branch of that company: each draft carries its
  /// own branch in its payload, which the server accepts from an
  /// administrator's `x-workspace-branch-id: all` and checks itself.
  const OfflineSyncProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'offlineSyncProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlineSyncHash();

  @$internal
  @override
  OfflineSync create() => OfflineSync();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(OfflineSyncState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<OfflineSyncState>(value),
    );
  }
}

String _$offlineSyncHash() => r'968583cbec16c8b4d3a6cf0e6c9a1350cd862618';

/// Foreground sync (OFF-3, F6, RF-5): only the signed-in user's drafts of
/// the current company and branch, in capture order, each its original
/// operation. Never background, never another context's (AC3). In "All
/// branches" it covers every branch of that company: each draft carries its
/// own branch in its payload, which the server accepts from an
/// administrator's `x-workspace-branch-id: all` and checks itself.

abstract class _$OfflineSync extends $Notifier<OfflineSyncState> {
  OfflineSyncState build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<OfflineSyncState, OfflineSyncState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<OfflineSyncState, OfflineSyncState>,
              OfflineSyncState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
