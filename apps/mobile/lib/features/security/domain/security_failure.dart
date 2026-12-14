import 'package:dio/dio.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';

/// How a failed security change reads, from the server's status and error
/// code (ACC-7).
class SecurityFailure {
  const SecurityFailure(
    this.message, {
    this.checkSession = false,
    this.unconfirmed = false,
    this.retryAfter,
  });

  final String message;

  /// The answer may mean the session is over: ask `get-session`, which alone
  /// decides (P01).
  final bool checkSession;

  /// The change may or may not have happened (P08): show the server's current
  /// state before anything is tried again.
  final bool unconfirmed;

  /// How long the server asked to wait (429).
  final Duration? retryAfter;
}

/// No answer after the request may have left the device, or a server error
/// that can follow a committed change.
bool _outcomeUnknown(DioException error) {
  final status = error.response?.statusCode;
  if (status != null) return status >= 500 && status != 503;
  return error.type != DioExceptionType.connectionTimeout &&
      error.type != DioExceptionType.cancel;
}

const _denied = 'Your account is not allowed to make this change.';
const _notSent =
    'Changes are paused or the server could not be reached. Nothing was sent.';

SecurityFailure passwordFailure(DioException error) {
  if (_outcomeUnknown(error)) {
    return const SecurityFailure(
      'The server did not confirm the change, so your password may or may '
      'not have changed. If your current password is now refused, use the '
      'new one.',
      checkSession: true,
      unconfirmed: true,
    );
  }
  if (error.type == DioExceptionType.cancel) {
    return const SecurityFailure(_notSent);
  }
  if (error.response?.statusCode == 403) {
    return const SecurityFailure(_denied);
  }
  if (error.response?.statusCode == 429) {
    return const SecurityFailure(
      'Too many requests. Wait a moment, then try again.',
    );
  }
  final failure = PasswordChangeFailure.from(error);
  return SecurityFailure(
    passwordChangeFailureMessage(failure),
    checkSession: failure.reason == PasswordChangeFailureReason.sessionEnded,
  );
}

/// A failed `send-otp` or `verify-otp`. [changes] says the request could have
/// turned two-factor on (a code verified while it is off).
SecurityFailure codeFailure(DioException error, {bool changes = false}) {
  if (error.type == DioExceptionType.cancel) {
    return const SecurityFailure(_notSent);
  }
  if (changes && _outcomeUnknown(error)) return _toggleUnknown;
  if (error.response?.statusCode == 403) {
    return const SecurityFailure(_denied);
  }
  final failure = SecondFactorFailure.from(error);
  // With no live session the server looks for a sign-in challenge instead.
  final sessionGone =
      failure.reason == SecondFactorFailureReason.challengeExpired ||
      (error.response?.statusCode == 401 &&
          failure.reason == SecondFactorFailureReason.unknown);
  return SecurityFailure(
    sessionGone
        ? 'Checking your session…'
        : secondFactorFailureMessage(failure),
    checkSession: sessionGone,
    retryAfter: failure.retryAfter,
  );
}

const _toggleUnknown = SecurityFailure(
  'The server did not confirm the change. The status above shows what it '
  'says now.',
  checkSession: true,
  unconfirmed: true,
);

SecurityFailure disableFailure(DioException error) {
  if (error.type == DioExceptionType.cancel) {
    return const SecurityFailure(_notSent);
  }
  if (_outcomeUnknown(error)) return _toggleUnknown;
  final data = error.response?.data;
  if (data is Map && data['code'] == 'INVALID_PASSWORD') {
    return const SecurityFailure('The current password is incorrect.');
  }
  return codeFailure(error);
}
