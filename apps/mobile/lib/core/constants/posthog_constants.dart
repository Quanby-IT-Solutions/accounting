import 'package:flutter/foundation.dart';

/// PostHog configuration (MOB-4), compiled in with `--dart-define`:
///
/// ```bash
/// flutter build apk --release \
///   --dart-define=POSTHOG_TOKEN=phc_<project token> \
///   --dart-define=POSTHOG_HOST=https://us.i.posthog.com
/// ```
///
/// Both are required. Without them the SDK is never set up and no request
/// goes to PostHog; the native SDKs' own start-up is switched off in
/// AndroidManifest.xml and Info.plist (`com.posthog.posthog.AUTO_INIT`), so
/// this is the only switch. There is no default host: an unset host never
/// sends data to a region nobody chose.
class PosthogConstants {
  PosthogConstants._();

  static const String _token = String.fromEnvironment('POSTHOG_TOKEN');
  static const String _host = String.fromEnvironment('POSTHOG_HOST');

  static bool get isEnabled => resolveEnabled(token: _token, host: _host);

  @visibleForTesting
  static bool resolveEnabled({required String token, required String host}) =>
      token.trim().isNotEmpty && host.trim().startsWith('https://');

  /// The project token: a public, write-only ingestion key. Still never
  /// logged.
  static String get token => _token;

  static String get host => _host;
}
