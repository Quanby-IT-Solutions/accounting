import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/services/api/api_client.dart';

/// The signed-in account's session and second-factor state, from
/// `GET /auth/get-session` (ACC-7, M03).
class SecurityOverview {
  const SecurityOverview({
    required this.twoFactorEnabled,
    this.signedInSince,
    this.expiresAt,
  });

  final bool twoFactorEnabled;

  /// The session's `createdAt` and `expiresAt` instants.
  final DateTime? signedInSince;
  final DateTime? expiresAt;
}

/// Why an emailed code is asked for (the `purpose` body field).
enum TwoFactorPurpose { enable, disable }

/// Account security calls (ACC-7). None of these writes is ever resent, and
/// none carries an `Idempotency-Key` (see `docs/write-operations.md`).
///
/// Writes throw the [DioException] as it is; `security_failure.dart` reads it.
class SecurityRepository {
  SecurityRepository(this._dio);

  final Dio _dio;

  /// The overview, or `null` when the server answers that the session is over
  /// (401, 403 or no session). No answer, or an unusable one, throws
  /// [SessionCheckFailed]: that is not a sign-out (P01).
  Future<SecurityOverview?> loadOverview() async {
    final Response<dynamic> response;
    try {
      response = await _dio.get<dynamic>(
        ApiConstants.getSession,
        queryParameters: const {'disableRefresh': 'true'},
      );
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 401 || status == 403) return null;
      throw const SessionCheckFailed();
    }
    final body = response.data;
    if (body == null || body == '' || body == 'null') return null;
    if (body is! Map || body['user'] is! Map || body['session'] is! Map) {
      throw const SessionCheckFailed();
    }
    final user = body['user'] as Map;
    final session = body['session'] as Map;
    DateTime? instant(Object? value) =>
        value is String ? DateTime.tryParse(value) : null;
    return SecurityOverview(
      twoFactorEnabled: user['twoFactorEnabled'] == true,
      signedInSince: instant(session['createdAt']),
      expiresAt: instant(session['expiresAt']),
    );
  }

  /// `users.resetPassword` for the signed-in user. The server applies its
  /// password policy, keeps this session and ends the account's others.
  Future<void> changePassword({
    required String userId,
    required String currentPassword,
    required String newPassword,
    String? initiatedBy,
  }) => _dio.post<dynamic>(
    ApiConstants.resetPassword(userId),
    data: {
      'id': userId,
      'currentPassword': currentPassword,
      'newPassword': newPassword,
      'clearMustChangePassword': true,
      'reason': 'account-security',
      if (initiatedBy != null) 'initiatedBy': initiatedBy,
    },
  );

  /// Emails a six-digit code. `trustDevice` goes with `enable` as the web
  /// sends it: today's server drops `purpose` and titles the email from it.
  Future<void> sendCode(TwoFactorPurpose purpose) => _dio.post<dynamic>(
    ApiConstants.sendSignInCode,
    data: {
      'purpose': purpose.name,
      if (purpose == TwoFactorPurpose.enable) 'trustDevice': true,
    },
  );

  /// Checks the emailed code. While two-factor is off, a correct code turns
  /// it on and the server replaces this session (the cookie jar takes the new
  /// cookie).
  Future<void> verifyCode(String code) =>
      _dio.post<dynamic>(ApiConstants.verifySignInCode, data: {'code': code});

  /// Turns two-factor off. The server asks for the password and replaces
  /// this session.
  Future<void> disableTwoFactor(String password) => _dio.post<dynamic>(
    ApiConstants.disableTwoFactor,
    data: {'password': password},
  );
}

final securityRepositoryProvider = Provider<SecurityRepository>(
  (ref) => SecurityRepository(ref.watch(dioProvider)),
);
