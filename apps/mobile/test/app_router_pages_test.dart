// WSP-1: the workspace screen and the shell are swapped without a transition.
//
// go_router keeps one nested-navigator key per ShellRoute. If the app leaves
// the shell for /workspace and comes back within one page transition (a
// switch that asks for the new seller's branch, a quick Continue), the
// exiting shell page still holds that key while the new one mounts:
// "Multiple widgets used the same GlobalKey". Instant pages remove the old
// page before the new one builds.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';

class _SignedOut implements AuthRepository {
  @override
  Future<SessionModel?> getSession() async => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

GoRouter _router({required bool instant}) => GoRouter(
  initialLocation: '/page',
  routes: [
    GoRoute(
      path: '/workspace',
      pageBuilder: (_, state) => instant
          ? NoTransitionPage(key: state.pageKey, child: const Text('choose'))
          : MaterialPage(key: state.pageKey, child: const Text('choose')),
    ),
    ShellRoute(
      pageBuilder: (_, state, child) => instant
          ? NoTransitionPage(
              key: state.pageKey,
              child: Scaffold(body: child),
            )
          : MaterialPage(
              key: state.pageKey,
              child: Scaffold(body: child),
            ),
      routes: [GoRoute(path: '/page', builder: (_, _) => const Text('page'))],
    ),
  ],
);

Future<Object?> _roundTrip(WidgetTester tester, GoRouter router) async {
  await tester.pumpWidget(MaterialApp.router(routerConfig: router));
  await tester.pumpAndSettle();
  router.go('/workspace');
  await tester.pump(const Duration(milliseconds: 50));
  router.go('/page');
  await tester.pump(const Duration(milliseconds: 50));
  await tester.pumpAndSettle();
  return tester.takeException();
}

void main() {
  testWidgets('animated pages: a quick shell round trip duplicates the '
      'shell navigator key (why the app uses instant pages)', (tester) async {
    final error = await _roundTrip(tester, _router(instant: false));
    expect(error, isA<FlutterError>());
    expect('$error', contains('GlobalKey'));
  });

  testWidgets('instant pages: the same round trip is clean', (tester) async {
    expect(await _roundTrip(tester, _router(instant: true)), isNull);
    expect(find.text('page'), findsOneWidget);
  });

  test('the app router builds /workspace and the shell as pages, not '
      'animated builders', () {
    final c = ProviderContainer(
      overrides: [authRepositoryProvider.overrideWithValue(_SignedOut())],
    );
    addTearDown(c.dispose);
    final routes = c.read(appRouterProvider).configuration.routes;
    final workspace = routes.whereType<GoRoute>().firstWhere(
      (r) => r.path == AppRoutes.workspace,
    );
    expect(workspace.pageBuilder, isNotNull);
    expect(workspace.builder, isNull);
    final shell = routes.whereType<ShellRoute>().single;
    expect(shell.pageBuilder, isNotNull);
    expect(shell.builder, isNull);
  });
}
