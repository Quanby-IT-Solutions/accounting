import 'dart:convert';
import 'dart:typed_data';

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/session_interceptor.dart';
import 'package:mobile/services/storage/secure_cookie_storage.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

/// Answers each request from [handler]; records `METHOD path` and headers.
class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions options) handler;
  final calls = <String>[];
  final headers = <Map<String, dynamic>>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    calls.add('${options.method} ${options.uri.path}');
    headers.add(Map.of(options.headers));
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

const _user = {'id': 'u1', 'name': 'North Branch Staff', 'email': 'b@x.test'};
Map<String, Object> _session({bool needsRefresh = false}) => {
  'session': {'token': 't', 'id': 's1'},
  'user': _user,
  'needsRefresh': needsRefresh,
};

const _getSession = 'GET /api/v1/auth/get-session';
const _renew = 'POST /api/v1/auth/get-session';

void main() {
  late PersistCookieJar jar;
  late SecureStorageService storage;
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

  Future<AuthRepository> repository(_StubAdapter adapter) async {
    final dio = await createDio(storage, cookieJar: jar)
      ..httpClientAdapter = adapter;
    return AuthRepository(dio, storage, jar);
  }

  group('renewal (FND-3 AC1)', () {
    test('a session the server marks needsRefresh is renewed by POST', () async {
      final adapter = _StubAdapter(
        (options) async => options.method == 'GET'
            ? _json(_session(needsRefresh: true))
            : _json(_session()),
      );
      final session = await (await repository(adapter)).getSession();
      expect(session?.user.id, 'u1');
      expect(adapter.calls, [_getSession, _renew]);
      // The renewal POST carries the API host as Origin (Better Auth CSRF check).
      expect(adapter.headers.last['Origin'], 'http://10.0.2.2:3000');
    });

    test('a session not yet due is only read, never written', () async {
      final adapter = _StubAdapter((_) async => _json(_session()));
      await (await repository(adapter)).getSession();
      expect(adapter.calls, [_getSession]);
    });

    test('a renewal without an answer keeps the session (P01)', () async {
      final adapter = _StubAdapter((options) async {
        if (options.method == 'GET') return _json(_session(needsRefresh: true));
        throw DioException.connectionTimeout(
          timeout: const Duration(seconds: 10),
          requestOptions: options,
        );
      });
      final session = await (await repository(adapter)).getSession();
      expect(session?.user.id, 'u1');
      expect(await storage.getSessionToken(), 'STORED');
    });

    test('a renewal the server refuses means the session ended', () async {
      final adapter = _StubAdapter(
        (options) async => options.method == 'GET'
            ? _json(_session(needsRefresh: true))
            : _json({}, status: 401),
      );
      expect(await (await repository(adapter)).getSession(), isNull);
    });
  });

  group('revocation (FND-3 AC2, PRD D3)', () {
    test(
      'clears the dead cookie and token but keeps other device data',
      () async {
        const drafts = FlutterSecureStorage();
        await drafts.write(key: 'offline_drafts_key', value: 'kept');
        final repo = await repository(_StubAdapter((_) async => _json(null)));

        await repo.clearRevokedSession();

        expect(await jar.loadForRequest(origin), isEmpty);
        expect(await storage.getSessionToken(), isNull);
        expect(await drafts.read(key: 'offline_drafts_key'), 'kept');
      },
    );
  });

  group('SessionInterceptor', () {
    Future<void> send(Dio dio, String path) async {
      try {
        await dio.get<dynamic>(path);
      } on DioException {
        // the interceptor already saw it
      }
    }

    Dio client(SessionInterceptor interceptor, int status) =>
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000'))
          ..httpClientAdapter = _StubAdapter(
            (_) async => _json({}, status: status),
          )
          ..interceptors.add(interceptor);

    test(
      'reports a 401 from an API call once, until signed in again',
      () async {
        var revoked = 0;
        final interceptor = SessionInterceptor()..onRevoked = () => revoked++;
        final dio = client(interceptor, 401);

        await send(dio, '/api/v1/branch-workspaces');
        await send(dio, '/api/v1/client-workspaces');
        expect(revoked, 1);

        interceptor.markSignedIn();
        await send(dio, '/api/v1/branch-workspaces');
        expect(revoked, 2);
      },
    );

    test('ignores auth calls and other statuses', () async {
      var revoked = 0;
      final interceptor = SessionInterceptor()..onRevoked = () => revoked++;
      await send(client(interceptor, 401), '/api/v1/auth/get-session');
      await send(client(interceptor, 403), '/api/v1/branch-workspaces');
      expect(revoked, 0);
    });

    test(
      'asks for a session check at most once per renewal interval',
      () async {
        var now = DateTime(2026, 12, 9, 9);
        var checks = 0;
        final interceptor = SessionInterceptor(clock: () => now)
          ..onActivity = () {
            checks++;
          }
          ..markSignedIn();
        final dio = client(interceptor, 200);

        await send(dio, '/api/v1/branch-workspaces');
        expect(checks, 0, reason: 'just signed in');

        now = now.add(const Duration(minutes: 5));
        await send(dio, '/api/v1/branch-workspaces');
        await send(dio, '/api/v1/client-workspaces');
        expect(checks, 1);

        now = now.add(const Duration(minutes: 4));
        await send(dio, '/api/v1/branch-workspaces');
        expect(checks, 1);

        now = now.add(const Duration(minutes: 1));
        await send(dio, '/api/v1/auth/get-session');
        expect(checks, 1, reason: 'auth calls are not activity');
      },
    );
  });

  group('AuthState', () {
    test(
      'a revoked session goes to signed out without calling the server',
      () async {
        final fake = _FakeRepository([_model()]);
        final container = ProviderContainer(
          overrides: [authRepositoryProvider.overrideWithValue(fake)],
        );
        addTearDown(container.dispose);
        await container.read(authStateProvider.future);
        expect(container.read(sessionStatusProvider), SessionStatus.active);

        container.read(sessionInterceptorProvider).onRevoked!();
        await Future<void>.delayed(Duration.zero);

        expect(container.read(authStateProvider).value, isNull);
        expect(container.read(sessionStatusProvider), SessionStatus.signedOut);
        expect(fake.cleared, 1);
        expect(fake.signOuts, 0);
      },
    );

    test(
      'a renewal check without an answer keeps the user signed in',
      () async {
        final fake = _FakeRepository([_model(), const SessionCheckFailed()]);
        final container = ProviderContainer(
          overrides: [authRepositoryProvider.overrideWithValue(fake)],
        );
        addTearDown(container.dispose);
        await container.read(authStateProvider.future);

        await container.read(authStateProvider.notifier).renewIfDue();

        expect(container.read(sessionStatusProvider), SessionStatus.active);
        expect(fake.cleared, 0);
      },
    );

    test(
      'a renewal check the server answers with no session signs out',
      () async {
        final fake = _FakeRepository([_model(), null]);
        final container = ProviderContainer(
          overrides: [authRepositoryProvider.overrideWithValue(fake)],
        );
        addTearDown(container.dispose);
        await container.read(authStateProvider.future);

        await container.read(authStateProvider.notifier).renewIfDue();

        expect(container.read(sessionStatusProvider), SessionStatus.signedOut);
        expect(fake.cleared, 1);
      },
    );
  });

  group('sessionStatusOf (FND-3 AC3, P01)', () {
    test('maps each auth state to the DOMAIN-MODEL session state', () {
      expect(sessionStatusOf(const AsyncLoading()), SessionStatus.checking);
      expect(
        sessionStatusOf(
          const AsyncError(SessionCheckFailed(), StackTrace.empty),
        ),
        SessionStatus.temporarilyUnavailable,
      );
      expect(sessionStatusOf(const AsyncData(null)), SessionStatus.signedOut);
      expect(sessionStatusOf(AsyncData(_model())), SessionStatus.active);
    });
  });
}

SessionModel _model() => SessionModel.fromAuthResponse(_session());

/// Answers getSession from [answers] in order: a model, null or an exception.
class _FakeRepository implements AuthRepository {
  _FakeRepository(this.answers);

  final List<Object?> answers;
  int cleared = 0;
  int signOuts = 0;

  @override
  Future<SessionModel?> getSession() async {
    final answer = answers.removeAt(0);
    if (answer is Exception) throw answer;
    return answer as SessionModel?;
  }

  @override
  Future<void> clearRevokedSession() async => cleared++;

  @override
  Future<void> signOut() async => signOuts++;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
