import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';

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
  Future<SessionModel?> build() =>
      ref.read(authRepositoryProvider).getSession();

  /// Runs the session check again after [SessionCheckFailed].
  Future<void> retrySessionCheck() async {
    state = const AsyncLoading();
    state = await AsyncValue.guard(
      () => ref.read(authRepositoryProvider).getSession(),
    );
  }

  Future<void> signIn({required String email, required String password}) async {
    state = const AsyncLoading();
    state = await AsyncValue.guard(
      () => ref
          .read(authRepositoryProvider)
          .signIn(email: email, password: password),
    );
  }

  Future<void> signOut() async {
    state = const AsyncLoading();
    try {
      await ref.read(authRepositoryProvider).signOut();
    } finally {
      // Always clear the local session, even if the backend call fails, so
      // the user is signed out on the device.
      state = const AsyncData(null);
    }
  }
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
