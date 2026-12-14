import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'registration_repository.g.dart';

/// The application's public `POST /registration` (ACC-4, M02). It creates the
/// account only: no session, no company and no client access. Signing in is a
/// separate, explicit step.
class RegistrationRepository {
  RegistrationRepository(this._dio);

  final Dio _dio;

  /// Creates the account once and returns the email as the server stored it.
  /// Never resent automatically. Throws [RegistrationFailure].
  ///
  /// Not a `WriteOperation`, so no `Idempotency-Key`: with no signed-in user
  /// the server keeps no receipt (`docs/write-operations.md`).
  ///
  /// The server accepts exactly these three fields; the confirmation is
  /// checked on the device.
  Future<String> register({
    required String name,
    required String email,
    required String password,
  }) async {
    final Response<dynamic> response;
    try {
      response = await _dio.post<dynamic>(
        ApiConstants.registration,
        data: {'name': name, 'email': email, 'password': password},
      );
    } on DioException catch (error) {
      throw RegistrationFailure.from(error);
    }
    final body = response.data;
    if (body is Map && body['id'] is String && body['email'] is String) {
      return body['email'] as String;
    }
    // A 2xx that is not the server's answer (a captive portal, a proxy page)
    // confirms nothing.
    throw const RegistrationFailure(RegistrationFailureReason.unconfirmed);
  }
}

/// Why `POST /registration` failed, from the status only.
enum RegistrationFailureReason {
  /// 400: the server refused the details (password policy, breach, email).
  rejected,

  /// 409: an account with this email already exists.
  emailTaken,

  /// 429: too many sign-ups from this address.
  tooMany,

  /// 503 from the server: the password check is unavailable.
  unavailable,

  /// The connection never opened, so nothing was sent.
  unreachable,

  /// No usable answer: the account may or may not exist (P08).
  unconfirmed,
}

class RegistrationFailure implements Exception {
  const RegistrationFailure(this.reason, {this.serverMessage});

  factory RegistrationFailure.from(DioException error) {
    final response = error.response;
    if (response == null) {
      return RegistrationFailure(
        error.type == DioExceptionType.connectionTimeout
            ? RegistrationFailureReason.unreachable
            : RegistrationFailureReason.unconfirmed,
      );
    }
    final message = _serverMessage(response.data);
    final reason = switch (response.statusCode) {
      400 => RegistrationFailureReason.rejected,
      409 => RegistrationFailureReason.emailTaken,
      429 => RegistrationFailureReason.tooMany,
      // Only the server's own envelope: a gateway's 503 says nothing about
      // whether the request got through.
      503 when message != null => RegistrationFailureReason.unavailable,
      _ => RegistrationFailureReason.unconfirmed,
    };
    return RegistrationFailure(
      reason,
      serverMessage: reason == RegistrationFailureReason.unconfirmed
          ? null
          : message,
    );
  }

  final RegistrationFailureReason reason;

  /// The server's own words, shown as they are.
  final String? serverMessage;

  /// Reads `{error: {message, details: {errors: [{message}]}}}`. The
  /// validation issues are the specific messages (`error.message` is then only
  /// "Validation failed"). Text that is long or carries a URL is dropped (P14).
  static String? _serverMessage(Object? data) {
    if (data is! Map || data['error'] is! Map) return null;
    final error = data['error'] as Map;
    final details = error['details'];
    final issues = details is Map ? details['errors'] : null;
    var parts = [
      if (issues is List)
        for (final issue in issues)
          if (issue is Map) issue['message'],
    ];
    if (parts.isEmpty && error['message'] != 'Validation failed') {
      parts = [error['message']];
    }
    final url = RegExp(r'https?://|www\.', caseSensitive: false);
    final safe = {
      for (final part in parts.whereType<String>())
        if (part.trim().isNotEmpty && part.length <= 300 && !url.hasMatch(part))
          part.trim(),
    };
    return safe.isEmpty ? null : safe.join('\n');
  }

  @override
  String toString() => 'RegistrationFailure(${reason.name})';
}

/// The sentence for a failed registration: the server's own words where it
/// gave them, otherwise a fixed one.
String registrationFailureMessage(RegistrationFailure failure) {
  final message = failure.serverMessage;
  if (message != null) return message;
  return switch (failure.reason) {
    RegistrationFailureReason.rejected =>
      'Please check the details you entered.',
    RegistrationFailureReason.emailTaken =>
      'An account with this email already exists. Please sign in.',
    RegistrationFailureReason.tooMany =>
      'Too many sign-up attempts. Please try again later.',
    RegistrationFailureReason.unavailable =>
      'The service is unavailable right now. Try again shortly.',
    RegistrationFailureReason.unreachable =>
      'Could not reach the server. Check your connection and try again.',
    RegistrationFailureReason.unconfirmed =>
      'We could not confirm that your account was created. Try signing in '
          'before you create it again.',
  };
}

@Riverpod(keepAlive: true)
RegistrationRepository registrationRepository(Ref ref) =>
    RegistrationRepository(ref.watch(dioProvider));
