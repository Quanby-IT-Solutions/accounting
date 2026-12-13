// WSP-4: the session and workspace are checked again when the app comes back
// to the foreground, before any write.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show SemanticsNode;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/data/branch_preference_store.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _routes = {
  '/dashboard',
  '/accounting/sales-invoice',
  '/accounting/credit-memo',
};

void main() {
  late List<String> log;
  late _Server server;
  late _FakeAuth auth;
  late WorkspaceInterceptor workspace;
  late ContextGenerationInterceptor contexts;
  late Dio dio;
  late DateTime now;

  setUp(() {
    log = [];
    server = _Server(log);
    auth = _FakeAuth(log);
    workspace = WorkspaceInterceptor();
    contexts = ContextGenerationInterceptor();
    dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
      ..httpClientAdapter = server
      ..interceptors.add(workspace)
      ..interceptors.add(contexts);
    now = DateTime(2026, 12, 10, 9);
  });

  ProviderContainer container() {
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(dio),
        workspaceInterceptorProvider.overrideWithValue(workspace),
        contextGenerationInterceptorProvider.overrideWithValue(contexts),
        branchPreferenceStoreProvider.overrideWithValue(
          BranchPreferenceStore.memory(),
        ),
        authRepositoryProvider.overrideWithValue(auth),
        revalidationClockProvider.overrideWithValue(() => now),
      ],
    );
    addTearDown(c.dispose);
    return c;
  }

  /// Signed in, workspace ready on branch 1, grants loaded; log cleared.
  Future<(ProviderContainer, Workspace)> ready() async {
    final c = container();
    // Keep the providers the shell watches alive, as the shell would.
    c.listen(resumeRevalidationProvider, (_, _) {});
    c.listen(accessProvider, (_, _) {});
    expect((await c.read(authStateProvider.future))?.user.id, 'u1');
    expect(
      await c.read(workspaceControllerProvider.future),
      isA<ChooseCompany>(),
    );
    final controller = c.read(workspaceControllerProvider.notifier);
    await controller.chooseCompany('firm');
    controller.chooseBranch(1);
    final ws = c.read(currentWorkspaceProvider)!;
    expect(await c.read(accessProvider.future), isNotNull);
    log.clear();
    return (c, ws);
  }

  ResumeRevalidation check(ProviderContainer c) =>
      c.read(resumeRevalidationProvider.notifier);

  /// The app goes to the background and comes back [away] later.
  Future<void> awayFor(ProviderContainer c, Duration away) {
    check(c).backgrounded();
    now = now.add(away);
    return check(c).resumed();
  }

  Future<Object?> write() async {
    try {
      await dio.post<Object?>('/v1/invoices', data: const {'n': 1});
      return null;
    } on DioException catch (error) {
      return error.error;
    }
  }

  group('back after more than 60 s (AC1)', () {
    test('get-session, then the workspace, then route-access, before any '
        'write; writes are paused meanwhile', () async {
      final (c, before) = await ready();
      server.holdSession = Completer<void>();
      final resuming = awayFor(c, const Duration(seconds: 61));
      await pumpEventQueue();

      // Checking: screens refresh, and a write is refused on the device.
      expect(
        c.read(resumeRevalidationProvider).phase,
        RevalidationPhase.checking,
      );
      expect(contexts.writesPaused, isTrue);
      expect(await write(), isA<WritesPaused>());
      expect(server.writes, 0, reason: 'the write never left the device');

      server.holdSession!.complete();
      await resuming;
      expect(log, [
        'auth get-session',
        'GET /api/v1/branch-workspaces',
        'GET /api/v1/workspace-data/route-access',
        'GET /api/v1/auth/get-session',
      ]);
      expect(c.read(resumeRevalidationProvider), RevalidationState.idle);
      expect(contexts.writesPaused, isFalse);
      // The workspace is bound again under a new context generation.
      final after = c.read(currentWorkspaceProvider)!;
      expect(after.generation, greaterThan(before.generation));
      expect(after.generation, contexts.generation);
      expect(after.companyId, before.companyId);
      expect(after.branchId, before.branchId);
      // Writes work again.
      expect(await write(), isNull);
      expect(server.writes, 1);
    });

    test('exactly 60 s or less only re-reads the grants in place', () async {
      final (c, before) = await ready();
      await awayFor(c, const Duration(seconds: 60));
      await c.read(accessProvider.future);
      expect(log, [
        'GET /api/v1/workspace-data/route-access',
        'GET /api/v1/auth/get-session',
      ]);
      expect(contexts.writesPaused, isFalse);
      expect(c.read(currentWorkspaceProvider)!.generation, before.generation);
    });
  });

  group('changed while away (AC2)', () {
    test('changed grants: a new generation, the new grants, and an answer '
        'for the old context is discarded', () async {
      final (c, before) = await ready();
      expect(
        c.read(accessProvider).value!.can(Capability.creditMemoView),
        isTrue,
      );
      // A read that was on its way when the app left.
      server.holdRead = Completer<void>();
      final stale = dio.get<Object?>('/v1/invoices');
      // Cancelled when the context moves on; its answer never reaches a view.
      final discarded = expectLater(
        stale,
        throwsA(
          isA<DioException>().having(
            (e) => e.type,
            'type',
            DioExceptionType.cancel,
          ),
        ),
      );
      await pumpEventQueue();

      // CRD-1: Credit Memos follows the invoice grants.
      server.routes = {'/dashboard'};
      await awayFor(c, const Duration(minutes: 5));
      server.holdRead!.complete();
      await discarded;
      expect(
        c.read(currentWorkspaceProvider)!.generation,
        greaterThan(before.generation),
      );
      final access = c.read(accessProvider).value!;
      expect(access.can(Capability.creditMemoView), isFalse);
      expect(access.can(Capability.invoiceRegisterView), isFalse);
      expect(access.can(Capability.dashboardReportView), isTrue);
    });

    test(
      'the branch is gone: the workspace is closed and chosen again',
      () async {
        final (c, before) = await ready();
        server.branches = [2];
        await awayFor(c, const Duration(minutes: 5));
        await c.read(workspaceControllerProvider.future);
        expect(c.read(currentWorkspaceProvider), isNull);
        expect(contexts.generation, greaterThan(before.generation));
        expect(c.read(resumeRevalidationProvider), RevalidationState.idle);
      },
    );

    test(
      'the session is in another company: the workspace is closed',
      () async {
        final (c, _) = await ready();
        server.active = 'client';
        await awayFor(c, const Duration(minutes: 5));
        await c.read(workspaceControllerProvider.future);
        expect(c.read(currentWorkspaceProvider), isNull);
      },
    );
  });

  test('a revoked session takes the FND-3 revocation path (AC3)', () async {
    final (c, _) = await ready();
    auth.session = null;
    await awayFor(c, const Duration(minutes: 5));
    expect(c.read(authStateProvider).value, isNull);
    expect(auth.revokedCleared, 1, reason: 'clearRevokedSession ran');
    expect(c.read(currentWorkspaceProvider), isNull);
    expect(
      log.where((entry) => entry.contains('branch-workspaces')),
      isEmpty,
      reason: 'no workspace call after the session ended',
    );
    expect(contexts.writesPaused, isFalse);
  });

  group('offline on resume (AC4)', () {
    test(
      'stays signed in and read-only, keeps what it had, sends nothing',
      () async {
        final (c, before) = await ready();
        final grants = c.read(accessProvider).value;
        auth.offline = true;
        server.offline = true;
        await awayFor(c, const Duration(minutes: 5));

        final state = c.read(resumeRevalidationProvider);
        expect(state.phase, RevalidationPhase.unconfirmed);
        expect(state.failure, ViewState.offline);
        expect(c.read(authStateProvider).value, isNotNull, reason: 'P01');
        expect(c.read(currentWorkspaceProvider), same(before));
        expect(c.read(accessProvider).value, same(grants));
        expect(contexts.writesPaused, isTrue);
        expect(await write(), isA<WritesPaused>());
        expect(server.writes, 0, reason: 'nothing is sent or replayed');

        // Online again: Retry confirms access and writes come back.
        auth.offline = false;
        server.offline = false;
        await check(c).revalidate();
        expect(c.read(resumeRevalidationProvider), RevalidationState.idle);
        expect(await write(), isNull);
        expect(
          server.writes,
          1,
          reason: 'only the new write, nothing replayed',
        );
      },
    );

    test('the next resume tries again even after a short absence', () async {
      final (c, _) = await ready();
      auth.offline = true;
      await awayFor(c, const Duration(minutes: 5));
      expect(
        c.read(resumeRevalidationProvider).phase,
        RevalidationPhase.unconfirmed,
      );
      auth.offline = false;
      await awayFor(c, const Duration(seconds: 2));
      expect(c.read(resumeRevalidationProvider), RevalidationState.idle);
    });

    test(
      'a server failure is "failed", not offline, and also read-only',
      () async {
        final (c, _) = await ready();
        server.failBranches = true;
        await awayFor(c, const Duration(minutes: 5));
        final state = c.read(resumeRevalidationProvider);
        expect(state.phase, RevalidationPhase.unconfirmed);
        expect(state.failure, ViewState.failed);
        expect(contexts.writesPaused, isTrue);
      },
    );
  });

  test('signing out ends a pending check and unpauses writes', () async {
    final (c, _) = await ready();
    auth.offline = true;
    await awayFor(c, const Duration(minutes: 5));
    expect(contexts.writesPaused, isTrue);
    await c.read(authStateProvider.notifier).signOut();
    await pumpEventQueue();
    expect(c.read(resumeRevalidationProvider), RevalidationState.idle);
    expect(contexts.writesPaused, isFalse);
  });

  group('screens', () {
    Future<void> pumpShell(
      WidgetTester tester,
      RevalidationState revalidation,
    ) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final facts = AccessFacts(
        allowedRoutes: _routes,
        isReadOnlyWorkspace: false,
        isFirmAdmin: false,
        isAdmin: true,
        workspaceRole: null,
        isClientWorkspace: false,
        hasWorkspace: true,
        concreteBranch: true,
      );
      final c = ProviderContainer(
        overrides: [
          accessProvider.overrideWith(
            (ref) async => Access(facts, computeCapabilities(facts)),
          ),
          sharedPreferencesProvider.overrideWithValue(prefs),
          resumeRevalidationProvider.overrideWith(() => _Fixed(revalidation)),
          // A ready seller (WSP-3 gates issuing on setup readiness).
          setupReadinessProvider.overrideWith(
            (ref) async => parseSetupReadiness({
              'isComplete': true,
              'onboardingFinished': true,
              'requirements': const <String, Object?>{},
              'setupSteps': const {
                'company': true,
                'tax': true,
                'template': true,
              },
              'skippedSteps': const <Object?>[],
            }),
          ),
          currentWorkspaceProvider.overrideWithValue(
            const Workspace(
              userId: 'u1',
              companyId: 'firm',
              companyName: 'Company firm',
              branchId: 1,
              branchName: 'B1',
              canSwitchCompany: false,
              canSwitchBranch: false,
            ),
          ),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: '/invoices',
        routes: [
          ShellRoute(
            builder: (context, state, child) => AppShell(child: child),
            routes: [
              for (final destination in shellDestinations)
                GoRoute(
                  path: destination.path,
                  builder: (context, state) => DestinationPage(destination),
                ),
              GoRoute(
                path: '/more',
                builder: (context, state) => const MoreScreen(),
              ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      await tester.pump();
      await tester.pump();
    }

    FilledButton button(WidgetTester tester, String label) =>
        tester.widget<FilledButton>(
          find.ancestor(
            of: find.text(label),
            matching: find.byType(FilledButton),
          ),
        );

    // Not pumpAndSettle: the refreshing bar never settles.
    Future<void> openMore(WidgetTester tester) async {
      await tester.tap(find.byTooltip('More actions'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
    }

    PopupMenuItem<String> postItem(WidgetTester tester) =>
        tester.widget<PopupMenuItem<String>>(
          find.ancestor(
            of: find.text('Post invoice'),
            matching: find.byType(PopupMenuItem<String>),
          ),
        );

    testWidgets('while checking: refreshing, writes disabled with the reason', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pumpShell(tester, RevalidationState.checking);
      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      expect(find.semantics.byLabel('Refreshing'), findsOne);
      expect(button(tester, 'New invoice').onPressed, isNull);
      // UX-021: Post invoice is in the title's ⋯ menu.
      await openMore(tester);
      expect(postItem(tester).enabled, isFalse);
      expect(find.text(checkingAccessReason), findsNWidgets(2));
      semantics.dispose();
    });

    testWidgets('unconfirmed offline: read-only with the offline notice and '
        'Retry', (tester) async {
      await pumpShell(
        tester,
        const RevalidationState(
          RevalidationPhase.unconfirmed,
          failure: ViewState.offline,
        ),
      );
      expect(find.textContaining('You’re offline'), findsOneWidget);
      expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);
      expect(button(tester, 'New invoice').onPressed, isNull);
      // UX-021: Post invoice is in the title's ⋯ menu.
      await openMore(tester);
      expect(postItem(tester).enabled, isFalse);
      expect(find.text(unconfirmedAccessReason), findsNWidgets(2));
      // The page itself stays (what was loaded earlier), not an error page.
      expect(find.text('Invoices'), findsWidgets);
    });

    testWidgets('the offline notice is announced and Retry works from the '
        'keyboard', (tester) async {
      final semantics = tester.ensureSemantics();
      await pumpShell(
        tester,
        const RevalidationState(
          RevalidationPhase.unconfirmed,
          failure: ViewState.offline,
        ),
      );
      // A live region, so screen readers announce it when it appears.
      final notice = tester.getSemantics(find.textContaining('You’re offline'));
      SemanticsNode? node = notice;
      var live = false;
      while (node != null && !live) {
        live = node.getSemanticsData().flagsCollection.isLiveRegion;
        node = node.parent;
      }
      expect(live, isTrue, reason: 'the notice is a live region');
      expect(
        tester.getSemantics(find.widgetWithText(TextButton, 'Retry')),
        matchesSemantics(
          label: 'Retry',
          isButton: true,
          hasEnabledState: true,
          isEnabled: true,
          isFocusable: true,
          hasTapAction: true,
          hasFocusAction: true,
        ),
      );
      // Tab reaches Retry.
      var reached = false;
      for (var i = 0; i < 30 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        reached =
            focused != null &&
            find
                .descendant(
                  of: find.byElementPredicate((e) => identical(e, focused)),
                  matching: find.text('Retry'),
                )
                .evaluate()
                .isNotEmpty;
      }
      expect(reached, isTrue, reason: 'Tab reaches Retry');
      // Narrow phone width: no overflow.
      expect(tester.takeException(), isNull);
      semantics.dispose();
    });

    testWidgets('confirmed: actions enabled, no notice', (tester) async {
      await pumpShell(tester, RevalidationState.idle);
      expect(button(tester, 'New invoice').onPressed, isNotNull);
      expect(find.textContaining('You’re offline'), findsNothing);
      expect(find.text(checkingAccessReason), findsNothing);
    });
  });

  testWidgets('the lifecycle scope reports background and resume', (
    tester,
  ) async {
    final fake = _Recording();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [resumeRevalidationProvider.overrideWith(() => fake)],
        child: const ResumeRevalidationScope(child: SizedBox()),
      ),
    );
    for (final state in [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
    }
    expect(fake.calls, ['backgrounded', 'backgrounded', 'resumed']);
  });

  test('the app mounts the lifecycle scope above the router', () {
    final app = File('lib/app.dart').readAsStringSync();
    expect(app, contains('ResumeRevalidationScope('));
    expect(
      File('lib/core/navigation/shell/app_shell.dart').readAsStringSync(),
      isNot(contains('AppLifecycleListener')),
      reason: 'one resume handler, not two',
    );
  });
}

class _Fixed extends ResumeRevalidation {
  _Fixed(this._state);

  final RevalidationState _state;

  @override
  RevalidationState build() => _state;
}

class _Recording extends ResumeRevalidation {
  final calls = <String>[];

  @override
  RevalidationState build() => RevalidationState.idle;

  @override
  void backgrounded() => calls.add('backgrounded');

  @override
  Future<void> resumed() async => calls.add('resumed');
}

SessionModel _session() => SessionModel.fromJson({
  'session': {
    'id': 's1',
    'token': 't',
    'userId': 'u1',
    'expiresAt': '2099-01-01T00:00:00.000Z',
  },
  'user': {'id': 'u1', 'name': 'U', 'email': 'u@x.test'},
});

class _FakeAuth implements AuthRepository {
  _FakeAuth(this.log);

  final List<String> log;
  SessionModel? session = _session();
  bool offline = false;
  int revokedCleared = 0;

  @override
  Future<SessionModel?> getSession() async {
    log.add('auth get-session');
    if (offline) throw const SessionCheckFailed();
    return session;
  }

  @override
  Future<void> clearRevokedSession() async => revokedCleared++;

  @override
  Future<void> signOut() async => session = null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Server implements HttpClientAdapter {
  _Server(this.log);

  final List<String> log;
  String active = 'firm';
  List<int> branches = [1, 2];
  Set<String> routes = _routes;
  bool offline = false;
  bool failBranches = false;
  int writes = 0;
  Completer<void>? holdSession;
  Completer<void>? holdRead;

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  Map<String, dynamic> _company(String id, {bool home = false}) => {
    'id': id,
    'name': 'Company $id',
    'tradeName': null,
    'isHome': home,
    'isArchived': false,
    'canEnter': true,
    'invoiceCount': 0,
  };

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    log.add('${options.method} $path');
    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    if (path.endsWith('/client-workspaces')) {
      return _json({
        'canSelectClients': true,
        'homeCompanyId': 'firm',
        'activeCompanyId': null,
        'selectorPolicy': {
          'visible': true,
          'mode': 'firm_admin',
          'activeClientCount': 1,
        },
        'firm': {'id': 'firm', 'name': 'Firm', 'enabled': true},
        'workspaces': [_company('firm', home: true), _company('client')],
      });
    }
    if (path.endsWith('/client-workspaces/switch')) {
      active = (options.data as Map)['companyId'] as String;
      return _json({'companyId': active});
    }
    if (path.endsWith('/branch-workspaces')) {
      if (failBranches) return _json({'message': 'down'}, status: 503);
      return _json({
        'companyId': active,
        'isAdmin': true,
        'assignedBranchId': null,
        'branches': [
          for (final id in branches)
            {
              'id': id,
              'name': 'B$id',
              'code': '0000$id',
              'isHeadOffice': id == 1,
            },
        ],
      });
    }
    if (path.endsWith('/workspace-data/route-access')) {
      return _json({'allowedRoutes': routes.toList()});
    }
    if (path.endsWith('/auth/get-session')) {
      await holdSession?.future;
      return _json(_session().toJson());
    }
    if (options.method == 'POST') {
      writes++;
      return _json({'ok': true}, status: 201);
    }
    await holdRead?.future;
    return _json({'items': []});
  }

  @override
  void close({bool force = false}) {}
}
