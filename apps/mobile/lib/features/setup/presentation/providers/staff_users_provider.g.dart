// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'staff_users_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The current company's users, fresh from the server. A switch starts from
/// loading, so another company's staff are never shown (P03).

@ProviderFor(staffUsers)
const staffUsersProvider = StaffUsersProvider._();

/// The current company's users, fresh from the server. A switch starts from
/// loading, so another company's staff are never shown (P03).

final class StaffUsersProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<StaffUser>>,
          List<StaffUser>,
          FutureOr<List<StaffUser>>
        >
    with $FutureModifier<List<StaffUser>>, $FutureProvider<List<StaffUser>> {
  /// The current company's users, fresh from the server. A switch starts from
  /// loading, so another company's staff are never shown (P03).
  const StaffUsersProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'staffUsersProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$staffUsersHash();

  @$internal
  @override
  $FutureProviderElement<List<StaffUser>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<StaffUser>> create(Ref ref) {
    return staffUsers(ref);
  }
}

String _$staffUsersHash() => r'106947b1eb91fec2a582f3d3ab36dfac43c6623b';

/// The company's active branches, to assign a staff member to one.

@ProviderFor(staffBranches)
const staffBranchesProvider = StaffBranchesProvider._();

/// The company's active branches, to assign a staff member to one.

final class StaffBranchesProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<BranchWorkspace>>,
          List<BranchWorkspace>,
          FutureOr<List<BranchWorkspace>>
        >
    with
        $FutureModifier<List<BranchWorkspace>>,
        $FutureProvider<List<BranchWorkspace>> {
  /// The company's active branches, to assign a staff member to one.
  const StaffBranchesProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'staffBranchesProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$staffBranchesHash();

  @$internal
  @override
  $FutureProviderElement<List<BranchWorkspace>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<BranchWorkspace>> create(Ref ref) {
    return staffBranches(ref);
  }
}

String _$staffBranchesHash() => r'34808a13af803b08c7d1f86b493c9ac7184df2ff';
