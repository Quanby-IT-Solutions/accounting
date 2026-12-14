// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'branch_preference_store.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(branchPreferenceStore)
const branchPreferenceStoreProvider = BranchPreferenceStoreProvider._();

final class BranchPreferenceStoreProvider
    extends
        $FunctionalProvider<
          BranchPreferenceStore,
          BranchPreferenceStore,
          BranchPreferenceStore
        >
    with $Provider<BranchPreferenceStore> {
  const BranchPreferenceStoreProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'branchPreferenceStoreProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$branchPreferenceStoreHash();

  @$internal
  @override
  $ProviderElement<BranchPreferenceStore> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  BranchPreferenceStore create(Ref ref) {
    return branchPreferenceStore(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(BranchPreferenceStore value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<BranchPreferenceStore>(value),
    );
  }
}

String _$branchPreferenceStoreHash() =>
    r'd0f30e60048ad17528ecf017a68ad3770d3844ad';
