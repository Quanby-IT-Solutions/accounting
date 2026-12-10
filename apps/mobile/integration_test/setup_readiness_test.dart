// WSP-3. On-device proof of setup readiness against a running sandbox
// (FND-2). Not part of `flutter test`. Start
// `pnpm --filter @repo/e2e-web sandbox`, make the synthetic North seller not
// ready with `integration_test/support/setup_not_ready.sql` (in the sandbox's
// harness container only), then:
//
//   flutter test integration_test/setup_readiness_test.dart -d <device> \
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
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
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
    expect(app(tester).read(currentWorkspaceProvider)!.companyName, _north);
  }

  Future<void> openInvoices(WidgetTester tester) async {
    await tester.tap(
      find.descendant(
        of: find.byType(NavigationBar),
        matching: find.text('Invoices'),
      ),
    );
  }

  FilledButton? newInvoice(WidgetTester tester) {
    final found = find.ancestor(
      of: find.text('New invoice'),
      matching: find.byWidgetPredicate((w) => w is FilledButton),
    );
    return found.evaluate().isEmpty
        ? null
        : tester.widget<FilledButton>(found.first);
  }

  testWidgets(
    'AC1, AC3: the business administrator of a seller that is not ready sees '
    'the missing step and requirement with links; skipping the step '
    '(confirmed) reads Skipped and issuing stays blocked',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'business-admin');
      await enterNorth(tester);
      await openInvoices(tester);
      await until(tester, find.text('Finish invoice setup'));
      expect(
        network.entries.any(
          (e) => e.uri.path.endsWith('/setup/state') && e.status == 200,
        ),
        isTrue,
      );
      final readiness = app(tester).read(setupReadinessProvider).value!;
      expect(readiness.ready, isFalse);
      // Issuing waits for the server: New invoice is disabled with the reason.
      expect(newInvoice(tester)?.onPressed, isNull);
      expect(find.text(setupIncompleteReason), findsWidgets);
      expect(find.text('Open Invoice Template'), findsOneWidget);
      expect(
        find.text('Branch and numbering (document series)'),
        findsOneWidget,
      );

      // Skip the first step that needs setup, after confirming.
      final skip = find.widgetWithText(OutlinedButton, 'Skip').first;
      await tester.ensureVisible(skip);
      await tester.tap(skip);
      await until(tester, find.text('Skip for now'));
      await tester.tap(find.text('Skip for now'));
      await until(tester, find.bySemanticsLabel(RegExp(r': Skipped$')));
      final skips = network.entries.where(
        (e) => e.uri.path.endsWith('/setup/skip-step'),
      );
      expect(skips.map((e) => e.status), [201]);
      // Skipping never makes the seller ready.
      expect(app(tester).read(setupReadinessProvider).value!.ready, isFalse);
      expect(newInvoice(tester)?.onPressed, isNull);
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'AC2: branch staff of that seller see what an administrator must finish, '
    'with no setup links or actions, and cannot create',
    (tester) async {
      await launch(tester);
      await signIn(tester, 'branch-staff');
      await enterNorth(tester);
      await openInvoices(tester);
      await until(tester, find.text('Invoicing is not set up yet'));
      expect(
        find.textContaining('An administrator must finish'),
        findsOneWidget,
      );
      expect(
        find.text(
          'An administrator must finish: Branch and numbering (document series).',
        ),
        findsOneWidget,
      );
      expect(newInvoice(tester)?.onPressed, isNull);
      expect(find.text('Skip'), findsNothing);
      expect(find.text('Finish onboarding'), findsNothing);
      expect(find.textContaining('Open '), findsNothing);
      expect(
        network.entries.where(
          (e) => e.method == 'POST' && e.uri.path.contains('/setup/'),
        ),
        isEmpty,
      );
      expectCleanNetwork();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
