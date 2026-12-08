import 'dart:convert';
import 'dart:typed_data';

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/services/storage/secure_cookie_storage.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

/// Answers each request from [handler]; records the paths it saw.
class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions options) handler;
  final paths = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    paths.add(options.uri.path);
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _json(Object? body, {int status = 200}) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

const _user = {
  'id': 'u1',
  'name': 'North Client Administrator',
  'email': 'north@example.test',
};

void main() {
  late PersistCookieJar jar;
  late SecureStorageService storage;
  const secure = FlutterSecureStorage();
  final origin = Uri.parse('http://10.0.2.2:3000/api/v1/auth');

  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({});
    jar = PersistCookieJar(storage: SecureCookieStorage());
    storage = SecureStorageService();
    await jar.saveFromResponse(origin, [
      Cookie('quanby-accounting.session_token', 'STORED')..path = '/',
    ]);
    await storage.setSessionToken('STORED');
  });

  AuthRepository repository(_StubAdapter adapter) {
    final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
      ..httpClientAdapter = adapter;
    return AuthRepository(dio, storage, jar);
  }

  Future<bool> deviceHoldsSession() async =>
      (await jar.loadForRequest(origin)).isNotEmpty ||
      (await storage.getSessionToken()) != null;

  group('session check (P01)', () {
    test('a timeout is SessionCheckFailed and keeps the stored session', () {
      final adapter = _StubAdapter(
        (options) async => throw DioException.connectionTimeout(
          timeout: const Duration(seconds: 10),
          requestOptions: options,
        ),
      );
      expect(
        repository(adapter).getSession(),
        throwsA(isA<SessionCheckFailed>()),
      );
    });

    test('a server error is SessionCheckFailed', () async {
      final adapter = _StubAdapter((_) async => _json({}, status: 503));
      await expectLater(
        repository(adapter).getSession(),
        throwsA(isA<SessionCheckFailed>()),
      );
      expect(await deviceHoldsSession(), isTrue);
    });

    test('401 and an empty answer mean signed out', () async {
      expect(
        await repository(
          _StubAdapter((_) async => _json({}, status: 401)),
        ).getSession(),
        isNull,
      );
      expect(
        await repository(_StubAdapter((_) async => _json(null))).getSession(),
        isNull,
      );
    });

    test('a session is returned', () async {
      final session = await repository(
        _StubAdapter(
          (_) async => _json({
            'session': {'token': 't'},
            'user': _user,
          }),
        ),
      ).getSession();
      expect(session?.user.id, 'u1');
    });
  });

  group('sign-in steps that need the web app (handoff F1)', () {
    test('two-factor is reported and nothing stays on the device', () async {
      final adapter = _StubAdapter(
        (_) async => _json({'twoFactorRedirect': true}),
      );
      await expectLater(
        repository(adapter).signIn(email: 'a@b.test', password: 'x'),
        throwsA(
          isA<WebOnlyStepRequired>().having(
            (e) => e.step,
            'step',
            WebOnlyStep.twoFactor,
          ),
        ),
      );
      expect(await deviceHoldsSession(), isFalse);
    });

    test('a forced password change ends the session it was given', () async {
      final adapter = _StubAdapter((options) async {
        if (options.uri.path.endsWith('/sign-out')) return _json({});
        return _json({
          'token': 't',
          'user': {..._user, 'mustChangePassword': true},
        });
      });
      await expectLater(
        repository(adapter).signIn(email: 'a@b.test', password: 'x'),
        throwsA(
          isA<WebOnlyStepRequired>().having(
            (e) => e.step,
            'step',
            WebOnlyStep.passwordChange,
          ),
        ),
      );
      expect(adapter.paths.last, '/api/v1/auth/sign-out');
      expect(await deviceHoldsSession(), isFalse);
    });
  });

  group('sign-out', () {
    test('ends the backend session and purges the device', () async {
      final adapter = _StubAdapter((_) async => _json({'success': true}));
      await repository(adapter).signOut();
      expect(adapter.paths, ['/api/v1/auth/sign-out']);
      expect(await deviceHoldsSession(), isFalse);
      expect(await secure.readAll(), isEmpty);
    });

    test('purges the device even when the network call fails', () async {
      final adapter = _StubAdapter(
        (options) async => throw DioException.connectionError(
          requestOptions: options,
          reason: 'offline',
        ),
      );
      await expectLater(
        repository(adapter).signOut(),
        throwsA(isA<DioException>()),
      );
      expect(await deviceHoldsSession(), isFalse);
    });
  });
}
