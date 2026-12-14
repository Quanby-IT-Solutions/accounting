import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/account_deletion/data/account_deletion_request.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';

/// Why an account deletion request did not succeed, by status and error type
/// (never by message text). Nothing on the phone is removed for any of them.
enum AccountDeletionFailureReason {
  /// The server refused it (wrong password, no permission, last
  /// administrator); [AccountDeletionFailure.serverMessage] says why.
  refused,

  /// 429.
  rateLimited,

  /// 404: this server has no account deletion endpoint.
  unavailable,

  /// 401: the session ended; the app goes to sign-in.
  sessionEnded,

  /// The request never left the phone.
  notSent,

  /// No usable answer: the server may or may not have received it.
  unconfirmed,
}

class AccountDeletionFailure implements Exception {
  const AccountDeletionFailure(this.reason, {this.serverMessage});

  factory AccountDeletionFailure.from(DioException error) {
    if (error.error is WritesPaused ||
        error.type == DioExceptionType.connectionTimeout) {
      return const AccountDeletionFailure(AccountDeletionFailureReason.notSent);
    }
    final response = error.response;
    final status = response?.statusCode ?? 0;
    return switch (status) {
      401 => const AccountDeletionFailure(
        AccountDeletionFailureReason.sessionEnded,
      ),
      404 => const AccountDeletionFailure(
        AccountDeletionFailureReason.unavailable,
      ),
      429 => const AccountDeletionFailure(
        AccountDeletionFailureReason.rateLimited,
      ),
      >= 400 && < 500 => AccountDeletionFailure(
        AccountDeletionFailureReason.refused,
        serverMessage: _safeServerMessage(response?.data),
      ),
      _ => const AccountDeletionFailure(
        AccountDeletionFailureReason.unconfirmed,
      ),
    };
  }

  /// The server's own words, dropped when empty, long or carrying a URL
  /// (P14), like the ACC-2 password rejections.
  static String? _safeServerMessage(Object? data) {
    if (data is! Map) return null;
    final nested = data['error'];
    final message =
        data['message'] ?? (nested is Map ? nested['message'] : null);
    if (message is! String) return null;
    final text = message.trim();
    if (text.isEmpty ||
        text.length > 300 ||
        RegExp(r'https?://|www\.', caseSensitive: false).hasMatch(text)) {
      return null;
    }
    return text;
  }

  final AccountDeletionFailureReason reason;
  final String? serverMessage;

  /// What the screen says.
  String get message => switch (reason) {
    AccountDeletionFailureReason.refused =>
      serverMessage ??
          'The server refused the request. Your account was not changed.',
    AccountDeletionFailureReason.rateLimited =>
      'Too many attempts. Wait a few minutes, then try again.',
    AccountDeletionFailureReason.unavailable =>
      'Account deletion is not available on this server yet. Your account '
          'was not changed. Ask your company administrator.',
    AccountDeletionFailureReason.sessionEnded =>
      'Your session ended. Sign in again.',
    AccountDeletionFailureReason.notSent =>
      'The request was not sent. Check your connection and try again.',
    AccountDeletionFailureReason.unconfirmed =>
      'We could not confirm that the server received your request. Nothing '
          'was removed from this phone. Check your connection before trying '
          'again. If you are signed out and cannot sign in, the request was '
          'received.',
  };

  @override
  String toString() => 'AccountDeletionFailure(${reason.name})';
}

/// Sends the request. Once per call, with no `Idempotency-Key` and no resend:
/// the stored receipt would hold a hash of a body that contains the password,
/// and a replay after success has no session to run in
/// (`docs/write-operations.md`).
class AccountDeletionRepository {
  AccountDeletionRepository(this._dio);

  final Dio _dio;

  Future<void> request(AccountDeletionRequest request) async {
    final Response<dynamic> response;
    try {
      response = await _dio.post(
        ApiConstants.accountDeletionRequests,
        data: request.toJson(),
      );
    } on DioException catch (error) {
      throw AccountDeletionFailure.from(error);
    }
    if (!AccountDeletionRequest.accepted(response.statusCode, response.data)) {
      throw const AccountDeletionFailure(
        AccountDeletionFailureReason.unconfirmed,
      );
    }
  }
}
