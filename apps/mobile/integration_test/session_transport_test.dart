// FND-3. Opt-in, on-device proof of the native session against a running
// sandbox (FND-2). Not part of `flutter test`, which never calls a real
// backend. Start `pnpm --filter @repo/e2e-web sandbox`, then:
//
//   flutter test integration_test/session_transport_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device>
//
// The renewal test waits out the server's real 5-minute update age.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final skip = _baseUrl.isEmpty || credentialsPath.isEmpty
      ? 'Needs a running sandbox: pass --dart-define=SANDBOX_CREDENTIALS '
            'and --dart-define=API_BASE_URL'
      : null;

  Map<String, dynamic> account(String role) =>
      ((jsonDecode(File(credentialsPath).readAsStringSync())
                  as Map<String, dynamic>)['accounts']
              as List<dynamic>)
          .cast<Map<String, dynamic>>()
          .firstWhere((item) => item['role'] == role);

  /// The app's real wiring: one client, its jar, interceptors and AuthState.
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

  /// A second device: a plain client with its own cookie.
  Future<(Dio, String)> otherDevice(Map<String, dynamic> who) async {
    final dio = Dio(
      BaseOptions(
        baseUrl: _baseUrl,
        headers: {'Origin': Uri.parse(_baseUrl).origin},
        validateStatus: (_) => true,
      ),
    );
    Future<Response<dynamic>> signIn() => dio.post<dynamic>(
      ApiConstants.signIn,
      data: {'email': who['email'], 'password': who['password']},
    );
    var response = await signIn();
    // Sign-in is limited to 10 a minute per address, and suites run back to
    // back share it: a 429 waits for the server's X-Retry-After, as a person
    // would, then tries once more.
    if (response.statusCode == 429) {
      final wait =
          int.tryParse(response.headers.value('x-retry-after') ?? '') ?? 60;
      await Future<void>.delayed(Duration(seconds: wait + 1));
      response = await signIn();
    }
    final cookie = response.headers['set-cookie']
        ?.where((value) => value.startsWith('quanby-accounting.session_token='))
        .firstOrNull;
    if (response.statusCode != 200 || cookie == null) {
      fail('second-device sign-in answered ${response.statusCode}, no session');
    }
    return (dio, cookie.split(';').first);
  }

  // No mock: these tests use the device's real Keychain/Keystore, so a new
  // client reading the stored jar is what a relaunch does.
  tearDownAll(() async {
    await const FlutterSecureStorage().deleteAll();
  });

  test(
    'AC4: a killed and reopened app resumes without a password',
    () async {
      final who = account('branch-staff');
      final (first, _) = await app();
      await first.read(authStateProvider.future);
      await retryOnSignInLimitState(
        () => first
            .read(authStateProvider.notifier)
            .signIn(
              email: who['email'] as String,
              password: who['password'] as String,
            ),
        () => first.read(authStateProvider).error,
      );
      expect(first.read(sessionStatusProvider), SessionStatus.active);
      first.dispose(); // the process dies; the Keychain/Keystore jar stays

      final (reopened, _) = await app();
      final session = await reopened.read(authStateProvider.future);
      expect(session?.user.email, who['email']);
      expect(reopened.read(sessionStatusProvider), SessionStatus.active);
      reopened.dispose();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 3)),
  );

  test(
    'AC2 + AC4: a session signed out elsewhere goes to sign-in, and a reopened app asks for sign-in',
    () async {
      final who = account('branch-staff');
      final (phone, client) = await app();
      await phone.read(authStateProvider.future);
      await retryOnSignInLimitState(
        () => phone
            .read(authStateProvider.notifier)
            .signIn(
              email: who['email'] as String,
              password: who['password'] as String,
            ),
        () => phone.read(authStateProvider).error,
      );

      // Another device signs every other session out.
      final (laptop, cookie) = await otherDevice(who);
      final revoked = await laptop.post<dynamic>(
        '${ApiConstants.versionedUrl}/auth/revoke-other-sessions',
        data: const {},
        options: Options(headers: {'Cookie': cookie}),
      );
      expect(revoked.statusCode, 200);

      // The phone's next API call gets 401; the app signs out locally.
      await expectLater(
        client.dio.get<dynamic>(ApiConstants.branchWorkspaces),
        throwsA(isA<DioException>()),
      );
      await Future<void>.delayed(const Duration(milliseconds: 200));
      expect(phone.read(sessionStatusProvider), SessionStatus.signedOut);
      expect(
        await client.cookieJar.loadForRequest(Uri.parse(_baseUrl)),
        isEmpty,
      );
      phone.dispose();

      // Reopened with the dead session: sign-in, no stale identity.
      final (reopened, _) = await app();
      expect(await reopened.read(authStateProvider.future), isNull);
      expect(reopened.read(sessionStatusProvider), SessionStatus.signedOut);
      reopened.dispose();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 3)),
  );

  test('AC3: no answer is temporarily unavailable, never signed out', () async {
    // The app's real client, with every request sent to a closed port:
    // what a dead network looks like to the session check.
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
      repository.getSession(),
      throwsA(isA<SessionCheckFailed>()),
    );
    expect(
      sessionStatusOf(const AsyncError(SessionCheckFailed(), StackTrace.empty)),
      SessionStatus.temporarilyUnavailable,
    );
  }, skip: skip);

  test(
    'AC1: working past the 5-minute update age renews the session by itself',
    () async {
      final who = account('business-admin');
      final (phone, client) = await app();
      await phone.read(authStateProvider.future);
      await retryOnSignInLimitState(
        () => phone
            .read(authStateProvider.notifier)
            .signIn(
              email: who['email'] as String,
              password: who['password'] as String,
            ),
        () => phone.read(authStateProvider).error,
      );

      // Reads the server's expiry without ever renewing it.
      final observer = Dio(
        BaseOptions(baseUrl: _baseUrl, validateStatus: (_) => true),
      );
      Future<DateTime> serverExpiry() async {
        final cookies = await client.cookieJar.loadForRequest(
          Uri.parse(_baseUrl),
        );
        final response = await observer.get<dynamic>(
          ApiConstants.getSession,
          queryParameters: {'disableRefresh': 'true'},
          options: Options(
            headers: {
              'Cookie': cookies.map((c) => '${c.name}=${c.value}').join('; '),
            },
          ),
        );
        final session = (response.data as Map<String, dynamic>)['session'];
        return DateTime.parse(
          (session as Map<String, dynamic>)['expiresAt'] as String,
        );
      }

      final before = await serverExpiry();

      // Just work: an API call every 20 seconds, no session calls. After the
      // 5-minute update age the SessionInterceptor asks AuthState to check,
      // GET reports needsRefresh and the app renews through POST.
      var renewed = false;
      final deadline = DateTime.now().add(const Duration(minutes: 7));
      while (!renewed && DateTime.now().isBefore(deadline)) {
        await Future<void>.delayed(const Duration(seconds: 20));
        await client.dio.get<dynamic>(ApiConstants.branchWorkspaces);
        await Future<void>.delayed(const Duration(seconds: 1));
        renewed = (await serverExpiry()).isAfter(
          before.add(const Duration(minutes: 1)),
        );
      }

      expect(
        renewed,
        isTrue,
        reason: 'the server expiry moved forward while working',
      );
      expect(phone.read(sessionStatusProvider), SessionStatus.active);
      expect(
        (await client.dio.get<dynamic>(
          ApiConstants.branchWorkspaces,
        )).statusCode,
        200,
      );
      phone.dispose();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 9)),
  );
}
