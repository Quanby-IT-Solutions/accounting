// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'access_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(accessRepository)
const accessRepositoryProvider = AccessRepositoryProvider._();

final class AccessRepositoryProvider
    extends
        $FunctionalProvider<
          AccessRepository,
          AccessRepository,
          AccessRepository
        >
    with $Provider<AccessRepository> {
  const AccessRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'accessRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$accessRepositoryHash();

  @$internal
  @override
  $ProviderElement<AccessRepository> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  AccessRepository create(Ref ref) {
    return accessRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(AccessRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<AccessRepository>(value),
    );
  }
}

String _$accessRepositoryHash() => r'a74eef14e4d20b04bbbb104778d7df43a674a2d2';

/// The current workspace's access, or `null` while no workspace is resolved.
/// Refetched for every new workspace. `ref.invalidate(accessProvider)` re-reads
/// it in place, keeping the previous value visible while it loads (the
/// "refreshing" state); the shell does so on resume and on a tab change.

@ProviderFor(access)
const accessProvider = AccessProvider._();

/// The current workspace's access, or `null` while no workspace is resolved.
/// Refetched for every new workspace. `ref.invalidate(accessProvider)` re-reads
/// it in place, keeping the previous value visible while it loads (the
/// "refreshing" state); the shell does so on resume and on a tab change.

final class AccessProvider
    extends $FunctionalProvider<AsyncValue<Access?>, Access?, FutureOr<Access?>>
    with $FutureModifier<Access?>, $FutureProvider<Access?> {
  /// The current workspace's access, or `null` while no workspace is resolved.
  /// Refetched for every new workspace. `ref.invalidate(accessProvider)` re-reads
  /// it in place, keeping the previous value visible while it loads (the
  /// "refreshing" state); the shell does so on resume and on a tab change.
  const AccessProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'accessProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$accessHash();

  @$internal
  @override
  $FutureProviderElement<Access?> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<Access?> create(Ref ref) {
    return access(ref);
  }
}

String _$accessHash() => r'3d550df5eec865a4b5212967cfb621cf03147528';
