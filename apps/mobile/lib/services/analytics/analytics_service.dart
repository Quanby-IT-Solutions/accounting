import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:mobile/core/constants/posthog_constants.dart';
import 'package:mobile/services/observability/redaction.dart';
import 'package:posthog_flutter/posthog_flutter.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The only user identity analytics ever sees: a one-way hash, computed
/// exactly like the backend's `hashAnalyticsId` and the web's
/// `posthog.client.ts`, so one person is one distinct ID everywhere and the
/// real ID never leaves the device (MOB-4).
String hashAnalyticsId(String kind, String id) => sha256
    .convert(utf8.encode('qeinvoicing:$kind:$id'))
    .toString()
    .substring(0, 32);

/// PostHog start-up, called from `main` only when
/// [PosthogConstants.isEnabled].
class AnalyticsService {
  AnalyticsService._();

  static Future<void> setup() async {
    final config = PostHogConfig(PosthogConstants.token)
      ..host = PosthogConstants.host
      // A person profile only once someone signs in.
      ..personProfiles = PostHogPersonProfiles.identifiedOnly
      // A replay records whatever is on screen: invoices, TINs, amounts.
      ..sessionReplay = false
      // No server-defined screens in an accounting app.
      ..surveys = false
      // Feature flags on mobile are out of scope (MOB-4): no /flags call.
      ..preloadFeatureFlags = false
      ..sendFeatureFlagEvent = false
      ..capturePushNotificationSubscriptions = false
      ..capturePushNotificationOpened = false
      ..debug = kDebugMode;

    config.beforeSend.add((event) {
      final properties = event.properties;
      if (properties != null) {
        event.properties = scrubAnalyticsProperties(properties);
      }
      return event;
    });

    await Posthog().setup(config);
  }
}

/// Which hashed user this device last identified as in PostHog, or `null`
/// when it is anonymous.
///
/// A reset mints a new anonymous ID, so it runs only on a device that was
/// identified; resetting on every signed-out outcome would split one
/// anonymous visitor into several.
class AnalyticsIdentityMarker {
  AnalyticsIdentityMarker(this._prefs);

  final SharedPreferences _prefs;

  static const key = 'analytics-identified';

  String? get identifiedAs => _prefs.getString(key);

  /// Makes PostHog's identity match [userId] (a raw user ID, or `null` for
  /// signed out). A different user resets first, so two users are never
  /// merged; signing out resets once.
  void sync(
    String? userId, {
    required void Function() reset,
    required void Function(String distinctId) identify,
  }) {
    final distinctId = userId == null ? null : hashAnalyticsId('user', userId);
    final identified = identifiedAs;
    if (distinctId == identified) return;

    if (identified != null) reset();
    if (distinctId != null) identify(distinctId);

    if (distinctId == null) {
      _prefs.remove(key);
    } else {
      _prefs.setString(key, distinctId);
    }
  }
}

/// Receives the analytics identity: a raw user ID, or `null` to reset.
typedef AnalyticsIdentitySink = void Function(String? userId);

/// The seam between AuthState and PostHog's identity. PostHog is
/// compile-time off under `flutter test`, so tests swap [apply].
class AnalyticsIdentity {
  AnalyticsIdentity._();

  /// The active sink. Production code never reassigns it; see [reset].
  static AnalyticsIdentitySink apply = posthogSink;

  /// Set in `main` next to [AnalyticsService.setup], before anyone can sign
  /// in. Unset while PostHog is off.
  static AnalyticsIdentityMarker? marker;

  /// Identifies with the hashed user ID only (no email or name), or resets.
  static void posthogSink(String? userId) {
    final current = marker;
    if (!PosthogConstants.isEnabled || current == null) return;
    current.sync(
      userId,
      reset: () => Posthog().reset(),
      identify: (distinctId) => Posthog().identify(userId: distinctId),
    );
  }

  /// Restores [posthogSink]. Test teardown only.
  @visibleForTesting
  static void reset() => apply = posthogSink;
}
