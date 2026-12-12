// ACC-2. Opt-in, on-device proof of the required password change against a
// running sandbox (FND-2). Not part of `flutter test`. Start
// `pnpm --filter @repo/e2e-web sandbox`, then:
//
//   flutter test integration_test/password_change_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device>
//
// The account's password changes during the run; rebuild the sandbox to
// run it again.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile/app.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final skip = _baseUrl.isEmpty || credentialsPath.isEmpty;

  tearDownAll(() async => const FlutterSecureStorage().deleteAll());

  testWidgets(
    'a temporary password goes only to the change screen, then to the workspace',
    (tester) async {
      await const FlutterSecureStorage().deleteAll();
      final who =
          (jsonDecode(File(credentialsPath).readAsStringSync())
                  as Map<String, dynamic>)['passwordChangeAccount']
              as Map<String, dynamic>;
      final storage = SecureStorageService();
      final client = await createApiClient(storage);
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final container = ProviderContainer(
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
      );
      addTearDown(container.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(container: container, child: const App()),
      );
      await tester.pumpAndSettle(const Duration(seconds: 1));

      await signInThroughScreen(
        tester,
        email: who['email'] as String,
        password: who['password'] as String,
      );

      // AC1: only the change screen, whatever the app tries to open.
      expect(find.text('Set a new password'), findsOneWidget);
      final router = container.read(appRouterProvider);
      router.go(AppRoutes.home);
      await tester.pumpAndSettle();
      expect(find.text('Set a new password'), findsOneWidget);
      router.go('/invoices/42');
      await tester.pumpAndSettle();
      expect(find.text('Set a new password'), findsOneWidget);

      Finder field(String label) => find.widgetWithText(TextField, label);
      FilledButton save() => tester.widget<FilledButton>(
        find.ancestor(
          of: find.text('Save new password'),
          matching: find.byType(FilledButton),
        ),
      );

      // AC2: the policy, live.
      await tester.enterText(
        field('Current password'),
        who['password'] as String,
      );
      await tester.enterText(field('New password'), 'Password123!');
      await tester.enterText(field('Confirm new password'), 'Password123!');
      await tester.pump();
      expect(save().onPressed, isNull);

      // AC2: the server's history rejection, in its own words.
      await tester.enterText(field('New password'), who['password'] as String);
      await tester.enterText(
        field('Confirm new password'),
        who['password'] as String,
      );
      await tester.pump();
      // On the iPhone simulator the keyboard covers the button (REL-4).
      await tester.ensureVisible(find.text('Save new password'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Save new password'));
      await tester.pumpAndSettle(const Duration(seconds: 2));
      expect(
        find.text('Password cannot match any of your last 5 passwords.'),
        findsOneWidget,
      );

      // AC3: a valid change re-checks the session and continues.
      const fresh = 'Quanby-Ledger-Mobile-2026';
      await tester.enterText(field('New password'), fresh);
      await tester.enterText(field('Confirm new password'), fresh);
      await tester.pump();
      await tester.ensureVisible(find.text('Save new password'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Save new password'));
      for (
        var i = 0;
        i < 20 && find.text('Set a new password').evaluate().isNotEmpty;
        i++
      ) {
        await tester.pump(const Duration(milliseconds: 500));
      }
      await tester.pumpAndSettle(const Duration(seconds: 2));
      expect(find.text('Set a new password'), findsNothing);
      expect(
        find.text('Choose workspace').evaluate().isNotEmpty ||
            find.byType(NavigationBar).evaluate().isNotEmpty,
        isTrue,
        reason: 'continued to workspace selection or the shell',
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 3)),
  );
}
