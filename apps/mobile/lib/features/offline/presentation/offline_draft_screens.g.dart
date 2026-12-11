// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'offline_draft_screens.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// While online with a live lease, saves the customers the offline editor
/// offers (walk-in first, then active), until the lease ends. Best effort:
/// no answer leaves the saved list as it was.

@ProviderFor(offlineCustomersRefresh)
const offlineCustomersRefreshProvider = OfflineCustomersRefreshProvider._();

/// While online with a live lease, saves the customers the offline editor
/// offers (walk-in first, then active), until the lease ends. Best effort:
/// no answer leaves the saved list as it was.

final class OfflineCustomersRefreshProvider
    extends $FunctionalProvider<AsyncValue<void>, void, FutureOr<void>>
    with $FutureModifier<void>, $FutureProvider<void> {
  /// While online with a live lease, saves the customers the offline editor
  /// offers (walk-in first, then active), until the lease ends. Best effort:
  /// no answer leaves the saved list as it was.
  const OfflineCustomersRefreshProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'offlineCustomersRefreshProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$offlineCustomersRefreshHash();

  @$internal
  @override
  $FutureProviderElement<void> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<void> create(Ref ref) {
    return offlineCustomersRefresh(ref);
  }
}

String _$offlineCustomersRefreshHash() =>
    r'37e03f9a7d64a550d0a77145e67bb3e3512a66cf';
