import 'dart:convert';
import 'dart:typed_data';

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/two_factor_screen.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_cookie_storage.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions options) handler;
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

const _user = {'id': 'u1', 'name': 'South Head Office', 'email': 'h@x.test'};
final _origin = Uri.parse('http://10.0.2.2:3000/api/v1/auth');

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

  group('repository', () {
    test(
      'a two-factor answer keeps the challenge cookie and stores no session',
      () async {
        final adapter = _StubAdapter(
          (_) async => _json(
            {'twoFactorRedirect': true},
            headers: {
              'set-cookie': [
                'quanby-accounting.two_factor=signed; Max-Age=600; Path=/; HttpOnly',
              ],
            },
          ),
        );
        final (repo, jar) = await repository(adapter);
        final step = await repo.beginSignIn(
          email: 'h@x.test',
          password: 'p',
          rememberMe: false,
        );
        expect(step, isA<SecondFactorRequired>());
        expect((adapter.bodies.single as Map)['rememberMe'], isFalse);
        final cookies = await jar.loadForRequest(_origin);
        expect(cookies.map((c) => c.name), ['quanby-accounting.two_factor']);
        expect(await storage.getSessionToken(), isNull);
      },
    );

    test('an account without two-factor is signed in at once', () async {
      final (repo, _) = await repository(
        _StubAdapter((_) async => _json({'token': 't', 'user': _user})),
      );
      final step = await repo.beginSignIn(email: 'h@x.test', password: 'p');
      expect(step, isA<SignedIn>());
      expect((step as SignedIn).session?.user.id, 'u1');
    });

    test('sends a login code and verifies it into a stored session', () async {
      final adapter = _StubAdapter(
        (options) async => options.uri.path.endsWith('send-otp')
            ? _json({'status': true})
            : _json({'token': 'session-token', 'user': _user}),
      );
      final (repo, _) = await repository(adapter);
      await repo.sendSignInCode();
      final session = await repo.verifySignInCode('123456');
      expect(adapter.calls, [
        'POST /api/v1/auth/two-factor/send-otp',
        'POST /api/v1/auth/two-factor/verify-otp',
      ]);
      expect(adapter.bodies.first, {'purpose': 'login'});
      expect(adapter.bodies.last, {'code': '123456'});
      expect(session.user.id, 'u1');
      expect(await storage.getSessionToken(), 'session-token');
    });

    Future<SecondFactorFailure> failure(
      Future<ResponseBody> Function(RequestOptions) answer,
    ) async {
      final (repo, _) = await repository(_StubAdapter(answer));
      try {
        await repo.verifySignInCode('000000');
      } on SecondFactorFailure catch (error) {
        return error;
      }
      fail('expected a SecondFactorFailure');
    }

    test('each server reason maps by status and code', () async {
      expect(
        (await failure(
          (_) async => _json({'code': 'INVALID_CODE'}, status: 401),
        )).reason,
        SecondFactorFailureReason.wrongCode,
      );
      expect(
        (await failure(
          (_) async => _json({'code': 'OTP_HAS_EXPIRED'}, status: 400),
        )).reason,
        SecondFactorFailureReason.expired,
      );
      expect(
        (await failure(
          (_) async => _json({
            'code': 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE',
          }, status: 400),
        )).reason,
        SecondFactorFailureReason.tooManyAttempts,
      );
      expect(
        (await failure(
          (_) async =>
              _json({'code': 'INVALID_TWO_FACTOR_COOKIE'}, status: 401),
        )).reason,
        SecondFactorFailureReason.challengeExpired,
      );
      expect(
        (await failure((_) async => _json({}, status: 500))).reason,
        SecondFactorFailureReason.serverError,
      );
      final limited = await failure(
        (_) async => _json(
          {'message': 'Too many requests.'},
          status: 429,
          headers: {
            'x-retry-after': ['7'],
          },
        ),
      );
      expect(limited.reason, SecondFactorFailureReason.rateLimited);
      expect(limited.retryAfter, const Duration(seconds: 7));
    });

    test('no answer is "unreachable", never a wrong code', () async {
      final unreachable = await failure(
        (options) async => throw DioException.connectionError(
          requestOptions: options,
          reason: 'offline',
        ),
      );
      expect(unreachable.reason, SecondFactorFailureReason.unreachable);
      expect(
        secondFactorFailureMessage(unreachable),
        isNot(
          secondFactorFailureMessage(
            const SecondFactorFailure(SecondFactorFailureReason.wrongCode),
          ),
        ),
      );
    });

    test(
      'abandoning a challenge keeps drafts and other device data (PRD D3)',
      () async {
        const drafts = FlutterSecureStorage();
        await drafts.write(key: 'offline_drafts_key', value: 'kept');
        final (repo, jar) = await repository(
          _StubAdapter((_) async => _json(null)),
        );
        await jar.saveFromResponse(_origin, [
          Cookie('quanby-accounting.two_factor', 'signed')..maxAge = 600,
        ]);
        await repo.abandonSignIn();
        expect(await jar.loadForRequest(_origin), isEmpty);
        expect(await drafts.read(key: 'offline_drafts_key'), 'kept');
      },
    );
  });

  group('"Keep me signed in"', () {
    final sessionUri = Uri.parse(
      'http://10.0.2.2:3000/api/v1/auth/get-session',
    );

    test(
      'a launch after a not-remembered sign-in starts signed out, drafts kept',
      () async {
        const drafts = FlutterSecureStorage();
        await drafts.write(key: 'offline_drafts_key', value: 'kept');
        final adapter = _StubAdapter(
          (_) async => _json({
            'session': {'token': 't'},
            'user': _user,
          }),
        );
        final (repo, jar) = await repository(adapter);
        await jar.saveFromResponse(sessionUri, [
          Cookie('quanby-accounting.session_token', 't')..path = '/',
          Cookie('quanby-accounting.dont_remember', 'true')..path = '/',
        ]);

        expect(await repo.getSession(), isNull);
        expect(
          adapter.calls,
          isEmpty,
          reason: 'decided on the device, no call',
        );
        expect(await jar.loadForRequest(sessionUri), isEmpty);
        expect(await drafts.read(key: 'offline_drafts_key'), 'kept');
      },
    );

    test(
      'a remembered session resumes at launch, and later checks are unaffected',
      () async {
        final adapter = _StubAdapter(
          (_) async => _json({
            'session': {'token': 't'},
            'user': _user,
          }),
        );
        final (repo, jar) = await repository(adapter);
        await jar.saveFromResponse(sessionUri, [
          Cookie('quanby-accounting.session_token', 't')
            ..maxAge = 3600
            ..path = '/',
        ]);
        expect((await repo.getSession())?.user.id, 'u1');

        // A not-remembered sign-in during this run is not ended by renewal checks.
        await jar.saveFromResponse(sessionUri, [
          Cookie('quanby-accounting.dont_remember', 'true')..path = '/',
        ]);
        expect((await repo.getSession())?.user.id, 'u1');
        expect(adapter.calls.length, 2);
      },
    );
  });

  group('AuthState', () {
    ProviderContainer container(_FakeRepository fake) {
      final c = ProviderContainer(
        overrides: [authRepositoryProvider.overrideWithValue(fake)],
      );
      addTearDown(c.dispose);
      return c;
    }

    test(
      'a requested code holds the sign-in; the right code activates it',
      () async {
        final fake = _FakeRepository();
        final c = container(fake);
        await c.read(authStateProvider.future);

        await c
            .read(authStateProvider.notifier)
            .beginSignIn(email: 'h@x.test', password: 'p', rememberMe: false);
        expect(c.read(authStateProvider).value, isNull);
        expect(c.read(secondFactorChallengeProvider), 'h@x.test');
        expect(fake.rememberMe, isFalse);

        await c.read(authStateProvider.notifier).completeSecondFactor('123456');
        expect(c.read(sessionStatusProvider), SessionStatus.active);
        expect(c.read(secondFactorChallengeProvider), isNull);
      },
    );

    test(
      'a wrong code keeps the challenge; an expired challenge ends it',
      () async {
        final fake = _FakeRepository();
        final c = container(fake);
        await c.read(authStateProvider.future);
        await c
            .read(authStateProvider.notifier)
            .beginSignIn(email: 'h@x.test', password: 'p');

        fake.verifyFailure = const SecondFactorFailure(
          SecondFactorFailureReason.wrongCode,
        );
        await expectLater(
          c.read(authStateProvider.notifier).completeSecondFactor('000000'),
          throwsA(isA<SecondFactorFailure>()),
        );
        expect(c.read(secondFactorChallengeProvider), 'h@x.test');

        fake.verifyFailure = const SecondFactorFailure(
          SecondFactorFailureReason.challengeExpired,
        );
        await expectLater(
          c.read(authStateProvider.notifier).completeSecondFactor('123456'),
          throwsA(isA<SecondFactorFailure>()),
        );
        expect(c.read(secondFactorChallengeProvider), isNull);
        expect(fake.abandoned, 1);
        expect(c.read(sessionStatusProvider), SessionStatus.signedOut);
      },
    );
  });

  group('appRedirect (ACC-1)', () {
    String? redirect(
      String location, {
      bool authenticated = false,
      bool workspaceReady = true,
      bool pending = false,
      String? returnTo,
    }) => appRedirect(
      location: location,
      sessionChecked: true,
      authenticated: authenticated,
      workspaceReady: workspaceReady,
      secondFactorPending: pending,
      returnTo: returnTo,
    );

    test('a pending code holds a signed-out user on the code screen', () {
      expect(redirect(AppRoutes.login, pending: true), AppRoutes.twoFactor);
      expect(redirect(AppRoutes.twoFactor, pending: true), isNull);
      expect(redirect(AppRoutes.twoFactor), AppRoutes.login);
    });

    test('a verified code goes to the workspace, then home', () {
      expect(
        redirect(
          AppRoutes.twoFactor,
          authenticated: true,
          workspaceReady: false,
        ),
        AppRoutes.workspace,
      );
      expect(
        redirect(AppRoutes.twoFactor, authenticated: true),
        AppRoutes.home,
      );
    });

    test(
      'a deep destination survives sign-in, the code and workspace selection',
      () {
        const deep = '/invoices/42';
        expect(redirect(deep), '/login?from=%2Finvoices%2F42');
        expect(
          redirect(AppRoutes.login, pending: true, returnTo: deep),
          '/two-factor?from=%2Finvoices%2F42',
        );
        expect(
          redirect(
            AppRoutes.twoFactor,
            authenticated: true,
            workspaceReady: false,
            returnTo: deep,
          ),
          '/workspace?from=%2Finvoices%2F42',
        );
        expect(
          redirect(AppRoutes.workspace, authenticated: true, returnTo: deep),
          deep,
        );
        expect(
          redirect(AppRoutes.login, authenticated: true, returnTo: deep),
          deep,
        );
      },
    );

    test('only safe in-app destinations are returned to', () {
      for (final unsafe in [
        '//evil.example/x',
        'https://evil.example',
        'invoices',
        AppRoutes.login,
      ]) {
        expect(safeReturnTo(unsafe), isNull, reason: unsafe);
      }
      expect(
        redirect(
          AppRoutes.login,
          authenticated: true,
          returnTo: '//evil.example',
        ),
        AppRoutes.home,
      );
    });
  });

  group('messages', () {
    test('every second-factor reason is a fixed sentence', () {
      for (final reason in SecondFactorFailureReason.values) {
        final message = secondFactorFailureMessage(SecondFactorFailure(reason));
        expect(message.endsWith('.'), isTrue, reason: reason.name);
      }
      expect(
        secondFactorFailureMessage(
          const SecondFactorFailure(
            SecondFactorFailureReason.rateLimited,
            retryAfter: Duration(seconds: 9),
          ),
        ),
        contains('9 seconds'),
      );
    });
  });

  group('TwoFactorScreen', () {
    Future<_FakeRepository> pump(
      WidgetTester tester, {
      _FakeRepository? repository,
    }) async {
      final fake = repository ?? _FakeRepository();
      final container = ProviderContainer(
        overrides: [authRepositoryProvider.overrideWithValue(fake)],
      );
      addTearDown(container.dispose);
      container.read(secondFactorChallengeProvider.notifier).start('h@x.test');
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: const MaterialApp(home: TwoFactorScreen()),
        ),
      );
      await tester.pump();
      return fake;
    }

    testWidgets('asks for a code on open and waits before a resend', (
      tester,
    ) async {
      final fake = await pump(tester);
      expect(fake.sends, 1);
      expect(find.textContaining('h@x.test'), findsOneWidget);
      expect(find.text('Resend code in 30 s'), findsOneWidget);
      final resend = find.widgetWithText(TextButton, 'Resend code in 30 s');
      expect(tester.widget<TextButton>(resend).onPressed, isNull);
      await tester.pump(const Duration(seconds: 31));
      expect(
        tester
            .widget<TextButton>(find.widgetWithText(TextButton, 'Resend code'))
            .onPressed,
        isNotNull,
      );
    });

    testWidgets(
      'verify waits for six digits; a wrong code shows the server reason',
      (tester) async {
        final fake = await pump(tester);
        final verify = find.widgetWithText(FilledButton, 'Verify');
        await tester.enterText(find.byType(TextField), '12345');
        await tester.pump();
        expect(find.text('6-digit code'), findsOneWidget);

        fake.verifyFailure = const SecondFactorFailure(
          SecondFactorFailureReason.wrongCode,
        );
        await tester.enterText(find.byType(TextField), '000000');
        await tester.pump();
        await tester.tap(
          verify.evaluate().isEmpty ? find.text('Verify') : verify,
        );
        await tester.pump();
        expect(find.textContaining('That code is not correct'), findsOneWidget);
        await tester.pump(const Duration(seconds: 31));
      },
    );

    testWidgets('a rate-limited resend waits for the server cooldown', (
      tester,
    ) async {
      final fake = _FakeRepository()
        ..sendFailure = const SecondFactorFailure(
          SecondFactorFailureReason.rateLimited,
          retryAfter: Duration(seconds: 8),
        );
      await pump(tester, repository: fake);
      expect(find.textContaining('Try again in 8 seconds'), findsOneWidget);
      expect(find.text('Resend code in 8 s'), findsOneWidget);
      await tester.pump(const Duration(seconds: 9));
    });

    testWidgets('a lost connection is not called a wrong code', (tester) async {
      final fake = await pump(tester);
      fake.verifyFailure = const SecondFactorFailure(
        SecondFactorFailureReason.unreachable,
      );
      await tester.enterText(find.byType(TextField), '123456');
      await tester.pump();
      await tester.tap(find.text('Verify'));
      await tester.pump();
      expect(find.textContaining('Could not reach the server'), findsOneWidget);
      expect(find.textContaining('not correct'), findsNothing);
      await tester.pump(const Duration(seconds: 31));
    });
  });
}

/// A repository whose second-factor answers are set by the test.
class _FakeRepository implements AuthRepository {
  bool? rememberMe;
  int sends = 0;
  int abandoned = 0;
  SecondFactorFailure? sendFailure;
  SecondFactorFailure? verifyFailure;

  @override
  Future<SessionModel?> getSession() async => null;

  @override
  Future<SignInStep> beginSignIn({
    required String email,
    required String password,
    bool rememberMe = true,
  }) async {
    this.rememberMe = rememberMe;
    return const SecondFactorRequired();
  }

  @override
  Future<void> sendSignInCode() async {
    sends++;
    if (sendFailure != null) throw sendFailure!;
  }

  @override
  Future<SessionModel> verifySignInCode(String code) async {
    if (verifyFailure != null) throw verifyFailure!;
    return SessionModel.fromAuthResponse({
      'session': {'token': 't', 'id': 's'},
      'user': _user,
    });
  }

  @override
  Future<void> abandonSignIn() async => abandoned++;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
