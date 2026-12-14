// WSP-4. On-device proof that the app checks its session and workspace again
// when it comes back to the foreground, against a running sandbox (FND-2).
// Not part of `flutter test`. Start `pnpm --filter @repo/e2e-web sandbox`,
// then:
//
//   flutter test integration_test/resume_revalidation_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device>
//
// Background and foreground are the real lifecycle events the engine sends
// (`handleAppLifecycleStateChanged`); the time away is moved on a clock the
// app reads, so the 60-second rule is tested without waiting a minute.
import 'dart:async';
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
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');

typedef _Entry = ({String method, String path, int? status, String outcome});

/// The device test's network tab: every request and how it ended.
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
}

/// No network: every request fails to connect, as with the radio off. It
/// sits before the log, so the log sees the connection errors.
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

/// The wire: last in the chain, so it sees only requests actually sent to
/// the server (a write refused on the device never gets here).
class _Wire extends Interceptor {
  final sent = <String>[];

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    sent.add('${options.method} ${options.uri.path}');
    handler.next(options);
  }
}

/// Holds the answer to a request marked `holdResponse` until released.
class _Holder extends Interceptor {
  final held = Completer<void>();
  final release = Completer<void>();

  @override
  Future<void> onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) async {
    if (response.requestOptions.extra['holdResponse'] == true) {
      held.complete();
      await release.future;
    }
    handler.next(response);
  }
}

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final skip = _baseUrl.isEmpty || credentialsPath.isEmpty;

  Map<String, dynamic> role(String name) =>
      ((jsonDecode(File(credentialsPath).readAsStringSync())
                  as Map<String, dynamic>)['accounts']
              as List)
          .cast<Map<String, dynamic>>()
          .firstWhere((item) => item['role'] == name);

  tearDownAll(() async => const FlutterSecureStorage().deleteAll());

  late _NetworkLog network;
  late _Radio radio;
  late _Wire wire;
  late DateTime now;

  Future<ApiClient> launch(WidgetTester tester) async {
    await const FlutterSecureStorage().deleteAll();
    final storage = SecureStorageService();
    final client = await createApiClient(storage);
    network = _NetworkLog();
    radio = _Radio();
    wire = _Wire();
    // The log first; the radio and the wire last, where the network is, so
    // the app's own interceptors (including the write pause) run before them.
    client.dio.interceptors
      ..insert(0, network)
      ..add(radio)
      ..add(wire);
    now = DateTime.now();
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
          revalidationClockProvider.overrideWithValue(() => now),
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
    }
    await tester.pumpAndSettle();
    expect(finder, findsWidgets);
  }

  ProviderContainer app(WidgetTester tester) =>
      ProviderScope.containerOf(tester.element(find.byType(App)));

  /// Signs [who] in through the screen and waits for the shell.
  Future<void> signedIn(WidgetTester tester, String who) async {
    final account = role(who);
    await signInThroughScreen(
      tester,
      email: account['email'] as String,
      password: account['password'] as String,
    );
    await until(tester, find.byType(NavigationBar));
  }

  /// The engine's own lifecycle events for leaving the app.
  void background() {
    for (final state in [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
    ]) {
      binding.handleAppLifecycleStateChanged(state);
    }
  }

  /// And for coming back; returns when the check (if any) has finished.
  Future<void> foreground(WidgetTester tester) async {
    binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
  }

  Future<void> settled(WidgetTester tester) async {
    for (
      var i = 0;
      i < 120 &&
          app(tester).read(resumeRevalidationProvider).phase ==
              RevalidationPhase.checking;
      i++
    ) {
      await tester.pump(const Duration(milliseconds: 250));
    }
    await tester.pumpAndSettle();
  }

  /// A write sent by hand: refused on the device, or answered.
  Future<Object?> write(ApiClient client) async {
    try {
      final response = await client.dio.post<dynamic>(
        ApiConstants.switchClientWorkspace,
        data: const {'companyId': 'not-a-company'},
        options: Options(validateStatus: (_) => true),
      );
      return response.statusCode;
    } on DioException catch (error) {
      return error.error;
    }
  }

  List<_Entry> since(int from) => network.entries.sublist(from);
  List<String> sentSince(int from) => wire.sent.sublist(from);

  testWidgets(
    'AC1 + AC2: back after more than 60 s, writes wait for get-session, the '
    'workspace and route-access; a new generation discards the old answer',
    (tester) async {
      final client = await launch(tester);
      await signedIn(tester, 'branch-staff');
      final before = app(tester).read(currentWorkspaceProvider)!;

      // A read whose answer is on its way when the app leaves.
      final holder = _Holder();
      // First in the chain: the answer is held before the generation check.
      client.dio.interceptors.insert(0, holder);
      final stale = client.dio.get<dynamic>(
        ApiConstants.branchWorkspaces,
        options: Options(extra: {'holdResponse': true}),
      );
      DioException? staleError;
      final staleDone = stale.then<void>(
        (_) {},
        onError: (Object e) => staleError = e as DioException,
      );
      await holder.held.future;

      background();
      now = now.add(const Duration(seconds: 61));
      final sentMark = wire.sent.length;
      await foreground(tester);

      // Checking: the page stays, marked refreshing; writes are refused on
      // the device and never reach the server.
      expect(
        app(tester).read(resumeRevalidationProvider).phase,
        RevalidationPhase.checking,
      );
      expect(find.bySemanticsLabel('Refreshing'), findsOneWidget);
      expect(await write(client), isA<WritesPaused>());
      expect(
        sentSince(sentMark).where((e) => e.startsWith('POST')),
        isEmpty,
        reason: 'the paused write never reached the server',
      );

      await settled(tester);
      holder.release.complete();
      await staleDone;
      // The answer for the old context never reaches a screen: cancelled
      // when the context moved on, or dropped as stale (RF-2).
      expect(staleError, isNotNull);
      expect(
        staleError!.type == DioExceptionType.cancel ||
            staleError!.error is StaleContextResponse,
        isTrue,
        reason: '$staleError',
      );

      final calls = sentSince(
        sentMark,
      ).where((e) => e.startsWith('GET ')).map((e) => e.substring(4)).toList();
      int at(String suffix) => calls.indexWhere((p) => p.endsWith(suffix));
      expect(at('/auth/get-session'), 0, reason: 'session first: $calls');
      expect(at('/branch-workspaces'), greaterThan(0), reason: '$calls');
      expect(
        at('/workspace-data/route-access'),
        greaterThan(at('/branch-workspaces')),
        reason: '$calls',
      );
      expect(
        app(tester).read(resumeRevalidationProvider),
        RevalidationState.idle,
      );
      final after = app(tester).read(currentWorkspaceProvider)!;
      expect(after.generation, greaterThan(before.generation));
      expect(after.companyId, before.companyId);
      expect(after.branchId, before.branchId);
      expect(find.byType(NavigationBar), findsOneWidget);

      // Writes are allowed again: the server answers (and refuses this one).
      expect(await write(client), 403);
      // Network: no server failure. The only non-2xx answers are the
      // deliberate refused write; the only cancellations are the paused
      // write and the stale read, both asserted above.
      final failures = network.entries.where(
        (e) =>
            e.outcome != 'cancel' &&
            !(e.path.endsWith('/auth/sign-in/email') && e.status == 429) &&
            !(e.path.endsWith('/client-workspaces/switch') &&
                e.status == 403) &&
            (e.outcome != 'ok' || (e.status ?? 0) >= 400),
      );
      expect(failures, isEmpty, reason: 'unexpected failed requests');
      expect(
        network.entries.where((e) => e.outcome == 'cancel'),
        hasLength(2),
        reason: 'the paused write and the stale read only',
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'back within 60 s: only the grants are re-read, the context is kept',
    (tester) async {
      await launch(tester);
      await signedIn(tester, 'branch-staff');
      final before = app(tester).read(currentWorkspaceProvider)!;
      background();
      now = now.add(const Duration(seconds: 30));
      final mark = wire.sent.length;
      await foreground(tester);
      await tester.pumpAndSettle(const Duration(seconds: 1));
      final paths = sentSince(mark);
      expect(paths.where((p) => p.endsWith('/branch-workspaces')), isEmpty);
      expect(
        paths.where((p) => p.endsWith('/workspace-data/route-access')),
        hasLength(1),
      );
      expect(
        app(tester).read(currentWorkspaceProvider)!.generation,
        before.generation,
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'AC3: a session signed out elsewhere while away goes to sign-in on resume',
    (tester) async {
      final client = await launch(tester);
      await signedIn(tester, 'branch-staff');
      final who = role('branch-staff');

      // Another device signs this one out.
      final laptop = Dio(
        BaseOptions(
          baseUrl: _baseUrl,
          headers: {'Origin': Uri.parse(_baseUrl).origin},
          validateStatus: (_) => true,
        ),
      );
      Future<Response<dynamic>> signIn() => laptop.post<dynamic>(
        ApiConstants.signIn,
        data: {'email': who['email'], 'password': who['password']},
      );
      var response = await signIn();
      if (response.statusCode == 429) {
        final wait =
            int.tryParse(response.headers.value('x-retry-after') ?? '') ?? 60;
        await Future<void>.delayed(Duration(seconds: wait + 1));
        response = await signIn();
      }
      final cookie = response.headers['set-cookie']
          ?.firstWhere((v) => v.startsWith('quanby-accounting.session_token='))
          .split(';')
          .first;
      expect(cookie, isNotNull);

      background();
      final revoked = await laptop.post<dynamic>(
        '${ApiConstants.versionedUrl}/auth/revoke-other-sessions',
        data: const {},
        options: Options(headers: {'Cookie': cookie}),
      );
      expect(revoked.statusCode, 200);
      now = now.add(const Duration(minutes: 3));
      final mark = wire.sent.length;
      await foreground(tester);
      await until(tester, find.widgetWithText(TextFormField, 'Email'));

      expect(app(tester).read(sessionStatusProvider), SessionStatus.signedOut);
      expect(app(tester).read(currentWorkspaceProvider), isNull);
      expect(
        await client.cookieJar.loadForRequest(Uri.parse(_baseUrl)),
        isEmpty,
      );
      final after = sentSince(mark);
      expect(after.first, 'GET /api/v1/auth/get-session');
      expect(
        after.where((p) => p.endsWith('/branch-workspaces')),
        isEmpty,
        reason: 'no workspace call after the session ended: $after',
      );
      expect(
        app(tester).read(resumeRevalidationProvider),
        RevalidationState.idle,
      );
      await laptop.post<dynamic>(
        ApiConstants.signOut,
        data: const {},
        options: Options(headers: {'Cookie': cookie}),
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'AC4: offline on resume stays signed in and read-only, sends and replays '
    'nothing; Retry online confirms access',
    (tester) async {
      final client = await launch(tester);
      await signedIn(tester, 'branch-staff');
      final before = app(tester).read(currentWorkspaceProvider)!;

      background();
      radio.off = true;
      now = now.add(const Duration(minutes: 3));
      await foreground(tester);
      await settled(tester);

      final check = app(tester).read(resumeRevalidationProvider);
      expect(check.phase, RevalidationPhase.unconfirmed);
      expect(find.textContaining('You’re offline'), findsOneWidget);
      expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);
      // Still signed in, same workspace, same screen.
      expect(app(tester).read(sessionStatusProvider), SessionStatus.active);
      expect(app(tester).read(currentWorkspaceProvider), same(before));
      expect(find.byType(NavigationBar), findsOneWidget);
      // Writes are refused on the device, never queued.
      final mark = wire.sent.length;
      final logMark = network.entries.length;
      expect(await write(client), isA<WritesPaused>());
      expect(sentSince(mark), isEmpty, reason: 'nothing left the device');

      // Back online; nothing is sent by itself.
      radio.off = false;
      await tester.pump(const Duration(seconds: 2));
      expect(sentSince(mark), isEmpty, reason: 'nothing replayed');

      await tester.tap(find.widgetWithText(TextButton, 'Retry'));
      await tester.pump();
      await settled(tester);
      expect(
        app(tester).read(resumeRevalidationProvider),
        RevalidationState.idle,
      );
      expect(find.textContaining('You’re offline'), findsNothing);
      final sent = sentSince(mark);
      expect(
        sent.where((e) => !e.startsWith('GET ')),
        isEmpty,
        reason: '$sent',
      );
      expect(sent.first, 'GET /api/v1/auth/get-session');
      // Network after Retry: every request answered 2xx (the paused write
      // before it ended on the device, as a cancellation).
      final answered = since(logMark).where((e) => e.outcome != 'cancel');
      expect(
        answered.every((e) => e.outcome == 'ok' && (e.status ?? 0) < 400),
        isTrue,
        reason: '$answered',
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
