// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'staff_access_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// One of the current company's users, read again each time their access is
/// opened, so an edit never starts from older grants. `null` when the company
/// has no such user.

@ProviderFor(staffAccessUser)
const staffAccessUserProvider = StaffAccessUserFamily._();

/// One of the current company's users, read again each time their access is
/// opened, so an edit never starts from older grants. `null` when the company
/// has no such user.

final class StaffAccessUserProvider
    extends
        $FunctionalProvider<
          AsyncValue<StaffUser?>,
          StaffUser?,
          FutureOr<StaffUser?>
        >
    with $FutureModifier<StaffUser?>, $FutureProvider<StaffUser?> {
  /// One of the current company's users, read again each time their access is
  /// opened, so an edit never starts from older grants. `null` when the company
  /// has no such user.
  const StaffAccessUserProvider._({
    required StaffAccessUserFamily super.from,
    required String super.argument,
  }) : super(
         retry: _noRetry,
         name: r'staffAccessUserProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$staffAccessUserHash();

  @override
  String toString() {
    return r'staffAccessUserProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<StaffUser?> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<StaffUser?> create(Ref ref) {
    final argument = this.argument as String;
    return staffAccessUser(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is StaffAccessUserProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$staffAccessUserHash() => r'372456be27ee61f2e4dca6a09e6f8283bec6f820';

/// One of the current company's users, read again each time their access is
/// opened, so an edit never starts from older grants. `null` when the company
/// has no such user.

final class StaffAccessUserFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<StaffUser?>, String> {
  const StaffAccessUserFamily._()
    : super(
        retry: _noRetry,
        name: r'staffAccessUserProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// One of the current company's users, read again each time their access is
  /// opened, so an edit never starts from older grants. `null` when the company
  /// has no such user.

  StaffAccessUserProvider call(String userId) =>
      StaffAccessUserProvider._(argument: userId, from: this);

  @override
  String toString() => r'staffAccessUserProvider';
}
