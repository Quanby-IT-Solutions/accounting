import 'package:flutter/foundation.dart';
import 'package:package_info_plus/package_info_plus.dart';

/// The build installed on this device (REL-7, REL-8): the version and
/// build number from the store package, and the platform it runs on.
@immutable
class InstalledApp {
  const InstalledApp({
    required this.version,
    required this.build,
    required this.platform,
  });

  /// `x.y.z`, as in `pubspec.yaml`.
  final String version;

  /// The build number; empty when the platform gives none.
  final String build;

  /// `android`, `ios` or `other` ([appPlatformName]).
  final String platform;

  /// "1.0.0 (1)", or "1.0.0" without a build number.
  String get label => build.isEmpty ? version : '$version ($build)';

  /// Reads the installed package. Called once, at start-up.
  static Future<InstalledApp> read() async {
    final info = await PackageInfo.fromPlatform();
    return InstalledApp(
      version: info.version,
      build: info.buildNumber,
      platform: appPlatformName(),
    );
  }
}

/// The platform as the server names it: `android`, `ios`, or `other` for
/// anything the minimum version does not apply to.
String appPlatformName([TargetPlatform? platform]) =>
    switch (platform ?? defaultTargetPlatform) {
      TargetPlatform.android => 'android',
      TargetPlatform.iOS => 'ios',
      _ => 'other',
    };

/// The platform's name as shown to the user.
String appPlatformLabel(String platform) => switch (platform) {
  'android' => 'Android',
  'ios' => 'iOS',
  _ => 'Other',
};

final _version = RegExp(r'^(\d+)\.(\d+)\.(\d+)$');

/// The three numbers of an `x.y.z` version, any `+build` dropped; null
/// when [value] is not one. The same rule as the server's.
List<int>? parseAppVersion(String? value) {
  if (value == null) return null;
  final match = _version.firstMatch(value.trim().split('+').first);
  if (match == null) return null;
  final parts = [for (var i = 1; i <= 3; i++) int.tryParse(match.group(i)!)];
  return parts.contains(null) ? null : parts.cast<int>();
}

/// Whether [version] is older than [minimum], compared as numbers
/// (1.9.0 is older than 1.10.0). A version that can't be read counts as
/// older; a minimum that can't be read blocks nothing.
bool isOlderThan(String? version, String? minimum) {
  final required = parseAppVersion(minimum);
  if (required == null) return false;
  final installed = parseAppVersion(version);
  if (installed == null) return true;
  for (var i = 0; i < 3; i++) {
    if (installed[i] != required[i]) return installed[i] < required[i];
  }
  return false;
}
