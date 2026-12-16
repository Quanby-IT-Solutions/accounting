// WSP-2. On-device proof of the encrypted, namespaced workspace cache and its
// purge, against a running sandbox (FND-2). Not part of `flutter test`.
// Start `pnpm --filter @repo/e2e-web sandbox`, then:
//
//   flutter test integration_test/workspace_cache_test.dart -d <device> \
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
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final sandbox = _baseUrl.isNotEmpty && credentialsPath.isNotEmpty;

  Map<String, dynamic> role(String name) =>
      ((jsonDecode(File(credentialsPath).readAsStringSync())
                  as Map<String, dynamic>)['accounts']
              as List)
          .cast<Map<String, dynamic>>()
          .firstWhere((item) => item['role'] == name);

  tearDownAll(() async => const FlutterSecureStorage().deleteAll());

  /// The app's real cache, built as main.dart builds it.
  (WorkspaceCacheStore, WorkspacePurge) realCache(
    SecureStorageService storage,
    int Function() generation,
  ) {
    final store = WorkspaceCacheStore(
      root: appCacheRoot,
      keys: storage,
      currentGeneration: generation,
    );
    return (store, WorkspacePurge(store, storage));
  }

  test(
    'the cache is SQLCipher-encrypted on the device, its key is in the '
    'Keystore, and the file sits in the non-backed-up cache directory',
    () async {
      await const FlutterSecureStorage().deleteAll();
      final storage = SecureStorageService();
      final (store, purge) = realCache(storage, () => 0);
      const ctx = CacheContext(
        env: 'device-test',
        userId: 'u-enc',
        companyId: 'c1',
        branch: '1',
        generation: 0,
      );
      expect(
        await store.write(ctx, 'invoices', {'secret': 'TIN 123-456'}),
        isTrue,
      );
      final db = await store.databaseFor('device-test', 'u-enc');
      final cipher = await db.customSelect('PRAGMA cipher_version').get();
      expect(cipher, isNotEmpty, reason: 'SQLCipher is the engine');
      expect(await store.read(ctx, 'invoices'), {'secret': 'TIN 123-456'});

      final file = await store.databaseFile('device-test', 'u-enc');
      await store.close();
      final bytes = await file.readAsBytes();
      expect(
        String.fromCharCodes(bytes.take(15)),
        isNot('SQLite format 3'),
        reason: 'a plain SQLite file starts with its header in cleartext',
      );
      expect(
        utf8.decode(bytes, allowMalformed: true).contains('TIN 123-456'),
        isFalse,
        reason: 'the cached value is not readable in the file',
      );
      expect(file.path, startsWith((await appCacheRoot()).path));

      // A wrong key cannot open it.
      final wrong = openLocalDatabase(file, newDatabaseKey());
      await expectLater(
        wrong.customSelect('SELECT count(*) FROM cache_entry').get(),
        throwsA(anything),
      );
      await wrong.close().catchError((_) {});

      final keys = await const FlutterSecureStorage().readAll();
      expect(
        keys.keys.where((k) => k.startsWith('local_db_key.')),
        hasLength(1),
      );
      await purge.purgeUser('u-enc', env: 'device-test');
      expect(await file.exists(), isFalse);
    },
  );

  test('an interrupted sign-out is finished before the first screen of the '
      'next start', () async {
    await const FlutterSecureStorage().deleteAll();
    final storage = SecureStorageService();
    var (store, purge) = realCache(storage, () => 0);
    const ctx = CacheContext(
      env: 'device-test',
      userId: 'u-killed',
      companyId: 'c1',
      branch: '1',
      generation: 0,
    );
    await store.write(ctx, 'invoices', {'n': 1});
    final pdf = File('${(await store.pdfDirectory(ctx)).path}/doc.pdf')
      ..writeAsStringSync('%PDF');
    // Sign-out recorded its purge, then the app was killed.
    await purge.recordUserPurge('u-killed', env: 'device-test');
    final file = await store.databaseFile('device-test', 'u-killed');
    await store.close();
    expect(await file.exists(), isTrue);

    // Next start, exactly as main.dart: complete pending purges, then runApp.
    (store, purge) = realCache(storage, () => 0);
    await purge.completePending();
    expect(await file.exists(), isFalse);
    expect(pdf.existsSync(), isFalse);
    expect(await purge.hasPending, isFalse);
  });

  testWidgets(
    'user A signs out and user B signs in on the same phone: no A data in '
    'the cache, the PDF cache or the screens',
    (tester) async {
      await const FlutterSecureStorage().deleteAll();
      final storage = SecureStorageService();
      final client = await createApiClient(storage);
      final (store, purge) = realCache(
        storage,
        () => client.contextGenerationInterceptor.generation,
      );
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      await purge.completePending();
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
            contextGenerationInterceptorProvider.overrideWithValue(
              client.contextGenerationInterceptor,
            ),
            sessionInterceptorProvider.overrideWithValue(
              client.sessionInterceptor,
            ),
            workspaceCacheStoreProvider.overrideWithValue(store),
            workspacePurgeProvider.overrideWithValue(purge),
          ],
          child: const App(),
        ),
      );
      await tester.pumpAndSettle(const Duration(seconds: 1));
      ProviderContainer app() =>
          ProviderScope.containerOf(tester.element(find.byType(App)));

      Future<void> until(Finder finder) async {
        for (var i = 0; i < 160 && finder.evaluate().isEmpty; i++) {
          await tester.pump(const Duration(milliseconds: 250));
        }
        await tester.pumpAndSettle();
        expect(finder, findsWidgets);
      }

      Future<void> intoWorkspace() async {
        await until(
          find.byWidgetPredicate(
            (w) =>
                w is NavigationBar ||
                (w is Text && (w.data == 'Continue' || w.data == 'Your firm')),
          ),
        );
        if (find.text('Your firm').evaluate().isNotEmpty) {
          await tester.tap(find.text('Your firm'));
          await until(
            find.byWidgetPredicate(
              (w) => w is NavigationBar || (w is Text && w.data == 'Continue'),
            ),
          );
        }
        if (find.text('Continue').evaluate().isNotEmpty) {
          await tester.tap(find.text('Continue'));
        }
        await until(find.byType(NavigationBar));
      }

      // User A: a firm administrator. A read screen caches data (rows and a
      // PDF) for A's workspace.
      final a = role('firm-admin');
      await signInThroughScreen(
        tester,
        email: a['email'] as String,
        password: a['password'] as String,
      );
      await intoWorkspace();
      final aWorkspace = app().read(currentWorkspaceProvider)!;
      final aCtx = CacheContext.of(aWorkspace);
      expect(await store.write(aCtx, 'invoices', {'owner': 'A-only'}), isTrue);
      final aPdf = File('${(await store.pdfDirectory(aCtx)).path}/inv.pdf')
        ..writeAsStringSync('%PDF A');
      final aFile = await store.databaseFile(aCtx.env, aCtx.userId);
      expect(await aFile.exists(), isTrue);

      // A signs out through the app.
      await tester.tap(
        find.descendant(
          of: find.byType(NavigationBar),
          matching: find.text('Setup'), // RON-416
        ),
      );
      // Sign out sits at the end of Setup, below the setup destinations.
      await until(find.byType(ListView));
      await tester.scrollUntilVisible(
        find.text('Sign out'),
        300,
        scrollable: find.byType(Scrollable).last,
      );
      await tester.tap(find.text('Sign out'));
      await until(find.widgetWithText(TextFormField, 'Email'));
      expect(await aFile.exists(), isFalse, reason: "A's database is gone");
      expect(aPdf.existsSync(), isFalse, reason: "A's PDFs are gone");
      final keys = await const FlutterSecureStorage().readAll();
      expect(keys.keys.where((k) => k.startsWith('local_db_key.')), isEmpty);
      expect(app().read(currentWorkspaceProvider), isNull);

      // User B on the same phone.
      final b = role('branch-staff');
      await signInThroughScreen(
        tester,
        email: b['email'] as String,
        password: b['password'] as String,
      );
      await intoWorkspace();
      final bWorkspace = app().read(currentWorkspaceProvider)!;
      expect(bWorkspace.userId, isNot(aWorkspace.userId));
      expect(find.text(aWorkspace.companyName), findsNothing);
      expect(find.text(bWorkspace.companyName), findsOneWidget);
      final bCtx = CacheContext.of(bWorkspace);
      expect(await store.read(bCtx, 'invoices'), isNull);
      expect(await store.read(aCtx, 'invoices'), isNull);
      expect(
        (await store.pdfDirectory(bCtx)).listSync(),
        isEmpty,
        reason: "B's PDF cache starts empty",
      );
      await purge.purgeUser(bWorkspace.userId);
    },
    skip: !sandbox,
    timeout: const Timeout(Duration(minutes: 5)),
  );

  testWidgets(
    'deny branch: a seller switch the server refuses (403, audited) purges '
    'nothing; the cache of the context the app stays in is kept',
    (tester) async {
      await const FlutterSecureStorage().deleteAll();
      final storage = SecureStorageService();
      final client = await createApiClient(storage);
      final (store, purge) = realCache(
        storage,
        () => client.contextGenerationInterceptor.generation,
      );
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
            contextGenerationInterceptorProvider.overrideWithValue(
              client.contextGenerationInterceptor,
            ),
            sessionInterceptorProvider.overrideWithValue(
              client.sessionInterceptor,
            ),
            workspaceCacheStoreProvider.overrideWithValue(store),
            workspacePurgeProvider.overrideWithValue(purge),
          ],
          child: const App(),
        ),
      );
      await tester.pumpAndSettle(const Duration(seconds: 1));
      ProviderContainer app() =>
          ProviderScope.containerOf(tester.element(find.byType(App)));

      final staff = role('branch-staff');
      await signInThroughScreen(
        tester,
        email: staff['email'] as String,
        password: staff['password'] as String,
      );
      for (
        var i = 0;
        i < 160 && find.byType(NavigationBar).evaluate().isEmpty;
        i++
      ) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      await tester.pumpAndSettle();
      expect(find.byType(NavigationBar), findsOneWidget);
      final workspace = app().read(currentWorkspaceProvider)!;
      final ctx = CacheContext.of(workspace);
      expect(await store.write(ctx, 'invoices', {'owner': 'staff'}), isTrue);
      final pdf = File('${(await store.pdfDirectory(ctx)).path}/inv.pdf')
        ..writeAsStringSync('%PDF staff');

      // A seller switch the user has no grant for, sent outside the UI: the
      // server refuses it (403) and writes the denial audit row.
      final other =
          (jsonDecode(File(credentialsPath).readAsStringSync())
                  as Map<String, dynamic>)['clientWorkspaceId']
              as String;
      final refused = await client.dio.post<dynamic>(
        ApiConstants.switchClientWorkspace,
        data: {'companyId': other},
        options: Options(validateStatus: (_) => true),
      );
      expect(refused.statusCode, 403);

      // The app's own switch is refused too, and nothing is purged.
      final outcome = await app()
          .read(workspaceControllerProvider.notifier)
          .switchTo(other);
      expect(outcome, SwitchOutcome.denied);
      await tester.pumpAndSettle();
      expect(
        app().read(currentWorkspaceProvider)!.companyId,
        workspace.companyId,
      );
      expect(await store.read(ctx, 'invoices'), {'owner': 'staff'});
      expect(pdf.existsSync(), isTrue);
      expect(await purge.hasPending, isFalse);
      await purge.purgeUser(workspace.userId);
    },
    skip: !sandbox,
    timeout: const Timeout(Duration(minutes: 5)),
  );
}
