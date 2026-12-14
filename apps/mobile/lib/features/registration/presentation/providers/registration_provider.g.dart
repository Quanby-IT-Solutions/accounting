// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'registration_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// What the sign-in screen starts with after the registration screen: the
/// email, and whether the account was just [created] but not signed in. Kept
/// in memory only, never in a route.

@ProviderFor(SignInPrefill)
const signInPrefillProvider = SignInPrefillProvider._();

/// What the sign-in screen starts with after the registration screen: the
/// email, and whether the account was just [created] but not signed in. Kept
/// in memory only, never in a route.
final class SignInPrefillProvider
    extends $NotifierProvider<SignInPrefill, ({bool created, String email})?> {
  /// What the sign-in screen starts with after the registration screen: the
  /// email, and whether the account was just [created] but not signed in. Kept
  /// in memory only, never in a route.
  const SignInPrefillProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'signInPrefillProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$signInPrefillHash();

  @$internal
  @override
  SignInPrefill create() => SignInPrefill();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(({bool created, String email})? value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<({bool created, String email})?>(
        value,
      ),
    );
  }
}

String _$signInPrefillHash() => r'100f9a01d0cbd9e568faaa72191a5d609e902d9d';

/// What the sign-in screen starts with after the registration screen: the
/// email, and whether the account was just [created] but not signed in. Kept
/// in memory only, never in a route.

abstract class _$SignInPrefill
    extends $Notifier<({bool created, String email})?> {
  ({bool created, String email})? build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref =
        this.ref
            as $Ref<
              ({bool created, String email})?,
              ({bool created, String email})?
            >;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<
                ({bool created, String email})?,
                ({bool created, String email})?
              >,
              ({bool created, String email})?,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// Registers once, then signs in explicitly (ACC-4). The state is `true` while
/// that runs.

@ProviderFor(Registration)
const registrationProvider = RegistrationProvider._();

/// Registers once, then signs in explicitly (ACC-4). The state is `true` while
/// that runs.
final class RegistrationProvider extends $NotifierProvider<Registration, bool> {
  /// Registers once, then signs in explicitly (ACC-4). The state is `true` while
  /// that runs.
  const RegistrationProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'registrationProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$registrationHash();

  @$internal
  @override
  Registration create() => Registration();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(bool value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<bool>(value),
    );
  }
}

String _$registrationHash() => r'ecf351b8ba50b7cbdbb26cd0b4946132700cac56';

/// Registers once, then signs in explicitly (ACC-4). The state is `true` while
/// that runs.

abstract class _$Registration extends $Notifier<bool> {
  bool build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<bool, bool>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<bool, bool>,
              bool,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
