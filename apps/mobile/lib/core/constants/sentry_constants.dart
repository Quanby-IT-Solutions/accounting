import 'package:flutter/foundation.dart';

/// Sentry configuration (MOB-4), compiled in with `--dart-define`, never from
/// a bundled asset:
///
/// ```bash
/// flutter build apk --release \
///   --dart-define=API_BASE_URL=https://qcas-be.quanbyit.com/api \
///   --dart-define=SENTRY_DSN=https://<key>@<org>.ingest.sentry.io/<project>
/// ```
///
/// Without `SENTRY_DSN` the SDK is never initialised: no integration, no
/// observer and no request to Sentry (PRD D3, `docs/DOMAIN-MODEL.md`).
class SentryConstants {
  SentryConstants._();

  static const String _dsn = String.fromEnvironment('SENTRY_DSN');

  /// On only when a DSN is supplied.
  static bool get isEnabled => resolveEnabled(dsn: _dsn);

  @visibleForTesting
  static bool resolveEnabled({required String dsn}) => dsn.trim().isNotEmpty;

  /// The ingest DSN. Never log, print or interpolate it into a message.
  static String get dsn => _dsn;

  /// `production` for release builds, `development` otherwise. No extra
  /// define: the keys are only those in `docs/DOMAIN-MODEL.md`.
  static String get environment => kReleaseMode ? 'production' : 'development';

  /// Mirrors `version:` in pubspec.yaml (Dart cannot read it at runtime).
  /// Keep in sync when the version is bumped; a stale value only mislabels
  /// the release.
  static const String appVersion = '1.0.0';
  static const String buildNumber = '1';

  static String get release => 'mobile@$appVersion+$buildNumber';
}
