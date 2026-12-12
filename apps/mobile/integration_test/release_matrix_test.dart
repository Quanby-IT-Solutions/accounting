// REL-4 (guide §10): the Access, Session and Workspace matrix rows that had
// no device test of their own. The other rows run on the tests listed in
// apps/mobile/docs/acceptance.md ("Release matrix: access, session,
// workspace, native safety"). Against a sandbox (FND-2) seeded with
// `integration_test/support/release_matrix_seed.mjs <file>`, the file pushed
// to the device:
//
//   flutter test integration_test/release_matrix_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path on the device> \
//     --dart-define=REL4_ACCOUNTS=<seed file on the device>
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile/app.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _accountsPath = String.fromEnvironment('REL4_ACCOUNTS');

typedef _Entry = ({String method, String path, int? status, String outcome});

class _NetworkLog extends Interceptor {
  final entries = <_Entry>[];

  void _add(RequestOptions o, int? status, String outcome) => entries.add((
    method: o.method,
    path: o.uri.path,
    status: status,
    outcome: outcome,
  ));

  @override
  void onResponse(Response<dynamic> r, ResponseInterceptorHandler handler) {
    _add(r.requestOptions, r.statusCode, 'ok');
    handler.next(r);
  }

  @override
  void onError(DioException e, ErrorInterceptorHandler handler) {
    _add(e.requestOptions, e.response?.statusCode, e.type.name);
    handler.next(e);
  }

  Iterable<_Entry> to(String suffix) =>
      entries.where((e) => e.path.endsWith(suffix));
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final skip =
      _baseUrl.isEmpty || credentialsPath.isEmpty || _accountsPath.isEmpty;

  Map<String, dynamic> seeded() =>
      jsonDecode(File(_accountsPath).readAsStringSync())
          as Map<String, dynamic>;

  Map<String, dynamic> role(String name) =>
      ((jsonDecode(File(credentialsPath).readAsStringSync())
                  as Map<String, dynamic>)['accounts']
              as List)
          .cast<Map<String, dynamic>>()
          .firstWhere((item) => item['role'] == name);

  tearDownAll(() async => const FlutterSecureStorage().deleteAll());

  late _NetworkLog network;

  // The device network log for the record: method, path and status only.
  tearDown(() {
    for (final e in network.entries) {
      // ignore: avoid_print
      print('NET ${e.method} ${e.path} ${e.status ?? '-'} ${e.outcome}');
    }
  });

  Future<void> launch(WidgetTester tester, {bool relaunch = false}) async {
    // A relaunch keeps the session (secure storage) and the preferences.
    if (!relaunch) await const FlutterSecureStorage().deleteAll();
    final storage = SecureStorageService();
    final client = await createApiClient(storage);
    // As main.dart: the operation_record lives in the workspace store.
    final store = WorkspaceCacheStore(
      root: appCacheRoot,
      keys: storage,
      currentGeneration: () => client.contextGenerationInterceptor.generation,
    );
    network = _NetworkLog();
    client.dio.interceptors.insert(0, network);
    if (!relaunch) SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sharedPreferencesProvider.overrideWithValue(prefs),
          workspaceCacheStoreProvider.overrideWithValue(store),
          workspacePurgeProvider.overrideWithValue(
            WorkspacePurge(store, storage),
          ),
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
        ],
        child: const App(),
      ),
    );
    await tester.pumpAndSettle(const Duration(seconds: 1));
  }

  Future<void> until(WidgetTester tester, Finder finder) async {
    for (var i = 0; i < 160 && finder.evaluate().isEmpty; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
    await tester.pump();
    if (finder.evaluate().isEmpty) {
      final shown = find
          .byType(Text)
          .evaluate()
          .map((e) => (e.widget as Text).data)
          .whereType<String>()
          .join(' | ');
      final calls = network.entries
          .map((e) => '${e.method} ${e.path} ${e.status ?? e.outcome}')
          .join('\n');
      fail('Waited for $finder. On screen: $shown\nNetwork:\n$calls');
    }
    // Let a page transition finish, so a tap is not absorbed by it.
    await tester.pump(const Duration(milliseconds: 600));
  }

  Future<void> signIn(WidgetTester tester, String who) async {
    await until(tester, find.text('Sign in'));
    final account = role(who);
    await signInThroughScreen(
      tester,
      email: account['email'] as String,
      password: account['password'] as String,
    );
  }

  GoRouter rootRouter(WidgetTester tester) =>
      GoRouter.of(tester.element(find.byType(Navigator).first));

  ProviderContainer containerOf(WidgetTester tester) =>
      ProviderScope.containerOf(tester.element(find.byType(App)));

  /// Types and submits the sign-in form, then waits until that request has
  /// answered and the button is back (never matching an earlier message).
  Future<void> typeSignIn(
    WidgetTester tester,
    String email,
    String password,
  ) async {
    final sent = network.to('/auth/sign-in/email').length;
    await tester.enterText(find.widgetWithText(TextFormField, 'Email'), email);
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Password'),
      password,
    );
    await tester.tap(find.text('Sign in'));
    for (var i = 0; i < 80; i++) {
      await tester.pump(const Duration(milliseconds: 250));
      if (network.to('/auth/sign-in/email').length > sent &&
          (find.text('Sign in').evaluate().isNotEmpty ||
              find.byType(NavigationBar).evaluate().isNotEmpty)) {
        break;
      }
    }
    await tester.pump(const Duration(milliseconds: 300));
  }

  void report(String row, String result) {
    // ignore: avoid_print
    print('ROW $row: $result');
  }

  /// Signs in elsewhere (a second view of the same account), cookie only.
  Future<(Dio, Options)> secondView(String who) async {
    final dio = Dio(
      BaseOptions(
        baseUrl: _baseUrl,
        headers: {'Origin': Uri.parse(_baseUrl).origin},
        validateStatus: (_) => true,
      ),
    );
    final account = role(who);
    Future<Response<dynamic>> signInOnce() => dio.post<dynamic>(
      ApiConstants.signIn,
      data: {'email': account['email'], 'password': account['password']},
    );
    var signedIn = await signInOnce();
    if (signedIn.statusCode == 429) {
      await Future<void>.delayed(signInRetryDelay(signedIn.headers));
      signedIn = await signInOnce();
    }
    expect(signedIn.statusCode, 200);
    final cookie = signedIn.headers['set-cookie']!
        .firstWhere((v) => v.startsWith('quanby-accounting.session_token='))
        .split(';')
        .first;
    return (
      dio,
      Options(headers: {'Cookie': cookie}, validateStatus: (_) => true),
    );
  }

  testWidgets(
    'Session: a wrong password, then a lock after three, and a suspended '
    'account all get the same fixed message, and no session',
    (tester) async {
      final accounts = seeded();
      final wrong = accounts['wrong'] as Map<String, dynamic>;
      final suspended = accounts['suspended'] as Map<String, dynamic>;
      await launch(tester);
      await until(tester, find.text('Sign in'));
      const message = 'Incorrect email or password';
      for (var i = 1; i <= 3; i++) {
        await typeSignIn(tester, wrong['email'] as String, 'Wrong-pass-$i!x');
        await until(tester, find.textContaining(message));
      }
      report('Session / bad password', 'PASS: fixed message, still signed out');
      // Locked after three: the right password is refused the same way.
      await typeSignIn(
        tester,
        wrong['email'] as String,
        wrong['password'] as String,
      );
      await until(tester, find.textContaining(message));
      expect(find.byType(NavigationBar), findsNothing);
      // The sandbox limits sign-in attempts per minute: wait the window out,
      // so the suspended account gets its own answer, not a 429.
      await Future<void>.delayed(const Duration(seconds: 61));
      await typeSignIn(
        tester,
        suspended['email'] as String,
        suspended['password'] as String,
      );
      await until(tester, find.textContaining(message));
      expect(find.byType(NavigationBar), findsNothing);
      report(
        'Session / locked, suspended',
        'PASS: the right password is refused with the same message',
      );
      final signIns = network.to('/auth/sign-in/email').toList();
      expect(signIns.where((e) => e.status == 200), isEmpty);
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 5)),
  );

  testWidgets(
    'Session: an expired or used reset link is refused with a fixed message, '
    'and nothing changes',
    (tester) async {
      final wrong = seeded()['wrong'] as Map<String, dynamic>;
      await launch(tester);
      await until(tester, find.text('Sign in'));
      rootRouter(tester).go(
        Uri(
          path: '/reset-password',
          queryParameters: {
            'email': wrong['email'] as String,
            'token': 'rel4expiredtoken0000000000',
          },
        ).toString(),
      );
      await until(tester, find.text('Save new password'));
      const next = 'Rel4-New-Passw0rd!x';
      await tester.enterText(
        find.widgetWithText(TextField, 'New password'),
        next,
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Confirm new password'),
        next,
      );
      await tester.pump();
      await tester.ensureVisible(find.text('Save new password'));
      await tester.tap(find.text('Save new password'));
      await until(tester, find.textContaining('Invalid or expired reset link'));
      report('Session / reset expiry', 'PASS: fixed message, link refused');
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 5)),
  );

  testWidgets(
    'Workspace: the head office is preselected for the administrator; a '
    'saved All branches skips the chooser after a relaunch; a second view '
    'of the same account keeps its own context',
    (tester) async {
      final headOffice = seeded()['headOffice'] as int;
      await launch(tester);
      await signIn(tester, 'business-admin');
      await until(tester, find.text('All branches'));
      final step = containerOf(tester).read(workspaceControllerProvider).value;
      expect(step, isA<ChooseBranch>());
      expect((step! as ChooseBranch).preselected, headOffice);
      report(
        'Workspace / sole or head-office default',
        'PASS: head office $headOffice preselected',
      );
      await tester.tap(find.text('All branches'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Continue'));
      await until(tester, find.byType(NavigationBar));
      expect(
        containerOf(tester).read(currentWorkspaceProvider)!.branchId,
        isNull,
      );

      // Relaunch: same session and preferences, a new app.
      await launch(tester, relaunch: true);
      await until(tester, find.byType(NavigationBar));
      expect(find.text('Continue'), findsNothing);
      final workspace = containerOf(tester).read(currentWorkspaceProvider)!;
      expect(workspace.branchId, isNull, reason: 'All branches, as saved');
      report(
        'Workspace / saved All branches',
        'PASS: restored without the chooser',
      );

      // A second view of the same account works in a branch meanwhile.
      final (dio, options) = await secondView('business-admin');
      final other = await dio.get<dynamic>(
        ApiConstants.salesInvoices,
        queryParameters: {'limit': 1, 'offset': 0},
        options: options.copyWith(
          headers: {
            ...?options.headers,
            'x-workspace-user-id': workspace.userId,
            'x-workspace-company-id': workspace.companyId,
            'x-workspace-branch-id': '$headOffice',
          },
        ),
      );
      expect(other.statusCode, 200);
      final before = network.entries.length;
      rootRouter(tester).go('/dashboard');
      for (var i = 0; i < 12; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      final after = network.entries
          .skip(before)
          .where((e) => e.path.endsWith('/invoice-reports'));
      expect(after.map((e) => e.status), everyElement(200));
      expect(
        containerOf(tester).read(currentWorkspaceProvider)!.branchId,
        isNull,
        reason: 'this view keeps All branches',
      );
      report(
        'Workspace / two concurrent app views',
        'PASS: each view keeps its own context',
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 6)),
  );

  testWidgets(
    'Access: a revoked branch assignment moves the staff member to the new '
    'branch on their next request; the old branch is no longer served',
    (tester) async {
      final accounts = seeded();
      final revoked = accounts['revoked'] as Map<String, dynamic>;
      final headOffice = accounts['headOffice'] as int;
      final otherBranch = accounts['otherBranch'] as int;
      await launch(tester);
      await until(tester, find.text('Sign in'));
      await typeSignIn(
        tester,
        revoked['email'] as String,
        revoked['password'] as String,
      );
      await until(tester, find.byType(NavigationBar));
      expect(
        containerOf(tester).read(currentWorkspaceProvider)!.branchId,
        headOffice,
      );

      final (admin, options) = await secondView('business-admin');
      final moved = await admin.patch<dynamic>(
        '${ApiConstants.versionedUrl}/users/${revoked['id']}',
        data: {'branchId': otherBranch},
        options: options,
      );
      expect(moved.statusCode, 200, reason: '${moved.data}');

      // The next request finds the old assignment revoked: the server ends
      // that session, so the app returns to sign-in (nothing of the old
      // branch stays on screen); signing in again lands in the new branch.
      rootRouter(tester).go('/invoices');
      await until(tester, find.text('Sign in'));
      expect(find.byType(NavigationBar), findsNothing);
      expect(
        network.entries.where((e) => e.status == 403),
        isNotEmpty,
        reason: 'the old branch is refused',
      );
      await typeSignIn(
        tester,
        revoked['email'] as String,
        revoked['password'] as String,
      );
      await until(tester, find.byType(NavigationBar));
      expect(
        containerOf(tester).read(currentWorkspaceProvider)!.branchId,
        otherBranch,
      );
      report(
        'Access / revoked assignment',
        'PASS: old branch refused (403), session ended, signed in again in '
            'branch $otherBranch',
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 5)),
  );
}
