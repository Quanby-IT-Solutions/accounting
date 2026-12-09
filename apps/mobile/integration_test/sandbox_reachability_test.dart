// FND-2. Opt-in check that the app's own networking reaches a running
// sandbox. It is NOT part of `flutter test` (which only runs test/ and never
// calls a real backend; this folder runs only when named). Run it against a sandbox started with
// `pnpm --filter @repo/e2e-web sandbox`:
//
//   flutter test integration_test -d <simulator or emulator> \
//     --dart-define=API_BASE_URL=http://localhost:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=$PWD/../../packages/e2e-web/.auth/sandbox-accounts.json
//
// Credentials come from the sandbox's private file, never from the command
// line, and are never printed.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');

/// Path of the sandbox's private credentials file (a path, not a secret).
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final skip = _baseUrl.isEmpty || credentialsPath.isEmpty
      ? 'Needs a running sandbox: pass --dart-define=SANDBOX_CREDENTIALS '
            'and --dart-define=API_BASE_URL'
      : null;

  final accounts = skip == null
      ? ((jsonDecode(File(credentialsPath).readAsStringSync())
                    as Map<String, dynamic>)['accounts']
                as List<dynamic>)
            .cast<Map<String, dynamic>>()
      : const <Map<String, dynamic>>[];

  test(
    'every sandbox account signs in through the app client',
    () async {
      expect(ApiConstants.baseUrl, _baseUrl);
      expect(
        accounts.map((account) => account['role']),
        containsAll([
          'business-admin',
          'firm-admin',
          'branch-staff',
          'read-only',
        ]),
      );

      for (final account in accounts) {
        FlutterSecureStorage.setMockInitialValues({});
        final storage = SecureStorageService();
        final client = await createApiClient(storage);
        final auth = AuthRepository(client.dio, storage, client.cookieJar);

        final signedIn = await retryOnSignInLimit(
          () => auth.signIn(
            email: account['email'] as String,
            password: account['password'] as String,
          ),
        );
        expect(signedIn, isNotNull, reason: '${account['role']} signs in');

        final session = await auth.getSession();
        expect(
          session?.user.email,
          account['email'],
          reason: '${account['role']} session',
        );

        final workspaces = await client.dio.get<dynamic>(
          ApiConstants.clientWorkspaces,
        );
        expect(
          workspaces.statusCode,
          200,
          reason: '${account['role']} workspaces',
        );

        await auth.signOut();
        expect(
          await auth.getSession(),
          isNull,
          reason: '${account['role']} signed out',
        );
      }
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 5)),
  );
}
