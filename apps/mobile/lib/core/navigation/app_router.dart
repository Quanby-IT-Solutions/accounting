import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:mobile/core/widgets/startup_screen.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/home/presentation/screens/home_screen.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/workspace/presentation/screens/workspace_screen.dart';

part 'app_router.g.dart';

/// Named route paths used across the app.
class AppRoutes {
  AppRoutes._();

  static const login = '/login';
  static const home = '/';

  /// Shown until the launch's session check answers, and with a retry while
  /// it can't get an answer (P01).
  static const startup = '/startup';

  /// Company and branch selection, and its loading and retry states (MOB-2).
  static const workspace = '/workspace';
}

/// Where the router sends [location], or `null` to stay.
///
/// [sessionChecked] is whether the launch's session check has answered. Until
/// it has, signed in and signed out cannot be told apart, so the app waits on
/// [AppRoutes.startup] instead of guessing /login. A check that failed on the
/// network has not answered either: it keeps the startup screen (with retry)
/// rather than signing the user out. Later loading states (sign-in,
/// sign-out) count as signed out: sign-out relies on /login showing at once.
///
/// [workspaceReady] is whether a company and branch are resolved. Until they
/// are, a signed-in user stays on [AppRoutes.workspace]: no protected screen
/// opens without a workspace (P02).
String? appRedirect({
  required String location,
  required bool sessionChecked,
  required bool authenticated,
  required bool workspaceReady,
}) {
  final isOnStartup = location == AppRoutes.startup;
  final isOnLogin = location == AppRoutes.login;
  final isOnWorkspace = location == AppRoutes.workspace;
  final signedInHome = workspaceReady ? AppRoutes.home : AppRoutes.workspace;

  // 1. Session check not answered → wait on the startup screen.
  if (!sessionChecked) {
    return isOnStartup ? null : AppRoutes.startup;
  }

  // 2. Leaving startup → wherever the session says.
  if (isOnStartup) {
    return authenticated ? signedInHome : AppRoutes.login;
  }

  // 3. Not authenticated → login.
  if (!authenticated) {
    return isOnLogin ? null : AppRoutes.login;
  }

  // 4. Authenticated but on login → home, or workspace selection first.
  if (isOnLogin) return signedInHome;

  // 5. No workspace yet → selection; a resolved one leaves selection.
  if (!workspaceReady) return isOnWorkspace ? null : AppRoutes.workspace;
  if (isOnWorkspace) return AppRoutes.home;

  return null;
}

/// Whether [state] is an answer from the server, as opposed to loading or a
/// [SessionCheckFailed].
bool sessionAnswered(AsyncValue<Object?> state) =>
    !state.isLoading && state.error is! SessionCheckFailed;

/// Provides the [GoRouter] instance configured with redirect logic based on
/// the authentication state.
///
/// Uses [refreshListenable] so the **same** GoRouter instance re-evaluates
/// its redirect whenever auth state changes, instead of recreating the router
/// (which would not trigger a navigation).
@Riverpod(keepAlive: true)
GoRouter appRouter(Ref ref) {
  final refreshNotifier = ValueNotifier<int>(0);

  // Set once the launch's check answers and never cleared: later loading
  // states are sign-in and sign-out, which count as signed out.
  var sessionChecked = sessionAnswered(ref.read(authStateProvider));

  ref.listen(authStateProvider, (_, next) {
    if (sessionAnswered(next)) sessionChecked = true;
    refreshNotifier.value++;
  });
  ref.listen(workspaceControllerProvider, (_, _) => refreshNotifier.value++);

  final router = GoRouter(
    initialLocation: AppRoutes.home,
    refreshListenable: refreshNotifier,
    redirect: (context, state) {
      final authState = ref.read(authStateProvider);
      return appRedirect(
        location: state.matchedLocation,
        sessionChecked: sessionChecked,
        authenticated: !authState.isLoading && authState.value != null,
        workspaceReady:
            readyWorkspace(ref.read(workspaceControllerProvider)) != null,
      );
    },
    routes: [
      GoRoute(
        path: AppRoutes.startup,
        builder: (context, state) => const StartupScreen(),
      ),
      GoRoute(
        path: AppRoutes.login,
        builder: (context, state) => const LoginScreen(),
      ),
      GoRoute(
        path: AppRoutes.workspace,
        builder: (context, state) => const WorkspaceScreen(),
      ),
      GoRoute(
        path: AppRoutes.home,
        builder: (context, state) => const HomeScreen(),
      ),
    ],
    errorBuilder: (context, state) =>
        const Scaffold(body: Center(child: Text('Page not found'))),
  );

  ref.onDispose(() {
    refreshNotifier.dispose();
    router.dispose();
  });

  return router;
}
