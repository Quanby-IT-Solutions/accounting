// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'auth_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(AuthState)
const authStateProvider = AuthStateProvider._();

final class AuthStateProvider
    extends $AsyncNotifierProvider<AuthState, SessionModel?> {
  const AuthStateProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'authStateProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$authStateHash();

  @$internal
  @override
  AuthState create() => AuthState();
}

String _$authStateHash() => r'e18ba148cbf4aed09b50712fdfea1a1428b9fbd6';

abstract class _$AuthState extends $AsyncNotifier<SessionModel?> {
  FutureOr<SessionModel?> build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<AsyncValue<SessionModel?>, SessionModel?>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<AsyncValue<SessionModel?>, SessionModel?>,
              AsyncValue<SessionModel?>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// A sign-in waiting for its emailed code (ACC-1): the address it was sent
/// for, or `null`. Kept in memory only, so an app killed mid-challenge
/// reopens at sign-in with no session and no workspace.

@ProviderFor(SecondFactorChallenge)
const secondFactorChallengeProvider = SecondFactorChallengeProvider._();

/// A sign-in waiting for its emailed code (ACC-1): the address it was sent
/// for, or `null`. Kept in memory only, so an app killed mid-challenge
/// reopens at sign-in with no session and no workspace.
final class SecondFactorChallengeProvider
    extends $NotifierProvider<SecondFactorChallenge, String?> {
  /// A sign-in waiting for its emailed code (ACC-1): the address it was sent
  /// for, or `null`. Kept in memory only, so an app killed mid-challenge
  /// reopens at sign-in with no session and no workspace.
  const SecondFactorChallengeProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'secondFactorChallengeProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$secondFactorChallengeHash();

  @$internal
  @override
  SecondFactorChallenge create() => SecondFactorChallenge();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(String? value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<String?>(value),
    );
  }
}

String _$secondFactorChallengeHash() =>
    r'6a582709cbaccc5e29ea7290b07459820996b7f9';

/// A sign-in waiting for its emailed code (ACC-1): the address it was sent
/// for, or `null`. Kept in memory only, so an app killed mid-challenge
/// reopens at sign-in with no session and no workspace.

abstract class _$SecondFactorChallenge extends $Notifier<String?> {
  String? build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<String?, String?>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<String?, String?>,
              String?,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

@ProviderFor(sessionStatus)
const sessionStatusProvider = SessionStatusProvider._();

final class SessionStatusProvider
    extends $FunctionalProvider<SessionStatus, SessionStatus, SessionStatus>
    with $Provider<SessionStatus> {
  const SessionStatusProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'sessionStatusProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$sessionStatusHash();

  @$internal
  @override
  $ProviderElement<SessionStatus> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  SessionStatus create(Ref ref) {
    return sessionStatus(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(SessionStatus value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<SessionStatus>(value),
    );
  }
}

String _$sessionStatusHash() => r'd210d600333db35183f2b11efbac8df27ed1a8d7';

/// The signed-in account must set a new password before protected work
/// (ACC-2, server field `mustChangePassword`).

@ProviderFor(passwordChangeRequired)
const passwordChangeRequiredProvider = PasswordChangeRequiredProvider._();

/// The signed-in account must set a new password before protected work
/// (ACC-2, server field `mustChangePassword`).

final class PasswordChangeRequiredProvider
    extends $FunctionalProvider<bool, bool, bool>
    with $Provider<bool> {
  /// The signed-in account must set a new password before protected work
  /// (ACC-2, server field `mustChangePassword`).
  const PasswordChangeRequiredProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'passwordChangeRequiredProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$passwordChangeRequiredHash();

  @$internal
  @override
  $ProviderElement<bool> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  bool create(Ref ref) {
    return passwordChangeRequired(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(bool value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<bool>(value),
    );
  }
}

String _$passwordChangeRequiredHash() =>
    r'faa36b73c75aaa03dfdf83016ab630dc02bb309f';

/// ACC-9: the signed-in account must finish its onboarding application.

@ProviderFor(applicantOnboardingRequired)
const applicantOnboardingRequiredProvider =
    ApplicantOnboardingRequiredProvider._();

/// ACC-9: the signed-in account must finish its onboarding application.

final class ApplicantOnboardingRequiredProvider
    extends $FunctionalProvider<bool, bool, bool>
    with $Provider<bool> {
  /// ACC-9: the signed-in account must finish its onboarding application.
  const ApplicantOnboardingRequiredProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'applicantOnboardingRequiredProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$applicantOnboardingRequiredHash();

  @$internal
  @override
  $ProviderElement<bool> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  bool create(Ref ref) {
    return applicantOnboardingRequired(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(bool value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<bool>(value),
    );
  }
}

String _$applicantOnboardingRequiredHash() =>
    r'efe9e91294059344d3ffa0310506ee3ab017e923';

/// ACC-9: the signed-in account may only review onboarding applications.

@ProviderFor(onboardingReviewerOnly)
const onboardingReviewerOnlyProvider = OnboardingReviewerOnlyProvider._();

/// ACC-9: the signed-in account may only review onboarding applications.

final class OnboardingReviewerOnlyProvider
    extends $FunctionalProvider<bool, bool, bool>
    with $Provider<bool> {
  /// ACC-9: the signed-in account may only review onboarding applications.
  const OnboardingReviewerOnlyProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'onboardingReviewerOnlyProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$onboardingReviewerOnlyHash();

  @$internal
  @override
  $ProviderElement<bool> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  bool create(Ref ref) {
    return onboardingReviewerOnly(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(bool value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<bool>(value),
    );
  }
}

String _$onboardingReviewerOnlyHash() =>
    r'28415058340fefa8f103c4f922aaf2a8910ad7a2';

@ProviderFor(isAuthenticated)
const isAuthenticatedProvider = IsAuthenticatedProvider._();

final class IsAuthenticatedProvider
    extends $FunctionalProvider<bool, bool, bool>
    with $Provider<bool> {
  const IsAuthenticatedProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'isAuthenticatedProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$isAuthenticatedHash();

  @$internal
  @override
  $ProviderElement<bool> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  bool create(Ref ref) {
    return isAuthenticated(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(bool value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<bool>(value),
    );
  }
}

String _$isAuthenticatedHash() => r'8525d6f86afda12fa9e11929ac9b547dc4a445d2';

@ProviderFor(currentUser)
const currentUserProvider = CurrentUserProvider._();

final class CurrentUserProvider
    extends $FunctionalProvider<UserModel?, UserModel?, UserModel?>
    with $Provider<UserModel?> {
  const CurrentUserProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'currentUserProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$currentUserHash();

  @$internal
  @override
  $ProviderElement<UserModel?> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  UserModel? create(Ref ref) {
    return currentUser(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(UserModel? value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<UserModel?>(value),
    );
  }
}

String _$currentUserHash() => r'0fbb2be69135daa7af6d5b1bc38096de546fa484';
