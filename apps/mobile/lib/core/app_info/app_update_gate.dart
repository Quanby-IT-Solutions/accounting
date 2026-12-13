import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/app_info/app_version.dart';
import 'package:mobile/core/app_info/mobile_app_info.dart';

/// Whether this build is older than the server accepts (REL-8). It holds
/// the minimum the server named, from `GET /mobile/app-info` at start-up
/// and on resume, or from a write refused with 426. With one set and the
/// installed build older, the app shows only the update screen.
class AppUpdateGate extends ChangeNotifier {
  InstalledApp? _installed;
  Dio? _dio;
  String? _minimum;

  /// The build on this device; null until [attach] (and in tests).
  InstalledApp? get installed => _installed;

  /// The minimum version the server asked for, when this build is older.
  String? get requiredVersion => _minimum;

  bool get updateRequired => _minimum != null;

  /// Sets the installed build and the client used by [recheck].
  void attach({required InstalledApp installed, Dio? dio}) {
    _installed = installed;
    _dio = dio;
  }

  /// The server accepts [minimum] or later. Blocks only a known Android or
  /// iOS build that is older; an unreadable minimum blocks nothing. A
  /// minimum this build meets lifts an earlier block.
  void require(String? minimum) {
    final app = _installed;
    if (app == null || app.platform == 'other') return;
    if (parseAppVersion(minimum) == null) return;
    _set(isOlderThan(app.version, minimum) ? minimum : null);
  }

  /// Applies the server's minimums: this platform's, or none.
  void apply(MobileAppInfo info) {
    final app = _installed;
    if (app == null) return;
    final minimum = info.minimumFor(app.platform);
    if (minimum == null) {
      _set(null);
    } else {
      require(minimum);
    }
  }

  /// Asks the server. Never throws: when it can't be reached or answers
  /// something unreadable, the app carries on as it was.
  Future<void> check(Dio dio) async {
    try {
      apply(await fetchMobileAppInfo(dio));
    } on Object {
      // Not an answer: nothing changes.
    }
  }

  /// [check] with the attached client (on resume).
  Future<void> recheck() async {
    final dio = _dio;
    if (dio == null) return;
    await check(dio);
  }

  void _set(String? minimum) {
    if (_minimum == minimum) return;
    _minimum = minimum;
    notifyListeners();
  }
}

/// The one gate the API client reports to and the app's root reads.
final appUpdateGate = AppUpdateGate();

/// The installed build, for the screens that show it. Only what start-up
/// already read: it never calls the platform, so it is null in tests.
final installedAppProvider = Provider<InstalledApp?>(
  (ref) => appUpdateGate.installed,
);

/// Where an update comes from.
class StoreLinks {
  StoreLinks._();

  static const _appStoreUrl = String.fromEnvironment('APP_STORE_URL');

  static final Uri googlePlay = Uri.parse(
    'https://play.google.com/store/apps/details?id=com.quanby.einvoicing',
  );

  /// From `--dart-define=APP_STORE_URL`; a store search until the listing
  /// has its address.
  static final Uri appStore = Uri.parse(
    _appStoreUrl.isNotEmpty
        ? _appStoreUrl
        : 'https://apps.apple.com/ph/search?term=invoices.ph',
  );

  static Uri forPlatform(String platform) =>
      platform == 'ios' ? appStore : googlePlay;

  /// "Google Play" or "the App Store".
  static String nameFor(String platform) =>
      platform == 'ios' ? 'the App Store' : 'Google Play';
}
