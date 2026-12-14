// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'account_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The signed-in user's own profile. Read again for a new workspace; nothing
/// is cached on the device.

@ProviderFor(accountProfile)
final accountProfileProvider = AccountProfileProvider._();

/// The signed-in user's own profile. Read again for a new workspace; nothing
/// is cached on the device.

final class AccountProfileProvider
    extends
        $FunctionalProvider<
          AsyncValue<AccountProfile>,
          AccountProfile,
          FutureOr<AccountProfile>
        >
    with $FutureModifier<AccountProfile>, $FutureProvider<AccountProfile> {
  /// The signed-in user's own profile. Read again for a new workspace; nothing
  /// is cached on the device.
  AccountProfileProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'accountProfileProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$accountProfileHash();

  @$internal
  @override
  $FutureProviderElement<AccountProfile> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<AccountProfile> create(Ref ref) {
    return accountProfile(ref);
  }
}

String _$accountProfileHash() => r'1faf9bb31f6eca087d6e181db2eebb0948fea20e';

/// The signed-in user's own saved signature.

@ProviderFor(accountSignature)
final accountSignatureProvider = AccountSignatureProvider._();

/// The signed-in user's own saved signature.

final class AccountSignatureProvider
    extends $FunctionalProvider<AsyncValue<String?>, String?, FutureOr<String?>>
    with $FutureModifier<String?>, $FutureProvider<String?> {
  /// The signed-in user's own saved signature.
  AccountSignatureProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'accountSignatureProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$accountSignatureHash();

  @$internal
  @override
  $FutureProviderElement<String?> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<String?> create(Ref ref) {
    return accountSignature(ref);
  }
}

String _$accountSignatureHash() => r'6c191d8acc1e37dd8d997ce447b93b372d16bacc';

/// The bytes to preview a saved avatar or signature, or `null` for a value
/// the app does not load.

@ProviderFor(accountImageBytes)
final accountImageBytesProvider = AccountImageBytesFamily._();

/// The bytes to preview a saved avatar or signature, or `null` for a value
/// the app does not load.

final class AccountImageBytesProvider
    extends
        $FunctionalProvider<
          AsyncValue<Uint8List?>,
          Uint8List?,
          FutureOr<Uint8List?>
        >
    with $FutureModifier<Uint8List?>, $FutureProvider<Uint8List?> {
  /// The bytes to preview a saved avatar or signature, or `null` for a value
  /// the app does not load.
  AccountImageBytesProvider._({
    required AccountImageBytesFamily super.from,
    required String super.argument,
  }) : super(
         retry: _noRetry,
         name: r'accountImageBytesProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$accountImageBytesHash();

  @override
  String toString() {
    return r'accountImageBytesProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<Uint8List?> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<Uint8List?> create(Ref ref) {
    final argument = this.argument as String;
    return accountImageBytes(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is AccountImageBytesProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$accountImageBytesHash() => r'35fbedc567e13dcfcf9f002768eb2b443099930a';

/// The bytes to preview a saved avatar or signature, or `null` for a value
/// the app does not load.

final class AccountImageBytesFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<Uint8List?>, String> {
  AccountImageBytesFamily._()
    : super(
        retry: _noRetry,
        name: r'accountImageBytesProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// The bytes to preview a saved avatar or signature, or `null` for a value
  /// the app does not load.

  AccountImageBytesProvider call(String value) =>
      AccountImageBytesProvider._(argument: value, from: this);

  @override
  String toString() => r'accountImageBytesProvider';
}
