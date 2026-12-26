import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/domain/password_policy.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/change_password_screen.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';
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

ResponseBody _json(Object? body, {int status = 200}) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

Map<String, Object> _user({bool mustChange = false}) => {
  'id': 'u1',
  'name': 'South Client Administrator',
  'email': 's@x.test',
  'mustChangePassword': mustChange,
};

SessionModel _session({bool mustChange = false}) =>
    SessionModel.fromAuthResponse({
      'session': {'token': 't', 'id': 's'},
      'user': _user(mustChange: mustChange),
    });

void main() {
  late SecureStorageService storage;

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    storage = SecureStorageService();
  });

  Future<AuthRepository> repository(_StubAdapter adapter) async {
    final jar = PersistCookieJar(storage: SecureCookieStorage());
    final dio = await createDio(storage, cookieJar: jar)
      ..httpClientAdapter = adapter;
    return AuthRepository(dio, storage, jar);
  }

  group('policy mirrors packages/contracts/src/password-policy.ts', () {
    final source = File(
      '../../packages/contracts/src/password-policy.ts',
    ).readAsStringSync();

    test('same lengths, common stems and messages', () {
      expect(
        RegExp(r'MIN_PASSWORD_LENGTH = (\d+)').firstMatch(source)!.group(1),
        '$minPasswordLength',
      );
      expect(
        RegExp(r'MAX_PASSWORD_LENGTH = (\d+)').firstMatch(source)!.group(1),
        '$maxPasswordLength',
      );
      final stemsBlock = source.substring(
        source.indexOf('COMMON_PASSWORD_STEMS'),
        source.indexOf('])', source.indexOf('COMMON_PASSWORD_STEMS')),
      );
      final stems = RegExp(
        r'"([a-z0-9]+)"',
      ).allMatches(stemsBlock).map((m) => m.group(1)).toSet();
      expect(stems, commonPasswordStems);
      for (final check in passwordChecks('')) {
        // The longer number first: "128" contains "12".
        final label = check.label
            .replaceAll('$maxPasswordLength', r'${MAX_PASSWORD_LENGTH}')
            .replaceAll('$minPasswordLength', r'${MIN_PASSWORD_LENGTH}');
        expect(source, contains(label), reason: check.label);
      }
    });

    test('applies the rules like the server', () {
      expect(isPasswordValid('Sh0rt!'), isFalse);
      expect(isPasswordValid('Password123!'), isFalse, reason: 'common stem');
      expect(isPasswordValid(r'P@$$word2024!'), isFalse, reason: r'@ and $');
      expect(isPasswordValid('Quanby-Ledger-2026'), isTrue);
      expect(isPasswordValid('quanby-ledger-2026'), isFalse, reason: 'upper');
      expect(isPasswordValid('Quanby Ledger 2026'), isFalse, reason: 'special');
    });
  });

  group('repository', () {
    test('a session that must change its password is kept, flagged', () async {
      final adapter = _StubAdapter(
        (options) async => _json(
          options.uri.path.endsWith('sign-in/email')
              ? {'token': 't', 'user': _user(mustChange: true)}
              : {
                  'session': {'token': 't'},
                  'user': _user(mustChange: true),
                },
        ),
      );
      final repo = await repository(adapter);
      final step = await repo.beginSignIn(email: 's@x.test', password: 'p');
      expect((step as SignedIn).session?.user.mustChangePassword, isTrue);
      expect((await repo.getSession())?.user.mustChangePassword, isTrue);
      expect(adapter.calls.where((c) => c.endsWith('sign-out')), isEmpty);
    });

    test(
      'the change posts the current and new passwords for this user',
      () async {
        final adapter = _StubAdapter(
          (_) async => _json({'message': 'ok', 'id': 'u1'}),
        );
        final repo = await repository(adapter);
        await repo.changeRequiredPassword(
          userId: 'u1',
          currentPassword: 'old',
          newPassword: 'Quanby-Ledger-2026',
          initiatedBy: 'South',
        );
        expect(adapter.calls.single, 'POST /api/v1/users/u1/reset-password');
        expect(adapter.bodies.single, {
          'id': 'u1',
          'currentPassword': 'old',
          'newPassword': 'Quanby-Ledger-2026',
          'clearMustChangePassword': true,
          'reason': 'forced-password-change',
          'initiatedBy': 'South',
        });
      },
    );

    Future<PasswordChangeFailure> failure(
      Future<ResponseBody> Function(RequestOptions) answer,
    ) async {
      final repo = await repository(_StubAdapter(answer));
      try {
        await repo.changeRequiredPassword(
          userId: 'u1',
          currentPassword: 'old',
          newPassword: 'new',
        );
      } on PasswordChangeFailure catch (error) {
        return error;
      }
      fail('expected a PasswordChangeFailure');
    }

    test('server rejections keep the server words; others are fixed', () async {
      final policy = await failure(
        (_) async => _json({
          'defined': false,
          'code': 'BAD_REQUEST',
          'status': 400,
          'message': 'Input validation failed',
          'data': {
            'issues': [
              {
                'message':
                    'Choose a password that is not common or easily guessed',
              },
            ],
          },
        }, status: 400),
      );
      expect(policy.reason, PasswordChangeFailureReason.rejected);
      expect(
        passwordChangeFailureMessage(policy),
        'Choose a password that is not common or easily guessed.',
      );

      final history = await failure(
        (_) async => _json({
          'code': 'BAD_REQUEST',
          'status': 400,
          'message': 'Password cannot match any of your last 5 passwords',
        }, status: 400),
      );
      expect(
        passwordChangeFailureMessage(history),
        'Password cannot match any of your last 5 passwords.',
      );

      final withUrl = await failure(
        (_) async => _json({
          'message': 'See https://internal.example/check for details',
        }, status: 400),
      );
      expect(
        withUrl.serverMessage,
        isNull,
        reason: 'no URL reaches the screen',
      );

      expect(
        (await failure((_) async => _json({}, status: 503))).reason,
        PasswordChangeFailureReason.checkUnavailable,
      );
      expect(
        (await failure((_) async => _json({}, status: 401))).reason,
        PasswordChangeFailureReason.sessionEnded,
      );
      expect(
        (await failure(
          (options) async => throw DioException.connectionError(
            requestOptions: options,
            reason: 'offline',
          ),
        )).reason,
        PasswordChangeFailureReason.unreachable,
      );
    });
  });

  group('AuthState', () {
    ProviderContainer container(_FakeRepository fake) {
      final c = ProviderContainer(
        overrides: [authRepositoryProvider.overrideWithValue(fake)],
      );
      addTearDown(c.dispose);
      return c;
    }

    test('a change re-checks the session and lifts the requirement', () async {
      final fake = _FakeRepository([_session(mustChange: true), _session()]);
      final c = container(fake);
      await c.read(authStateProvider.future);
      expect(c.read(passwordChangeRequiredProvider), isTrue);

      await c
          .read(authStateProvider.notifier)
          .completeRequiredPasswordChange(
            currentPassword: 'old',
            newPassword: 'Quanby-Ledger-2026',
          );
      expect(fake.changes, 1);
      expect(c.read(passwordChangeRequiredProvider), isFalse);
      expect(c.read(sessionStatusProvider), SessionStatus.active);
    });

    test(
      'a session the server ended after the change goes to sign-in',
      () async {
        final fake = _FakeRepository([_session(mustChange: true), null]);
        final c = container(fake);
        await c.read(authStateProvider.future);
        await c
            .read(authStateProvider.notifier)
            .completeRequiredPasswordChange(
              currentPassword: 'old',
              newPassword: 'Quanby-Ledger-2026',
            );
        expect(c.read(sessionStatusProvider), SessionStatus.signedOut);
        expect(fake.cleared, 1);
      },
    );

    test('a rejected change keeps the requirement and reports why', () async {
      final fake = _FakeRepository([_session(mustChange: true)])
        ..changeFailure = const PasswordChangeFailure(
          PasswordChangeFailureReason.rejected,
          serverMessage: 'Current password is incorrect.',
        );
      final c = container(fake);
      await c.read(authStateProvider.future);
      await expectLater(
        c
            .read(authStateProvider.notifier)
            .completeRequiredPasswordChange(
              currentPassword: 'x',
              newPassword: 'y',
            ),
        throwsA(isA<PasswordChangeFailure>()),
      );
      expect(c.read(passwordChangeRequiredProvider), isTrue);
    });
  });

  group('appRedirect (ACC-2)', () {
    String? redirect(
      String location, {
      bool required = true,
      bool workspaceReady = false,
      String? returnTo,
    }) => appRedirect(
      location: location,
      sessionChecked: true,
      authenticated: true,
      workspaceReady: workspaceReady,
      passwordChangeRequired: required,
      returnTo: returnTo,
    );

    test('every route, deep links included, goes to the change screen', () {
      expect(redirect(AppRoutes.login), AppRoutes.changePassword);
      expect(redirect(AppRoutes.home), AppRoutes.changePassword);
      expect(redirect(AppRoutes.workspace), AppRoutes.changePassword);
      expect(redirect(AppRoutes.twoFactor), AppRoutes.changePassword);
      expect(
        redirect('/invoices/42'),
        '/change-password?from=%2Finvoices%2F42',
      );
      expect(redirect(AppRoutes.changePassword), isNull);
    });

    test(
      'once changed, the user continues to the workspace and the destination',
      () {
        expect(
          redirect(AppRoutes.changePassword, required: false),
          AppRoutes.workspace,
        );
        expect(
          redirect(
            AppRoutes.changePassword,
            required: false,
            returnTo: '/invoices/42',
          ),
          '/workspace?from=%2Finvoices%2F42',
        );
        expect(
          redirect(
            AppRoutes.changePassword,
            required: false,
            workspaceReady: true,
            returnTo: '/invoices/42',
          ),
          '/invoices/42',
        );
      },
    );
  });

  test('a remembered destination the app has no page for is dropped', () {
    // FND-4 registered the shell pages; only exact pages are returned to.
    expect(registeredReturnTo('/invoices'), '/invoices');
    expect(registeredReturnTo('/invoices/42'), isNull);
    expect(registeredReturnTo('//evil.example'), isNull);
  });

  test('no workspace loads while a password change is required', () async {
    final adapter = _StubAdapter((_) async => _json({}));
    final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
      ..httpClientAdapter = adapter;
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(dio),
        workspaceInterceptorProvider.overrideWithValue(WorkspaceInterceptor()),
        currentUserProvider.overrideWithValue(
          const UserModel(
            id: 'u1',
            name: 'User',
            email: 'u@x.test',
            mustChangePassword: true,
          ),
        ),
      ],
    );
    addTearDown(c.dispose);
    expect(
      await c.read(workspaceControllerProvider.future),
      isA<NoWorkspace>(),
    );
    expect(adapter.calls, isEmpty);
  });

  group('ChangePasswordScreen', () {
    Future<_FakeRepository> pump(
      WidgetTester tester, {
      _FakeRepository? fake,
    }) async {
      final repository =
          fake ?? _FakeRepository([_session(mustChange: true), _session()]);
      final c = ProviderContainer(
        overrides: [authRepositoryProvider.overrideWithValue(repository)],
      );
      addTearDown(c.dispose);
      await c.read(authStateProvider.future);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: const MaterialApp(home: ChangePasswordScreen()),
        ),
      );
      return repository;
    }

    Finder field(String label) => find.descendant(
      of: find.widgetWithText(FieldLabel, label),
      matching: find.byType(TextField),
    );
    FilledButton save(WidgetTester tester) => tester.widget<FilledButton>(
      find.ancestor(
        of: find.text('Save new password'),
        matching: find.byType(FilledButton),
      ),
    );

    testWidgets(
      'shows the policy live and saves only a valid, confirmed password',
      (tester) async {
        await pump(tester);
        for (final check in passwordChecks('')) {
          // Each rule is a chip that speaks its full sentence.
          expect(
            find.bySemanticsLabel(RegExp(RegExp.escape(check.label))),
            findsOneWidget,
          );
        }
        await tester.enterText(field('Current password'), 'old-password');
        await tester.enterText(field('New password'), 'Password123!');
        await tester.enterText(field('Confirm new password'), 'Password123!');
        await tester.pump();
        expect(save(tester).onPressed, isNull, reason: 'common password');
        expect(
          find.bySemanticsLabel(
            'Choose a password that is not common or easily guessed: not met',
          ),
          findsOneWidget,
        );

        await tester.enterText(field('New password'), 'Quanby-Ledger-2026');
        await tester.enterText(
          field('Confirm new password'),
          'Quanby-Ledger-2027',
        );
        await tester.pump();
        expect(find.text('The passwords do not match.'), findsOneWidget);
        expect(save(tester).onPressed, isNull);

        await tester.enterText(
          field('Confirm new password'),
          'Quanby-Ledger-2026',
        );
        await tester.pump();
        expect(save(tester).onPressed, isNotNull);
      },
    );

    testWidgets('shows the server reason in its own words', (tester) async {
      final fake = _FakeRepository([_session(mustChange: true)])
        ..changeFailure = const PasswordChangeFailure(
          PasswordChangeFailureReason.rejected,
          serverMessage: 'Password cannot match any of your last 5 passwords.',
        );
      await pump(tester, fake: fake);
      await tester.enterText(field('Current password'), 'old-password');
      await tester.enterText(field('New password'), 'Quanby-Ledger-2026');
      await tester.enterText(
        field('Confirm new password'),
        'Quanby-Ledger-2026',
      );
      await tester.pump();
      await tester.tap(find.text('Save new password'));
      await tester.pump();
      expect(
        find.text('Password cannot match any of your last 5 passwords.'),
        findsOneWidget,
      );
    });
  });
}

/// getSession answers from [sessions] in order; the change can fail.
class _FakeRepository implements AuthRepository {
  _FakeRepository(this.sessions);

  final List<SessionModel?> sessions;
  int changes = 0;
  int cleared = 0;
  PasswordChangeFailure? changeFailure;

  @override
  Future<SessionModel?> getSession() async =>
      sessions.length > 1 ? sessions.removeAt(0) : sessions.first;

  @override
  Future<void> changeRequiredPassword({
    required String userId,
    required String currentPassword,
    required String newPassword,
    String? initiatedBy,
  }) async {
    if (changeFailure != null) throw changeFailure!;
    changes++;
  }

  @override
  Future<void> clearRevokedSession() async => cleared++;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
