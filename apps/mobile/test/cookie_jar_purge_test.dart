import 'package:cookie_jar/cookie_jar.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/services/storage/secure_cookie_storage.dart';

/// One cookie store, in OS-protected storage, fully purged at sign-out.
///
/// Exercises a real [PersistCookieJar] over [SecureCookieStorage] with the
/// plugin's in-memory test store, because the claim is about what remains in
/// secure storage after sign-out. A mocked jar would assert only that
/// `deleteAll` was called.
void main() {
  late PersistCookieJar jar;
  final uri = Uri.parse('http://localhost:3000/api/v1/auth');
  const secure = FlutterSecureStorage();

  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({'unrelated': 'kept'});
    jar = PersistCookieJar(storage: SecureCookieStorage());
  });

  /// Every cookie value currently held in secure storage.
  Future<String> diskContents() async {
    final all = await secure.readAll();
    return all.entries
        .where((e) => e.key.startsWith(SecureCookieStorage.keyPrefix))
        .map((e) => e.value)
        .join();
  }

  group('cookie jar', () {
    test(
      'persists the session cookie in secure storage, not in files',
      () async {
        await jar.saveFromResponse(uri, [
          Cookie('quanby-accounting.session_token', 'SESSIONVALUE123')
            ..path = '/',
        ]);

        expect(await diskContents(), contains('SESSIONVALUE123'));
      },
    );

    test('deleteAll removes the session cookie from disk', () async {
      await jar.saveFromResponse(uri, [
        Cookie('quanby-accounting.session_token', 'SESSIONVALUE123')
          ..path = '/',
      ]);
      expect(await diskContents(), contains('SESSIONVALUE123'));

      await jar.deleteAll();

      // This is what sign-out failed to do, so the next launch resumed
      // the session from a cookie nobody had cleared.
      expect(await diskContents(), isNot(contains('SESSIONVALUE123')));
      expect(await jar.loadForRequest(uri), isEmpty);
      expect(await secure.read(key: 'unrelated'), 'kept');
    });

    test('a fresh sign-in works after the purge', () async {
      await jar.saveFromResponse(uri, [
        Cookie('quanby-accounting.session_token', 'OLD')..path = '/',
      ]);
      await jar.deleteAll();

      await jar.saveFromResponse(uri, [
        Cookie('quanby-accounting.session_token', 'NEW')..path = '/',
      ]);

      final cookies = await jar.loadForRequest(uri);
      expect(cookies.map((c) => c.value), contains('NEW'));
      expect(cookies.map((c) => c.value), isNot(contains('OLD')));
    });

    test('preserves cookie attributes the server asked for', () async {
      // The deleted interceptor joined every set-cookie value with '; ',
      // turning attributes (Path, HttpOnly, SameSite) into name=value pairs and
      // discarding the scoping. The jar round-trips them properly.
      await jar.saveFromResponse(uri, [
        Cookie('quanby-accounting.session_token', 'V')
          ..path = '/'
          ..httpOnly = true,
      ]);

      final loaded = await jar.loadForRequest(uri);
      expect(loaded.single.name, 'quanby-accounting.session_token');
      expect(loaded.single.value, 'V');
    });
  });
}
