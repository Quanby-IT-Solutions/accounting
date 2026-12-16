// Release 2 UI/UX U1 and U2: Back from a More sub-screen returns to More,
// and leaving a form with unsaved input asks first.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _EmptyServer implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async => ResponseBody.fromString(
    jsonEncode({'records': <Object?>[]}),
    200,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );

  @override
  void close({bool force = false}) {}
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

const _facts = AccessFacts(
  allowedRoutes: {
    '/dashboard',
    '/accounting/sales-invoice',
    '/accounting/invoice-setup',
    '/accounting/tax-configuration',
  },
  isReadOnlyWorkspace: false,
  isFirmAdmin: false,
  isAdmin: true,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'Example',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

List<Override> _overrides(SharedPreferences prefs) => [
  dioProvider.overrideWithValue(
    Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
      ..httpClientAdapter = _EmptyServer()
      ..interceptors.add(IdempotencyInterceptor()),
  ),
  accessProvider.overrideWith(
    (ref) async => Access(_facts, computeCapabilities(_facts)),
  ),
  resumeRevalidationProvider.overrideWith(_Idle.new),
  sharedPreferencesProvider.overrideWithValue(prefs),
  currentWorkspaceProvider.overrideWithValue(_workspace),
];

class _Form extends StatefulWidget {
  const _Form();

  @override
  State<_Form> createState() => _FormState();
}

class _FormState extends State<_Form> {
  final _code = TextEditingController();

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: UnsavedChangesGuard(
        dirty: _code.text.isNotEmpty,
        formName: 'tax code',
        child: const BackButton(),
      ),
      title: const Text('Add tax code'),
    ),
    body: TextField(
      controller: _code,
      onChanged: (_) => setState(() {}),
      decoration: const InputDecoration(labelText: 'Code'),
    ),
  );
}

void main() {
  Future<ProviderContainer> pumpForm(WidgetTester tester) async {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(
                  context,
                ).push<void>(MaterialPageRoute(builder: (_) => const _Form())),
                child: const Text('Tax Settings list'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Tax Settings list'));
    await tester.pumpAndSettle();
    return container;
  }

  group('U2 unsaved-changes guard', () {
    testWidgets('a clean form leaves with no prompt', (tester) async {
      await pumpForm(tester);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.text('Tax Settings list'), findsOneWidget);
    });

    testWidgets('← on a dirty form asks; Keep editing keeps the input', (
      tester,
    ) async {
      final container = await pumpForm(tester);
      await tester.enterText(find.byType(TextField), 'VAT12');
      await tester.pumpAndSettle();
      expect(container.read(unsavedChangesProvider), isNotEmpty);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsOneWidget);
      await tester.tap(find.text('Keep editing'));
      await tester.pumpAndSettle();
      expect(find.text('Add tax code'), findsOneWidget);
      expect(find.text('VAT12'), findsOneWidget);
    });

    testWidgets('system Back on a dirty form asks; Discard leaves', (
      tester,
    ) async {
      final container = await pumpForm(tester);
      await tester.enterText(find.byType(TextField), 'VAT12');
      await tester.pumpAndSettle();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsOneWidget);
      await tester.tap(find.text('Discard'));
      await tester.pumpAndSettle();
      expect(find.text('Tax Settings list'), findsOneWidget);
      expect(container.read(unsavedChangesProvider), isEmpty);
    });

    testWidgets('a form a workspace switch discarded leaves quietly', (
      tester,
    ) async {
      final container = await pumpForm(tester);
      await tester.enterText(find.byType(TextField), 'VAT12');
      await tester.pumpAndSettle();
      container.read(unsavedChangesProvider.notifier).discardAll();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.text('Tax Settings list'), findsOneWidget);
    });
  });

  group('U1 More sub-screens sit on a back stack', () {
    testWidgets('Back from a /more/* screen goes to More, not out', (
      tester,
    ) async {
      final more = shellDestinations
          .where((d) => d.path.startsWith('/more/'))
          .toList();
      expect(more.map((d) => d.path), contains('/more/invoice-setup'));
      // The same shape as app_router.dart: sub-screens are children of More.
      final router = GoRouter(
        initialLocation: '/more',
        routes: [
          ShellRoute(
            builder: (context, state, child) => Scaffold(body: child),
            routes: [
              GoRoute(
                path: '/more',
                builder: (context, state) => const Text('More list'),
                routes: [
                  for (final d in more)
                    GoRoute(
                      path: d.path.substring('/more/'.length),
                      builder: (context, state) => Text(d.label),
                    ),
                ],
              ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(MaterialApp.router(routerConfig: router));
      router.go('/more/invoice-setup');
      await tester.pumpAndSettle();
      expect(find.text('Invoice Setup'), findsOneWidget);
      final handled = await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(handled, isTrue);
      expect(find.text('More list'), findsOneWidget);
    });
  });

  group('M1 the shell back arrow steps aside for a pushed form', () {
    Future<GoRouter> pumpShell(WidgetTester tester, String start) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final container = ProviderContainer(overrides: _overrides(prefs));
      addTearDown(container.dispose);
      final forms = ShellFormObserver();
      final router = GoRouter(
        initialLocation: start,
        routes: [
          ShellRoute(
            observers: [forms],
            builder: (context, state, child) =>
                AppShell(formOpen: forms, child: child),
            routes: [
              GoRoute(
                path: '/dashboard',
                builder: (context, state) => const Text('Dashboard page'),
              ),
              GoRoute(
                path: '/invoices',
                builder: (context, state) => const Text('Invoices page'),
              ),
              GoRoute(
                path: '/more',
                builder: (context, state) => const Text('More list'),
                routes: [
                  GoRoute(
                    path: 'invoice-setup',
                    builder: (context, state) => Builder(
                      builder: (context) => TextButton(
                        onPressed: () => Navigator.of(context).push<void>(
                          MaterialPageRoute(
                            builder: (_) => Scaffold(
                              appBar: AppBar(title: const Text('Add form')),
                              body: const Text('form body'),
                            ),
                          ),
                        ),
                        child: const Text('Open form'),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();
      return router;
    }

    testWidgets('only the form\'s own ← shows while a form is open', (
      tester,
    ) async {
      await pumpShell(tester, '/more/invoice-setup');
      // The shell's ← on a More sub-screen.
      expect(find.byType(BackButton), findsOneWidget);
      await tester.tap(find.text('Open form'));
      await tester.pumpAndSettle();
      expect(find.text('Add form'), findsOneWidget);
      // One ← (the form's), not two stacked.
      expect(find.byType(BackButton), findsOneWidget);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      // Back on the sub-screen: the shell's ← returns.
      expect(find.text('Open form'), findsOneWidget);
      expect(find.byType(BackButton), findsOneWidget);
    });

    testWidgets('Back on a tab root goes to the first tab, then exits', (
      tester,
    ) async {
      final router = await pumpShell(tester, '/invoices');
      expect(find.text('Invoices page'), findsOneWidget);
      expect(await tester.binding.handlePopRoute(), isTrue);
      await tester.pumpAndSettle();
      expect(router.routeInformationProvider.value.uri.path, '/dashboard');
      expect(find.text('Dashboard page'), findsOneWidget);
      expect(await tester.binding.handlePopRoute(), isFalse);
    });
  });

  group('M2 a dropdown-only edit counts as unsaved', () {
    testWidgets('the tax code form asks before leaving', (tester) async {
      tester.view.physicalSize = const Size(800, 3000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final container = ProviderContainer(overrides: _overrides(prefs));
      addTearDown(container.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            home: Builder(
              builder: (context) => Scaffold(
                body: TextButton(
                  onPressed: () => Navigator.of(context).push<void>(
                    MaterialPageRoute(builder: (_) => const TaxFormScreen()),
                  ),
                  child: const Text('Tax list'),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Tax list'));
      await tester.pumpAndSettle();

      // Untouched: leaves with no prompt.
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.text('Tax list'), findsOneWidget);

      await tester.tap(find.text('Tax list'));
      await tester.pumpAndSettle();
      // Change only a dropdown: Default Tax Code No -> Yes.
      final dropdown = find.widgetWithText(
        DropdownButtonFormField<String>,
        'Default Tax Code', // RON-409
      );
      await tester.ensureVisible(dropdown);
      await tester.tap(dropdown);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Yes').last);
      await tester.pumpAndSettle();
      expect(container.read(unsavedChangesProvider), isNotEmpty);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsOneWidget);
    });
  });

  group('U1b Back from invoice and credit memo screens', () {
    Future<GoRouter> pumpInvoices(WidgetTester tester, String start) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final container = ProviderContainer(overrides: _overrides(prefs));
      addTearDown(container.dispose);
      final forms = ShellFormObserver();
      // The same nesting as app_router.dart: detail screens are children of
      // their tab, and the register opens one with go.
      final router = GoRouter(
        initialLocation: start,
        routes: [
          ShellRoute(
            observers: [forms],
            builder: (context, state, child) =>
                AppShell(formOpen: forms, child: child),
            routes: [
              GoRoute(
                path: '/dashboard',
                builder: (context, state) => const Text('Dashboard page'),
              ),
              GoRoute(
                path: '/invoices',
                builder: (context, state) => const Text('Invoices list'),
                routes: [
                  GoRoute(
                    path: ':id',
                    builder: (context, state) => const Text('Invoice detail'),
                  ),
                ],
              ),
              GoRoute(
                path: '/credit-memos',
                builder: (context, state) => const Text('Credit memos list'),
                routes: [
                  GoRoute(
                    path: 'invoices/:id',
                    builder: (context, state) => const Text('Credit history'),
                  ),
                ],
              ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();
      return router;
    }

    test('the app registers invoice and credit screens under their tabs', () {
      List<String> paths(List<RouteBase> routes) => [
        for (final r in routes.whereType<GoRoute>()) r.path,
      ];
      expect(
        paths(invoiceChildRoutes),
        containsAll(['new', ':id/edit', ':id']),
      );
      expect(paths(creditMemoChildRoutes), ['invoices/:id']);
      final credit = creditMemoChildRoutes.whereType<GoRoute>().single;
      expect(
        paths(credit.routes),
        containsAll(['request', 'refund', 'memos/:memoId']),
      );
      expect(showsShellBack('/invoices/2'), isTrue);
      expect(showsShellBack('/credit-memos/invoices/2'), isTrue);
      expect(showsShellBack('/invoices'), isFalse);
      expect(showsShellBack('/credit-memos'), isFalse);
    });

    testWidgets('Android Back from an invoice opened with go returns to '
        'the Invoices list, with one back arrow', (tester) async {
      final router = await pumpInvoices(tester, '/invoices');
      expect(find.byType(BackButton), findsNothing);
      router.go('/invoices/2', extra: 'buyer');
      await tester.pumpAndSettle();
      expect(find.text('Invoice detail'), findsOneWidget);
      expect(find.byType(BackButton), findsOneWidget);
      expect(await tester.binding.handlePopRoute(), isTrue);
      await tester.pumpAndSettle();
      expect(find.text('Invoices list'), findsOneWidget);
    });

    testWidgets('the invoice detail back arrow returns to the list', (
      tester,
    ) async {
      await pumpInvoices(tester, '/invoices');
      await tester.tap(find.text('Invoices list'));
      final router = GoRouter.of(tester.element(find.text('Invoices list')));
      router.go('/invoices/2');
      await tester.pumpAndSettle();
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text('Invoices list'), findsOneWidget);
    });

    testWidgets('a deep link to a credit memo history goes back to '
        'Credit Memos', (tester) async {
      await pumpInvoices(tester, '/credit-memos/invoices/2');
      expect(find.text('Credit history'), findsOneWidget);
      expect(find.byType(BackButton), findsOneWidget);
      expect(await tester.binding.handlePopRoute(), isTrue);
      await tester.pumpAndSettle();
      expect(find.text('Credit memos list'), findsOneWidget);
    });
  });
}
