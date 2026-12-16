// P37-N1: the shell app bar follows the route that is on screen. After a
// pop back to a tab root (Android Back or the shell's ←), the title is the
// tab's own and the ← is gone, never the sub-screen's left-over.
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
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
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
    '/accounting/credit-memo',
    '/accounting/invoice-setup',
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

/// Goes to a screen the way the More list and the register rows do.
class _Opener extends StatelessWidget {
  const _Opener(this.title, this.target);

  final String title;
  final String target;

  @override
  Widget build(BuildContext context) =>
      TextButton(onPressed: () => context.go(target), child: Text(title));
}

/// The app's shell wiring (an instant shell page, the form observer, More
/// with its sub-screens as children), with stand-in screens.
GoRouter _appLikeRouter(String start) {
  final forms = ShellFormObserver();
  return GoRouter(
    initialLocation: start,
    routes: [
      ShellRoute(
        observers: [forms],
        pageBuilder: (context, state, child) => NoTransitionPage(
          key: state.pageKey,
          child: AppShell(formOpen: forms, child: child),
        ),
        routes: [
          GoRoute(
            path: '/dashboard',
            builder: (context, state) => const Text('Dashboard page'),
          ),
          GoRoute(
            path: '/invoices',
            builder: (context, state) =>
                const _Opener('Open invoice', '/invoices/42'),
            routes: [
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
            builder: (context, state) => const Column(
              children: [
                _Opener('Invoice Setup', '/more/invoice-setup'),
                _Opener('Terminals', '/more/terminals'),
                Text('More list'),
              ],
            ),
            routes: [
              GoRoute(
                path: 'invoice-setup',
                builder: (context, state) => const Text('Invoice setup page'),
              ),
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
  Future<GoRouter> pumpApp(WidgetTester tester, String start) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final container = ProviderContainer(overrides: _overrides(prefs));
    addTearDown(container.dispose);
    final router = _appLikeRouter(start);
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

  Finder inAppBar(Finder finder) =>
      find.descendant(of: find.byType(AppBar), matching: finder);

  // UI/UX phase 0 (T1): a tab root's title is the in-body AppScreenTitle
  // (the app bar holds the workspace pill); a sub-screen's stays in the
  // app bar next to ←.
  void expectAppBar(String title, {required bool back}) {
    expect(
      back
          ? inAppBar(find.text(title))
          : find.descendant(
              of: find.byType(AppScreenTitle),
              matching: find.text(title),
            ),
      findsOneWidget,
    );
    expect(
      inAppBar(find.byType(BackButton)),
      back ? findsOneWidget : findsNothing,
    );
  }

  group('tab roots never show ←', () {
    for (final (path, title) in [
      // The pilot's tab-root title (UI/UX phase 0, C3).
      ('/dashboard', 'Invoice dashboard'),
      ('/invoices', 'Invoices'),
      ('/credit-memos', 'Credit Memos'),
      ('/more', 'Setup'), // RON-416
    ]) {
      testWidgets('$title ($path)', (tester) async {
        await pumpApp(tester, path);
        expectAppBar(title, back: false);
      });
    }
  });

  group('More sub-screens', () {
    for (final (tile, title) in [
      ('Invoice Setup', 'Invoice Setup'),
      ('Terminals', 'Terminals'),
    ]) {
      testWidgets('$title: Android Back restores More with no ←', (
        tester,
      ) async {
        await pumpApp(tester, '/more');
        await tester.tap(find.text(tile));
        await tester.pumpAndSettle();
        expectAppBar(title, back: true);

        expect(await tester.binding.handlePopRoute(), isTrue);
        await tester.pumpAndSettle();
        expectAppBar('Setup', back: false); // RON-416
        expect(find.text('More list'), findsOneWidget);
      });

      testWidgets('$title: the shell ← restores More with no ←', (
        tester,
      ) async {
        await pumpApp(tester, '/more');
        await tester.tap(find.text(tile));
        await tester.pumpAndSettle();
        await tester.tap(inAppBar(find.byType(BackButton)));
        await tester.pumpAndSettle();
        expectAppBar('Setup', back: false); // RON-416
        expect(find.text('More list'), findsOneWidget);
      });
    }

    testWidgets('a second visit and Back keeps the tab root clean', (
      tester,
    ) async {
      await pumpApp(tester, '/more');
      for (final tile in ['Invoice Setup', 'Terminals']) {
        await tester.tap(find.text(tile));
        await tester.pumpAndSettle();
        expectAppBar(tile, back: true);
        await tester.tap(inAppBar(find.byType(BackButton)));
        await tester.pumpAndSettle();
        expectAppBar('Setup', back: false); // RON-416
      }
    });
  });

  group('Invoices › invoice detail', () {
    testWidgets('Android Back restores Invoices with no ←', (tester) async {
      await pumpApp(tester, '/invoices');
      await tester.tap(find.text('Open invoice'));
      await tester.pumpAndSettle();
      expect(find.text('Invoice detail page'), findsOneWidget);
      expectAppBar('Invoices', back: true);

      expect(await tester.binding.handlePopRoute(), isTrue);
      await tester.pumpAndSettle();
      expect(find.text('Open invoice'), findsOneWidget);
      expectAppBar('Invoices', back: false);
    });

    testWidgets('the shell ← restores Invoices, and nothing is left to '
        'jump to Dashboard', (tester) async {
      final router = await pumpApp(tester, '/invoices');
      await tester.tap(find.text('Open invoice'));
      await tester.pumpAndSettle();
      await tester.tap(inAppBar(find.byType(BackButton)));
      await tester.pumpAndSettle();
      expectAppBar('Invoices', back: false);
      expect(inAppBar(find.byType(BackButton)), findsNothing);
      expect(router.routerDelegate.currentConfiguration.uri.path, '/invoices');
      expect(find.text('Dashboard page'), findsNothing);
    });
  });

  group('pushed forms keep the shell ← out of the way', () {
    testWidgets('a form pushed over a More sub-screen shows only its own ←, '
        'and closing it leaves the sub-screen\'s', (tester) async {
      await pumpApp(tester, '/more/terminals');
      expectAppBar('Terminals', back: true);
      final context = tester.element(find.text('Terminals page'));
      Navigator.of(context).push<void>(
        MaterialPageRoute(
          builder: (_) => Scaffold(
            appBar: AppBar(title: const Text('Add form')),
            body: const Text('form body'),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(BackButton), findsOneWidget);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expectAppBar('Terminals', back: true);
      expect(await tester.binding.handlePopRoute(), isTrue);
      await tester.pumpAndSettle();
      expectAppBar('Setup', back: false); // RON-416
    });
  });
}
