// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'staff_users.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(staffUserRepository)
const staffUserRepositoryProvider = StaffUserRepositoryProvider._();

final class StaffUserRepositoryProvider
    extends
        $FunctionalProvider<
          StaffUserRepository,
          StaffUserRepository,
          StaffUserRepository
        >
    with $Provider<StaffUserRepository> {
  const StaffUserRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'staffUserRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$staffUserRepositoryHash();

  @$internal
  @override
  $ProviderElement<StaffUserRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  StaffUserRepository create(Ref ref) {
    return staffUserRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(StaffUserRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<StaffUserRepository>(value),
    );
  }
}

String _$staffUserRepositoryHash() =>
    r'a1f78755ba180425b070a5041543017319ea9a39';
