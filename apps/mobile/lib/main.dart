import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/app.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/core/app_info/app_version.dart';
import 'package:mobile/core/constants/posthog_constants.dart';
import 'package:mobile/core/constants/sentry_constants.dart';
import 'package:mobile/core/theme/brand_typography.dart';
import 'package:mobile/features/offline/data/offline_session.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/api/connection_monitor.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/services/analytics/analytics_service.dart';
import 'package:mobile/services/observability/sentry_scrub.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/realtime/realtime_socket.dart';
import 'package:mobile/services/storage/install_guard.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/core/constants/legal_constants.dart';
import 'package:sentry_flutter/sentry_flutter.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Configuration arrives only through `--dart-define` (see ApiConstants). No
/// `.env` file is bundled: an asset ships inside the APK in cleartext.
///
/// Sentry and PostHog are off unless their defines are set (MOB-4). Without
/// `SENTRY_DSN` the app starts exactly as before: [_bootstrap] runs directly,
/// with no SDK, integration or request. With it, the same [_bootstrap] runs
/// as Sentry's app runner.
Future<void> main() async {
  if (!SentryConstants.isEnabled) {
    await _bootstrap();
    return;
  }
  await SentryFlutter.init((options) {
    options
      ..dsn = SentryConstants.dsn
      ..environment = SentryConstants.environment
      ..release = SentryConstants.release
      // Errors only; no performance tracing.
      ..tracesSampleRate = 0.0
      // Never PII: no IP address, no user data from the SDK.
      ..sendDefaultPii = false
      // A screenshot or view tree would carry invoices, TINs and amounts.
      ..attachScreenshot = false
      // ignore: experimental_member_use
      ..attachViewHierarchy = false
      // No HTTP breadcrumbs: sentry_dio is not installed, so no request URL,
      // header or body becomes a breadcrumb. These scrub what remains.
      ..beforeBreadcrumb = scrubBreadcrumb
      ..beforeSend = scrubSentryEvent;
  }, appRunner: _bootstrap);
}

Future<void> _bootstrap() async {
  WidgetsFlutterBinding.ensureInitialized();
  // STR-3: a release build with a non-https legal page refuses to start.
  LegalConstants.check();
  // BRAND-1: Inter and Parkinsans are under the SIL Open Font License.
  BrandFonts.registerLicence();

  final sharedPreferences = await SharedPreferences.getInstance();
  final storage = SecureStorageService();
  // REL-3: before anything reads the session or a database key, wipe what
  // an uninstalled copy left in the Keychain (iOS). Upgrades keep all.
  await InstallGuard(
    preferences: sharedPreferences,
    clearSecureStorage: storage.clearAll,
    cacheRoot: appCacheRoot,
  ).run();
  final apiClient = await createApiClient(storage);
  // REL-7, REL-8: the installed build, sent with every request, and one
  // question to the server about the oldest build it accepts. Neither
  // holds start-up back: a failure here leaves the app as it was.
  try {
    appUpdateGate.attach(
      installed: await InstalledApp.read(),
      dio: apiClient.dio,
    );
    unawaited(appUpdateGate.check(apiClient.dio));
  } on Object {
    // The build could not be read: no version headers, no update check.
  }

  // Encrypted workspace cache (WSP-2). A purge an earlier run left
  // unfinished (app killed during sign-out) completes before any screen.
  final cacheStore = WorkspaceCacheStore(
    root: appCacheRoot,
    keys: storage,
    currentGeneration: () => apiClient.contextGenerationInterceptor.generation,
  );
  final purge = WorkspacePurge(cacheStore, storage);
  await purge.completePending();

  // Offline, same as web: unsent saves queue and forms open with no network.
  final queuedWrites = QueuedWriteStore(storage);
  installOfflineInterceptors(
    apiClient.dio,
    before: apiClient.contextGenerationInterceptor,
    queue: OfflineQueueInterceptor(
      queuedWrites,
      pausedOffline: () =>
          apiClient.contextGenerationInterceptor.writesPaused &&
          connectionMonitor.value == false,
    ),
    read: OfflineReadInterceptor(
      cacheStore,
      generation: () => apiClient.contextGenerationInterceptor.generation,
    ),
  );

  // Before runApp, so the restored session can identify (MOB-4).
  if (PosthogConstants.isEnabled) {
    await AnalyticsService.setup();
    AnalyticsIdentity.marker = AnalyticsIdentityMarker(sharedPreferences);
  }

  runApp(
    ProviderScope(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(sharedPreferences),
        secureStorageProvider.overrideWithValue(storage),
        offlineStorageProvider.overrideWithValue(storage),
        queuedWriteStoreProvider.overrideWithValue(queuedWrites),
        dioProvider.overrideWithValue(apiClient.dio),
        // Live updates (RON-336); off wherever this is not set.
        realtimeConnectProvider.overrideWithValue(connectWebSocket),
        // Sign-out purges the very jar the client writes to.
        cookieJarProvider.overrideWithValue(apiClient.cookieJar),
        workspaceInterceptorProvider.overrideWithValue(
          apiClient.workspaceInterceptor,
        ),
        workspaceCacheStoreProvider.overrideWithValue(cacheStore),
        workspacePurgeProvider.overrideWithValue(purge),
        contextGenerationInterceptorProvider.overrideWithValue(
          apiClient.contextGenerationInterceptor,
        ),
        sessionInterceptorProvider.overrideWithValue(
          apiClient.sessionInterceptor,
        ),
      ],
      child: const App(),
    ),
  );
}
