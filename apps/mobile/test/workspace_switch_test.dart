// WSP-1: switching seller and branch with stale-response protection.
import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/secure_cookie_storage.dart';
import 'package:mobile/services/api/session_interceptor.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:cookie_jar/cookie_jar.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/data/branch_preference_store.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/workspace/presentation/widgets/workspace_banner.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';

class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);

  Future<ResponseBody> Function(RequestOptions options) handler;
  final requests = <RequestOptions>[];

  /// Waits until [path] has reached the server.
  Future<void> reached(String path) async {
    while (!requests.any((r) => r.uri.path.endsWith(path))) {
      await Future<void>.delayed(const Duration(milliseconds: 1));
    }
  }

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final answer = handler(options);
    if (cancelFuture == null) return answer;
    return Future.any([
      answer,
      cancelFuture.then<ResponseBody>(
        (_) => throw DioException.requestCancelled(
          requestOptions: options,
          reason: 'cancelled',
        ),
      ),
    ]);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _json(Object? body, {int status = 200}) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

Map<String, dynamic> _company(String id, {bool isHome = false, int? count}) => {
  'id': id,
  'name': 'Company $id',
  'tradeName': null,
  'isHome': isHome,
  'isArchived': false,
  'canEnter': true,
  'invoiceCount': ?count,
};

Map<String, dynamic> _firmCompanies() => {
  'canSelectClients': true,
  'homeCompanyId': 'firm',
  'activeCompanyId': null,
  'selectorPolicy': {
    'visible': true,
    'mode': 'firm_admin',
    'activeClientCount': 1,
  },
  'firm': {'id': 'firm', 'name': 'The Firm', 'enabled': true},
  'workspaces': [
    _company('firm', isHome: true, count: 12),
    _company('client', count: 1),
  ],
};

Map<String, dynamic> _staffCompanies() => {
  'canSelectClients': false,
  'homeCompanyId': 'home',
  'activeCompanyId': 'home',
  'selectorPolicy': {
    'visible': false,
    'mode': 'hidden',
    'activeClientCount': 0,
  },
  'firm': null,
  'workspaces': [_company('home', isHome: true)],
};

Map<String, dynamic> _branches(
  String companyId, {
  bool isAdmin = true,
  int? assigned,
  List<int> ids = const [1, 2],
}) => {
  'companyId': companyId,
  'isAdmin': isAdmin,
  'assignedBranchId': assigned,
  'branches': [
    for (final id in ids)
      {
        'id': id,
        'name': 'Branch $id',
        'code': id.toString().padLeft(5, '0'),
        'isHeadOffice': id == ids.first,
      },
  ],
};

const _user = UserModel(id: 'u1', name: 'User', email: 'u@example.test');

void main() {
  group('ContextGenerationInterceptor', () {
    late ContextGenerationInterceptor generation;
    late _StubAdapter adapter;
    late Dio dio;

    setUp(() {
      generation = ContextGenerationInterceptor();
      adapter = _StubAdapter((_) async => _json({'ok': true}));
      dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
        ..httpClientAdapter = adapter
        ..interceptors.add(generation);
    });

    test('an answer for the current context passes', () async {
      final response = await dio.get<Object?>('/v1/invoices');
      expect(response.data, {'ok': true});
    });

    test(
      'an answer that arrives after the context moved on is discarded',
      () async {
        final answer = Completer<ResponseBody>();
        adapter.handler = (_) => answer.future;
        final late = dio.get<Object?>('/v1/invoices');
        await adapter.reached('/v1/invoices');
        generation.advance();
        answer.complete(_json({'company': 'old'}));
        await expectLater(
          late,
          throwsA(
            isA<DioException>()
                .having((e) => e.type, 'type', DioExceptionType.cancel)
                .having((e) => e.error, 'error', isA<StaleContextResponse>())
                .having((e) => e.response, 'response', isNull),
          ),
        );
      },
    );

    test('a late failure for an old context is discarded too', () async {
      final answer = Completer<ResponseBody>();
      adapter.handler = (_) => answer.future;
      final late = dio.get<Object?>('/v1/invoices');
      await adapter.reached('/v1/invoices');
      generation.advance();
      answer.complete(_json({'message': 'boom'}, status: 500));
      await expectLater(
        late,
        throwsA(
          isA<DioException>().having(
            (e) => e.error,
            'error',
            isA<StaleContextResponse>(),
          ),
        ),
      );
    });

    test('a write answered after the switch is unconfirmed, not cancelled '
        '(P08: it may have been applied)', () async {
      final answer = Completer<ResponseBody>();
      adapter.handler = (_) => answer.future;
      final write = dio.post<Object?>('/v1/invoices', data: {'n': 1});
      await adapter.reached('/v1/invoices');
      generation.advance();
      answer.complete(_json({'id': 7}, status: 201));
      final error = await write.then<Object?>(
        (value) => value,
        onError: (Object e) => e,
      );
      expect(
        error,
        isA<DioException>()
            .having((e) => e.type, 'type', DioExceptionType.unknown)
            .having(
              (e) => (e.error! as StaleContextResponse).unconfirmed,
              'unconfirmed',
              isTrue,
            )
            .having((e) => e.response, 'response', isNull),
      );
      expect(viewStateForError(error), ViewState.unconfirmed);
    });

    test('a stale read is a plain cancellation, never unconfirmed', () async {
      final answer = Completer<ResponseBody>();
      adapter.handler = (_) => answer.future;
      final read = dio.get<Object?>('/v1/invoices');
      await adapter.reached('/v1/invoices');
      generation.advance();
      answer.complete(_json({'id': 7}));
      final error = await read.then<Object?>(
        (value) => value,
        onError: (Object e) => e,
      );
      expect(
        (error! as DioException).error,
        isA<StaleContextResponse>().having(
          (e) => e.unconfirmed,
          'unconfirmed',
          isFalse,
        ),
      );
      expect(viewStateForError(error), isNot(ViewState.unconfirmed));
    });

    test('auth calls are not workspace data and are never discarded', () async {
      final answer = Completer<ResponseBody>();
      adapter.handler = (_) => answer.future;
      final session = dio.get<Object?>('/v1/auth/get-session');
      await adapter.reached('/v1/auth/get-session');
      generation.advance();
      answer.complete(_json({'session': null}));
      expect((await session).data, {'session': null});
    });
  });

  test('a stale 401 still reports the revoked session (session interceptor '
      'runs before the generation check)', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final generation = ContextGenerationInterceptor();
    final session = SessionInterceptor();
    var revoked = 0;
    session.onRevoked = () => revoked++;
    final dio = await createDio(
      SecureStorageService(),
      cookieJar: PersistCookieJar(storage: SecureCookieStorage()),
      contextGenerationInterceptor: generation,
      sessionInterceptor: session,
    );
    final adapter = _StubAdapter((_) async => _json({}, status: 401));
    final answer = Completer<ResponseBody>();
    adapter.handler = (_) => answer.future;
    dio.httpClientAdapter = adapter;
    final call = dio.get<Object?>('/v1/invoices');
    await adapter.reached('/v1/invoices');
    generation.advance();
    answer.complete(_json({'message': 'Unauthorized'}, status: 401));
    await call.then<Object?>((value) => value, onError: (Object e) => e);
    expect(revoked, 1);
  });

  group('seller directory', () {
    test('reads invoice counts, and rejects a malformed one', () {
      final directory = ClientWorkspaceDirectory.fromJson(_firmCompanies());
      expect(directory.byId('firm')?.invoiceCount, 12);
      expect(directory.byId('client')?.invoiceCount, 1);
      expect(
        ClientWorkspace.fromJson(_company('old')).invoiceCount,
        isNull,
        reason: 'older servers send no count',
      );
      expect(
        () => ClientWorkspace.fromJson({..._company('x'), 'invoiceCount': -1}),
        throwsA(isA<WorkspaceUnverified>()),
      );
      expect(
        () => ClientWorkspace.fromJson({..._company('x'), 'invoiceCount': '3'}),
        throwsA(isA<WorkspaceUnverified>()),
      );
    });
  });

  group('switching', () {
    late _StubAdapter adapter;
    late WorkspaceInterceptor workspace;
    late ContextGenerationInterceptor generation;
    late BranchPreferenceStore preferences;
    late Dio dio;
    late List<Object?> switches;

    ProviderContainer container() {
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(dio),
          workspaceInterceptorProvider.overrideWithValue(workspace),
          contextGenerationInterceptorProvider.overrideWithValue(generation),
          branchPreferenceStoreProvider.overrideWithValue(preferences),
          currentUserProvider.overrideWithValue(_user),
        ],
      );
      addTearDown(c.dispose);
      return c;
    }

    /// The firm's server: the session's company moves only on a switch.
    void firmServer({
      bool refuseSwitch = false,
      bool clientBranchless = false,
    }) {
      var active = 'firm';
      adapter.handler = (options) async {
        final path = options.uri.path;
        if (path.endsWith('/client-workspaces')) return _json(_firmCompanies());
        if (path.endsWith('/client-workspaces/switch')) {
          switches.add(options.data);
          if (refuseSwitch) {
            return _json({
              'success': false,
              'error': {
                'code': 'FORBIDDEN',
                'message': 'You do not have access to this client workspace.',
              },
            }, status: 403);
          }
          active = (options.data as Map)['companyId'] as String;
          return _json({'companyId': active, 'redirectTo': '/dashboard'});
        }
        if (path.endsWith('/branch-workspaces')) {
          return _json(
            _branches(
              active,
              ids: active == 'firm'
                  ? [1, 2]
                  : (clientBranchless ? <int>[] : [5, 6]),
            ),
          );
        }
        return _json({'ok': true});
      };
    }

    /// Signs the firm administrator into the firm's branch 1.
    Future<(ProviderContainer, Workspace)> readyInFirm() async {
      final c = container();
      expect(
        await c.read(workspaceControllerProvider.future),
        isA<ChooseCompany>(),
      );
      final controller = c.read(workspaceControllerProvider.notifier);
      await controller.chooseCompany('firm');
      controller.chooseBranch(1);
      final ready = c.read(currentWorkspaceProvider)!;
      expect(ready.companyId, 'firm');
      expect(ready.branchId, 1);
      expect(ready.canSwitchCompany, isTrue);
      return (c, ready);
    }

    setUp(() {
      workspace = WorkspaceInterceptor();
      generation = ContextGenerationInterceptor();
      preferences = BranchPreferenceStore.memory();
      switches = [];
      adapter = _StubAdapter((_) async => _json({}, status: 404));
      dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
        ..httpClientAdapter = adapter
        ..interceptors.add(workspace)
        ..interceptors.add(generation);
    });

    test('the switcher lists only the authorized sellers with invoice counts '
        'and this company\'s branches', () async {
      firmServer();
      final (c, _) = await readyInFirm();
      final options = await c
          .read(workspaceControllerProvider.notifier)
          .loadSwitchOptions();
      expect(options.companies.map((x) => (x.id, x.invoiceCount)), [
        ('firm', 12),
        ('client', 1),
      ]);
      expect(options.branches?.branches.map((b) => b.id), [1, 2]);
      expect(options.offersAllBranches, isTrue);
    });

    test('a seller switch moves the server session, starts a new generation '
        'and asks for the new company\'s branch', () async {
      firmServer();
      final (c, before) = await readyInFirm();
      final controller = c.read(workspaceControllerProvider.notifier);

      final outcome = await controller.switchTo('client');
      expect(outcome, SwitchOutcome.chooseBranch);
      expect(switches, [
        {'companyId': 'client'},
      ]);
      final step = c.read(workspaceControllerProvider).value;
      expect(step, isA<ChooseBranch>());
      // No saved choice yet: the unique head office is preselected (P04).
      expect((step as ChooseBranch).preselected, 5);

      controller.chooseBranch(6);
      final after = c.read(currentWorkspaceProvider)!;
      expect(after.companyId, 'client');
      expect(after.branchId, 6);
      expect(after.generation, greaterThan(before.generation));
      expect(workspace.headers?.companyId, 'client');
      expect(workspace.headers?.branch, '6');
    });

    test('the saved branch is used on the way back, without asking', () async {
      firmServer();
      final (c, _) = await readyInFirm();
      final controller = c.read(workspaceControllerProvider.notifier);
      await controller.switchTo('client');
      controller.chooseBranch(6);

      expect(await controller.switchTo('firm'), SwitchOutcome.switched);
      expect(c.read(currentWorkspaceProvider)?.branchId, 1);
      expect(await controller.switchTo('client'), SwitchOutcome.switched);
      expect(c.read(currentWorkspaceProvider)?.branchId, 6);
    });

    test(
      'a saved "All branches" choice is kept, and reads as reporting',
      () async {
        firmServer();
        final (c, _) = await readyInFirm();
        final controller = c.read(workspaceControllerProvider.notifier);
        expect(
          await controller.switchTo('firm', allBranches: true),
          SwitchOutcome.switched,
        );
        final all = c.read(currentWorkspaceProvider)!;
        expect(all.branchId, isNull);
        expect(all.canIssue, isFalse);
        expect(all.branchBannerLabel, 'All branches (reporting)');
        expect(workspace.headers?.branch, 'all');
        expect(switches, isEmpty, reason: 'same company: no server switch');
        expect(preferences.read('u1', 'firm'), isA<PreferredAllBranches>());
      },
    );

    test(
      'a switch cancels what is in flight and discards late answers',
      () async {
        firmServer();
        final (c, before) = await readyInFirm();
        final slow = Completer<ResponseBody>();
        final ownToken = Completer<ResponseBody>();
        final base = adapter.handler;
        adapter.handler = (options) {
          if (options.uri.path.endsWith('/v1/slow')) return slow.future;
          if (options.uri.path.endsWith('/v1/own-token')) {
            return ownToken.future;
          }
          return base(options);
        };
        final inFlight = dio.get<Object?>('/v1/slow');
        // A request with its own cancel token is not cancelled by the switch;
        // its late answer is still discarded.
        final notCancelled = dio.get<Object?>(
          '/v1/own-token',
          cancelToken: CancelToken(),
        );
        await adapter.reached('/v1/slow');
        await adapter.reached('/v1/own-token');
        for (final path in ['/v1/slow', '/v1/own-token']) {
          final sent = adapter.requests.lastWhere(
            (r) => r.uri.path.endsWith(path),
          );
          expect(sent.headers['x-workspace-company-id'], 'firm');
        }

        final switching = c
            .read(workspaceControllerProvider.notifier)
            .switchTo('firm', branchId: 2);
        await expectLater(
          inFlight,
          throwsA(
            isA<DioException>().having(
              (e) => e.type,
              'type',
              DioExceptionType.cancel,
            ),
          ),
        );
        expect(await switching, SwitchOutcome.switched);
        ownToken.complete(_json({'company': 'firm', 'branch': 1}));
        await expectLater(
          notCancelled,
          throwsA(
            isA<DioException>().having(
              (e) => e.error,
              'error',
              isA<StaleContextResponse>(),
            ),
          ),
        );
        final after = c.read(currentWorkspaceProvider)!;
        expect(after.branchId, 2);
        expect(after.generation, greaterThan(before.generation));
        expect(generation.generation, after.generation);
      },
    );

    test('during a switch screens see no workspace, but the user stays '
        'where they are', () async {
      firmServer();
      final (c, before) = await readyInFirm();
      final answer = Completer<void>();
      final base = adapter.handler;
      adapter.handler = (options) =>
          options.uri.path.endsWith('/client-workspaces/switch')
          ? answer.future.then((_) => base(options))
          : base(options);
      final switching = c
          .read(workspaceControllerProvider.notifier)
          .switchTo('client');
      await adapter.reached('/client-workspaces/switch');
      final state = c.read(workspaceControllerProvider);
      expect(state.value, isA<SwitchingWorkspace>());
      expect((state.value as SwitchingWorkspace).from.companyId, 'firm');
      // P03: nothing from the old workspace is offered to screens.
      expect(c.read(currentWorkspaceProvider), isNull);
      expect(workspace.headers, isNull);
      // The router keeps the user in place (no trip to the selection screen).
      expect(workspaceRoutable(state), isTrue);
      answer.complete();
      expect(await switching, SwitchOutcome.chooseBranch);
      expect(before.companyId, 'firm');
    });

    test('a seller with no branch yet: the server session goes back and the '
        'app stays where it was', () async {
      firmServer(clientBranchless: true);
      final (c, before) = await readyInFirm();
      final outcome = await c
          .read(workspaceControllerProvider.notifier)
          .switchTo('client');
      expect(outcome, SwitchOutcome.noBranch);
      // There and back: the server session ends where it started.
      expect(switches, [
        {'companyId': 'client'},
        {'companyId': 'firm'},
      ]);
      final after = c.read(currentWorkspaceProvider)!;
      expect(after.companyId, 'firm');
      expect(after.branchId, before.branchId);
      expect(after.generation, greaterThan(before.generation));
      expect(workspace.headers?.companyId, 'firm');
      expect(c.read(workspaceControllerProvider).hasError, isFalse);
    });

    test('a refused switch (403) keeps the workspace the app had', () async {
      firmServer(refuseSwitch: true);
      final (c, before) = await readyInFirm();
      final outcome = await c
          .read(workspaceControllerProvider.notifier)
          .switchTo('client');
      expect(outcome, SwitchOutcome.denied);
      expect(switches, [
        {'companyId': 'client'},
      ]);
      final after = c.read(currentWorkspaceProvider)!;
      expect(after.companyId, before.companyId);
      expect(after.branchId, before.branchId);
      // Still a fresh generation: anything sent before the attempt stays
      // discarded.
      expect(after.generation, greaterThan(before.generation));
      expect(workspace.headers?.companyId, 'firm');
      expect(workspace.headers?.branch, '1');
      final response = await dio.get<Object?>('/v1/invoices');
      expect(response.requestOptions.headers['x-workspace-company-id'], 'firm');
    });

    test(
      'staff stay in their assigned branch: no switch is offered or sent',
      () async {
        adapter.handler = (options) async =>
            options.uri.path.endsWith('/client-workspaces')
            ? _json(_staffCompanies())
            : _json(_branches('home', isAdmin: false, assigned: 3, ids: [3]));
        final c = container();
        final step = await c.read(workspaceControllerProvider.future);
        final staff = (step as WorkspaceReady).workspace;
        expect(staff.branchId, 3);
        expect(staff.canSwitch, isFalse);
        final controller = c.read(workspaceControllerProvider.notifier);
        expect(await controller.switchTo('client'), SwitchOutcome.denied);
        expect(
          adapter.requests.where((r) => r.uri.path.contains('switch')),
          isEmpty,
        );
        expect(c.read(currentWorkspaceProvider)?.companyId, 'home');
        final options = await controller.loadSwitchOptions();
        expect(options.companies, isEmpty);
        expect(options.branches, isNull);
      },
    );
  });

  group('banner and confirmation', () {
    Workspace ws({int? branchId = 1, bool canSwitch = true}) => Workspace(
      userId: 'u1',
      companyId: 'c1',
      companyName: 'North Trading',
      branchId: branchId,
      branchName: branchId == null ? 'All branches' : '00001 · Main',
      canSwitchCompany: canSwitch,
      canSwitchBranch: canSwitch,
    );

    Access access({bool firmAdmin = true}) {
      final facts = AccessFacts(
        allowedRoutes: const {'/dashboard'},
        isReadOnlyWorkspace: false,
        isFirmAdmin: firmAdmin,
        isAdmin: true,
        workspaceRole: null,
        isClientWorkspace: false,
        hasWorkspace: true,
        concreteBranch: true,
      );
      return Access(facts, computeCapabilities(facts));
    }

    Future<ProviderContainer> pump(
      WidgetTester tester,
      Workspace workspace, {
      Access? granted,
    }) async {
      final c = ProviderContainer(
        overrides: [
          currentWorkspaceProvider.overrideWithValue(workspace),
          accessProvider.overrideWith((ref) async => granted ?? access()),
        ],
      );
      addTearDown(c.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: const MaterialApp(
            home: Scaffold(body: Column(children: [WorkspaceBanner()])),
          ),
        ),
      );
      await tester.pumpAndSettle();
      return c;
    }

    testWidgets('shows the seller and branch, with a switch for a firm '
        'administrator', (tester) async {
      await pump(tester, ws());
      expect(find.text('North Trading'), findsOneWidget);
      expect(find.text('00001 · Main'), findsOneWidget);
      expect(find.bySemanticsLabel('Switch workspace'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Workspace: North Trading, 00001 · Main'),
        findsOneWidget,
      );
    });

    testWidgets('"All branches" reads "All branches (reporting)"', (
      tester,
    ) async {
      await pump(tester, ws(branchId: null));
      expect(find.text('All branches (reporting)'), findsOneWidget);
    });

    testWidgets('long names fit a 320-point phone without overflow', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await pump(
        tester,
        Workspace(
          userId: 'u1',
          companyId: 'c1',
          companyName: 'A Very Long Registered Seller Name Incorporated ' * 3,
          branchId: 1,
          branchName: '00001 · An Equally Long Branch Name Downtown ' * 3,
          canSwitchCompany: true,
          canSwitchBranch: true,
        ),
      );
      expect(tester.takeException(), isNull);
      expect(find.text('Switch'), findsOneWidget);
      expect(tester.getSize(find.byType(WorkspaceBanner)).width, 320);
      // The switch button keeps a 48-point target.
      expect(
        tester.getSize(find.widgetWithText(TextButton, 'Switch')).height,
        greaterThanOrEqualTo(48),
      );
    });

    testWidgets('staff get the banner but no switch', (tester) async {
      await pump(tester, ws(canSwitch: false));
      expect(find.text('North Trading'), findsOneWidget);
      expect(find.text('Switch'), findsNothing);
    });

    testWidgets('without workspace.company.switch the seller choice is not '
        'offered', (tester) async {
      final c = await pump(
        tester,
        ws().rebound(0),
        granted: access(firmAdmin: false),
      );
      late ({bool company, bool branch, bool any}) choices;
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp(
            home: Consumer(
              builder: (context, ref, _) {
                choices = switchChoices(ref, ws());
                return const SizedBox();
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(choices.company, isFalse);
      expect(choices.branch, isTrue);
    });

    Future<bool?> confirm(WidgetTester tester, ProviderContainer c) async {
      bool? result;
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp(
            home: Consumer(
              builder: (context, ref, _) => TextButton(
                onPressed: () async => result = await confirmWorkspaceSwitch(
                  context,
                  ref,
                  'Client Co',
                ),
                child: const Text('go'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('go'));
      await tester.pumpAndSettle();
      return result;
    }

    testWidgets('a switch asks first and keeps unsaved forms on cancel', (
      tester,
    ) async {
      final c = ProviderContainer();
      addTearDown(c.dispose);
      final form = Object();
      c.read(unsavedChangesProvider.notifier).mark(form);
      await confirm(tester, c);
      expect(find.text('Switch to Client Co?'), findsOneWidget);
      expect(find.textContaining('You have unsaved changes'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(c.read(unsavedChangesProvider), contains(form));
    });

    testWidgets('confirming discards unsaved forms', (tester) async {
      final c = ProviderContainer();
      addTearDown(c.dispose);
      c.read(unsavedChangesProvider.notifier).mark(Object());
      await confirm(tester, c);
      await tester.tap(find.text('Discard and switch'));
      await tester.pumpAndSettle();
      expect(c.read(unsavedChangesProvider), isEmpty);
    });

    testWidgets('with nothing unsaved it only asks to switch', (tester) async {
      final c = ProviderContainer();
      addTearDown(c.dispose);
      await confirm(tester, c);
      expect(find.textContaining('unsaved'), findsNothing);
      expect(find.widgetWithText(FilledButton, 'Switch'), findsOneWidget);
    });
  });
}
