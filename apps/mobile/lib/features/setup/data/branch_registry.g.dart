// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'branch_registry.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(branchRegistryRepository)
const branchRegistryRepositoryProvider = BranchRegistryRepositoryProvider._();

final class BranchRegistryRepositoryProvider
    extends
        $FunctionalProvider<
          BranchRegistryRepository,
          BranchRegistryRepository,
          BranchRegistryRepository
        >
    with $Provider<BranchRegistryRepository> {
  const BranchRegistryRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'branchRegistryRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$branchRegistryRepositoryHash();

  @$internal
  @override
  $ProviderElement<BranchRegistryRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  BranchRegistryRepository create(Ref ref) {
    return branchRegistryRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(BranchRegistryRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<BranchRegistryRepository>(value),
    );
  }
}

String _$branchRegistryRepositoryHash() =>
    r'7dc48cbfdfc0992a6aff2bdeda7eb3d7fc0c85bf';
