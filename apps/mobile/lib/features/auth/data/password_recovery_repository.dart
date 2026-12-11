import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/services/api/api_client.dart';

/// Password recovery before sign-in (ACC-3, M02): `users.requestForgotPassword`
/// and `users.completeForgotPassword`. Both are anonymous; the generic Better
/// Auth reset routes are disabled on the server.
///
/// Neither call carries an `Idempotency-Key` (there is no user for a receipt)
/// and neither is resent automatically. Nothing is stored or logged: the
/// completion body holds the emailed token and the new password (P14).
class PasswordRecoveryRepository {
  PasswordRecoveryRepository(this._dio);

  final Dio _dio;

  /// Asks for a reset email. The server answers the same whether or not the
  /// account exists.
  Future<void> requestReset(String email) =>
      _post(ApiConstants.requestForgotPassword, {'email': email});

  /// Sets [newPassword] with the emailed [token]. The server alone decides
  /// whether the token is valid for [email].
  Future<void> completeReset({
    required String email,
    required String token,
    required String newPassword,
  }) => _post(ApiConstants.completeForgotPassword, {
    'email': email,
    'token': token,
    'newPassword': newPassword,
  });

  Future<void> _post(String url, Map<String, String> body) async {
    final Response<dynamic> response;
    try {
      response = await _dio.post(url, data: body);
    } on DioException catch (error) {
      throw PasswordRecoveryFailure.from(error);
    }
    // Both routes answer `{message}`. A 200 without it (a captive portal, for
    // example) did not come from the server and confirms nothing.
    final data = response.data;
    if (data is! Map || data['message'] is! String) {
      throw const PasswordRecoveryFailure(
        PasswordRecoveryFailureReason.noAnswer,
      );
    }
  }
}

enum PasswordRecoveryFailureReason {
  /// 400 "Invalid or expired reset link": expired, used, or not this account's.
  linkInvalid,

  /// Any other 400; [PasswordRecoveryFailure.serverMessage] holds its words
  /// (password policy, breach, history).
  rejected,

  /// 429: wait [PasswordRecoveryFailure.retryAfter].
  rateLimited,

  /// 503: the password check service is unavailable. Nothing changed.
  checkUnavailable,

  /// The request never left the device (no connection, or writes paused).
  notSent,

  /// Sent, but no usable answer (timeout, 5xx): it may have been applied.
  noAnswer,

  /// Anything else.
  unknown,
}

class PasswordRecoveryFailure implements Exception {
  const PasswordRecoveryFailure(
    this.reason, {
    this.serverMessage,
    this.retryAfter,
  });

  /// The server's only wording for a refused token; it has no error code.
  static const _invalidLink = 'Invalid or expired reset link.';

  factory PasswordRecoveryFailure.from(DioException error) {
    final response = error.response;
    if (response == null) {
      return PasswordRecoveryFailure(switch (error.type) {
        DioExceptionType.connectionError ||
        DioExceptionType.connectionTimeout ||
        DioExceptionType.badCertificate ||
        DioExceptionType.cancel => PasswordRecoveryFailureReason.notSent,
        _ => PasswordRecoveryFailureReason.noAnswer,
      });
    }
    final status = response.statusCode ?? 0;
    if (status == 429) {
      final seconds = int.tryParse(response.headers.value('retry-after') ?? '');
      return PasswordRecoveryFailure(
        PasswordRecoveryFailureReason.rateLimited,
        retryAfter: seconds == null ? null : Duration(seconds: seconds),
      );
    }
    if (status == 503) {
      return const PasswordRecoveryFailure(
        PasswordRecoveryFailureReason.checkUnavailable,
      );
    }
    if (status >= 500) {
      return const PasswordRecoveryFailure(
        PasswordRecoveryFailureReason.noAnswer,
      );
    }
    if (status != 400) {
      return const PasswordRecoveryFailure(
        PasswordRecoveryFailureReason.unknown,
      );
    }
    // The same filter as the signed-in change: no URL, bounded length (P14).
    final message = PasswordChangeFailure.from(error).serverMessage;
    return PasswordRecoveryFailure(
      message == _invalidLink
          ? PasswordRecoveryFailureReason.linkInvalid
          : PasswordRecoveryFailureReason.rejected,
      serverMessage: message,
    );
  }

  final PasswordRecoveryFailureReason reason;
  final String? serverMessage;
  final Duration? retryAfter;

  @override
  String toString() => 'PasswordRecoveryFailure(${reason.name})';
}

final passwordRecoveryRepositoryProvider = Provider<PasswordRecoveryRepository>(
  (ref) => PasswordRecoveryRepository(ref.watch(dioProvider)),
);
