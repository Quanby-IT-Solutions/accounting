import 'package:flutter/foundation.dart';

/// Google sign-in configuration (ACC-8), from `--dart-define` only.
///
/// Both values are OAuth client IDs, which are public identifiers, not
/// secrets: Google identifies the app by its package name and signing
/// certificate (Android) or bundle ID (iOS). No client secret is ever passed
/// to the app.
///
/// ```bash
/// flutter build apk --release \
///   --dart-define=GOOGLE_SERVER_CLIENT_ID=<web client id>.apps.googleusercontent.com
/// flutter build ipa --release \
///   --dart-define=GOOGLE_SERVER_CLIENT_ID=<web client id>.apps.googleusercontent.com \
///   --dart-define=GOOGLE_IOS_CLIENT_ID=<ios client id>.apps.googleusercontent.com
/// ```
///
/// Unset, the "Continue with Google" button is not shown. Setup is in
/// `apps/mobile/docs/google-sign-in.md`.
class GoogleSignInConstants {
  GoogleSignInConstants._();

  /// The backend's web OAuth client ID (`GOOGLE_CLIENT_ID`). The ID token is
  /// issued for it, with the phone's own client as the authorised party.
  /// Required on Android.
  static const String serverClientId = String.fromEnvironment(
    'GOOGLE_SERVER_CLIENT_ID',
  );

  /// The iOS OAuth client ID. Required on iOS, together with its reversed
  /// form as the URL scheme (`GOOGLE_IOS_REVERSED_CLIENT_ID` build setting).
  static const String iosClientId = String.fromEnvironment(
    'GOOGLE_IOS_CLIENT_ID',
  );

  /// Whether this build can offer Google sign-in on [platform].
  static bool isConfiguredFor(
    TargetPlatform platform, {
    String server = serverClientId,
    String ios = iosClientId,
  }) {
    switch (platform) {
      case TargetPlatform.android:
        return _looksLikeClientId(server);
      case TargetPlatform.iOS:
        return _looksLikeClientId(ios) &&
            (server.isEmpty || _looksLikeClientId(server));
      case TargetPlatform.fuchsia:
      case TargetPlatform.linux:
      case TargetPlatform.macOS:
      case TargetPlatform.windows:
        return false;
    }
  }

  static bool _looksLikeClientId(String value) =>
      RegExp(r'^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$').hasMatch(value);
}
