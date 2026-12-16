import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'secure_storage_service.g.dart';

/// Wrapper around [FlutterSecureStorage] for secure key-value storage.
///
/// Used for storing authentication tokens, sensitive user data, and session
/// cookies that must not be accessible to other apps.
class SecureStorageService {
  SecureStorageService([FlutterSecureStorage? storage])
    : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;

  // ── Keys ──────────────────────────────────────────────────────────────────

  static const _sessionTokenKey = 'session_token';
  static const _cookieKey = 'auth_cookie';

  // ── Token operations ──────────────────────────────────────────────────────

  Future<String?> getSessionToken() => _storage.read(key: _sessionTokenKey);

  Future<void> setSessionToken(String token) =>
      _storage.write(key: _sessionTokenKey, value: token);

  Future<void> deleteSessionToken() => _storage.delete(key: _sessionTokenKey);

  // ── Cookie operations ─────────────────────────────────────────────────────

  Future<String?> getCookie() => _storage.read(key: _cookieKey);

  Future<void> setCookie(String cookie) =>
      _storage.write(key: _cookieKey, value: cookie);

  Future<void> deleteCookie() => _storage.delete(key: _cookieKey);

  // ── Bulk operations ───────────────────────────────────────────────────────

  Future<void> clearAll() => _storage.deleteAll();

  /// Sign-out (OFF-4): deletes every credential and setting, but keeps the
  /// local database keys and the record of an unfinished purge. A user's key
  /// is removed with their database (`WorkspaceCacheStore.purgeUser`); one
  /// kept here belongs to unsynced drafts kept for that user (PRD D3).
  Future<void> clearSessionData() async {
    for (final key in [...(await _storage.readAll()).keys]) {
      // `queued_writes.` holds a user's unsent offline saves, kept like
      // their unsynced drafts (PRD D3).
      if (key.startsWith('local_db_key.') ||
          key.startsWith('queued_writes.') ||
          key == 'workspace_purge.pending') {
        continue;
      }
      await _storage.delete(key: key);
    }
  }

  // ── Other secrets (WSP-2: local database keys, pending purges) ─────────

  Future<String?> readValue(String key) => _storage.read(key: key);

  Future<void> writeValue(String key, String value) =>
      _storage.write(key: key, value: value);

  Future<void> deleteValue(String key) => _storage.delete(key: key);
}

/// Provider for [SecureStorageService].
///
/// Overridden in main.dart with an eagerly created instance so the service
/// is available synchronously via `ref.read`.
@Riverpod(keepAlive: true)
SecureStorageService secureStorage(Ref ref) {
  return SecureStorageService();
}
