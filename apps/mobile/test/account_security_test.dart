// ACC-7: session status, password change and email two-factor from the
// account screen (M03).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/security/presentation/screens/security_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

/// An answer: a status and body, or `null` status for no answer at all.
typedef _Answer = ({int? status, Object? body});

class _Server implements HttpClientAdapter {
  bool twoFactor = false;

  /// What `get-session` answers instead of the live session.
  _Answer? sessionAnswer;

  /// The next answer of a write, by path suffix.
  final next = <String, _Answer>{};
  final writes = <RequestOptions>[];

  List<String> get paths => [
    for (final request in writes) request.uri.path.replaceFirst('/api/v1/', ''),
  ];

  Object? bodyOf(String suffix) =>
      writes.lastWhere((r) => r.uri.path.endsWith(suffix)).data;

  ResponseBody _json(Object? body, int status) => ResponseBody.fromString(
    jsonEncode(body),
    status,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    if (path.endsWith('/auth/get-session')) {
      final answer = sessionAnswer;
      if (answer == null) {
        return _json({
          'session': {
            'id': 's1',
            'token': 't',
            'createdAt': '2026-12-01T00:00:00.000Z',
            'expiresAt': '2026-12-31T04:30:00.000Z',
          },
          'user': {'id': 'u1', 'twoFactorEnabled': twoFactor},
        }, 200);
      }
      return _answer(options, answer);
    }
    writes.add(options);
    final key = next.keys.where(path.endsWith).firstOrNull;
    if (key != null) return _answer(options, next.remove(key)!);
    if (path.endsWith('/two-factor/verify-otp')) twoFactor = true;
    if (path.endsWith('/two-factor/disable')) twoFactor = false;
    return _json({'status': true}, 200);
  }

  ResponseBody _answer(RequestOptions options, _Answer answer) {
    final status = answer.status;
    if (status == null) {
      throw DioException.receiveTimeout(
        timeout: const Duration(seconds: 1),
        requestOptions: options,
      );
    }
    return _json(answer.body, status);
  }

  @override
  void close({bool force = false}) {}
}

class _FakeRepository implements AuthRepository {
  int cleared = 0;

  @override
  Future<SessionModel?> getSession() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'id': 's1'},
    'user': {'id': 'u1', 'name': 'South Admin', 'email': 's@x.test'},
  });

  @override
  Future<void> clearRevokedSession() async => cleared++;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Revalidation extends ResumeRevalidation {
  _Revalidation(this.phase);

  final RevalidationPhase phase;

  @override
  RevalidationState build() => RevalidationState(phase);
}

AccessFacts _facts({bool granted = true}) => AccessFacts(
  allowedRoutes: {if (granted) GrantRoutes.account},
  isReadOnlyWorkspace: false,
  isFirmAdmin: false,
  isAdmin: false,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

void main() {
  late _Server server;
  late _FakeRepository auth;

  setUp(() {
    server = _Server();
    auth = _FakeRepository();
  });

  Future<ProviderContainer> pump(
    WidgetTester tester, {
    bool granted = true,
    RevalidationPhase phase = RevalidationPhase.idle,
  }) async {
    tester.view.physicalSize = const Size(500, 2600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final facts = _facts(granted: granted);
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        authRepositoryProvider.overrideWithValue(auth),
        accessProvider.overrideWith(
          (ref) async => Access(facts, computeCapabilities(facts)),
        ),
        resumeRevalidationProvider.overrideWith(() => _Revalidation(phase)),
      ],
    );
    addTearDown(c.dispose);
    await c.read(authStateProvider.future);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: const MaterialApp(home: Scaffold(body: SecurityScreen())),
      ),
    );
    await tester.pumpAndSettle();
    return c;
  }

  Finder field(String label) => find.widgetWithText(TextField, label);
  Finder button(String label) => find.widgetWithText(FilledButton, label);
  bool canTap(WidgetTester tester, String label) =>
      tester.widget<FilledButton>(button(label)).onPressed != null;

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  Future<void> type(WidgetTester tester, String label, String value) async {
    await tester.ensureVisible(field(label));
    await tester.enterText(field(label), value);
    await tester.pump();
  }

  /// Cancels the resend timer left by a sent code.
  Future<void> finish(WidgetTester tester) =>
      tester.pumpWidget(const SizedBox.shrink());

  Future<void> fillPasswords(WidgetTester tester) async {
    await type(tester, 'Current password', 'old-password');
    await type(tester, 'New password', 'Quanby-Ledger-2026');
    await type(tester, 'Confirm new password', 'Quanby-Ledger-2026');
  }

  group('session status (AC4)', () {
    testWidgets('shows signed in since and expiry in Manila time', (
      tester,
    ) async {
      await pump(tester);
      expect(
        find.text('Signed in since Dec 1, 2026, 8:00 AM (Manila)'),
        findsOneWidget,
      );
      expect(
        find.text('Expires Dec 31, 2026, 12:30 PM (Manila)'),
        findsOneWidget,
      );
    });

    for (final (name, _Answer answer) in [
      ('a server error', (status: 503, body: null)),
      ('no answer', (status: null, body: null)),
    ]) {
      testWidgets('$name offers Retry and does not sign out', (tester) async {
        server.sessionAnswer = answer;
        await pump(tester);
        expect(find.textContaining('You are still signed in'), findsOneWidget);
        expect(find.textContaining('session ended'), findsNothing);
        expect(auth.cleared, 0);

        server.sessionAnswer = null;
        await tap(tester, find.text('Retry'));
        expect(find.textContaining('Signed in since'), findsOneWidget);
      });
    }

    for (final (name, _Answer answer) in [
      ('an empty answer', (status: 200, body: null)),
      ('a 401', (status: 401, body: null)),
    ]) {
      testWidgets('$name is an ended session and signs out', (tester) async {
        server.sessionAnswer = answer;
        final c = await pump(tester);
        expect(find.text('Your session ended. Sign in again.'), findsOneWidget);
        expect(auth.cleared, 1);
        expect(c.read(sessionStatusProvider), SessionStatus.signedOut);
      });
    }
  });

  group('password change (AC1)', () {
    testWidgets('sends the change once, unkeyed, and shows the result', (
      tester,
    ) async {
      await pump(tester);
      expect(canTap(tester, 'Change password'), isFalse);
      await fillPasswords(tester);
      await tap(tester, button('Change password'));

      expect(server.paths, ['users/u1/reset-password']);
      expect(server.bodyOf('reset-password'), {
        'id': 'u1',
        'currentPassword': 'old-password',
        'newPassword': 'Quanby-Ledger-2026',
        'clearMustChangePassword': true,
        'reason': 'account-security',
        'initiatedBy': 'South Admin',
      });
      expect(server.writes.single.headers['Idempotency-Key'], isNull);
      expect(
        find.textContaining('Your other sessions were signed out'),
        findsOneWidget,
      );
      expect(auth.cleared, 0);
    });

    testWidgets('a policy rejection shows the server words', (tester) async {
      await pump(tester);
      server.next['reset-password'] = (
        status: 400,
        body: {'message': 'Password cannot match any of your last 5 passwords'},
      );
      await fillPasswords(tester);
      await tap(tester, button('Change password'));
      expect(
        find.text('Password cannot match any of your last 5 passwords.'),
        findsOneWidget,
      );
    });

    testWidgets('a session the change ended goes to sign-in', (tester) async {
      await pump(tester);
      await fillPasswords(tester);
      server.sessionAnswer = (status: 200, body: null);
      await tap(tester, button('Change password'));
      expect(auth.cleared, 1);
    });

    testWidgets('a lost answer is unconfirmed and is not resent', (
      tester,
    ) async {
      await pump(tester);
      server.next['reset-password'] = (status: null, body: null);
      await fillPasswords(tester);
      await tap(tester, button('Change password'));
      expect(
        find.textContaining('may or may not have changed'),
        findsOneWidget,
      );
      expect(server.writes, hasLength(1));
      expect(canTap(tester, 'Change password'), isFalse, reason: 'cleared');
    });

    testWidgets('a 403 says the change is not allowed', (tester) async {
      await pump(tester);
      server.next['reset-password'] = (status: 403, body: null);
      await fillPasswords(tester);
      await tap(tester, button('Change password'));
      expect(
        find.text('Your account is not allowed to make this change.'),
        findsOneWidget,
      );
    });
  });

  group('turning two-factor on (AC2)', () {
    testWidgets('asks for a code with purpose enable, verifies, shows on', (
      tester,
    ) async {
      await pump(tester);
      expect(find.text('Status: off'), findsOneWidget);
      await tap(tester, button('Turn on two-factor'));
      expect(server.bodyOf('send-otp'), {
        'purpose': 'enable',
        'trustDevice': true,
      });
      expect(canTap(tester, 'Verify and turn on'), isFalse);

      await type(tester, '6-digit code', '123456');
      await tap(tester, button('Verify and turn on'));
      expect(server.bodyOf('verify-otp'), {'code': '123456'});
      expect(find.text('Status: on'), findsOneWidget);
      expect(find.text('Two-factor authentication is on.'), findsOneWidget);
      await finish(tester);
    });

    testWidgets('a wrong code is shown and the status stays off', (
      tester,
    ) async {
      await pump(tester);
      await tap(tester, button('Turn on two-factor'));
      server.next['verify-otp'] = (status: 401, body: {'code': 'INVALID_CODE'});
      await type(tester, '6-digit code', '000000');
      await tap(tester, button('Verify and turn on'));
      expect(find.textContaining('That code is not correct'), findsOneWidget);
      expect(find.text('Status: off'), findsOneWidget);
      expect(auth.cleared, 0);
      await finish(tester);
    });

    testWidgets('a code request on a dead session signs out', (tester) async {
      await pump(tester);
      server.next['send-otp'] = (
        status: 401,
        body: {'code': 'INVALID_TWO_FACTOR_COOKIE'},
      );
      server.sessionAnswer = (status: 200, body: null);
      await tap(tester, button('Turn on two-factor'));
      expect(auth.cleared, 1);
    });

    testWidgets('a lost verify answer shows what the server says now', (
      tester,
    ) async {
      await pump(tester);
      await tap(tester, button('Turn on two-factor'));
      server.next['verify-otp'] = (status: null, body: null);
      server.twoFactor = true;
      await type(tester, '6-digit code', '123456');
      await tap(tester, button('Verify and turn on'));
      expect(find.textContaining('did not confirm'), findsOneWidget);
      expect(find.text('Status: on'), findsOneWidget);
      expect(server.paths.where((p) => p.endsWith('verify-otp')), hasLength(1));
      await finish(tester);
    });

    testWidgets('a rate limit holds the button for the server wait', (
      tester,
    ) async {
      await pump(tester);
      server.next['send-otp'] = (status: 429, body: null);
      await tap(tester, button('Turn on two-factor'));
      expect(find.textContaining('Too many requests'), findsOneWidget);
    });
  });

  group('turning two-factor off (AC3)', () {
    testWidgets('needs a code with purpose disable before the disable call', (
      tester,
    ) async {
      server.twoFactor = true;
      await pump(tester);
      await tap(tester, button('Turn off two-factor'));
      expect(server.bodyOf('send-otp'), {'purpose': 'disable'});

      await type(tester, 'Password to turn it off', 'pw');
      expect(canTap(tester, 'Confirm and turn off'), isFalse, reason: 'code');
      await type(tester, '6-digit code', '123456');
      await tap(tester, button('Confirm and turn off'));
      expect(server.paths, [
        'auth/two-factor/send-otp',
        'auth/two-factor/verify-otp',
        'auth/two-factor/disable',
      ]);
      expect(server.bodyOf('disable'), {'password': 'pw'});
      expect(find.text('Status: off'), findsOneWidget);
      await finish(tester);
    });

    testWidgets('a wrong code never reaches disable', (tester) async {
      server.twoFactor = true;
      await pump(tester);
      await tap(tester, button('Turn off two-factor'));
      server.next['verify-otp'] = (status: 401, body: {'code': 'INVALID_CODE'});
      await type(tester, '6-digit code', '000000');
      await type(tester, 'Password to turn it off', 'pw');
      await tap(tester, button('Confirm and turn off'));
      expect(server.paths, isNot(contains('auth/two-factor/disable')));
      expect(find.text('Status: on'), findsOneWidget);
      await finish(tester);
    });

    testWidgets('after a wrong password only disable is sent again', (
      tester,
    ) async {
      server.twoFactor = true;
      await pump(tester);
      await tap(tester, button('Turn off two-factor'));
      server.next['two-factor/disable'] = (
        status: 400,
        body: {'code': 'INVALID_PASSWORD'},
      );
      await type(tester, '6-digit code', '123456');
      await type(tester, 'Password to turn it off', 'bad');
      await tap(tester, button('Confirm and turn off'));
      expect(find.text('The current password is incorrect.'), findsOneWidget);
      expect(field('6-digit code'), findsNothing);

      await type(tester, 'Password to turn it off', 'good');
      await tap(tester, button('Confirm and turn off'));
      expect(server.paths.where((p) => p.endsWith('verify-otp')), hasLength(1));
      expect(find.text('Status: off'), findsOneWidget);
      await finish(tester);
    });
  });

  group('account.profile.manage (AC5)', () {
    testWidgets('without it the screen is denied and nothing is sent', (
      tester,
    ) async {
      await pump(tester, granted: false);
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(button('Change password'), findsNothing);
      expect(button('Turn on two-factor'), findsNothing);
      expect(server.writes, isEmpty);
    });

    testWidgets('while access is rechecked every change is disabled', (
      tester,
    ) async {
      await pump(tester, phase: RevalidationPhase.checking);
      expect(find.text(checkingAccessReason), findsOneWidget);
      expect(canTap(tester, 'Turn on two-factor'), isFalse);
      await fillPasswords(tester);
      expect(canTap(tester, 'Change password'), isFalse);
    });
  });

  test('the Account destination opens the screen, gated by the key', () {
    final account = shellDestinations.singleWhere((d) => d.id == 'account');
    final action = account.actions.singleWhere((a) => a.label == 'Security');
    expect(action.route, AppRoutes.security);
    expect(action.capability, Capability.accountProfileManage);
    expect(registeredReturnTo(AppRoutes.security), AppRoutes.security);
  });
}
