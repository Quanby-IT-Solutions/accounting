// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'branch_registry_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The current workspace's branches and series, fresh from the server. A
/// switch starts from loading, so another company's branches are never shown
/// (P03).

@ProviderFor(branchRegistry)
const branchRegistryProvider = BranchRegistryProvider._();

/// The current workspace's branches and series, fresh from the server. A
/// switch starts from loading, so another company's branches are never shown
/// (P03).

final class BranchRegistryProvider
    extends
        $FunctionalProvider<
          AsyncValue<BranchRegistry>,
          BranchRegistry,
          FutureOr<BranchRegistry>
        >
    with $FutureModifier<BranchRegistry>, $FutureProvider<BranchRegistry> {
  /// The current workspace's branches and series, fresh from the server. A
  /// switch starts from loading, so another company's branches are never shown
  /// (P03).
  const BranchRegistryProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'branchRegistryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$branchRegistryHash();

  @$internal
  @override
  $FutureProviderElement<BranchRegistry> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<BranchRegistry> create(Ref ref) {
    return branchRegistry(ref);
  }
}

String _$branchRegistryHash() => r'3bd317d092c89dfa2f0a4118f5eed7abb90e4ed9';
