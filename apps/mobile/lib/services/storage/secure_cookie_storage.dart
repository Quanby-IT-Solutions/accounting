import 'package:cookie_jar/cookie_jar.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Keeps the cookie jar in the Keychain (iOS) or the Keystore-backed secure
/// storage (Android) instead of plain files in the app's documents folder.
///
/// The jar holds the Better Auth session cookie
/// (`quanby-accounting.session_token`, or its `__Secure-` variant), which is a
/// bearer credential for the whole company workspace. MOB-1 requires it in
/// OS-protected storage.
///
/// Every entry is namespaced with [keyPrefix], so [deleteAll] only touches
/// cookie entries.
class SecureCookieStorage implements Storage {
  SecureCookieStorage([FlutterSecureStorage? storage])
    : _storage = storage ?? const FlutterSecureStorage();

  static const keyPrefix = 'cookie_jar:';

  final FlutterSecureStorage _storage;

  @override
  Future<void> init(bool persistSession, bool ignoreExpires) async {}

  @override
  Future<String?> read(String key) => _storage.read(key: '$keyPrefix$key');

  @override
  Future<void> write(String key, String value) =>
      _storage.write(key: '$keyPrefix$key', value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: '$keyPrefix$key');

  @override
  Future<void> deleteAll(List<String> keys) async {
    // Also sweep any stray cookie entry the jar no longer lists.
    final all = await _storage.readAll();
    final names = {
      ...keys.map((key) => '$keyPrefix$key'),
      ...all.keys.where((key) => key.startsWith(keyPrefix)),
    };
    for (final name in names) {
      await _storage.delete(key: name);
    }
  }
}
