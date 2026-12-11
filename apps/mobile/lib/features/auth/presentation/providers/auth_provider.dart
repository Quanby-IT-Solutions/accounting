import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/services/analytics/analytics_service.dart';

part 'auth_provider.g.dart';

/// No automatic retry. Riverpod 3 would retry a failed session check up to
/// ten times while reporting loading, hiding the startup screen's Retry for
/// about 45 seconds; the user retries instead (P01).
Duration? _noRetry(int retryCount, Object error) => null;

@Riverpod(keepAlive: true, retry: _noRetry)
class AuthState extends _$AuthState {
  /// The launch's session check. A [SessionCheckFailed] error means "no
  /// answer yet", not "signed out": the router keeps the startup screen with
  /// a retry (P01).
  @override
  Future<SessionModel?> build() => _checkSession();

  /// Runs the session check again after [SessionCheckFailed].
  Future<void> retrySessionCheck() async {
    state = const AsyncLoading();
    state = await AsyncValue.guard(_checkSession);
  }

  /// A restored session identifies like a sign-in. A [SessionCheckFailed]
  /// changes nothing: no answer is not a sign-out (P01).
  Future<SessionModel?> _checkSession() async {
    final session = await ref.read(authRepositoryProvider).getSession();
    _syncIdentity(session);
    return session;
  }

  Future<void> signIn({required String email, required String password}) async {
    state = const AsyncLoading();
    state = await AsyncValue.guard(
      () => ref
          .read(authRepositoryProvider)
          .signIn(email: email, password: password),
    );
    _syncIdentity(state.hasValue ? state.value : null);
  }

  Future<void> signOut() async {
    // Identity first: the router shows /login on the loading state below, and
    // nothing after sign-out may carry the previous user (MOB-4).
    _syncIdentity(null);
    state = const AsyncLoading();
    try {
      await ref.read(authRepositoryProvider).signOut();
    } finally {
      // Always clear the local session, even if the backend call fails, so
      // the user is signed out on the device.
      state = const AsyncData(null);
    }
  }

  /// Mirrors the signed-in user into analytics: identify with the hashed ID,
  /// or reset. Sentry carries no user at all (`scrubSentryEvent`).
  void _syncIdentity(SessionModel? session) =>
      AnalyticsIdentity.apply(session?.user.id);
}

@riverpod
bool isAuthenticated(Ref ref) {
  final authState = ref.watch(authStateProvider);
  return authState.value != null;
}

@riverpod
UserModel? currentUser(Ref ref) {
  final authState = ref.watch(authStateProvider);
  return authState.value?.user;
}
