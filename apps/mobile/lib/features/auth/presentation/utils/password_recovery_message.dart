import 'package:mobile/features/auth/data/password_recovery_repository.dart';

/// Shown after every accepted reset request, whether or not the account
/// exists (the server's own words).
const resetRequestedMessage =
    'If this address is registered, a password reset link will be sent.';

String _wait(Duration? retryAfter) {
  final seconds = retryAfter?.inSeconds ?? 0;
  if (seconds <= 0) return 'Try again later.';
  final minutes = (seconds / 60).ceil();
  return 'Try again in $minutes ${minutes == 1 ? 'minute' : 'minutes'}.';
}

/// The sentence for a failed reset request. Nothing here depends on whether
/// the account exists.
String resetRequestFailureMessage(PasswordRecoveryFailure failure) =>
    switch (failure.reason) {
      PasswordRecoveryFailureReason.rateLimited =>
        'Too many reset requests. ${_wait(failure.retryAfter)}',
      PasswordRecoveryFailureReason.notSent =>
        'Could not reach the server. Check your connection and try again.',
      PasswordRecoveryFailureReason.noAnswer =>
        'The server did not answer. Check your email before trying again.',
      PasswordRecoveryFailureReason.rejected ||
      PasswordRecoveryFailureReason.linkInvalid =>
        'Enter a valid email address.',
      PasswordRecoveryFailureReason.checkUnavailable ||
      PasswordRecoveryFailureReason.unknown =>
        'Something went wrong. Please try again.',
    };

/// The sentence for a failed reset completion.
String resetCompletionFailureMessage(PasswordRecoveryFailure failure) =>
    switch (failure.reason) {
      PasswordRecoveryFailureReason.linkInvalid =>
        'Invalid or expired reset link. A link works once and expires after '
            '15 minutes. Request a new link and use the newest email.',
      PasswordRecoveryFailureReason.rejected =>
        failure.serverMessage ??
            'The new password was not accepted. Check the requirements and '
                'try again.',
      PasswordRecoveryFailureReason.rateLimited =>
        'Too many attempts. ${_wait(failure.retryAfter)}',
      PasswordRecoveryFailureReason.checkUnavailable =>
        'The password check is unavailable right now. Try again shortly.',
      PasswordRecoveryFailureReason.notSent =>
        'Could not reach the server. Check your connection and try again.',
      PasswordRecoveryFailureReason.noAnswer =>
        'The server did not answer, so your password may already have '
            'changed. Try signing in with the new password before you send it '
            'again.',
      PasswordRecoveryFailureReason.unknown =>
        'Something went wrong. Please try again.',
    };
