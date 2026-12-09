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

  static bool _mustChangePassword(Map<String, dynamic> body) {
    final user = body['user'];
    return user is Map<String, dynamic> && user['mustChangePassword'] == true;
  }

  /// Signs out and clears every stored credential on the device.
  ///
  /// The purge runs in `finally`, so a failed network sign-out still clears
  /// the device: the cookie jar (Keychain or Keystore), the stored session
  /// token, and everything else in secure storage.
  Future<void> signOut() async {
    try {
      await _dio.post(ApiConstants.signOut);
    } finally {
      await _purgeDevice();
    }
  }

  Future<void> _purgeDevice() async {
    await _cookieJar.deleteAll();
    await _storage.clearAll();
  }

  /// Fetches the current session from the backend.
  ///
  /// Returns `null` only when the server answers that there is no usable
  /// session (no body, 401 or 403). A timeout, a connection failure or a 5xx
  /// throws [SessionCheckFailed] instead: the user is not signed out by a bad
  /// network, and the app offers a retry (P01).
  Future<SessionModel?> getSession() async {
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
      if (_mustChangePassword(body)) return null;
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
      if (_mustChangePassword(body)) return null;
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
