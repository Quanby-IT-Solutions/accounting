import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/constants/posthog_constants.dart';
import 'package:mobile/core/constants/sentry_constants.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/services/analytics/analytics_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakeRepository implements AuthRepository {
  _FakeRepository({this.session, this.sessionError});

  SessionModel? session;
  Object? sessionError;

  @override
  Future<SessionModel?> getSession() async {
    if (sessionError != null) throw sessionError!;
    return session;
  }

  @override
  Future<SessionModel?> signIn({
    required String email,
    required String password,
  }) async => session;

  @override
  Future<void> signOut() async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

SessionModel _session(String userId) => SessionModel.fromAuthResponse({
  'token': 't',
  'user': {'id': userId, 'name': 'N', 'email': 'n@example.test'},
});

void main() {
  group('off by default', () {
    test('Sentry needs a DSN; PostHog needs a token and an https host', () {
      expect(SentryConstants.resolveEnabled(dsn: ''), isFalse);
      expect(
        SentryConstants.resolveEnabled(dsn: 'https://k@o.ingest/1'),
        isTrue,
      );
      expect(PosthogConstants.resolveEnabled(token: '', host: ''), isFalse);
      expect(
        PosthogConstants.resolveEnabled(token: 'phc_x', host: ''),
        isFalse,
      );
      expect(
        PosthogConstants.resolveEnabled(
          token: 'phc_x',
          host: 'http://plain.test',
        ),
        isFalse,
      );
      expect(
        PosthogConstants.resolveEnabled(
          token: 'phc_x',
          host: 'https://us.i.posthog.com',
        ),
        isTrue,
      );
    });

    test('a test build has neither SDK on', () {
      expect(SentryConstants.isEnabled, isFalse);
      expect(PosthogConstants.isEnabled, isFalse);
    });

    test('both SDKs start only behind their switches', () {
      final main = File('lib/main.dart').readAsStringSync();
      final sentryGuard = main.indexOf('if (!SentryConstants.isEnabled)');
      expect(sentryGuard, isNonNegative);
      expect(main.indexOf('SentryFlutter.init'), greaterThan(sentryGuard));
      expect(
        main,
        contains(
          'if (PosthogConstants.isEnabled) {\n'
          '    await AnalyticsService.setup();',
        ),
      );
      expect(main, isNot(contains('SentryDio')));
    });

    test('native PostHog start-up is switched off on both platforms', () {
      expect(
        File('android/app/src/main/AndroidManifest.xml').readAsStringSync(),
        matches(
          RegExp(r'com\.posthog\.posthog\.AUTO_INIT"\s*android:value="false"'),
        ),
      );
      expect(
        File('ios/Runner/Info.plist').readAsStringSync(),
        matches(
          RegExp(r'<key>com\.posthog\.posthog\.AUTO_INIT</key>\s*<false/>'),
        ),
      );
    });
  });

  group('identity marker', () {
    late SharedPreferences prefs;
    late List<String> calls;

    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      prefs = await SharedPreferences.getInstance();
      calls = [];
    });

    void sync(String? userId) => AnalyticsIdentityMarker(prefs).sync(
      userId,
      reset: () => calls.add('reset'),
      identify: (id) => calls.add('identify:$id'),
    );

    test('sign-in identifies with the hashed ID, never the raw one', () {
      sync('u1');
      expect(calls, ['identify:${hashAnalyticsId('user', 'u1')}']);
      expect(calls.single, isNot(contains('u1')));
      expect(prefs.getString(AnalyticsIdentityMarker.key), isNot('u1'));
    });

    test('sign-out resets once; an anonymous launch does not', () {
      sync(null);
      expect(calls, isEmpty);
      sync('u1');
      sync(null);
      sync(null);
      expect(calls, ['identify:${hashAnalyticsId('user', 'u1')}', 'reset']);
    });

    test(
      'another user resets before identifying; the same user is a no-op',
      () {
        sync('u1');
        sync('u1');
        sync('u2');
        expect(calls, [
          'identify:${hashAnalyticsId('user', 'u1')}',
          'reset',
          'identify:${hashAnalyticsId('user', 'u2')}',
        ]);
      },
    );
  });

  group('AuthState drives the identity', () {
    late List<String?> applied;

    setUp(() {
      applied = [];
      AnalyticsIdentity.apply = applied.add;
    });
    tearDown(AnalyticsIdentity.reset);

    ProviderContainer container(_FakeRepository repository) {
      final c = ProviderContainer(
        overrides: [authRepositoryProvider.overrideWithValue(repository)],
      );
      addTearDown(c.dispose);
      return c;
    }

    test('a restored session identifies', () async {
      final c = container(_FakeRepository(session: _session('u1')));
      await c.read(authStateProvider.future);
      expect(applied, ['u1']);
    });

    test('sign-in identifies and sign-out resets first', () async {
      final repository = _FakeRepository();
      final c = container(repository);
      await c.read(authStateProvider.future);
      repository.session = _session('u2');
      await c
          .read(authStateProvider.notifier)
          .signIn(email: 'a@b.test', password: 'x');
      await c.read(authStateProvider.notifier).signOut();
      expect(applied, [null, 'u2', null]);
    });

    test('a failed session check keeps the identity (P01)', () async {
      final c = container(
        _FakeRepository(sessionError: const SessionCheckFailed()),
      );
      await expectLater(
        c.read(authStateProvider.future),
        throwsA(isA<SessionCheckFailed>()),
      );
      expect(applied, isEmpty);
    });
  });
}
