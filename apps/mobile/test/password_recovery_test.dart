import 'dart:async';
import 'dart:convert';

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/password_recovery_repository.dart';
import 'package:mobile/features/auth/presentation/screens/forgot_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/auth/presentation/screens/reset_password_screen.dart';
import 'package:mobile/features/auth/presentation/utils/password_recovery_message.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_cookie_storage.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

const _host = 'app.example.test';
const _token =
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const _link =
    'https://$_host/reset-password?email=a%2Bb%40x.test&token=$_token';
const _password = 'Str0ng!Passphrase';
const _invalidLink = {'message': 'Invalid or expired reset link'};

class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);

  Future<ResponseBody> Function(RequestOptions options) handler;
  final requests = <RequestOptions>[];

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

Future<ResponseBody> _json(
  Object? body, {
  int status = 200,
  Map<String, List<String>> headers = const {},
}) async => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
    ...headers,
  },
);

class _SignedOut implements AuthRepository {
  @override
  Future<SessionModel?> getSession() async => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A launch whose session check never answers (P01).
class _NoAnswer implements AuthRepository {
  @override
  Future<SessionModel?> getSession() async => throw const SessionCheckFailed();

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late _StubAdapter adapter;
  late Dio dio;

  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({});
    adapter = _StubAdapter((_) => _json({'message': 'ok'}));
    dio = await createDio(
      SecureStorageService(),
      cookieJar: PersistCookieJar(storage: SecureCookieStorage()),
    );
    dio.httpClientAdapter = adapter;
  });

  group('allowlist', () {
    String? open(String url, {Set<String> hosts = const {_host}}) =>
        appLinkLocation(Uri.parse(url), hosts);

    test('the emailed reset link opens the reset screen with its query', () {
      final location = Uri.parse(open(_link)!);
      expect(location.path, AppRoutes.resetPassword);
      expect(location.queryParameters, {
        'email': 'a+b@x.test',
        'token': _token,
      });
    });

    test('any other host, path, scheme, port or user is ignored', () {
      for (final url in [
        'https://evil.test/reset-password?token=$_token',
        'https://$_host.evil.test/reset-password',
        'https://sub.$_host/reset-password',
        'https://$_host/reset-password/extra',
        'https://$_host/Reset-Password',
        'https://$_host/invoices/5',
        'https://$_host/',
        'http://$_host/reset-password',
        'quanby://$_host/reset-password',
        'https://$_host:8443/reset-password',
        'https://$_host@evil.test/reset-password',
        'https://user@$_host/reset-password',
      ]) {
        expect(open(url), isNull, reason: url);
      }
    });

    test('with no APP_LINK_HOSTS nothing is accepted', () {
      expect(open(_link, hosts: parseAppLinkHosts('')), isNull);
    });

    test('hosts are trimmed and case does not matter', () {
      expect(parseAppLinkHosts(' App.Example.Test , ,b.test'), {
        _host,
        'b.test',
      });
      expect(open('HTTPS://APP.example.test/reset-password'), isNotNull);
    });

    test('company, account or redirect hints in the link are dropped', () {
      final location = Uri.parse(
        open(
          '$_link&companyId=9&userId=u2&branch=all&from=/invoices'
          '&redirect=https://evil.test',
        )!,
      );
      expect(location.queryParameters.keys, ['email', 'token']);
    });

    test('a badly encoded query opens the screen with nothing', () {
      expect(
        open('https://$_host/reset-password?email=%FF'),
        AppRoutes.resetPassword,
      );
    });
  });

  group('router rules', () {
    String? redirect(
      String location, {
      bool sessionChecked = true,
      bool authenticated = false,
    }) => appRedirect(
      location: location,
      sessionChecked: sessionChecked,
      authenticated: authenticated,
      workspaceReady: false,
    );

    test('recovery screens stay in every session state', () {
      for (final route in [AppRoutes.forgotPassword, AppRoutes.resetPassword]) {
        expect(redirect(route), isNull);
        expect(redirect(route, sessionChecked: false), isNull);
        expect(redirect(route, authenticated: true), isNull);
      }
    });

    test('a reset link is never remembered as a return destination', () {
      expect(safeReturnTo('/reset-password?token=$_token'), isNull);
    });
  });

  group('requests', () {
    PasswordRecoveryRepository repository() => PasswordRecoveryRepository(dio);

    Future<PasswordRecoveryFailure> completeFailure(
      Future<ResponseBody> Function(RequestOptions) answer,
    ) async {
      adapter.handler = answer;
      try {
        await repository().completeReset(
          email: 'a@x.test',
          token: _token,
          newPassword: _password,
        );
      } on PasswordRecoveryFailure catch (failure) {
        return failure;
      }
      fail('expected a PasswordRecoveryFailure');
    }

    test('call the two anonymous routes, with no key and no resend', () async {
      await repository().requestReset('a@x.test');
      await repository().completeReset(
        email: 'a@x.test',
        token: _token,
        newPassword: _password,
      );
      expect(adapter.requests.map((r) => '${r.method} ${r.uri.path}'), [
        'POST /api/v1/users/forgot-password/request',
        'POST /api/v1/users/forgot-password/reset',
      ]);
      expect(adapter.requests[0].data, {'email': 'a@x.test'});
      expect(adapter.requests[1].data, {
        'email': 'a@x.test',
        'token': _token,
        'newPassword': _password,
      });
      for (final request in adapter.requests) {
        expect(request.headers.keys, isNot(contains('Idempotency-Key')));
      }
    });

    test('an expired or used token is explained', () async {
      final failure = await completeFailure(
        (_) => _json(_invalidLink, status: 400),
      );
      expect(failure.reason, PasswordRecoveryFailureReason.linkInvalid);
      expect(
        resetCompletionFailureMessage(failure),
        contains('Request a new link'),
      );
    });

    test('a refused password shows the server words', () async {
      final failure = await completeFailure(
        (_) => _json({
          'message': 'Password cannot match any of your last 5 passwords',
        }, status: 400),
      );
      expect(failure.reason, PasswordRecoveryFailureReason.rejected);
      expect(
        resetCompletionFailureMessage(failure),
        'Password cannot match any of your last 5 passwords.',
      );
    });

    test('a rate limit says how long to wait', () async {
      final failure = await completeFailure(
        (_) => _json(
          {},
          status: 429,
          headers: {
            'retry-after': ['90'],
          },
        ),
      );
      expect(
        resetRequestFailureMessage(failure),
        'Too many reset requests. Try again in 2 minutes.',
      );
    });

    test('no connection, no answer and a down check are told apart', () async {
      Future<PasswordRecoveryFailureReason> thrown(
        DioExceptionType type,
      ) async => (await completeFailure(
        (options) async =>
            throw DioException(requestOptions: options, type: type),
      )).reason;

      expect(
        await thrown(DioExceptionType.connectionError),
        PasswordRecoveryFailureReason.notSent,
      );
      expect(
        await thrown(DioExceptionType.receiveTimeout),
        PasswordRecoveryFailureReason.noAnswer,
      );
      expect(
        (await completeFailure((_) => _json({}, status: 502))).reason,
        PasswordRecoveryFailureReason.noAnswer,
      );
      expect(
        (await completeFailure((_) => _json({}, status: 503))).reason,
        PasswordRecoveryFailureReason.checkUnavailable,
      );
      expect(
        (await completeFailure((_) => _json('<html>portal</html>'))).reason,
        PasswordRecoveryFailureReason.noAnswer,
      );
    });
  });

  group('screens', () {
    Widget app(Widget home) => ProviderScope(
      overrides: [dioProvider.overrideWithValue(dio)],
      child: MaterialApp(home: home),
    );

    Finder button(String label) => find.widgetWithText(FilledButton, label);

    Future<void> tap(WidgetTester tester, String label) async {
      await tester.ensureVisible(button(label));
      await tester.runAsync(() async {
        await tester.tap(button(label));
        // The first request of a run can take more than 50 ms.
        await Future<void>.delayed(const Duration(milliseconds: 500));
      });
      await tester.pumpAndSettle();
    }

    // The server answers both the same way, and the app adds nothing of its own.
    for (final email in ['known@x.test', 'nobody@x.test']) {
      testWidgets('the same confirmation for $email', (tester) async {
        await tester.pumpWidget(app(ForgotPasswordScreen(initialEmail: email)));
        await tap(tester, 'Send reset link');
        expect(find.text(resetRequestedMessage), findsOneWidget);
        expect(find.textContaining(email), findsNothing);
      });
    }

    testWidgets('an unreachable server is not reported as sent', (
      tester,
    ) async {
      adapter.handler = (options) async => throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
      await tester.pumpWidget(
        app(const ForgotPasswordScreen(initialEmail: 'a@x.test')),
      );
      await tap(tester, 'Send reset link');
      expect(find.text(resetRequestedMessage), findsNothing);
      expect(find.textContaining('Could not reach'), findsOneWidget);
    });

    Future<void> enterPasswords(WidgetTester tester, String confirm) async {
      await tester.enterText(find.byType(TextField).first, _password);
      await tester.enterText(find.byType(TextField).last, confirm);
      await tester.pump();
    }

    testWidgets('submit waits for the policy and a matching confirmation', (
      tester,
    ) async {
      await tester.pumpWidget(
        app(const ResetPasswordScreen(email: 'a@x.test', token: _token)),
      );
      FilledButton save() => tester.widget(button('Save new password'));
      await enterPasswords(tester, 'different');
      expect(save().onPressed, isNull);
      expect(find.text('The passwords do not match.'), findsOneWidget);
      await enterPasswords(tester, _password);
      expect(save().onPressed, isNotNull);
      expect(adapter.requests, isEmpty);
    });

    testWidgets('a reset sends the link token and confirms', (tester) async {
      await tester.pumpWidget(
        app(const ResetPasswordScreen(email: 'a@x.test', token: _token)),
      );
      await enterPasswords(tester, _password);
      await tap(tester, 'Save new password');
      expect((adapter.requests.single.data as Map)['token'], _token);
      expect(find.textContaining('has been reset'), findsOneWidget);
    });

    testWidgets('a refused token offers a new link', (tester) async {
      adapter.handler = (_) => _json(_invalidLink, status: 400);
      await tester.pumpWidget(
        app(const ResetPasswordScreen(email: 'a@x.test', token: _token)),
      );
      await enterPasswords(tester, _password);
      await tap(tester, 'Save new password');
      expect(find.textContaining('expires after 15 minutes'), findsOneWidget);
      expect(button('Request a new link'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
    });

    testWidgets('a link without a token never calls the server', (
      tester,
    ) async {
      await tester.pumpWidget(
        app(const ResetPasswordScreen(email: 'a@x.test', token: '')),
      );
      expect(find.textContaining('incomplete'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
    });
  });

  group('links delivered by the platform', () {
    Future<GoRouter> launch(
      WidgetTester tester, {
      String? initialLink,
      AuthRepository? auth,
    }) async {
      if (initialLink != null) {
        tester.platformDispatcher.defaultRouteNameTestValue = initialLink;
        addTearDown(tester.platformDispatcher.clearDefaultRouteNameTestValue);
      }
      final container = ProviderContainer(
        retry: (_, _) => null,
        overrides: [
          dioProvider.overrideWithValue(dio),
          authRepositoryProvider.overrideWithValue(auth ?? _SignedOut()),
          appLinkHostsProvider.overrideWithValue({_host}),
        ],
      );
      addTearDown(container.dispose);
      final router = container.read(appRouterProvider);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();
      return router;
    }

    /// What Android and iOS send a running app.
    Future<void> deliver(WidgetTester tester, String link) async {
      await tester.binding.defaultBinaryMessenger.handlePlatformMessage(
        SystemChannels.navigation.name,
        SystemChannels.navigation.codec.encodeMethodCall(
          MethodCall('pushRouteInformation', {'location': link}),
        ),
        (_) {},
      );
      await tester.pumpAndSettle();
    }

    testWidgets('a link that launches the app opens the reset screen', (
      tester,
    ) async {
      await launch(tester, initialLink: _link);
      final screen = tester.widget<ResetPasswordScreen>(
        find.byType(ResetPasswordScreen),
      );
      expect(screen.email, 'a+b@x.test');
      expect(screen.token, _token);
    });

    testWidgets('it opens even while the session check has no answer', (
      tester,
    ) async {
      await launch(tester, initialLink: _link, auth: _NoAnswer());
      expect(find.byType(ResetPasswordScreen), findsOneWidget);
    });

    testWidgets('a disallowed launch link falls back to the usual start', (
      tester,
    ) async {
      await launch(
        tester,
        initialLink: 'https://evil.test/reset-password?token=$_token',
      );
      expect(find.byType(LoginScreen), findsOneWidget);
    });

    testWidgets('a running app opens a link, and a second one starts over', (
      tester,
    ) async {
      await launch(tester);
      await deliver(tester, _link);
      await tester.enterText(find.byType(TextField).first, _password);
      await deliver(
        tester,
        'https://$_host/reset-password?email=c%40x.test'
        '&token=${'f' * 64}',
      );
      expect(find.textContaining('c@x.test'), findsOneWidget);
      expect(find.text(_password), findsNothing);
    });

    testWidgets('other hosts and paths leave the user where they are', (
      tester,
    ) async {
      final router = await launch(tester);
      unawaited(router.push(AppRoutes.forgotPassword));
      await tester.pumpAndSettle();
      for (final link in [
        'https://evil.test/reset-password?token=$_token',
        'https://$_host/invoices/5',
        'https://$_host/nowhere',
      ]) {
        await deliver(tester, link);
        expect(find.byType(ForgotPasswordScreen), findsOneWidget, reason: link);
        expect(find.byType(ResetPasswordScreen), findsNothing, reason: link);
      }
    });

    testWidgets('sign-in links to the request screen and back', (tester) async {
      await launch(tester);
      await tester.enterText(find.byType(TextFormField).first, 'a@x.test');
      await tester.ensureVisible(find.text('Forgot password?'));
      await tester.tap(find.text('Forgot password?'));
      await tester.pumpAndSettle();
      expect(
        tester.widget<TextField>(find.byType(TextField)).controller?.text,
        'a@x.test',
      );
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.byType(LoginScreen), findsOneWidget);
    });
  });
}
