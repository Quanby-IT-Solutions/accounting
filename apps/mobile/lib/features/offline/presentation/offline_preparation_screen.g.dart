// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'offline_preparation_screen.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The current workspace's offline lease, checked now (expired is deleted).

@ProviderFor(offlineLease)
const offlineLeaseProvider = OfflineLeaseProvider._();

/// The current workspace's offline lease, checked now (expired is deleted).

final class OfflineLeaseProvider
    extends
        $FunctionalProvider<
          AsyncValue<LeaseCheck>,
          LeaseCheck,
          FutureOr<LeaseCheck>
        >
    with $FutureModifier<LeaseCheck>, $FutureProvider<LeaseCheck> {
  /// The current workspace's offline lease, checked now (expired is deleted).
  const OfflineLeaseProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'offlineLeaseProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlineLeaseHash();

  @$internal
  @override
  $FutureProviderElement<LeaseCheck> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<LeaseCheck> create(Ref ref) {
    return offlineLease(ref);
  }
}

String _$offlineLeaseHash() => r'b5379aa557b1dce8db85c14f1ff8913c71a56703';

/// Whether offline capture (OFF-2) may start now: prepared, and in "All
/// branches" only while the server can't be reached (online, creating stays
/// off there, P04).

@ProviderFor(offlineCaptureReady)
const offlineCaptureReadyProvider = OfflineCaptureReadyProvider._();

/// Whether offline capture (OFF-2) may start now: prepared, and in "All
/// branches" only while the server can't be reached (online, creating stays
/// off there, P04).

final class OfflineCaptureReadyProvider
    extends $FunctionalProvider<bool, bool, bool>
    with $Provider<bool> {
  /// Whether offline capture (OFF-2) may start now: prepared, and in "All
  /// branches" only while the server can't be reached (online, creating stays
  /// off there, P04).
  const OfflineCaptureReadyProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'offlineCaptureReadyProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlineCaptureReadyHash();

  @$internal
  @override
  $ProviderElement<bool> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  bool create(Ref ref) {
    return offlineCaptureReady(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(bool value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<bool>(value),
    );
  }
}

String _$offlineCaptureReadyHash() =>
    r'fb723ce69a62231bb3743dd16c6ddea49c46dacd';

/// Prepares the current workspace online (AC1): `GET /offline/prepare`, then
/// the answer is stored as this context's `prepared_snapshot` only when it
/// names exactly this user, company and concrete branch.

@ProviderFor(OfflinePreparation)
const offlinePreparationProvider = OfflinePreparationProvider._();

/// Prepares the current workspace online (AC1): `GET /offline/prepare`, then
/// the answer is stored as this context's `prepared_snapshot` only when it
/// names exactly this user, company and concrete branch.
final class OfflinePreparationProvider
    extends $NotifierProvider<OfflinePreparation, OfflinePrepareState> {
  /// Prepares the current workspace online (AC1): `GET /offline/prepare`, then
  /// the answer is stored as this context's `prepared_snapshot` only when it
  /// names exactly this user, company and concrete branch.
  const OfflinePreparationProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'offlinePreparationProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlinePreparationHash();

  @$internal
  @override
  OfflinePreparation create() => OfflinePreparation();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(OfflinePrepareState value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<OfflinePrepareState>(value),
    );
  }
}

String _$offlinePreparationHash() =>
    r'da3bc46e53de5af877ec66c92f4bdb46e70faa16';

/// Prepares the current workspace online (AC1): `GET /offline/prepare`, then
/// the answer is stored as this context's `prepared_snapshot` only when it
/// names exactly this user, company and concrete branch.

abstract class _$OfflinePreparation extends $Notifier<OfflinePrepareState> {
  OfflinePrepareState build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<OfflinePrepareState, OfflinePrepareState>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<OfflinePrepareState, OfflinePrepareState>,
              OfflinePrepareState,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
