// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'offline_draft_screens.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// While online with a live lease, saves the customers (walk-in first, then
/// active) and catalog items the offline editor offers, until the lease ends.
/// Best effort: no answer leaves the saved lists as they were.

@ProviderFor(offlineCustomersRefresh)
const offlineCustomersRefreshProvider = OfflineCustomersRefreshProvider._();

/// While online with a live lease, saves the customers (walk-in first, then
/// active) and catalog items the offline editor offers, until the lease ends.
/// Best effort: no answer leaves the saved lists as they were.

final class OfflineCustomersRefreshProvider
    extends $FunctionalProvider<AsyncValue<void>, void, FutureOr<void>>
    with $FutureModifier<void>, $FutureProvider<void> {
  /// While online with a live lease, saves the customers (walk-in first, then
  /// active) and catalog items the offline editor offers, until the lease ends.
  /// Best effort: no answer leaves the saved lists as they were.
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
    r'b4c4f616fdb71e7b488f0cdccf4afabe01b0c299';
