import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/registration/data/registration_repository.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'registration_provider.g.dart';

/// What the sign-in screen starts with after the registration screen: the
/// email, and whether the account was just [created] but not signed in. Kept
/// in memory only, never in a route.
@Riverpod(keepAlive: true)
class SignInPrefill extends _$SignInPrefill {
  @override
  ({String email, bool created})? build() => null;

  void set(String email, {required bool created}) =>
      state = (email: email, created: created);

  void clear() => state = null;
}

/// Where a successful registration ended.
enum RegistrationOutcome {
  /// The explicit sign-in answered; the router continues by itself.
  signedIn,

  /// The account exists but sign-in failed: go to the sign-in screen. Never
  /// register again.
  signInNeeded,
}

/// Registers once, then signs in explicitly (ACC-4). The state is `true` while
/// that runs.
@Riverpod(keepAlive: true)
class Registration extends _$Registration {
  @override
  bool build() => false;

  /// Returns `null`, sending nothing, while an earlier call is still running.
  /// Throws [RegistrationFailure] when the account was not confirmed.
  Future<RegistrationOutcome?> submit({
    required String name,
    required String email,
    required String password,
  }) async {
    if (state) return null;
    state = true;
    try {
      final created = await ref
          .read(registrationRepositoryProvider)
          .register(name: name, email: email, password: password);
      // From here on the account exists: no failure may lead back to
      // registration.
      if (await _signIn(created, password)) return RegistrationOutcome.signedIn;
      ref.read(signInPrefillProvider.notifier).set(created, created: true);
      return RegistrationOutcome.signInNeeded;
    } finally {
      state = false;
    }
  }

  /// A requested second factor counts as signed in: the router moves to the
  /// code screen.
  Future<bool> _signIn(String email, String password) async {
    try {
      await ref
          .read(authStateProvider.notifier)
          .beginSignIn(email: email, password: password);
    } catch (_) {
      return false;
    }
    return ref.read(authStateProvider).value != null ||
        ref.read(secondFactorChallengeProvider) != null;
  }
}
