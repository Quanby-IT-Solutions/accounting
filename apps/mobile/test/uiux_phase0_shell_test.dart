// UI/UX phase 0: the floating pill nav, the compact header and the tab-root
// title (all-pages spec 2.1, 2.2). Behaviour stays as before.
import 'dart:convert';
import 'dart:ui' show ImageFilter;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/navigation/shell/floating_pill_nav.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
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
    '/accounting/credit-memo',
    '/accounting/pos-terminals',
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
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

GoRouter _router(String start) {
  final forms = ShellFormObserver();
  return GoRouter(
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
            routes: [
              GoRoute(
                path: 'new',
                builder: (context, state) => const Text('Editor page'),
              ),
              GoRoute(
                path: ':id',
                builder: (context, state) => const Text('Invoice detail page'),
              ),
            ],
          ),
          GoRoute(
            path: '/credit-memos',
            builder: (context, state) => const Text('Credit memos page'),
          ),
          GoRoute(
            path: '/more',
            builder: (context, state) => const Text('More list'),
            routes: [
              GoRoute(
                path: 'terminals',
                builder: (context, state) => const Text('Terminals page'),
              ),
            ],
          ),
        ],
      ),
    ],
  );
}

void main() {
  Future<GoRouter> pump(
    WidgetTester tester,
    String start, {
    MediaQueryData Function(MediaQueryData)? media,
  }) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = _EmptyServer(),
        ),
        accessProvider.overrideWith(
          (ref) async => Access(_facts, computeCapabilities(_facts)),
        ),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        sharedPreferencesProvider.overrideWithValue(prefs),
        currentWorkspaceProvider.overrideWithValue(_workspace),
      ],
    );
    addTearDown(container.dispose);
    final router = _router(start);
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(
          routerConfig: router,
          builder: media == null
              ? null
              : (context, child) => MediaQuery(
                  data: media(MediaQuery.of(context)),
                  child: child!,
                ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    return router;
  }

  Finder inAppBar(Finder finder) =>
      find.descendant(of: find.byType(AppBar), matching: finder);
  Finder inNav(Finder finder) =>
      find.descendant(of: find.byType(NavigationBar), matching: finder);

  testWidgets('the pill is a NavigationBar with icons and all four labels', (
    tester,
  ) async {
    await pump(tester, '/dashboard');
    expect(find.byType(FloatingPillBottomNav), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(FloatingPillBottomNav),
        matching: find.byType(NavigationBar),
      ),
      findsOneWidget,
    );
    // RON-416
    for (final label in ['Dashboard', 'Invoices', 'Credit Memos', 'Setup']) {
      expect(inNav(find.text(label)), findsOneWidget, reason: label);
    }
    expect(inNav(find.byType(Icon)), findsNWidgets(4));
    final bar = tester.widget<NavigationBar>(find.byType(NavigationBar));
    expect(bar.labelBehavior, NavigationDestinationLabelBehavior.alwaysShow);
    // Each tab keeps a 48 dp target.
    // RON-416
    for (final label in ['Dashboard', 'Setup']) {
      final tab = find.ancestor(
        of: inNav(find.text(label)),
        matching: find.byType(NavigationDestination),
      );
      expect(tester.getSize(tab).height, greaterThanOrEqualTo(48));
      expect(tester.getSize(tab).width, greaterThanOrEqualTo(48));
    }
    // RON-459: opaque by default, so no blur.
    expect(
      find.descendant(
        of: find.byType(FloatingPillBottomNav),
        matching: find.byType(BackdropFilter),
      ),
      findsNothing,
    );
  });

  testWidgets('the body runs under the pill, with no bar behind it', (
    tester,
  ) async {
    await pump(tester, '/dashboard');

    final scaffold = tester.widget<Scaffold>(
      find.ancestor(
        of: find.byType(FloatingPillBottomNav),
        matching: find.byType(Scaffold),
      ),
    );
    // No wrapper around the pill, so nothing opaque spans the width.
    expect(scaffold.extendBody, isTrue);
    expect(scaffold.bottomNavigationBar, isA<FloatingPillBottomNav>());

    // The page reaches under the pill and is told how much it covers.
    final page = find.text('Dashboard page');
    final covered = MediaQuery.paddingOf(tester.element(page)).bottom;
    expect(covered, tester.getSize(find.byType(FloatingPillBottomNav)).height);
    expect(covered, greaterThan(0));
  });

  testWidgets('tapping a tab still navigates', (tester) async {
    final router = await pump(tester, '/dashboard');
    await tester.tap(inNav(find.text('Credit Memos')));
    await tester.pumpAndSettle();
    expect(
      router.routerDelegate.currentConfiguration.uri.path,
      '/credit-memos',
    );
    expect(find.text('Credit memos page'), findsOneWidget);
  });

  testWidgets('high contrast gets the opaque pill', (tester) async {
    await pump(
      tester,
      '/dashboard',
      media: (m) => m.copyWith(highContrast: true),
    );
    expect(find.byType(NavigationBar), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(FloatingPillBottomNav),
        matching: find.byWidgetPredicate(
          (w) => w is BackdropFilter && w.filter is ImageFilter,
        ),
      ),
      findsNothing,
    );
  });

  testWidgets('tab root: workspace pill and no theme toggle in the app bar, '
      'one large title in the page', (tester) async {
    final semantics = tester.ensureSemantics();
    await pump(tester, '/invoices');
    expect(inAppBar(find.byType(WorkspacePill)), findsOneWidget);
    expect(inAppBar(find.text('North Trading Demo')), findsOneWidget);
    // The theme is chosen in Account.
    expect(inAppBar(find.byTooltip(RegExp('^Theme: '))), findsNothing);
    expect(inAppBar(find.text('Invoices')), findsNothing);
    expect(inAppBar(find.byType(BackButton)), findsNothing);
    expect(
      find.descendant(
        of: find.byType(AppScreenTitle),
        matching: find.text('Invoices'),
      ),
      findsOneWidget,
    );
    expect(
      find.semantics.byLabel('Workspace: North Trading Demo, Head Office'),
      findsOne,
    );
    semantics.dispose();
  });

  testWidgets('the dashboard title is "Invoice dashboard"', (tester) async {
    await pump(tester, '/dashboard');
    expect(find.text('Invoice dashboard'), findsOneWidget);
  });

  testWidgets('sub-screen: ← and one title, no pill, no toggle, nav stays '
      '(read-only)', (tester) async {
    await pump(tester, '/invoices/42');
    expect(inAppBar(find.byType(BackButton)), findsOneWidget);
    expect(inAppBar(find.text('Invoices')), findsOneWidget);
    expect(find.byType(WorkspacePill), findsNothing);
    expect(find.byType(AppScreenTitle), findsNothing);
    expect(inAppBar(find.byTooltip(RegExp('^Theme: '))), findsNothing);
    expect(find.byType(NavigationBar), findsOneWidget);
  });

  testWidgets('form routes hide the pill; Back brings it back', (tester) async {
    await pump(tester, '/invoices/new');
    expect(find.text('Editor page'), findsOneWidget);
    expect(find.byType(NavigationBar), findsNothing);
    expect(await tester.binding.handlePopRoute(), isTrue);
    await tester.pumpAndSettle();
    expect(find.byType(NavigationBar), findsOneWidget);
  });

  testWidgets('a pushed form hides the pill while it is open', (tester) async {
    await pump(tester, '/invoices');
    await tester.tap(find.text('Open form'));
    await tester.pumpAndSettle();
    expect(find.text('Add form'), findsOneWidget);
    expect(find.byType(NavigationBar), findsNothing);
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.byType(NavigationBar), findsOneWidget);
  });

  for (final size in [const Size(360, 800), const Size(390, 844)]) {
    for (final scale in [1.0, 2.0]) {
      testWidgets('no overflow at ${size.width.toInt()} px, ${scale}x text', (
        tester,
      ) async {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        await pump(
          tester,
          '/credit-memos',
          media: (m) => m.copyWith(textScaler: TextScaler.linear(scale)),
        );
        expect(tester.takeException(), isNull);
        expect(find.byType(NavigationBar), findsOneWidget);
        expect(
          tester.getSize(find.byType(NavigationBar)).height,
          greaterThanOrEqualTo(scale > 1.3 ? 76 : 68),
        );
      });
    }
  }

  test('which locations hide the pill', () {
    for (final path in [
      '/invoices/new',
      '/invoices/historical/new',
      '/invoices/scan',
      '/invoices/12/edit',
      '/credit-memos/invoices/3/request',
      '/credit-memos/invoices/3/refund',
      '/more/offline-queue/new',
      '/more/downtime-report/record',
    ]) {
      expect(hidesShellNav(path), isTrue, reason: path);
    }
    for (final path in [
      '/dashboard',
      '/invoices',
      '/invoices/12',
      '/credit-memos/invoices/3',
      '/more',
      '/more/customers',
    ]) {
      expect(hidesShellNav(path), isFalse, reason: path);
    }
    expect(isTabRoot('/more'), isTrue);
    expect(isTabRoot('/more/customers'), isFalse);
  });
}
