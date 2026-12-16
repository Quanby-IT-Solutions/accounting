// SET-1. On-device proof of Company Profile identity and registration
// against a fresh sandbox (FND-2). Not part of `flutter test`. Start
// `pnpm --filter @repo/e2e-web sandbox`, then:
//
//   flutter test integration_test/company_profile_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device>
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
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');
const _north = 'North Trading Demo';

typedef _Entry = ({String method, Uri uri, int? status, String outcome});

class _NetworkLog extends Interceptor {
  final entries = <_Entry>[];

  void _add(RequestOptions o, int? status, String outcome) => entries.add((
    method: o.method,
    uri: o.uri,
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

  Iterable<_Entry> get contents =>
      entries.where((e) => e.uri.path.endsWith('/content'));
}

/// No network: every request fails to connect.
class _Radio extends Interceptor {
  bool off = false;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    if (!off) return handler.next(options);
    handler.reject(
      DioException.connectionError(requestOptions: options, reason: 'offline'),
      true,
    );
  }
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final skip = _baseUrl.isEmpty || credentialsPath.isEmpty;

  Map<String, dynamic> role(String name) =>
      ((jsonDecode(File(credentialsPath).readAsStringSync())
                  as Map<String, dynamic>)['accounts']
              as List)
          .cast<Map<String, dynamic>>()
          .firstWhere((item) => item['role'] == name);

  tearDownAll(() async => const FlutterSecureStorage().deleteAll());

  _NetworkLog? lastNetwork;
  late _NetworkLog network;
  late _Radio radio;

  // The device network log for the record: method, path and status (no
  // query string, body or header, P14).
  tearDown(() {
    for (final e in lastNetwork?.entries ?? const <_Entry>[]) {
      // ignore: avoid_print
      print('NET ${e.method} ${e.uri.path} ${e.status ?? '-'} ${e.outcome}');
    }
    lastNetwork = null;
  });

  Future<ApiClient> launch(WidgetTester tester) async {
    await const FlutterSecureStorage().deleteAll();
    final storage = SecureStorageService();
    final client = await createApiClient(storage);
    network = _NetworkLog();
    lastNetwork = network;
    radio = _Radio();
    client.dio.interceptors
      ..insert(0, network)
      ..add(radio);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final store = WorkspaceCacheStore(
      root: appCacheRoot,
      keys: storage,
      currentGeneration: () => client.contextGenerationInterceptor.generation,
    );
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
          workspacePurgeProvider.overrideWithValue(
            WorkspacePurge(store, storage),
          ),
        ],
        child: const App(),
      ),
    );
    await tester.pumpAndSettle(const Duration(seconds: 1));
    return client;
  }

  Future<void> until(WidgetTester tester, Finder finder) async {
    for (var i = 0; i < 160 && finder.evaluate().isEmpty; i++) {
      await tester.pump(const Duration(milliseconds: 250));
      // Lists build lazily: after the first seconds, scroll down to look.
      final lists = find.byWidgetPredicate(
        (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
      );
      if (i > 8 && i.isEven && lists.evaluate().isNotEmpty) {
        await tester.drag(lists.last, const Offset(0, -300));
      }
    }
    await tester.pumpAndSettle();
    if (finder.evaluate().isEmpty) {
      final shown = find
          .byType(Text)
          .evaluate()
          .map((e) => (e.widget as Text).data)
          .whereType<String>()
          .join(' | ');
      final calls = network.entries
          .map((e) => '${e.method} ${e.uri.path} ${e.status ?? e.outcome}')
          .join('\n');
      final c = ProviderScope.containerOf(tester.element(find.byType(App)));
      final where = GoRouter.of(
        tester.element(find.byType(Scaffold).last),
      ).state.uri;
      fail(
        'Waited for $finder. On screen: $shown\nAt: $where\n'
        'access: ${c.read(accessProvider)}\nNetwork:\n$calls',
      );
    }
  }

  ProviderContainer app(WidgetTester tester) =>
      ProviderScope.containerOf(tester.element(find.byType(App)));

  /// Signs in through the screen and waits for the server's answer, however
  /// long a cold first launch takes; tries once more only after a real 429
  /// (the sign-in limit), never because the screen was still settling.
  Future<void> signIn(WidgetTester tester, String who) async {
    final account = role(who);
    for (var attempt = 0; attempt < 2; attempt++) {
      final before = network.entries.length;
      Iterable<_Entry> answers() => network.entries
          .skip(before)
          .where((e) => e.uri.path.endsWith('/auth/sign-in/email'));
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Email'),
        account['email'] as String,
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Password'),
        account['password'] as String,
      );
      await tester.tap(find.text('Sign in'));
      for (var i = 0; i < 240 && answers().isEmpty; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      final limited = answers().where((e) => e.status == 429);
      if (limited.isEmpty) return;
      await Future<void>.delayed(signInRetryDelay(null));
    }
  }

  void expectCleanNetwork([bool Function(_Entry)? allowed]) {
    final failures = network.entries.where(
      (e) =>
          (e.outcome != 'ok' || (e.status ?? 0) >= 400) &&
          !(e.uri.path.endsWith('/auth/sign-in/email') && e.status == 429) &&
          !(allowed?.call(e) ?? false),
    );
    expect(failures.toList(), isEmpty, reason: 'unexpected failed requests');
  }

  /// After sign-in, open the seeded North seller's workspace.
  Future<void> enterNorth(WidgetTester tester) async {
    await until(
      tester,
      find.byWidgetPredicate(
        (w) => w is NavigationBar || (w is Text && w.data == 'Continue'),
      ),
    );
    if (find.text('Continue').evaluate().isNotEmpty) {
      await tester.tap(find.text('Continue'));
    }
    await until(tester, find.byType(NavigationBar));
    // By ID: a saved trade name renames the workspace.
    expect(
      app(tester).read(currentWorkspaceProvider)!.companyId,
      'b6fe9000-253a-4a80-9fa6-000000000002',
    );
  }

  Future<void> openCompanyProfile(WidgetTester tester) async {
    GoRouter.of(
      tester.element(find.byType(NavigationBar)),
    ).go('/more/company-profile');
    await tester.pumpAndSettle();
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  Future<void> save(WidgetTester tester) async {
    final button = find.widgetWithText(FilledButton, 'Save company profile');
    // Close the keyboard first: it can cover the button.
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pumpAndSettle();
    // The form is a lazy list: scroll until the button is built.
    await tester.scrollUntilVisible(
      button,
      400,
      scrollable: find
          .byWidgetPredicate(
            (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
          )
          .last,
    );
    await tester.pumpAndSettle();
    final shown = find
        .byType(Text)
        .evaluate()
        .map((e) => (e.widget as Text).data)
        .whereType<String>()
        .where(
          (t) =>
              t.contains('saved') ||
              t.contains('Saved') ||
              t.contains('Not saved'),
        )
        .join(' | ');
    expect(
      tester.widget<FilledButton>(button).onPressed,
      isNotNull,
      reason: 'Save should be enabled. Status on screen: $shown',
    );
    await tester.tap(button);
  }

  testWidgets(
    'AC1, AC2: the administrator loads the saved profile; a four-digit branch '
    'code is refused on its field and kept; a corrected save reads Saved',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'business-admin');
      await enterNorth(tester);
      final companies = network.entries.length;
      await openCompanyProfile(tester);
      await until(tester, field('Trade / Registered Business Name')); // RON-399
      final loads = network.entries
          .skip(companies)
          .where((e) => e.uri.path.endsWith('/setup/module-records'));
      expect(loads.map((e) => e.status), [200]);
      expect(find.text('All changes saved'), findsOneWidget);
      expect(
        tester
            .widget<TextFormField>(field('Name of Taxpayer')) // RON-399
            .controller!
            .text,
        _north,
      );

      // The seeded TIN has no registered suffix yet: complete it, and try a
      // branch code without five digits.
      await tester.enterText(field('TIN'), '123-456-701-00000');
      // A real change on every run, whatever an earlier run saved.
      await tester.enterText(
        field('Trade / Registered Business Name'), // RON-399
        'North Trading ${DateTime.now().millisecondsSinceEpoch}',
      );
      await tester.enterText(field('Branch Code'), '1234'); // RON-399
      await tester.pump();
      expect(find.text('Unsaved changes'), findsOneWidget);
      await save(tester);
      await until(tester, find.text('Not saved. Check the highlighted field.'));
      // The error sits on the field, near the top of the form.
      await tester.scrollUntilVisible(
        field('Branch Code'), // RON-399
        -400,
        scrollable: find
            .byWidgetPredicate(
              (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
            )
            .last,
      );
      await tester.pumpAndSettle();
      expect(
        find.text('Branch Code must contain exactly five digits.'),
        findsOneWidget,
      );
      expect(
        tester
            .widget<TextFormField>(field('Branch Code'))
            .controller!
            .text, // RON-399
        '1234',
      );

      // Correct it; the new trade name is still an unsaved change.
      await tester.enterText(field('Branch Code'), '00000'); // RON-399
      await tester.pump();
      await save(tester);
      bool savedOk() => network.entries.any(
        (e) => e.uri.path.endsWith('/setup/save-step') && e.status == 201,
      );
      for (var i = 0; i < 80 && !savedOk(); i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      await tester.pumpAndSettle();
      // The saved indicator is at the top of the form.
      await tester.scrollUntilVisible(
        find.text('Saved'),
        -400,
        scrollable: find
            .byWidgetPredicate(
              (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
            )
            .last,
      );
      expect(find.text('Saved'), findsOneWidget);
      final saves = network.entries.where(
        (e) => e.uri.path.endsWith('/setup/save-step'),
      );
      expect(saves.map((e) => e.status), [400, 201]);
      expectCleanNetwork(
        (e) => e.uri.path.endsWith('/setup/save-step') && e.status == 400,
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'AC5: branch staff (no Company Profile grant) see the denied state and '
    'send nothing',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'branch-staff');
      await enterNorth(tester);
      await openCompanyProfile(tester);
      await until(tester, find.text('You don’t have access'));
      expect(
        field('Trade / Registered Business Name'),
        findsNothing,
      ); // RON-399
      expect(
        network.entries.where((e) => e.uri.path.contains('/setup/')),
        isEmpty,
      );
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
