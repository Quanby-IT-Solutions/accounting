import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:mobile/core/constants/google_sign_in_constants.dart';

/// Gets a Google ID token on the phone with Google's native SDK (ACC-8).
///
/// The token is handed straight to `AuthRepository.signInWithGoogle` and is
/// never stored, cached or logged. Google decides which account signs in;
/// the backend decides whether that account may use the app.
abstract class GoogleIdTokenSource {
  /// The ID token for the account the user picked, or `null` when they
  /// closed Google's sheet (cancelling is not an error).
  ///
  /// Throws [GoogleAccountFailure] when the phone could not get a token.
  Future<String?> obtainIdToken();
}

/// Why the phone could not get a Google ID token.
enum GoogleAccountFailureReason {
  /// This build or Google Cloud project is not set up for Google sign-in
  /// (client IDs, Android signing certificate, iOS URL scheme).
  notConfigured,

  /// Google's sign-in UI could not be shown on this phone (no Google Play
  /// services, no screen to show it on).
  unavailable,

  /// Anything else, including no connection while Google checks the account.
  failed,
}

class GoogleAccountFailure implements Exception {
  const GoogleAccountFailure(this.reason);

  final GoogleAccountFailureReason reason;

  @override
  String toString() => 'GoogleAccountFailure(${reason.name})';
}

/// [GoogleIdTokenSource] over `google_sign_in` (`GoogleSignIn.instance`).
class NativeGoogleIdTokenSource implements GoogleIdTokenSource {
  NativeGoogleIdTokenSource({
    required this.serverClientId,
    required this.iosClientId,
  });

  final String serverClientId;
  final String iosClientId;

  Future<void>? _initialized;

  Future<void> _initialize(GoogleSignIn google) {
    return _initialized ??= google.initialize(
      clientId:
          defaultTargetPlatform == TargetPlatform.iOS && iosClientId.isNotEmpty
          ? iosClientId
          : null,
      serverClientId: serverClientId.isEmpty ? null : serverClientId,
    );
  }

  @override
  Future<String?> obtainIdToken() async {
    final google = GoogleSignIn.instance;
    try {
      await _initialize(google);
    } on GoogleSignInException catch (error) {
      _initialized = null;
      throw GoogleAccountFailure(_reasonOf(error.code));
    } catch (_) {
      _initialized = null;
      throw const GoogleAccountFailure(GoogleAccountFailureReason.failed);
    }
    if (!google.supportsAuthenticate()) {
      throw const GoogleAccountFailure(GoogleAccountFailureReason.unavailable);
    }
    try {
      final account = await google.authenticate();
      final token = account.authentication.idToken;
      if (token == null || token.isEmpty) {
        throw const GoogleAccountFailure(GoogleAccountFailureReason.failed);
      }
      return token;
    } on GoogleSignInException catch (error) {
      if (error.code == GoogleSignInExceptionCode.canceled ||
          error.code == GoogleSignInExceptionCode.interrupted) {
        return null;
      }
      throw GoogleAccountFailure(_reasonOf(error.code));
    } on GoogleAccountFailure {
      rethrow;
    } catch (_) {
      throw const GoogleAccountFailure(GoogleAccountFailureReason.failed);
    } finally {
      // The app keeps no Google sign-in of its own: the next tap asks which
      // account again, like the web's `prompt: select_account`. Signing out
      // of the app never depends on Google.
      unawaited(google.signOut().catchError((Object _) {}));
    }
  }

  static GoogleAccountFailureReason _reasonOf(GoogleSignInExceptionCode code) {
    switch (code) {
      case GoogleSignInExceptionCode.clientConfigurationError:
      case GoogleSignInExceptionCode.providerConfigurationError:
        return GoogleAccountFailureReason.notConfigured;
      case GoogleSignInExceptionCode.uiUnavailable:
        return GoogleAccountFailureReason.unavailable;
      case GoogleSignInExceptionCode.canceled:
      case GoogleSignInExceptionCode.interrupted:
      case GoogleSignInExceptionCode.userMismatch:
      case GoogleSignInExceptionCode.unknownError:
        return GoogleAccountFailureReason.failed;
    }
  }
}

/// The phone's Google ID token source, or `null` when this build has no
/// Google client IDs for its platform: the login screen then shows no Google
/// button. Tests override it with a fake.
final googleIdTokenSourceProvider = Provider<GoogleIdTokenSource?>((ref) {
  if (kIsWeb || !GoogleSignInConstants.isConfiguredFor(defaultTargetPlatform)) {
    return null;
  }
  return NativeGoogleIdTokenSource(
    serverClientId: GoogleSignInConstants.serverClientId,
    iosClientId: GoogleSignInConstants.iosClientId,
  );
});
