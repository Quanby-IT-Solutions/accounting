import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/google_id_token_source.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/offline/data/offline_session.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/analytics/analytics_service.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/session_interceptor.dart';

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
  Future<SessionModel?> build() {
    _sessionEvents
      ..onActivity = renewIfDue
      ..onRevoked = handleRevoked;
    return _checkSession();
  }

  SessionInterceptor get _sessionEvents => ref.read(sessionInterceptorProvider);

  bool _renewing = false;

  /// Runs the session check again after [SessionCheckFailed].
  Future<void> retrySessionCheck() async {
    state = const AsyncLoading();
    state = await AsyncValue.guard(_checkSession);
  }

  /// A restored session identifies like a sign-in. A [SessionCheckFailed]
  /// changes nothing: no answer is not a sign-out (P01).
  Future<SessionModel?> _checkSession() async {
    final kept = ref.read(offlineSessionStoreProvider);
    final SessionModel? session;
    try {
      session = await ref.read(authRepositoryProvider).getSession();
    } on SessionCheckFailed {
      // No answer: open with what the server last confirmed, if it is still
      // in its lease (owner decision, 2026-12-14).
      final saved = await kept.read();
      if (saved == null) rethrow;
      kept.usingKept = true;
      _syncIdentity(saved.session);
      return saved.session;
    }
    if (session == null) await kept.clear();
    _syncIdentity(session);
    if (session != null) _sessionEvents.markSignedIn();
    return session;
  }

  /// Called on authenticated activity once per renewal interval (FND-3).
  ///
  /// Checks the session, renewing it through the server's POST path when it
  /// is due. A session the server ended goes to [handleRevoked]. No answer
  /// (timeout, no connection) leaves everything as it is: the user keeps
  /// working and the next activity tries again (`temporarily_unavailable`
  /// never means signed out, P01). The state is not replaced on success: a
  /// renewal must not rebuild the workspace (P03).
  Future<void> renewIfDue() async {
    if (_renewing || state.value == null) return;
    _renewing = true;
    try {
      final session = await ref.read(authRepositoryProvider).getSession();
      if (session == null) {
        await handleRevoked();
      } else {
        _sessionEvents.markSignedIn();
      }
    } on SessionCheckFailed {
      // No answer is not a sign-out.
    } finally {
      _renewing = false;
    }
  }

  /// Checks the session again when the app comes back (WSP-4, RF-1). An empty
  /// answer runs [handleRevoked] (the FND-3 revocation path) and returns
  /// `false`. No answer throws [SessionCheckFailed] and changes nothing: the
  /// caller keeps the app read-only, never signs out (P01). The state is not
  /// replaced on success, so the workspace is not rebuilt by this check.
  Future<bool> revalidateSession() async {
    if (state.value == null) return false;
    final session = await ref.read(authRepositoryProvider).getSession();
    if (session == null) {
      await handleRevoked();
      return false;
    }
    _sessionEvents.markSignedIn();
    return true;
  }

  /// The server ended the session (an authenticated call answered 401, or a
  /// session check came back empty): go to sign-in without calling the
  /// server. Workspace data leaves the view because the workspace controller
  /// rebuilds for no user (WSP-2); unsynced drafts stay (PRD D3).
  Future<void> handleRevoked() async {
    if (state.value == null) return;
    // Server access lost: this user's cached data goes first (WSP-2); their
    // unsynced drafts stay (PRD D3, OFF-4).
    await _purgeCachedData(state.value?.user.id, keepDrafts: true);
    await ref.read(offlineSessionStoreProvider).clear();
    _syncIdentity(null);
    try {
      await ref.read(authRepositoryProvider).clearRevokedSession();
    } finally {
      state = const AsyncData(null);
    }
  }

  Future<void> signIn({required String email, required String password}) async {
    // A purge an earlier sign-out left unfinished completes first (WSP-2).
    await ref.read(workspacePurgeProvider).completePending();
    state = const AsyncLoading();
    state = await AsyncValue.guard(
      () => ref
          .read(authRepositoryProvider)
          .signIn(email: email, password: password),
    );
    _syncIdentity(state.hasValue ? state.value : null);
    if (state.value != null) _sessionEvents.markSignedIn();
  }

  /// Sign-in from the login screen, with a requested email second factor
  /// (ACC-1). If the account requires a code, no session exists yet: the
  /// state stays signed out and [secondFactorChallengeProvider] holds the
  /// pending challenge, which sends the router to the code screen.
  Future<void> beginSignIn({
    required String email,
    required String password,
    bool rememberMe = true,
  }) async {
    final challenge = ref.read(secondFactorChallengeProvider.notifier);
    challenge.clear();
    // A purge an earlier sign-out left unfinished completes first (WSP-2).
    await ref.read(workspacePurgeProvider).completePending();
    state = const AsyncLoading();
    state = await AsyncValue.guard(() async {
      final step = await ref
          .read(authRepositoryProvider)
          .beginSignIn(
            email: email,
            password: password,
            rememberMe: rememberMe,
          );
      switch (step) {
        case SecondFactorRequired():
          challenge.start(email);
          return null;
        case SignedIn(:final session):
          return session;
      }
    });
    _syncIdentity(state.hasValue ? state.value : null);
    if (state.value != null) _sessionEvents.markSignedIn();
  }

  /// Google sign-in from the login screen (ACC-8). Google's own sheet comes
  /// first, while the state is untouched: closing it changes nothing and
  /// returns `false`. A failure on the phone throws [GoogleAccountFailure]
  /// for the screen to explain. Then the ID token goes to the server once,
  /// as a sign-in: a session continues on the same router path as a password
  /// sign-in (required password change, workspace); a refusal or no answer
  /// leaves the user signed out with a [GoogleSignInFailure] in the state.
  Future<bool> signInWithGoogle() async {
    final source = ref.read(googleIdTokenSourceProvider);
    if (source == null) return false;
    final idToken = await source.obtainIdToken();
    if (idToken == null || !ref.mounted) return false;
    ref.read(secondFactorChallengeProvider.notifier).clear();
    // A purge an earlier sign-out left unfinished completes first (WSP-2).
    await ref.read(workspacePurgeProvider).completePending();
    state = const AsyncLoading();
    state = await AsyncValue.guard(
      () => ref.read(authRepositoryProvider).signInWithGoogle(idToken),
    );
    _syncIdentity(state.hasValue ? state.value : null);
    if (state.value != null) _sessionEvents.markSignedIn();
    return true;
  }

  /// Verifies the emailed code. Success activates the session; the router
  /// then continues to where the user was heading. A failure is rethrown as
  /// a [SecondFactorFailure] for the screen to explain, and the user stays
  /// signed out; an expired challenge also ends it (sign in again).
  Future<void> completeSecondFactor(String code) async {
    final challenge = ref.read(secondFactorChallengeProvider.notifier);
    try {
      final session = await ref
          .read(authRepositoryProvider)
          .verifySignInCode(code);
      challenge.clear();
      _syncIdentity(session);
      _sessionEvents.markSignedIn();
      state = AsyncData(session);
    } on SecondFactorFailure catch (failure) {
      if (failure.reason == SecondFactorFailureReason.challengeExpired) {
        await cancelSecondFactor();
      }
      rethrow;
    }
  }

  /// Sets a new password for an account that must change it (ACC-2), then
  /// re-checks the session: still active (and no longer flagged) continues
  /// to the workspace; ended by the server goes to sign-in. Failures are
  /// rethrown as [PasswordChangeFailure] for the screen to explain.
  Future<void> completeRequiredPasswordChange({
    required String currentPassword,
    required String newPassword,
  }) async {
    final user = state.value?.user;
    if (user == null) return;
    final repository = ref.read(authRepositoryProvider);
    try {
      await repository.changeRequiredPassword(
        userId: user.id,
        currentPassword: currentPassword,
        newPassword: newPassword,
        initiatedBy: user.name,
      );
    } on PasswordChangeFailure catch (failure) {
      if (failure.reason == PasswordChangeFailureReason.sessionEnded) {
        await handleRevoked();
      }
      rethrow;
    }
    try {
      final session = await repository.getSession();
      if (session == null) {
        await handleRevoked();
        return;
      }
      _sessionEvents.markSignedIn();
      state = AsyncData(session);
    } on SessionCheckFailed {
      // Changed, but no answer to the re-check: keep the session; the next
      // launch or activity re-checks it (P01). Clear the local flag so the
      // user is not asked again for a change the server accepted.
      final current = state.value;
      if (current != null) {
        state = AsyncData(
          current.copyWith(
            user: current.user.copyWith(mustChangePassword: false),
          ),
        );
      }
    }
  }

  /// Reads the session again and makes it the current one (ACC-9: after an
  /// application is approved, the server gives the account its company, and
  /// the router then opens workspace selection). Returns `false` when the
  /// server ended the session ([handleRevoked] ran). No answer throws
  /// [SessionCheckFailed] and changes nothing (P01).
  Future<bool> refreshSession() async {
    if (state.value == null) return false;
    final session = await ref.read(authRepositoryProvider).getSession();
    if (session == null) {
      await handleRevoked();
      return false;
    }
    _sessionEvents.markSignedIn();
    if (ref.mounted) state = AsyncData(session);
    return true;
  }

  /// Leaves the code screen without a session. Drafts are kept (PRD D3).
  Future<void> cancelSecondFactor() async {
    ref.read(secondFactorChallengeProvider.notifier).clear();
    await ref.read(authRepositoryProvider).abandonSignIn();
  }

  /// Signs out. Unsynced offline drafts are kept for this user unless
  /// [discardDrafts] (OFF-4: "Discard", confirmed twice; PRD D3).
  Future<void> signOut({bool discardDrafts = false}) async {
    // Read before any await: the session is cleared on the device even if
    // this provider is disposed while signing out (REL-4).
    final repository = ref.read(authRepositoryProvider);
    // Everything this user cached goes before the next screen renders
    // (WSP-2). The purge is recorded first, so an app killed half-way
    // finishes it at the next start.
    final kept = ref.read(offlineSessionStoreProvider);
    await _purgeCachedData(state.value?.user.id, keepDrafts: !discardDrafts);
    await kept.clear();
    // Identity first: the router shows /login on the loading state below, and
    // nothing after sign-out may carry the previous user (MOB-4).
    _syncIdentity(null);
    if (ref.mounted) state = const AsyncLoading();
    try {
      await repository.signOut();
    } finally {
      // Always clear the local session, even if the backend call fails, so
      // the user is signed out on the device. A disposed provider has no
      // state left to set (REL-4: setting it threw).
      if (ref.mounted) state = const AsyncData(null);
    }
  }

  /// Removes [userId]'s cached rows, database, key and PDFs, or with
  /// [keepDrafts] everything but their unsynced offline drafts (OFF-4). A
  /// failure never blocks signing out: the recorded job is finished at the
  /// next start.
  Future<void> _purgeCachedData(
    String? userId, {
    required bool keepDrafts,
  }) async {
    if (userId == null) return;
    // "Discard" drops the queued saves with the drafts (PRD D3).
    if (!keepDrafts) {
      await ref.read(queuedWriteStoreProvider).clear(cacheEnvironment, userId);
    }
    try {
      final purge = ref.read(workspacePurgeProvider);
      if (keepDrafts) {
        await purge.purgeUserKeepingDrafts(userId);
      } else {
        await purge.purgeUser(userId);
      }
    } catch (_) {
      // Left pending; WorkspacePurge.completePending runs before any screen.
    }
  }

  /// Mirrors the signed-in user into analytics: identify with the hashed ID,
  /// or reset. Sentry carries no user at all (`scrubSentryEvent`).
  void _syncIdentity(SessionModel? session) =>
      AnalyticsIdentity.apply(session?.user.id);
}

/// A sign-in waiting for its emailed code (ACC-1): the address it was sent
/// for, or `null`. Kept in memory only, so an app killed mid-challenge
/// reopens at sign-in with no session and no workspace.
@Riverpod(keepAlive: true)
class SecondFactorChallenge extends _$SecondFactorChallenge {
  @override
  String? build() => null;

  void start(String email) => state = email;

  void clear() => state = null;
}

/// The session states of DOMAIN-MODEL "Session" (P01, F1):
/// `unknown → checking → active | signed_out | temporarily_unavailable`.
enum SessionStatus { checking, active, signedOut, temporarilyUnavailable }

/// The [SessionStatus] of an auth state. A failed check is
/// [SessionStatus.temporarilyUnavailable] (offer Retry), never
/// [SessionStatus.signedOut].
SessionStatus sessionStatusOf(AsyncValue<SessionModel?> state) {
  if (state.isLoading) return SessionStatus.checking;
  if (state.error is SessionCheckFailed) {
    return SessionStatus.temporarilyUnavailable;
  }
  return state.value == null ? SessionStatus.signedOut : SessionStatus.active;
}

@riverpod
SessionStatus sessionStatus(Ref ref) =>
    sessionStatusOf(ref.watch(authStateProvider));

/// The signed-in account must set a new password before protected work
/// (ACC-2, server field `mustChangePassword`).
@riverpod
bool passwordChangeRequired(Ref ref) =>
    ref.watch(authStateProvider).value?.user.mustChangePassword ?? false;

/// The applicant path the server stores (`APPLICANT_ONBOARDING_PATH`).
const applicantOnboardingPath = '/onboarding';

/// Whether [user] is an applicant who must finish the onboarding
/// application before any workspace (ACC-9). The session check carries the
/// server's `onboardingRequired`; a sign-in answer carries the stored path it
/// is derived from. A reviewer and a required password change come first.
bool needsApplicantOnboarding(UserModel? user) =>
    user != null &&
    !user.mustChangePassword &&
    !user.isOnboardingAdmin &&
    (user.onboardingRequired ||
        user.restrictedRedirectPath == applicantOnboardingPath);

/// Whether [user] is a dedicated onboarding reviewer (ACC-9). The server
/// lets them review applications only, which the app does not offer.
bool isOnboardingReviewerOnly(UserModel? user) =>
    user != null && !user.mustChangePassword && user.isOnboardingAdmin;

/// ACC-9: the signed-in account must finish its onboarding application.
@riverpod
bool applicantOnboardingRequired(Ref ref) =>
    needsApplicantOnboarding(ref.watch(authStateProvider).value?.user);

/// ACC-9: the signed-in account may only review onboarding applications.
@riverpod
bool onboardingReviewerOnly(Ref ref) =>
    isOnboardingReviewerOnly(ref.watch(authStateProvider).value?.user);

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
