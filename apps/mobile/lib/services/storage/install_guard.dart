import 'dart:io';

import 'package:shared_preferences/shared_preferences.dart';

/// How this launch relates to earlier installs (REL-3).
enum InstallStart {
  /// The app ran here before with the guard in place.
  known,

  /// An upgrade from a build without the guard: its data stays.
  upgraded,

  /// A fresh install: anything an uninstalled copy left behind is wiped.
  fresh,
}

/// Wipes what an uninstalled copy of the app left behind before anything
/// reads it (REL-3, guide §11, P14).
///
/// On iOS, Keychain items (the session cookie, `local_db_key.*`, the pending
/// purge record) outlive an uninstall, while the app container
/// (`SharedPreferences`, the cache directory with the encrypted databases)
/// does not. Without this, a reinstalled app could restore the previous
/// user's session. Android removes both on uninstall and backs up neither
/// (`allowBackup="false"`, `data_extraction_rules.xml`), so there it finds
/// nothing to wipe.
///
/// A launch is fresh only when there is no install marker, no local
/// database and no preference at all. An upgrade from a build without the
/// marker keeps its session, keys and drafts (AC1): drafts are never lost
/// to this guard.
class InstallGuard {
  InstallGuard({
    required this.preferences,
    required this.clearSecureStorage,
    required this.cacheRoot,
  });

  final SharedPreferences preferences;
  final Future<void> Function() clearSecureStorage;
  final Future<Directory> Function() cacheRoot;

  /// Set after the first launch with the guard.
  static const marker = 'install.guard';

  Future<InstallStart> run() async {
    if (preferences.getBool(marker) == true) return InstallStart.known;
    final hasPreferences = preferences.getKeys().any((key) => key != marker);
    if (hasPreferences || await _hasLocalData()) {
      await preferences.setBool(marker, true);
      return InstallStart.upgraded;
    }
    // Wipe first, then mark: a crash in between wipes again next launch.
    await clearSecureStorage();
    await preferences.setBool(marker, true);
    return InstallStart.fresh;
  }

  Future<bool> _hasLocalData() async {
    final dir = Directory('${(await cacheRoot()).path}/workspace-cache');
    if (!await dir.exists()) return false;
    return dir.list(recursive: true).any((entry) => entry is File);
  }
}
