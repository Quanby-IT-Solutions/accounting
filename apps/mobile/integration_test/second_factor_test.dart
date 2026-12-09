// ACC-1. Opt-in, on-device proof of the email second factor against a running
// sandbox (FND-2), whose Mailpit inbox receives the codes. Not part of
// `flutter test`, which never calls a real backend. Start
// `pnpm --filter @repo/e2e-web sandbox`, then:
//
//   flutter test integration_test/second_factor_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device>
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile/app.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final skip = _baseUrl.isEmpty || credentialsPath.isEmpty
      ? 'Needs a running sandbox: pass --dart-define=SANDBOX_CREDENTIALS '
            'and --dart-define=API_BASE_URL'
      : null;

  Map<String, dynamic> file() =>
      jsonDecode(File(credentialsPath).readAsStringSync())
          as Map<String, dynamic>;
  Map<String, dynamic> twoFactor() =>
      file()['twoFactorAccount'] as Map<String, dynamic>;
  Map<String, dynamic> role(String name) =>
      (file()['accounts'] as List<dynamic>)
          .cast<Map<String, dynamic>>()
          .firstWhere((item) => item['role'] == name);
  String mailApi() =>
      (file()['mailInbox'] as Map<String, dynamic>)['androidEmulator']
          as String;

  /// The newest code emailed to [email] after [since], from Mailpit.
  Future<String> emailedCode(String email, DateTime since) async {
    final mail = Dio(BaseOptions(baseUrl: mailApi()));
    final deadline = DateTime.now().add(const Duration(seconds: 20));
    while (DateTime.now().isBefore(deadline)) {
      final list =
          (await mail.get<dynamic>('/api/v1/messages?limit=50')).data
              as Map<String, dynamic>;
      final mine = (list['messages'] as List<dynamic>? ?? [])
          .cast<Map<String, dynamic>>()
          .where(
            (m) =>
                (m['To'] as List<dynamic>).any(
                  (to) =>
                      (to['Address'] as String).toLowerCase() ==
                      email.toLowerCase(),
                ) &&
                DateTime.parse(m['Created'] as String).isAfter(since),
          )
          .toList();
      if (mine.isNotEmpty) {
        mine.sort(
          (a, b) => (b['Created'] as String).compareTo(a['Created'] as String),
        );
        final full =
            (await mail.get<dynamic>(
                  '/api/v1/message/${mine.first['ID']}',
                )).data
                as Map<String, dynamic>;
        final html = full['HTML'] as String;
        final after = html.substring(html.indexOf('Verification Code'));
        return RegExp(r'>\s*(\d{6})\s*<').firstMatch(after)!.group(1)!;
      }
      await Future<void>.delayed(const Duration(milliseconds: 300));
    }
    throw StateError('no email reached $email');
  }

  /// The server's /two-factor/* limiter resets after 10 quiet seconds.
  Future<void> quiet() => Future<void>.delayed(const Duration(seconds: 11));

  Future<(ProviderContainer, ApiClient)> app() async {
    final storage = SecureStorageService();
    final client = await createApiClient(storage);
    final container = ProviderContainer(
      overrides: [
        secureStorageProvider.overrideWithValue(storage),
        dioProvider.overrideWithValue(client.dio),
        cookieJarProvider.overrideWithValue(client.cookieJar),
        workspaceInterceptorProvider.overrideWithValue(
          client.workspaceInterceptor,
        ),
        sessionInterceptorProvider.overrideWithValue(client.sessionInterceptor),
      ],
    );
    return (container, client);
  }

  /// Sign-in is limited to 10 per minute per address, and the sandbox's own
  /// checks share that address. A 429 waits for the server's X-Retry-After,
  /// as a person would, then tries once more.
  Future<void> beginSignIn(
    ProviderContainer c,
    Map<String, dynamic> who, {
    bool rememberMe = true,
  }) async {
    Future<void> attempt() => c
        .read(authStateProvider.notifier)
        .beginSignIn(
          email: who['email'] as String,
          password: who['password'] as String,
          rememberMe: rememberMe,
        );
    await attempt();
    final error = c.read(authStateProvider).error;
    if (error is DioException && error.response?.statusCode == 429) {
      final wait =
          int.tryParse(error.response?.headers.value('x-retry-after') ?? '') ??
          60;
      await Future<void>.delayed(Duration(seconds: wait + 1));
      await attempt();
    }
  }

  // The device's real Keychain/Keystore; cleared at the end.
  tearDownAll(() async => const FlutterSecureStorage().deleteAll());

  testWidgets(
    'AC1 + AC2: the real app asks for the emailed code and continues to the workspace',
    (tester) async {
      await const FlutterSecureStorage().deleteAll();
      final who = twoFactor();
      final storage = SecureStorageService();
      final client = await createApiClient(storage);
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            sharedPreferencesProvider.overrideWithValue(prefs),
            secureStorageProvider.overrideWithValue(storage),
            dioProvider.overrideWithValue(client.dio),
            cookieJarProvider.overrideWithValue(client.cookieJar),
            workspaceInterceptorProvider.overrideWithValue(
              client.workspaceInterceptor,
            ),
            sessionInterceptorProvider.overrideWithValue(
              client.sessionInterceptor,
            ),
          ],
          child: const App(),
        ),
      );
      await tester.pumpAndSettle(const Duration(seconds: 1));

      // Sign-in screen.
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Email'),
        who['email'] as String,
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Password'),
        who['password'] as String,
      );
      final since = DateTime.now().toUtc().subtract(const Duration(seconds: 2));
      await tester.tap(find.text('Sign in'));
      await tester.pumpAndSettle(const Duration(seconds: 1));

      // The code screen requested a code by email.
      expect(find.text('Verify it’s you'), findsOneWidget);
      final code = await emailedCode(who['email'] as String, since);
      await tester.pumpAndSettle();
      expect(find.textContaining('We emailed a 6-digit code'), findsOneWidget);

      await quiet();
      await tester.enterText(find.byType(TextField), code);
      await tester.pump();
      await tester.tap(find.text('Verify'));
      // The session is active and the router continues past sign-in.
      for (
        var i = 0;
        i < 20 && find.text('Verify it’s you').evaluate().isNotEmpty;
        i++
      ) {
        await tester.pump(const Duration(milliseconds: 500));
      }
      await tester.pumpAndSettle(const Duration(seconds: 1));
      expect(find.text('Verify it’s you'), findsNothing);
      expect(
        find.text('Choose workspace').evaluate().isNotEmpty ||
            find.byType(NavigationBar).evaluate().isNotEmpty,
        isTrue,
        reason: 'landed on workspace selection or the shell',
      );
      await quiet();
    },
    skip: skip != null,
    timeout: const Timeout(Duration(minutes: 3)),
  );

  test(
    'AC3: a wrong code and a rate-limited resend show the server reason',
    () async {
      final who = twoFactor();
      final (c, _) = await app();
      await c.read(authStateProvider.future);
      await beginSignIn(c, who);
      expect(c.read(secondFactorChallengeProvider), who['email']);
      final repository = c.read(authRepositoryProvider);
      await repository.sendSignInCode();

      // Wrong code.
      await quiet();
      await expectLater(
        c.read(authStateProvider.notifier).completeSecondFactor('000000'),
        throwsA(
          isA<SecondFactorFailure>().having(
            (f) => f.reason,
            'reason',
            SecondFactorFailureReason.wrongCode,
          ),
        ),
      );

      // Resending too fast: rate-limited, with the server's cooldown.
      SecondFactorFailure? limited;
      for (var i = 0; i < 4 && limited == null; i++) {
        try {
          await repository.sendSignInCode();
        } on SecondFactorFailure catch (failure) {
          limited = failure;
        }
      }
      expect(limited?.reason, SecondFactorFailureReason.rateLimited);
      expect(limited?.retryAfter, isNotNull);
      await c.read(authStateProvider.notifier).cancelSecondFactor();
      c.dispose();
      await quiet();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 2)),
  );

  test('AC3: a lost connection is never reported as a wrong code', () async {
    final storage = SecureStorageService();
    final client = await createApiClient(storage);
    client.dio.interceptors.insert(
      0,
      InterceptorsWrapper(
        onRequest: (options, handler) => handler.next(
          options.copyWith(path: options.uri.replace(port: 9).toString()),
        ),
      ),
    );
    final repository = AuthRepository(client.dio, storage, client.cookieJar);
    await expectLater(
      repository.verifySignInCode('123456'),
      throwsA(
        isA<SecondFactorFailure>().having(
          (f) => f.reason,
          'reason',
          SecondFactorFailureReason.unreachable,
        ),
      ),
    );
  }, skip: skip);

  test(
    'AC4: an account without two-factor never sees the code step',
    () async {
      final who = role('branch-staff');
      final (c, _) = await app();
      await c.read(authStateProvider.future);
      await beginSignIn(c, who);
      expect(c.read(secondFactorChallengeProvider), isNull);
      expect(c.read(sessionStatusProvider), SessionStatus.active);
      await c.read(authStateProvider.notifier).signOut();
      c.dispose();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 3)),
  );

  test(
    'AC5: interrupted during the code, a reopened app has no workspace and keeps drafts',
    () async {
      const drafts = FlutterSecureStorage();
      await drafts.write(key: 'offline_drafts_key', value: 'kept');
      final who = twoFactor();
      final (first, _) = await app();
      await first.read(authStateProvider.future);
      await beginSignIn(first, who);
      expect(
        first.read(secondFactorChallengeProvider),
        isNotNull,
        reason: '${first.read(authStateProvider).error}',
      );
      first.dispose(); // the app is killed mid-challenge

      final (reopened, _) = await app();
      expect(await reopened.read(authStateProvider.future), isNull);
      expect(reopened.read(secondFactorChallengeProvider), isNull);
      expect(
        readyWorkspace(reopened.read(workspaceControllerProvider)),
        isNull,
      );
      expect(await drafts.read(key: 'offline_drafts_key'), 'kept');
      reopened.dispose();
      await quiet();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 3)),
  );

  test(
    '"Keep me signed in" off: the next launch starts signed out',
    () async {
      final who = role('business-admin');
      final (first, _) = await app();
      await first.read(authStateProvider.future);
      await beginSignIn(first, who, rememberMe: false);
      expect(
        first.read(sessionStatusProvider),
        SessionStatus.active,
        reason: '${first.read(authStateProvider).error}',
      );
      first.dispose();

      final (relaunched, _) = await app();
      expect(await relaunched.read(authStateProvider.future), isNull);
      relaunched.dispose();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 3)),
  );
}
