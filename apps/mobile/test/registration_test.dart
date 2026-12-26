import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/registration/data/registration_repository.dart';
import 'package:mobile/features/registration/presentation/providers/registration_provider.dart';
import 'package:mobile/features/registration/presentation/screens/register_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_cookie_storage.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);

  Future<ResponseBody> Function(RequestOptions options) handler;
  final requests = <RequestOptions>[];

  List<String> get calls => [
    for (final request in requests) '${request.method} ${request.uri.path}',
  ];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    requests.add(options);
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

/// The backend's error envelope (`HttpExceptionFilter`).
ResponseBody _error(int status, String message, {List<String>? issues}) =>
    _json({
      'success': false,
      'error': {
        'code': 'X',
        'message': message,
        if (issues != null)
          'details': {
            'errors': [
              for (final issue in issues)
                {
                  'code': 'custom',
                  'message': issue,
                  'path': ['password'],
                },
            ],
          },
      },
    }, status: status);

const _registration = 'POST /api/v1/registration';
const _signIn = 'POST /api/v1/auth/sign-in/email';
const _password = 'Quanby-Ledger-2026';

ResponseBody _created() =>
    _json({'id': 'u9', 'email': 'new@x.test'}, status: 201);

ResponseBody _session() => _json({
  'token': 't',
  'user': {'id': 'u9', 'name': 'New Owner', 'email': 'new@x.test'},
});

/// Registration succeeds and sign-in answers [signIn].
Future<ResponseBody> Function(RequestOptions) _server({
  Future<ResponseBody> Function()? register,
  Future<ResponseBody> Function()? signIn,
}) => (options) async {
  if (options.uri.path.endsWith('/registration')) {
    return register == null ? _created() : await register();
  }
  return signIn == null ? _session() : await signIn();
};

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  Future<ProviderContainer> container(_StubAdapter adapter) async {
    final storage = SecureStorageService();
    final jar = PersistCookieJar(storage: SecureCookieStorage());
    final dio = await createDio(storage, cookieJar: jar)
      ..httpClientAdapter = adapter;
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(dio),
        secureStorageProvider.overrideWithValue(storage),
        cookieJarProvider.overrideWithValue(jar),
      ],
    );
    addTearDown(c.dispose);
    // The launch's session check, answered "no session".
    final answer = adapter.handler;
    adapter.handler = (_) async => _json(null);
    await c.read(authStateProvider.future);
    adapter.handler = answer;
    adapter.requests.clear();
    return c;
  }

  Future<RegistrationOutcome?> submit(
    ProviderContainer c, {
    String password = _password,
  }) => c
      .read(registrationProvider.notifier)
      .submit(name: 'New Owner', email: 'New@x.test', password: password);

  group('register, then sign in', () {
    test(
      'posts once with only name, email and password, then signs in',
      () async {
        final adapter = _StubAdapter(_server());
        final c = await container(adapter);

        expect(await submit(c), RegistrationOutcome.signedIn);

        expect(adapter.calls, [_registration, _signIn]);
        final registration = adapter.requests.first;
        expect(registration.data, {
          'name': 'New Owner',
          'email': 'New@x.test',
          'password': _password,
        });
        expect(registration.headers['Idempotency-Key'], isNull);
        // Nothing names a company or client: the server alone decides access.
        expect(
          registration.headers.keys.where((k) => k.startsWith('x-workspace')),
          isEmpty,
        );
        expect((adapter.requests.last.data as Map)['email'], 'new@x.test');
        expect(c.read(authStateProvider).value?.user.id, 'u9');
        expect(c.read(signInPrefillProvider), isNull);
      },
    );

    test('a second submit while one is running sends nothing', () async {
      final answer = Completer<ResponseBody>();
      final adapter = _StubAdapter(_server(register: () => answer.future));
      final c = await container(adapter);

      final first = submit(c);
      expect(await submit(c), isNull);
      answer.complete(_created());

      expect(await first, RegistrationOutcome.signedIn);
      expect(adapter.calls, [_registration, _signIn]);
      expect(c.read(registrationProvider), isFalse);
    });

    test(
      'created but sign-in fails: asks for sign-in, never registers again',
      () async {
        for (final failure in <Future<ResponseBody> Function()>[
          () async => _json({'code': 'INVALID_EMAIL_OR_PASSWORD'}, status: 401),
          () async => _error(500, 'boom'),
          () async => throw DioException(
            requestOptions: RequestOptions(),
            type: DioExceptionType.connectionError,
          ),
          () async => _json(null),
        ]) {
          final adapter = _StubAdapter(_server(signIn: failure));
          final c = await container(adapter);

          expect(await submit(c), RegistrationOutcome.signInNeeded);
          expect(adapter.calls, [_registration, _signIn]);
          expect(c.read(signInPrefillProvider), (
            email: 'new@x.test',
            created: true,
          ));
          expect(c.read(authStateProvider).value, isNull);
        }
      },
    );

    test('a requested second factor goes to the code screen', () async {
      final adapter = _StubAdapter(
        _server(signIn: () async => _json({'twoFactorRedirect': true})),
      );
      final c = await container(adapter);

      expect(await submit(c), RegistrationOutcome.signedIn);
      expect(c.read(secondFactorChallengeProvider), 'new@x.test');
    });
  });

  group('refused registration', () {
    Future<(RegistrationFailure, _StubAdapter)> failure(
      Future<ResponseBody> Function() register,
    ) async {
      final adapter = _StubAdapter(_server(register: register));
      final c = await container(adapter);
      try {
        await submit(c);
      } on RegistrationFailure catch (error) {
        expect(c.read(registrationProvider), isFalse);
        return (error, adapter);
      }
      fail('expected a RegistrationFailure');
    }

    test("a policy refusal carries the server's specific messages", () async {
      final (error, adapter) = await failure(
        () async => _error(
          400,
          'Validation failed',
          issues: [
            'Password must contain an uppercase letter',
            'Password must contain a number',
          ],
        ),
      );
      expect(error.reason, RegistrationFailureReason.rejected);
      expect(
        registrationFailureMessage(error),
        'Password must contain an uppercase letter\n'
        'Password must contain a number',
      );
      expect(adapter.calls, [_registration], reason: 'no sign-in');
    });

    test('server words are shown for breach, duplicate, limit and check', () async {
      for (final (status, reason, message) in [
        (
          400,
          RegistrationFailureReason.rejected,
          'This password has appeared in a data breach. Choose another password.',
        ),
        (
          409,
          RegistrationFailureReason.emailTaken,
          'An account with this email already exists. Please sign in.',
        ),
        (
          429,
          RegistrationFailureReason.tooMany,
          'Too many sign-up attempts. Please try again later.',
        ),
        (
          503,
          RegistrationFailureReason.unavailable,
          'Password security check is temporarily unavailable. Please try again.',
        ),
      ]) {
        final (error, _) = await failure(() async => _error(status, message));
        expect(error.reason, reason);
        expect(registrationFailureMessage(error), message);
      }
    });

    test('a lost or unusable answer is unconfirmed and not resent', () async {
      for (final register in <Future<ResponseBody> Function()>[
        () async => throw DioException(
          requestOptions: RequestOptions(),
          type: DioExceptionType.receiveTimeout,
        ),
        () async => _error(500, 'An unexpected error'),
        () async => _json('bad gateway', status: 503),
        () async => _json('<html>', status: 200),
      ]) {
        final (error, adapter) = await failure(register);
        expect(error.reason, RegistrationFailureReason.unconfirmed);
        expect(error.serverMessage, isNull);
        expect(adapter.calls, [_registration]);
      }
    });

    test('text carrying a URL is never shown', () async {
      final (error, _) = await failure(
        () async => _error(400, 'See https://internal.test/x'),
      );
      expect(
        registrationFailureMessage(error),
        'Please check the details you entered.',
      );
    });
  });

  group('appRedirect', () {
    String? redirect(
      String location, {
      bool authenticated = false,
      bool workspaceReady = true,
    }) => appRedirect(
      location: location,
      sessionChecked: true,
      authenticated: authenticated,
      workspaceReady: workspaceReady,
    );

    test('registration is open only while signed out', () {
      expect(redirect(AppRoutes.register), isNull);
      expect(redirect(AppRoutes.register, authenticated: true), AppRoutes.home);
      expect(
        redirect(
          AppRoutes.register,
          authenticated: true,
          workspaceReady: false,
        ),
        AppRoutes.workspace,
      );
      expect(safeReturnTo(AppRoutes.register), isNull);
    });
  });

  group('screens', () {
    Future<void> pump(WidgetTester tester, ProviderContainer c) async {
      tester.view.physicalSize = const Size(800, 1600);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final router = GoRouter(
        initialLocation: AppRoutes.login,
        routes: [
          GoRoute(
            path: AppRoutes.login,
            builder: (_, _) => const LoginScreen(),
          ),
          GoRoute(
            path: AppRoutes.register,
            builder: (_, _) => const RegisterScreen(),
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
      await tester.tap(find.widgetWithText(TextButton, 'Create account'));
      await tester.pumpAndSettle();
    }

    Future<void> fill(
      WidgetTester tester, {
      String password = _password,
      String? confirm,
    }) async {
      for (final (label, text) in [
        ('Full name', 'New Owner'),
        ('Email address', 'new@x.test'),
        ('Password', password),
        ('Confirm password', confirm ?? password),
      ]) {
        await tester.enterText(
          find.descendant(
            of: find.widgetWithText(FieldLabel, label),
            matching: find.byType(TextField),
          ),
          text,
        );
      }
      await tester.pump();
    }

    final button = find.widgetWithText(FilledButton, 'Create account');

    /// Taps the button and waits, in real time, until the call is over.
    Future<void> createAccount(WidgetTester tester, ProviderContainer c) async {
      await tester.runAsync(() async {
        await tester.tap(button);
        while (c.read(registrationProvider)) {
          await Future<void>.delayed(const Duration(milliseconds: 20));
        }
      });
      await tester.pumpAndSettle();
    }

    testWidgets('a mismatched confirmation cannot be submitted', (
      tester,
    ) async {
      final adapter = _StubAdapter(_server());
      final c = (await tester.runAsync(() => container(adapter)))!;
      await pump(tester, c);

      await fill(tester, confirm: 'other');

      expect(find.text('The passwords do not match.'), findsOneWidget);
      expect(tester.widget<FilledButton>(button).onPressed, isNull);
    });

    testWidgets('a policy-breaking password is sent and refused in words', (
      tester,
    ) async {
      const message = 'Password must be at least 12 characters long';
      final adapter = _StubAdapter(
        _server(
          register: () async =>
              _error(400, 'Validation failed', issues: ['$message!']),
        ),
      );
      final c = (await tester.runAsync(() => container(adapter)))!;
      await pump(tester, c);
      await fill(tester, password: 'short');

      await createAccount(tester, c);

      expect(find.text('$message!'), findsOneWidget);
      expect(adapter.calls, [_registration]);
    });

    testWidgets('created but sign-in failed lands on sign-in, email filled', (
      tester,
    ) async {
      final adapter = _StubAdapter(
        _server(signIn: () async => _json({}, status: 401)),
      );
      final c = (await tester.runAsync(() => container(adapter)))!;
      await pump(tester, c);
      await fill(tester);

      await createAccount(tester, c);

      expect(find.byType(LoginScreen), findsOneWidget);
      expect(find.text('new@x.test'), findsOneWidget);
      expect(find.textContaining('Your account was created'), findsOneWidget);
      expect(adapter.calls, [_registration, _signIn]);
      expect(c.read(signInPrefillProvider), isNull, reason: 'used once');
    });

    testWidgets('an existing email offers sign-in with it filled in', (
      tester,
    ) async {
      final adapter = _StubAdapter(
        _server(register: () async => _error(409, 'Already exists.')),
      );
      final c = (await tester.runAsync(() => container(adapter)))!;
      await pump(tester, c);
      await fill(tester);
      await createAccount(tester, c);

      await tester.tap(find.text('Go to sign in'));
      await tester.pumpAndSettle();

      expect(find.text('new@x.test'), findsOneWidget);
      expect(find.textContaining('Your account was created'), findsNothing);
    });
  });
}
