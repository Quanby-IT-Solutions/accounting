import 'package:dio/dio.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/google_id_token_source.dart';

/// Maps an auth failure to a fixed, user-facing string.
///
/// Errors used to be rendered with `error.toString()`, and the Dio branch fell
/// back to `error.message`, which embeds the host and port it tried to reach.
/// That put internal infrastructure on a user's screen — and into any
/// screenshot they send to support.
///
/// Every branch below returns a fixed string. Nothing derived from the
/// exception is interpolated, so there is no path by which a URL, a stack
/// frame or a server's raw text can reach the UI.
String authErrorMessage(Object? error) {
  if (error is DioException) {
    switch (error.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        return 'The server took too long to respond. Please try again.';
      case DioExceptionType.connectionError:
        return 'Could not reach the server. Check your connection and try again.';
      case DioExceptionType.badCertificate:
        return 'Could not establish a secure connection.';
      case DioExceptionType.cancel:
        return 'The request was cancelled.';
      case DioExceptionType.badResponse:
      case DioExceptionType.unknown:
        return _fromStatus(error.response?.statusCode);
    }
  }

  return 'Something went wrong. Please try again.';
}

/// Status-based text. Deliberately coarse: the distinctions a user can act on
/// are "your credentials", "slow down", and "not your fault".
String _fromStatus(int? status) {
  if (status == null) return 'Something went wrong. Please try again.';

  if (status == 401 || status == 403) {
    // Same string for both, and for a missing account: a distinct message per
    // case is an account-enumeration oracle, exactly as in the reset flow.
    // The server answers a locked or suspended account the same way on
    // purpose (INVALID_EMAIL_OR_PASSWORD), so the lock is explained here
    // without saying which case applies.
    return 'Incorrect email or password. Accounts lock after repeated failed '
        'attempts; ask your administrator if you cannot sign in.';
  }
  if (status == 422 || status == 400) {
    return 'Please check the details you entered.';
  }
  if (status == 429) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (status >= 500) {
    return 'The server is having trouble. Please try again shortly.';
  }

  return 'Something went wrong. Please try again.';
}

/// The notice for a step only the web app supports yet (handoff F1).
String webOnlyStepMessage(WebOnlyStep step) {
  switch (step) {
    case WebOnlyStep.twoFactor:
      return 'This account uses two-factor authentication, which the mobile '
          'app does not support yet. Sign in on the web app.';
    case WebOnlyStep.passwordChange:
      return 'This account must change its password first. Sign in on the '
          'web app to set a new password, then sign in here again.';
  }
}

/// A fixed sentence for a failed second-factor request (ACC-1), chosen by
/// the server's status and error code. A connectivity failure is never
/// reported as a wrong code.
String secondFactorFailureMessage(SecondFactorFailure failure) {
  switch (failure.reason) {
    case SecondFactorFailureReason.wrongCode:
      return 'That code is not correct. Check the latest email and try again.';
    case SecondFactorFailureReason.expired:
      return 'That code has expired. Request a new code.';
    case SecondFactorFailureReason.tooManyAttempts:
      return 'Too many wrong codes. Request a new code.';
    case SecondFactorFailureReason.rateLimited:
      final seconds = failure.retryAfter?.inSeconds;
      return seconds == null || seconds <= 0
          ? 'Too many requests. Wait a moment, then try again.'
          : 'Too many requests. Try again in $seconds seconds.';
    case SecondFactorFailureReason.challengeExpired:
      return 'This sign-in took too long. Sign in again.';
    case SecondFactorFailureReason.unreachable:
      return 'Could not reach the server. Check your connection and try again.';
    case SecondFactorFailureReason.serverError:
      return 'The server could not send or check the code. Try again shortly.';
    case SecondFactorFailureReason.unknown:
      return 'Something went wrong. Please try again.';
  }
}

/// The sentence for a failed required password change (ACC-2). A server
/// rejection shows the server's own words (policy, breach, history, wrong
/// current password), already checked by [PasswordChangeFailure.from].
String passwordChangeFailureMessage(PasswordChangeFailure failure) {
  switch (failure.reason) {
    case PasswordChangeFailureReason.rejected:
      return failure.serverMessage ??
          'The new password was not accepted. Check the requirements and try again.';
    case PasswordChangeFailureReason.checkUnavailable:
      return 'The password check is unavailable right now. Try again shortly.';
    case PasswordChangeFailureReason.sessionEnded:
      return 'Your session ended. Sign in again.';
    case PasswordChangeFailureReason.unreachable:
      return 'Could not reach the server. Check your connection and try again.';
    case PasswordChangeFailureReason.unknown:
      return 'Something went wrong. Please try again.';
  }
}

/// A fixed sentence for a Google sign-in the server refused or could not
/// answer (ACC-8). No answer is never reported as a refused account, and a
/// refusal never says which rule applied.
String googleSignInFailureMessage(GoogleSignInFailure failure) {
  switch (failure.reason) {
    case GoogleSignInFailureReason.notAvailable:
      return 'Google sign-in is not available here. Sign in with your email '
          'and password.';
    case GoogleSignInFailureReason.passwordSignInRequired:
      return 'This account uses two-factor authentication. Sign in with your '
          'email and password, then enter the code.';
    case GoogleSignInFailureReason.notAllowed:
      return 'This Google account can’t sign in here. Use the email and '
          'password of your accounting account, or ask your administrator.';
    case GoogleSignInFailureReason.rateLimited:
      return 'Too many attempts. Please wait a moment and try again.';
    case GoogleSignInFailureReason.unreachable:
      return 'Could not reach the server. Check your connection and try again.';
    case GoogleSignInFailureReason.serverError:
      return 'The server is having trouble. Please try again shortly.';
    case GoogleSignInFailureReason.unknown:
      return 'Google sign-in couldn’t finish. Try again or use your email.';
  }
}

/// A fixed sentence for a Google sign-in that failed on the phone, before
/// the server was asked (ACC-8). Closing Google's sheet is not a failure and
/// shows nothing.
String googleAccountFailureMessage(GoogleAccountFailure failure) {
  switch (failure.reason) {
    case GoogleAccountFailureReason.notConfigured:
      return 'Google sign-in is not set up for this app yet. Sign in with '
          'your email and password.';
    case GoogleAccountFailureReason.unavailable:
      return 'Google sign-in can’t open on this phone. Sign in with your '
          'email and password.';
    case GoogleAccountFailureReason.failed:
      return 'Google sign-in couldn’t finish. Try again or use your email.';
  }
}
