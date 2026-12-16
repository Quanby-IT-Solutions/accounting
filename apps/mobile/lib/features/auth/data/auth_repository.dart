import 'dart:developer' as developer;

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'auth_repository.g.dart';

/// Repository that communicates with the Better Auth backend endpoints.
///
/// Better Auth uses cookie-based sessions. The Dio cookie interceptor
/// (in api_client.dart) automatically persists `set-cookie` headers.
/// We also store the session token in secure storage as a fallback.
class AuthRepository {
  AuthRepository(this._dio, this._storage, this._cookieJar);

  final Dio _dio;
  final SecureStorageService _storage;
  final PersistCookieJar _cookieJar;

  /// Logs an auth diagnostic, debug builds only.
  ///
  /// Two problems are closed here. `dart:developer`'s `log()` is not stripped
  /// from release builds, so anything passed to it ships to end-user devices
  /// and can be read with `adb logcat`. And the calls used to interpolate
  /// `response.data`, which for every auth endpoint contains the session token.
  ///
  /// Callers pass status and shape only — never a response body. The
  /// `kDebugMode` guard is a compile-time constant, so the whole call is tree
  /// shaken out of release builds.
  void _logDebug(String message) {
    if (kDebugMode) {
      developer.log(message, name: 'AuthRepository');
    }
  }

  /// Safely extracts a JSON map from a Dio response.
  /// Returns null if the data cannot be parsed as `Map<String, dynamic>`.
  Map<String, dynamic>? _parseJsonBody(Response<dynamic> response) {
    final data = response.data;
    if (data is Map<String, dynamic>) return data;
    if (data is String && data.isNotEmpty) {
      // Dio didn't auto-decode — shouldn't happen with default settings
      // but guard against it. The body is a token carrier, so only its size
      // is reported; that is enough to tell "empty" from "unexpected shape".
      _logDebug('Auth response was an undecoded String (${data.length} chars)');
    }
    return null;
  }

  /// Signs in with email and password.
  ///
  /// Better Auth `/sign-in/email` returns:
  /// ```json
  /// { "token": "...", "redirect": false, "user": { ... } }
  /// ```
  ///
  /// Two outcomes need the web app (handoff F1); the full flows are in the
  /// mobile backlog:
  /// - a user with two-factor gets `{ "twoFactorRedirect": true }` and no
  ///   session;
  /// - a user whose `mustChangePassword` is set gets a session that the
  ///   backend won't accept for work, so it is ended at once.
  ///
  /// Both throw [WebOnlyStepRequired].
  Future<SessionModel?> signIn({
    required String email,
    required String password,
  }) async {
    final response = await _dio.post(
      ApiConstants.signIn,
      data: {'email': email, 'password': password},
    );

    _logDebug(
      'signIn status=${response.statusCode} '
      'type=${response.data.runtimeType}',
    );

    final body = _parseJsonBody(response);
    if (body?['twoFactorRedirect'] == true) {
      await _purgeDevice();
      throw const WebOnlyStepRequired(WebOnlyStep.twoFactor);
    }
    if (response.statusCode == 200 && body != null) {
      if (_mustChangePassword(body)) {
        await signOut();
        throw const WebOnlyStepRequired(WebOnlyStep.passwordChange);
      }
      final session = SessionModel.fromAuthResponse(body);
      await _storage.setSessionToken(session.session.token);
      return session;
    }
    return null;
  }

  /// Whether this instance has made its first session check (the launch).
  bool _launchChecked = false;

  /// Better Auth marks a session signed in with `rememberMe: false` by a
  /// `dont_remember` cookie. Such a session ends when the app closes, so the
  /// first check of a new launch finds it and starts signed out (ACC-1).
  Future<bool> _notRemembered() async {
    final cookies = await _cookieJar.loadForRequest(
      Uri.parse(ApiConstants.getSession),
    );
    return cookies.any((cookie) => cookie.name.endsWith('dont_remember'));
  }

  /// Sign-in that supports a requested email second factor (ACC-1).
  ///
  /// The server answers either a session ([SignedIn]) or, for an account with
  /// two-factor, `{ "twoFactorRedirect": true }` with **no session** and a
  /// short-lived signed `two_factor` challenge cookie, which the jar keeps
  /// for [sendSignInCode] and [verifySignInCode] ([SecondFactorRequired]).
  /// Nothing else is stored until the code is verified.
  ///
  /// [rememberMe] `false` asks for a session that ends when the app closes:
  /// the server adds a `dont_remember` cookie, and the next launch's first
  /// [getSession] drops the session locally.
  ///
  /// Wrong credentials, lock and suspension all answer the same 401
  /// (`INVALID_EMAIL_OR_PASSWORD`) by design; they surface as a
  /// [DioException] for `authErrorMessage`.
  Future<SignInStep> beginSignIn({
    required String email,
    required String password,
    bool rememberMe = true,
  }) async {
    final response = await _dio.post(
      ApiConstants.signIn,
      data: {'email': email, 'password': password, 'rememberMe': rememberMe},
    );
    final body = _parseJsonBody(response);
    if (body?['twoFactorRedirect'] == true) return const SecondFactorRequired();
    return SignedIn(await _acceptSession(response, body));
  }

  /// Google sign-in (ACC-8): sends the Google ID token the phone just got to
  /// Better Auth's `POST /auth/sign-in/social` as
  /// `{ provider: "google", idToken: { token } }`.
  ///
  /// The server verifies the token and applies the web's Google rules: only
  /// an account already linked to this Google identity signs in, or, where
  /// the web allows Google sign-up, a new applicant with a verified Google
  /// email. A session answer is stored exactly like a password sign-in (the
  /// cookie in the Keychain or Keystore jar, then the same router path:
  /// required password change, workspace). An account with two-factor is
  /// refused by the server (`PASSWORD_SIGN_IN_REQUIRED`): it signs in with
  /// its password and code.
  ///
  /// The token is sent once and never stored or logged. Throws
  /// [GoogleSignInFailure].
  Future<SessionModel> signInWithGoogle(String idToken) async {
    final Response<dynamic> response;
    try {
      response = await _dio.post(
        ApiConstants.signInSocial,
        data: {
          'provider': 'google',
          'idToken': {'token': idToken},
        },
      );
    } on DioException catch (error) {
      throw GoogleSignInFailure.from(error);
    }
    _logDebug(
      'signInWithGoogle status=${response.statusCode} '
      'type=${response.data.runtimeType}',
    );
    final session = await _acceptSession(response, _parseJsonBody(response));
    if (session == null) {
      throw const GoogleSignInFailure(GoogleSignInFailureReason.unknown);
    }
    return session;
  }

  /// Emails a six-digit sign-in code for the pending challenge
  /// (`purpose: "login"` picks the "Login Verification Code" email).
  Future<void> sendSignInCode() async {
    try {
      await _dio.post(
        ApiConstants.sendSignInCode,
        data: const {'purpose': 'login'},
      );
    } on DioException catch (error) {
      throw SecondFactorFailure.from(error);
    }
  }

  /// Verifies [code]. On success the server sets the session cookie; the
  /// full session is then read back like any launch.
  Future<SessionModel> verifySignInCode(String code) async {
    final Response<dynamic> response;
    try {
      response = await _dio.post(
        ApiConstants.verifySignInCode,
        data: {'code': code},
      );
    } on DioException catch (error) {
      throw SecondFactorFailure.from(error);
    }
    final session = await _acceptSession(response, _parseJsonBody(response));
    if (session == null) {
      throw const SecondFactorFailure(SecondFactorFailureReason.unknown);
    }
    return session;
  }

  /// The required password change (ACC-2): `users.resetPassword` for the
  /// signed-in user with the current password, clearing `mustChangePassword`.
  /// The server keeps this session and ends the account's others.
  ///
  /// Throws [PasswordChangeFailure]. A 400 carries the server's own words
  /// (policy, breach, history, wrong current password). A 401 is a session
  /// the server ended, which the SessionInterceptor reports as revocation.
  Future<void> changeRequiredPassword({
    required String userId,
    required String currentPassword,
    required String newPassword,
    String? initiatedBy,
  }) async {
    try {
      await _dio.post(
        ApiConstants.resetPassword(userId),
        data: {
          'id': userId,
          'currentPassword': currentPassword,
          'newPassword': newPassword,
          'clearMustChangePassword': true,
          'reason': 'forced-password-change',
          if (initiatedBy != null) 'initiatedBy': initiatedBy,
        },
      );
    } on DioException catch (error) {
      throw PasswordChangeFailure.from(error);
    }
  }

  /// Drops a pending second-factor challenge (the user chose another
  /// account, or the challenge expired). Only cookies and the token go;
  /// drafts and their keys stay (PRD D3).
  Future<void> abandonSignIn() async {
    await _cookieJar.deleteAll();
    await _storage.deleteSessionToken();
  }

  /// A 200 sign-in or verify answer becomes the stored session. An account
  /// that must change its password keeps it too (ACC-2): its user carries
  /// `mustChangePassword` and the router allows only the change screen.
  Future<SessionModel?> _acceptSession(
    Response<dynamic> response,
    Map<String, dynamic>? body,
  ) async {
    if (response.statusCode != 200 || body == null || body['user'] is! Map) {
      return null;
    }
    final session = SessionModel.fromAuthResponse(body);
    await _storage.setSessionToken(session.session.token);
    return session;
  }

  static bool _mustChangePassword(Map<String, dynamic> body) {
    final user = body['user'];
    return user is Map<String, dynamic> && user['mustChangePassword'] == true;
  }

  /// Signs out and clears every stored credential on the device.
  ///
  /// The purge runs in `finally`, so a failed network sign-out still clears
  /// the device: the cookie jar (Keychain or Keystore), the stored session
  /// token, and everything else in secure storage except the local database
  /// keys (OFF-4: a user's kept drafts stay readable to them).
  Future<void> signOut() async {
    try {
      await _dio.post(ApiConstants.signOut);
    } finally {
      await _purgeDevice();
    }
  }

  Future<void> _purgeDevice() async {
    await _cookieJar.deleteAll();
    // Not the database keys: kept drafts stay readable to their user (OFF-4).
    await _storage.clearSessionData();
  }

  /// Fetches the current session from the backend.
  ///
  /// Returns `null` only when the server answers that there is no usable
  /// session (no body, 401 or 403). A timeout, a connection failure or a 5xx
  /// throws [SessionCheckFailed] instead: the user is not signed out by a bad
  /// network, and the app offers a retry (P01).
  Future<SessionModel?> getSession() async {
    if (!_launchChecked) {
      _launchChecked = true;
      if (await _notRemembered()) {
        // "Keep me signed in" was off: this launch starts signed out.
        await abandonSignIn();
        return null;
      }
    }
    final Response<dynamic> response;
    try {
      response = await _dio.get(ApiConstants.getSession);
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 401 || status == 403) return null;
      throw const SessionCheckFailed();
    }

    _logDebug(
      'getSession status=${response.statusCode} '
      'type=${response.data.runtimeType}',
    );

    final status = response.statusCode ?? 0;
    if (status >= 500) throw const SessionCheckFailed();
    final body = _parseJsonBody(response);
    if (status == 200 && body != null && body['user'] is Map) {
      // A required password change is still a session (ACC-2): the router
      // sends it to the change screen and the server refuses other work.
      final session = SessionModel.fromAuthResponse(body);
      if (body['needsRefresh'] != true) return session;
      return _renew(current: session);
    }
    return null;
  }

  /// Renews the session through the server's only renewal path,
  /// `POST /auth/get-session` (`deferSessionRefresh`: a GET never writes).
  /// The server extends the expiry and sends a fresh cookie, which the
  /// [CookieManager] stores in the same Keychain/Keystore jar.
  ///
  /// The server ending the session (401, 403 or an empty answer) returns
  /// `null`. A renewal that gets no answer (timeout, no connection, 5xx)
  /// keeps [current]: the session is still valid and the next activity tries
  /// again. A bad network never signs the user out (P01).
  Future<SessionModel?> _renew({required SessionModel current}) async {
    final Response<dynamic> response;
    try {
      response = await _dio.post(ApiConstants.getSession, data: const {});
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 401 || status == 403) return null;
      _logDebug('renew failed without an answer; keeping the session');
      return current;
    }
    final status = response.statusCode ?? 0;
    if (status >= 500) return current;
    final body = _parseJsonBody(response);
    if (status == 200 && body != null && body['user'] is Map) {
      _logDebug('session renewed');
      return SessionModel.fromAuthResponse(body);
    }
    return null;
  }

  /// The server ended the session (sign-out elsewhere, password change,
  /// suspension, assignment change): drop the dead cookie and session token.
  ///
  /// Unlike [signOut] this does not call the server (the session is already
  /// gone) and does not clear the rest of secure storage: unsynced drafts and
  /// their keys stay on the device for the same user's next sign-in (PRD D3).
  Future<void> clearRevokedSession() async {
    await _cookieJar.deleteAll();
    await _storage.deleteSessionToken();
  }
}

/// The outcome of [AuthRepository.beginSignIn].
sealed class SignInStep {
  const SignInStep();
}

/// Signed in; [session] is null only for an unexpected empty answer.
class SignedIn extends SignInStep {
  const SignedIn(this.session);

  final SessionModel? session;
}

/// The account requires an emailed code before a session exists (ACC-1).
class SecondFactorRequired extends SignInStep {
  const SecondFactorRequired();
}

/// Why a second-factor request failed, from the server's status and error
/// code (never its message text).
enum SecondFactorFailureReason {
  /// `INVALID_CODE`: the code is not the one sent.
  wrongCode,

  /// `OTP_HAS_EXPIRED`: the code is too old, or was used up.
  expired,

  /// `TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE`: five wrong codes; ask for a new one.
  tooManyAttempts,

  /// 429: wait [SecondFactorFailure.retryAfter] before trying again.
  rateLimited,

  /// `INVALID_TWO_FACTOR_COOKIE`: the sign-in challenge expired (10 minutes);
  /// sign in again.
  challengeExpired,

  /// No answer (timeout, no connection). Never reported as a wrong code.
  unreachable,

  /// The server failed (5xx), for example while sending the email.
  serverError,

  /// Anything else.
  unknown,
}

class SecondFactorFailure implements Exception {
  const SecondFactorFailure(this.reason, {this.retryAfter});

  /// Classifies a failed second-factor request by status and error code.
  factory SecondFactorFailure.from(DioException error) {
    final response = error.response;
    if (response == null) {
      return const SecondFactorFailure(SecondFactorFailureReason.unreachable);
    }
    final status = response.statusCode ?? 0;
    if (status == 429) {
      final seconds = int.tryParse(
        response.headers.value('x-retry-after') ??
            response.headers.value('retry-after') ??
            '',
      );
      return SecondFactorFailure(
        SecondFactorFailureReason.rateLimited,
        retryAfter: seconds == null ? null : Duration(seconds: seconds),
      );
    }
    if (status >= 500) {
      return const SecondFactorFailure(SecondFactorFailureReason.serverError);
    }
    final data = response.data;
    final code = data is Map ? data['code'] : null;
    return SecondFactorFailure(switch (code) {
      'INVALID_CODE' => SecondFactorFailureReason.wrongCode,
      'OTP_HAS_EXPIRED' => SecondFactorFailureReason.expired,
      'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE' =>
        SecondFactorFailureReason.tooManyAttempts,
      'INVALID_TWO_FACTOR_COOKIE' => SecondFactorFailureReason.challengeExpired,
      _ => SecondFactorFailureReason.unknown,
    });
  }

  final SecondFactorFailureReason reason;

  /// How long the server asked to wait (429 only).
  final Duration? retryAfter;

  @override
  String toString() => 'SecondFactorFailure(${reason.name})';
}

/// Why the server refused a Google sign-in (ACC-8), from its status and
/// error code (never its message text).
enum GoogleSignInFailureReason {
  /// 404: Google sign-in for the app is off on this server
  /// (`GOOGLE_MOBILE_CLIENT_IDS` or web Google sign-in not set up).
  notAvailable,

  /// 403 `PASSWORD_SIGN_IN_REQUIRED`: the account uses two-factor; it signs
  /// in with its password and emailed code.
  passwordSignInRequired,

  /// 401 or another 403: this Google account may not sign in here (not
  /// linked to an account, sign-up closed, unverified email, suspended).
  notAllowed,

  /// 429: too many attempts.
  rateLimited,

  /// No answer (timeout, no connection). Never reported as a refusal.
  unreachable,

  /// The server failed (5xx).
  serverError,

  /// Anything else.
  unknown,
}

class GoogleSignInFailure implements Exception {
  const GoogleSignInFailure(this.reason);

  /// Classifies a failed `POST /auth/sign-in/social` by status and code.
  factory GoogleSignInFailure.from(DioException error) {
    final response = error.response;
    if (response == null) {
      return const GoogleSignInFailure(GoogleSignInFailureReason.unreachable);
    }
    final status = response.statusCode ?? 0;
    final data = response.data;
    final code = data is Map ? data['code'] : null;
    if (status == 404) {
      return const GoogleSignInFailure(GoogleSignInFailureReason.notAvailable);
    }
    if (status == 403 && code == 'PASSWORD_SIGN_IN_REQUIRED') {
      return const GoogleSignInFailure(
        GoogleSignInFailureReason.passwordSignInRequired,
      );
    }
    if (status == 401 || status == 403) {
      return const GoogleSignInFailure(GoogleSignInFailureReason.notAllowed);
    }
    if (status == 429) {
      return const GoogleSignInFailure(GoogleSignInFailureReason.rateLimited);
    }
    if (status >= 500) {
      return const GoogleSignInFailure(GoogleSignInFailureReason.serverError);
    }
    return const GoogleSignInFailure(GoogleSignInFailureReason.unknown);
  }

  final GoogleSignInFailureReason reason;

  @override
  String toString() => 'GoogleSignInFailure(${reason.name})';
}

/// Why a required password change failed (ACC-2).
enum PasswordChangeFailureReason {
  /// 400: the server refused the passwords; [PasswordChangeFailure.serverMessage]
  /// holds its words (policy, breach, history, wrong current password).
  rejected,

  /// 503: the password check service is unavailable.
  checkUnavailable,

  /// 401: the session ended; the app goes to sign-in.
  sessionEnded,

  /// No answer (timeout, no connection).
  unreachable,

  /// Anything else.
  unknown,
}

class PasswordChangeFailure implements Exception {
  const PasswordChangeFailure(this.reason, {this.serverMessage});

  /// Classifies a failed `users.resetPassword` call. For a 400 it keeps the
  /// server's message: oRPC input validation puts each policy message in
  /// `data.issues`, service checks in `message`. Text that is empty, long or
  /// carries a URL is dropped (P14) and a fixed sentence is shown instead.
  factory PasswordChangeFailure.from(DioException error) {
    final response = error.response;
    if (response == null) {
      return const PasswordChangeFailure(
        PasswordChangeFailureReason.unreachable,
      );
    }
    final status = response.statusCode ?? 0;
    if (status == 401) {
      return const PasswordChangeFailure(
        PasswordChangeFailureReason.sessionEnded,
      );
    }
    if (status == 503) {
      return const PasswordChangeFailure(
        PasswordChangeFailureReason.checkUnavailable,
      );
    }
    if (status != 400) {
      return const PasswordChangeFailure(PasswordChangeFailureReason.unknown);
    }
    return PasswordChangeFailure(
      PasswordChangeFailureReason.rejected,
      serverMessage: _safeServerMessage(response.data),
    );
  }

  static String? _safeServerMessage(Object? data) {
    if (data is! Map) return null;
    final issues = data['data'] is Map ? (data['data'] as Map)['issues'] : null;
    final parts = <String>[
      if (issues is List)
        for (final issue in issues)
          if (issue is Map && issue['message'] is String)
            issue['message'] as String,
    ];
    if (parts.isEmpty) {
      final message =
          data['message'] ??
          (data['error'] is Map ? (data['error'] as Map)['message'] : null);
      if (message is String) parts.add(message);
    }
    final text = parts
        .map((part) => part.trim())
        .where((part) => part.isNotEmpty)
        .join('. ');
    if (text.isEmpty ||
        text.length > 300 ||
        text == 'Input validation failed' ||
        RegExp(r'https?://|www\.', caseSensitive: false).hasMatch(text)) {
      return null;
    }
    return text.endsWith('.') ? text : '$text.';
  }

  final PasswordChangeFailureReason reason;

  /// The server's own words for a [PasswordChangeFailureReason.rejected].
  final String? serverMessage;

  @override
  String toString() => 'PasswordChangeFailure(${reason.name})';
}

/// A step that only the web app supports yet (handoff F1).
enum WebOnlyStep { twoFactor, passwordChange }

/// Thrown by [AuthRepository.signIn] when the account needs [step] first.
class WebOnlyStepRequired implements Exception {
  const WebOnlyStepRequired(this.step);

  final WebOnlyStep step;

  @override
  String toString() => 'WebOnlyStepRequired(${step.name})';
}

/// The session check could not get an answer (timeout, no connection, 5xx).
/// Not the same as signed out (P01).
class SessionCheckFailed implements Exception {
  const SessionCheckFailed();

  @override
  String toString() => 'SessionCheckFailed';
}

@Riverpod(keepAlive: true)
AuthRepository authRepository(Ref ref) {
  final dio = ref.watch(dioProvider);
  final storage = ref.watch(secureStorageProvider);
  final cookieJar = ref.watch(cookieJarProvider);
  return AuthRepository(dio, storage, cookieJar);
}
