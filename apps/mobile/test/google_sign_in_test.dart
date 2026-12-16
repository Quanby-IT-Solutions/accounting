import 'dart:convert';
import 'dart:io';

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/constants/google_sign_in_constants.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/google_id_token_source.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/features/auth/presentation/widgets/google_sign_in_button.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_cookie_storage.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

/// ACC-8: Google sign-in with a native ID token.

const _idToken = 'header.SYNTHETIC-GOOGLE-ID-TOKEN.signature';
const _socialPath = '/api/v1/auth/sign-in/social';
const _user = {'id': 'u1', 'name': 'Google User', 'email': 'g@x.test'};
final _origin = Uri.parse('http://10.0.2.2:3000/api/v1/auth');

class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);

  Future<ResponseBody> Function(RequestOptions options) handler;
  final calls = <String>[];
  final bodies = <Object?>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    calls.add('${options.method} ${options.uri.path}');
    bodies.add(options.data);
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _json(
  Object? body, {
  int status = 200,
  Map<String, List<String>> headers = const {},
}) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
    ...headers,
  },
);

/// Google's sheet, played by the test: a token, `null` (closed) or a failure.
class _FakeGoogle implements GoogleIdTokenSource {
  _FakeGoogle(this.answer);

  Future<String?> Function() answer;
  int asked = 0;

  @override
  Future<String?> obtainIdToken() {
    asked++;
    return answer();
  }
}

void main() {
  late SecureStorageService storage;

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    storage = SecureStorageService();
  });

  Future<(AuthRepository, PersistCookieJar)> repository(
    _StubAdapter adapter,
  ) async {
    final jar = PersistCookieJar(storage: SecureCookieStorage());
    final dio = await createDio(storage, cookieJar: jar)
      ..httpClientAdapter = adapter;
    return (AuthRepository(dio, storage, jar), jar);
  }

  group('configuration (--dart-define only)', () {
    const server = '123-web.apps.googleusercontent.com';
    const ios = '123-ios.apps.googleusercontent.com';

    test('nothing defined: no Google sign-in on any platform', () {
      for (final platform in TargetPlatform.values) {
        expect(
          GoogleSignInConstants.isConfiguredFor(platform),
          isFalse,
          reason: '$platform',
        );
      }
    });

    test('Android needs the server client ID; iOS its own client ID', () {
      bool on(TargetPlatform p, {String s = '', String i = ''}) =>
          GoogleSignInConstants.isConfiguredFor(p, server: s, ios: i);
      expect(on(TargetPlatform.android, s: server), isTrue);
      expect(on(TargetPlatform.android, i: ios), isFalse);
      expect(on(TargetPlatform.iOS, i: ios), isTrue);
      expect(on(TargetPlatform.iOS, s: server, i: ios), isTrue);
      expect(on(TargetPlatform.iOS, s: server), isFalse);
      expect(on(TargetPlatform.android, s: 'not-a-client-id'), isFalse);
      expect(on(TargetPlatform.iOS, s: 'secret', i: ios), isFalse);
      expect(on(TargetPlatform.macOS, s: server, i: ios), isFalse);
    });

    test('the provider is null in a test build, so the button is hidden', () {
      final c = ProviderContainer();
      addTearDown(c.dispose);
      expect(c.read(googleIdTokenSourceProvider), isNull);
    });
  });

  group('repository', () {
    test(
      'sends the ID token once to sign-in/social and stores the session',
      () async {
        final adapter = _StubAdapter(
          (_) async => _json(
            {'redirect': false, 'token': 'session-token', 'user': _user},
            headers: {
              'set-cookie': [
                'quanby-accounting.session_token=signed; Path=/; HttpOnly',
              ],
            },
          ),
        );
        final (repo, jar) = await repository(adapter);
        final session = await repo.signInWithGoogle(_idToken);

        expect(adapter.calls, ['POST $_socialPath']);
        expect(adapter.bodies.single, {
          'provider': 'google',
          'idToken': {'token': _idToken},
        });
        expect(session.user.id, 'u1');
        expect(await storage.getSessionToken(), 'session-token');
        // The session cookie is in the Keychain/Keystore jar, like a password
        // sign-in, so the usual session check and renewal apply.
        expect(
          (await jar.loadForRequest(_origin)).map((c) => c.name),
          contains('quanby-accounting.session_token'),
        );
      },
    );

    test(
      'the request carries the API origin (Better Auth origin check)',
      () async {
        final origins = <String?>[];
        final adapter = _StubAdapter((options) async {
          origins.add(options.headers['Origin'] as String?);
          return _json({'token': 't', 'user': _user});
        });
        final (repo, _) = await repository(adapter);
        await repo.signInWithGoogle(_idToken);
        expect(origins, ['http://10.0.2.2:3000']);
      },
    );

    Future<GoogleSignInFailure> failure(
      Future<ResponseBody> Function(RequestOptions) answer,
    ) async {
      final (repo, jar) = await repository(_StubAdapter(answer));
      await jar.saveFromResponse(_origin, [
        Cookie('quanby-accounting.session_token', 'STORED')..path = '/',
      ]);
      await storage.setSessionToken('STORED');
      try {
        await repo.signInWithGoogle(_idToken);
      } on GoogleSignInFailure catch (error) {
        // No failure ever clears or replaces what the device holds (P01).
        expect(await storage.getSessionToken(), 'STORED');
        expect(await jar.loadForRequest(_origin), isNotEmpty);
        return error;
      }
      fail('expected a GoogleSignInFailure');
    }

    test('refusals are classified by status and code, never by text', () async {
      final cases = <(int, Map<String, Object?>, GoogleSignInFailureReason)>[
        (
          401,
          {'code': 'INVALID_TOKEN', 'message': 'Invalid token'},
          GoogleSignInFailureReason.notAllowed,
        ),
        (
          401,
          {'code': 'OAUTH_LINK_ERROR', 'message': 'account not linked'},
          GoogleSignInFailureReason.notAllowed,
        ),
        (
          403,
          {'code': 'PASSWORD_SIGN_IN_REQUIRED', 'message': 'x'},
          GoogleSignInFailureReason.passwordSignInRequired,
        ),
        (
          403,
          {'code': 'EMAIL_NOT_VERIFIED', 'message': 'x'},
          GoogleSignInFailureReason.notAllowed,
        ),
        (
          404,
          {'code': 'ID_TOKEN_NOT_SUPPORTED', 'message': 'x'},
          GoogleSignInFailureReason.notAvailable,
        ),
        (429, {'message': 'slow down'}, GoogleSignInFailureReason.rateLimited),
        (500, {'message': 'boom'}, GoogleSignInFailureReason.serverError),
        (503, {'message': 'down'}, GoogleSignInFailureReason.serverError),
        (400, {'message': 'bad'}, GoogleSignInFailureReason.unknown),
      ];
      for (final (status, body, reason) in cases) {
        final error = await failure((_) async => _json(body, status: status));
        expect(error.reason, reason, reason: '$status $body');
      }
    });

    test('no answer is unreachable, never a refused account (P01)', () async {
      for (final type in [
        DioExceptionType.connectionTimeout,
        DioExceptionType.receiveTimeout,
        DioExceptionType.sendTimeout,
        DioExceptionType.connectionError,
      ]) {
        final error = await failure(
          (options) async =>
              throw DioException(requestOptions: options, type: type),
        );
        expect(error.reason, GoogleSignInFailureReason.unreachable);
        expect(
          googleSignInFailureMessage(error),
          'Could not reach the server. Check your connection and try again.',
        );
      }
    });

    test('an answer without a session is not a sign-in', () async {
      final (repo, _) = await repository(
        _StubAdapter((_) async => _json({'redirect': false})),
      );
      await expectLater(
        repo.signInWithGoogle(_idToken),
        throwsA(
          isA<GoogleSignInFailure>().having(
            (e) => e.reason,
            'reason',
            GoogleSignInFailureReason.unknown,
          ),
        ),
      );
      expect(await storage.getSessionToken(), isNull);
    });

    test('the token never reaches a log, a failure or a message', () {
      final source = File(
        'lib/features/auth/data/auth_repository.dart',
      ).readAsStringSync();
      expect(source, isNot(contains(r'$idToken')));
      expect(source, isNot(contains(r'${idToken')));
      expect(
        source,
        contains(r'signInWithGoogle status=${response.statusCode}'),
      );
      final tokenSource = File(
        'lib/features/auth/data/google_id_token_source.dart',
      ).readAsStringSync();
      expect(tokenSource, isNot(contains('log(')));
      expect(tokenSource, isNot(contains('print(')));
      for (final reason in GoogleSignInFailureReason.values) {
        final failure = GoogleSignInFailure(reason);
        expect(failure.toString(), isNot(contains('TOKEN')));
        expect(googleSignInFailureMessage(failure), isNot(contains('http')));
      }
    });

    test('every failure has a fixed sentence', () {
      for (final reason in GoogleSignInFailureReason.values) {
        expect(
          googleSignInFailureMessage(GoogleSignInFailure(reason)),
          isNotEmpty,
        );
      }
      for (final reason in GoogleAccountFailureReason.values) {
        expect(
          googleAccountFailureMessage(GoogleAccountFailure(reason)),
          isNotEmpty,
        );
      }
      expect(
        googleSignInFailureMessage(
          const GoogleSignInFailure(
            GoogleSignInFailureReason.passwordSignInRequired,
          ),
        ),
        contains('two-factor'),
      );
    });
  });

  group('login screen', () {
    Future<(ProviderContainer, _StubAdapter)> container(
      _FakeGoogle? google,
    ) async {
      final adapter = _StubAdapter((_) async => _json(null));
      final jar = PersistCookieJar(storage: SecureCookieStorage());
      final dio = await createDio(storage, cookieJar: jar)
        ..httpClientAdapter = adapter;
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(dio),
          secureStorageProvider.overrideWithValue(storage),
          cookieJarProvider.overrideWithValue(jar),
          googleIdTokenSourceProvider.overrideWithValue(google),
        ],
      );
      addTearDown(c.dispose);
      // The launch's session check, answered "no session".
      await c.read(authStateProvider.future);
      adapter.calls.clear();
      adapter.bodies.clear();
      return (c, adapter);
    }

    Future<void> pump(WidgetTester tester, ProviderContainer c) async {
      tester.view.physicalSize = const Size(800, 1800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final router = GoRouter(
        initialLocation: AppRoutes.login,
        routes: [
          GoRoute(
            path: AppRoutes.login,
            builder: (_, _) => const LoginScreen(),
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('no Google client IDs: no Google button', (tester) async {
      final (c, _) = (await tester.runAsync(() => container(null)))!;
      await pump(tester, c);
      expect(find.byType(GoogleSignInButton), findsNothing);
      expect(find.text(GoogleSignInButton.label), findsNothing);
      expect(find.text('Sign in'), findsOneWidget);
    });

    testWidgets('configured: the button is shown with Google\'s mark', (
      tester,
    ) async {
      final google = _FakeGoogle(() async => null);
      final (c, _) = (await tester.runAsync(() => container(google)))!;
      await pump(tester, c);
      expect(find.byType(GoogleSignInButton), findsOneWidget);
      expect(find.text(GoogleSignInButton.label), findsOneWidget);
      final mark = tester.widget<Image>(
        find.descendant(
          of: find.byType(GoogleSignInButton),
          matching: find.byType(Image),
        ),
      );
      expect(
        (mark.image as AssetImage).assetName,
        GoogleSignInButton.markAsset,
      );
      expect(File(GoogleSignInButton.markAsset).existsSync(), isTrue);
      expect(
        File('pubspec.yaml').readAsStringSync(),
        contains('- ${GoogleSignInButton.markAsset}'),
      );
      expect(find.bySemanticsLabel(GoogleSignInButton.label), findsOneWidget);
    });

    testWidgets('closing Google\'s sheet sends nothing and shows nothing', (
      tester,
    ) async {
      final google = _FakeGoogle(() async => null);
      final (c, adapter) = (await tester.runAsync(() => container(google)))!;
      await pump(tester, c);
      await tester.tap(find.byType(GoogleSignInButton));
      await tester.pumpAndSettle();
      expect(google.asked, 1);
      expect(adapter.calls, isEmpty);
      expect(find.byIcon(Icons.error_outline), findsNothing);
      expect(c.read(authStateProvider).value, isNull);
    });

    testWidgets('a token from Google signs in through the backend', (
      tester,
    ) async {
      final google = _FakeGoogle(() async => _idToken);
      final (c, adapter) = (await tester.runAsync(() => container(google)))!;
      adapter.handler = (_) async =>
          _json({'redirect': false, 'token': 'session-token', 'user': _user});
      await pump(tester, c);
      await tester.tap(find.byType(GoogleSignInButton));
      await tester.pumpAndSettle();
      expect(adapter.calls, ['POST $_socialPath']);
      expect(c.read(authStateProvider).value?.user.id, 'u1');
    });

    testWidgets('a refused account shows a fixed sentence and stays out', (
      tester,
    ) async {
      final google = _FakeGoogle(() async => _idToken);
      final (c, adapter) = (await tester.runAsync(() => container(google)))!;
      adapter.handler = (_) async => _json({
        'code': 'PASSWORD_SIGN_IN_REQUIRED',
        'message': 'Server words that are never shown.',
      }, status: 403);
      await pump(tester, c);
      await tester.tap(find.byType(GoogleSignInButton));
      await tester.pumpAndSettle();
      expect(
        find.text(
          googleSignInFailureMessage(
            const GoogleSignInFailure(
              GoogleSignInFailureReason.passwordSignInRequired,
            ),
          ),
        ),
        findsOneWidget,
      );
      expect(find.textContaining('Server words'), findsNothing);
      expect(c.read(authStateProvider).value, isNull);
    });

    testWidgets('a phone-side failure is explained without a request', (
      tester,
    ) async {
      final google = _FakeGoogle(
        () async => throw const GoogleAccountFailure(
          GoogleAccountFailureReason.notConfigured,
        ),
      );
      final (c, adapter) = (await tester.runAsync(() => container(google)))!;
      await pump(tester, c);
      await tester.tap(find.byType(GoogleSignInButton));
      await tester.pumpAndSettle();
      expect(adapter.calls, isEmpty);
      expect(
        find.text(
          googleAccountFailureMessage(
            const GoogleAccountFailure(
              GoogleAccountFailureReason.notConfigured,
            ),
          ),
        ),
        findsOneWidget,
      );
    });
  });
}
