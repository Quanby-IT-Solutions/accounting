import 'package:dio/dio.dart';

/// Watches API traffic for the two session events the app must act on
/// (FND-3, RF-1):
///
/// - **Activity.** The server renews a session only through
///   `POST /auth/get-session`, and only after its update age (5 minutes).
///   After a successful call, once per [renewalCheckInterval], [onActivity] is
///   called so the session can be checked and renewed while the user works.
/// - **Revocation.** A 401 from any non-auth endpoint means the server ended
///   the session (sign-out elsewhere, password change, suspension, assignment
///   change). [onRevoked] is called once; [markSignedIn] re-arms it.
///
/// It never retries, never changes a response, and never touches the cookie
/// or any stored data itself. Auth calls (`/auth/...`) are ignored: their 401s
/// are answers to the session check, which [AuthRepository] handles.
class SessionInterceptor extends Interceptor {
  SessionInterceptor({
    this.renewalCheckInterval = const Duration(minutes: 5),
    DateTime Function()? clock,
  }) : _clock = clock ?? DateTime.now;

  /// How often activity may trigger a session check. Matches the server's
  /// `updateAge`, so a check finds a renewal due at most every interval.
  final Duration renewalCheckInterval;
  final DateTime Function() _clock;

  /// Called after authenticated activity when a session check is due.
  void Function()? onActivity;

  /// Called once when the server answers 401 to an authenticated call.
  void Function()? onRevoked;

  DateTime? _lastCheck;
  bool _revokedReported = false;

  /// The session was just confirmed (sign-in, launch check or renewal):
  /// restart the renewal clock and report the next revocation again.
  void markSignedIn() {
    _lastCheck = _clock();
    _revokedReported = false;
  }

  static bool _isAuth(String path) =>
      RegExp(r'/api/v\d+/auth(?:/|$)').hasMatch(path);

  @override
  void onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) {
    if (!_isAuth(response.requestOptions.uri.path)) {
      final now = _clock();
      final last = _lastCheck;
      if (last == null || now.difference(last) >= renewalCheckInterval) {
        _lastCheck = now;
        onActivity?.call();
      }
    }
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    if (err.response?.statusCode == 401 &&
        !_isAuth(err.requestOptions.uri.path) &&
        !_revokedReported) {
      _revokedReported = true;
      onRevoked?.call();
    }
    handler.next(err);
  }
}
