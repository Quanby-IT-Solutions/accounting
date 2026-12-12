// R3-F1 (DLV-4 AC4): a scan link that launches the app keeps its destination
// through the session check, sign-in and workspace selection.
import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/change_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/auth/presentation/screens/reset_password_screen.dart';
import 'package:mobile/features/delivery/presentation/public_buyer_invoice_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/workspace/data/branch_preference_store.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/workspace/presentation/screens/workspace_screen.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _host = 'invoices.example.test';
const _scan = '/accounting/sales-invoice/scan/106';
const _scanUrl = 'https://$_host$_scan';
const _detail = '/invoices/106';
const _buyerToken = 'Zk3pQ9rT2vW8xY1aB4cD6eF0gH5jK7mN9pR2sT4uV6w';

final _loginWithScan = Uri(
  path: '/login',
  queryParameters: {'from': _scan},
).toString();

const _session = SessionModel(
  session: SessionData(token: 'synthetic'),
  user: UserModel(id: 'u1', name: 'User', email: 'u@example.test'),
);
const _mustChange = SessionModel(
  session: SessionData(token: 'synthetic'),
  user: UserModel(
    id: 'u1',
    name: 'User',
    email: 'u@example.test',
    mustChangePassword: true,
  ),
);

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {'/accounting/sales-invoice', '/dashboard'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

/// The launch's session check stays unanswered until the test answers it.
class _Auth implements AuthRepository {
  final launch = Completer<SessionModel?>();
  SessionModel? _current;
  var signInSession = _session;
  var _launched = false;

  void answer(SessionModel? session) {
    _current = session;
    launch.complete(session);
  }

  @override
  Future<SessionModel?> getSession() {
    if (_launched) return Future.value(_current);
    _launched = true;
    return launch.future;
  }

  @override
  Future<SignInStep> beginSignIn({
    required String email,
    required String password,
    bool rememberMe = true,
  }) async => SignedIn(_current = signInSession);

  @override
  Future<void> changeRequiredPassword({
    required String userId,
    required String currentPassword,
    required String newPassword,
    String? initiatedBy,
  }) async => _current = _session;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// One company; [branches] of more than one asks the administrator to choose.
class _Server implements HttpClientAdapter {
  List<int> branches = [1];

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    if (path.endsWith('/client-workspaces')) {
      return _json({
        'canSelectClients': false,
        'homeCompanyId': 'home',
        'activeCompanyId': 'home',
        'selectorPolicy': {
          'visible': false,
          'mode': 'hidden',
          'activeClientCount': 0,
        },
        'firm': null,
        'workspaces': [
          {
            'id': 'home',
            'name': 'Company home',
            'tradeName': null,
            'isHome': true,
            'isArchived': false,
            'canEnter': true,
          },
        ],
      });
    }
    if (path.endsWith('/branch-workspaces')) {
      return _json({
        'companyId': 'home',
        'isAdmin': true,
        'assignedBranchId': null,
        'branches': [
          for (final id in branches)
            {
              'id': id,
              'name': 'Branch $id',
              'code': id.toString().padLeft(5, '0'),
              'isHeadOffice': id == branches.first,
            },
        ],
      });
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  late _Auth auth;
  late _Server server;
  late ProviderContainer container;
  late GoRouter router;

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    server = _Server();
  });

  Future<void> settle(WidgetTester tester) async {
    // Not pumpAndSettle: the startup and loading spinners never settle.
    for (var i = 0; i < 20; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
  }

  String location() =>
      router.routerDelegate.currentConfiguration.uri.toString();

  /// A cold start from [link], with the session check still unanswered.
  Future<void> launch(WidgetTester tester, String link) async {
    SharedPreferences.setMockInitialValues({});
    final preferences = await SharedPreferences.getInstance();
    tester.view.physicalSize = const Size(800, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    tester.platformDispatcher.defaultRouteNameTestValue = link;
    addTearDown(tester.platformDispatcher.clearDefaultRouteNameTestValue);
    // Built here: its completer must belong to the test's fake-async zone.
    auth = _Auth();
    container = ProviderContainer(
      retry: (_, _) => null,
      overrides: [
        sharedPreferencesProvider.overrideWithValue(preferences),
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        workspaceInterceptorProvider.overrideWithValue(WorkspaceInterceptor()),
        contextGenerationInterceptorProvider.overrideWithValue(
          ContextGenerationInterceptor(),
        ),
        authRepositoryProvider.overrideWithValue(auth),
        branchPreferenceStoreProvider.overrideWithValue(
          BranchPreferenceStore.memory(),
        ),
        appLinkHostsProvider.overrideWithValue({_host}),
        accessProvider.overrideWith(
          (ref) async =>
              ref.watch(currentWorkspaceProvider) == null ? null : _access(),
        ),
      ],
    );
    addTearDown(container.dispose);
    // Listened to, as `app.dart` watches it: an unlistened provider is paused
    // and would miss later session changes.
    router = container.listen(appRouterProvider, (_, _) {}).read();
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await settle(tester);
  }

  Future<void> answer(WidgetTester tester, SessionModel? session) async {
    auth.answer(session);
    await settle(tester);
  }

  Future<void> signIn(WidgetTester tester) async {
    unawaited(
      container
          .read(authStateProvider.notifier)
          .beginSignIn(email: 'u@example.test', password: 'synthetic'),
    );
    await settle(tester);
  }

  void expectScanDetail(WidgetTester tester) {
    expect(location(), _detail);
    expect(
      tester.widget<InvoiceDetailScreen>(find.byType(InvoiceDetailScreen)).id,
      106,
    );
  }

  for (final (name, link) in [
    ('external link', _scanUrl),
    ('external link with a query and fragment', '$_scanUrl?branchId=9#x'),
    ('in-app path', _scan),
  ]) {
    testWidgets('signed in, $name: waits on startup with the scan path, then '
        'opens the invoice', (tester) async {
      await launch(tester, link);
      expect(
        location(),
        Uri(path: '/startup', queryParameters: {'from': _scan}).toString(),
      );
      await answer(tester, _session);
      expectScanDetail(tester);
    });

    testWidgets('signed out, $name: sign-in remembers the scan path, then '
        'opens the invoice', (tester) async {
      await launch(tester, link);
      await answer(tester, null);
      expect(location(), _loginWithScan);
      expect(find.byType(LoginScreen), findsOneWidget);
      await signIn(tester);
      expectScanDetail(tester);
    });
  }

  testWidgets('a branch still to choose: the scan path is kept through the '
      'workspace screen', (tester) async {
    server.branches = [1, 2];
    await launch(tester, _scanUrl);
    await answer(tester, _session);
    expect(
      location(),
      Uri(path: '/workspace', queryParameters: {'from': _scan}).toString(),
    );
    expect(find.byType(WorkspaceScreen), findsOneWidget);
    container.read(workspaceControllerProvider.notifier).chooseBranch(1);
    await settle(tester);
    expectScanDetail(tester);
  });

  testWidgets('a required password change after sign-in keeps the scan path', (
    tester,
  ) async {
    await launch(tester, _scanUrl);
    auth.signInSession = _mustChange;
    await answer(tester, null);
    await signIn(tester);
    expect(
      location(),
      Uri(
        path: '/change-password',
        queryParameters: {'from': _scan},
      ).toString(),
    );
    expect(find.byType(ChangePasswordScreen), findsOneWidget);
    unawaited(
      container
          .read(authStateProvider.notifier)
          .completeRequiredPasswordChange(
            currentPassword: 'synthetic',
            newPassword: 'synthetic-new',
          ),
    );
    await settle(tester);
    expectScanDetail(tester);
  });

  testWidgets('a buyer link at cold start still opens the buyer view, before '
      'and after the session answers', (tester) async {
    await launch(tester, 'https://$_host/buyer-invoice/$_buyerToken');
    expect(location(), '/buyer-invoice/$_buyerToken');
    expect(find.byType(PublicBuyerInvoiceScreen), findsOneWidget);
    await answer(tester, null);
    expect(location(), '/buyer-invoice/$_buyerToken');
  });

  testWidgets('a reset-password link at cold start still opens its screen', (
    tester,
  ) async {
    await launch(
      tester,
      'https://$_host/reset-password?email=a%40x.test&token=t',
    );
    expect(find.byType(ResetPasswordScreen), findsOneWidget);
    await answer(tester, null);
    expect(find.byType(ResetPasswordScreen), findsOneWidget);
  });

  for (final (name, link) in [
    ('no link', '/'),
    ('an ignored link', 'https://evil.test$_scan'),
    ('a malformed scan link', '${_scanUrl}x'),
  ]) {
    testWidgets('$name: startup carries nothing, then sign-in as before', (
      tester,
    ) async {
      await launch(tester, link);
      expect(location(), '/startup');
      await answer(tester, null);
      expect(location(), '/login');
    });

    testWidgets('$name: startup carries nothing, then home as before', (
      tester,
    ) async {
      await launch(tester, link);
      await answer(tester, _session);
      await settle(tester);
      // The shell moves home on to the first tab, as before.
      expect(location(), '/dashboard');
      expect(find.byType(InvoiceDetailScreen), findsNothing);
    });
  }

  for (final from in [
    '//evil.test$_scan',
    'https://evil.test$_scan',
    '/accounting/sales-invoice/scan/abc',
    '/buyer-invoice/$_buyerToken',
  ]) {
    testWidgets('an unsafe from ($from) is dropped when startup is left', (
      tester,
    ) async {
      await launch(
        tester,
        Uri(path: '/startup', queryParameters: {'from': from}).toString(),
      );
      await answer(tester, null);
      expect(location(), '/login');
    });
  }
}
