import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';

/// The router's redirect rules, including P01: a session check that gets no
/// answer keeps the user on the startup screen (with retry), never on /login.
void main() {
  String? redirect(
    String location, {
    bool sessionChecked = true,
    bool authenticated = false,
    bool workspaceReady = true,
  }) => appRedirect(
    location: location,
    sessionChecked: sessionChecked,
    authenticated: authenticated,
    workspaceReady: workspaceReady,
  );

  group('before the session check answers', () {
    test('a launch waits on the startup screen, not on /login', () {
      expect(
        redirect(AppRoutes.home, sessionChecked: false),
        AppRoutes.startup,
      );
      expect(
        redirect(AppRoutes.login, sessionChecked: false),
        AppRoutes.startup,
      );
    });

    test('the startup screen stays put', () {
      expect(redirect(AppRoutes.startup, sessionChecked: false), isNull);
    });
  });

  group('sessionAnswered', () {
    test('loading is not an answer', () {
      expect(sessionAnswered(const AsyncLoading<Object?>()), isFalse);
    });

    test('a network failure is not an answer, so it is not a sign-out', () {
      expect(
        sessionAnswered(
          const AsyncError<Object?>(SessionCheckFailed(), StackTrace.empty),
        ),
        isFalse,
      );
    });

    test('a session or no session is an answer', () {
      expect(sessionAnswered(const AsyncData<Object?>(null)), isTrue);
      expect(sessionAnswered(const AsyncData<Object?>('session')), isTrue);
    });

    test('a failed sign-in is an answer (the user stays on /login)', () {
      expect(
        sessionAnswered(
          AsyncError<Object?>(Exception('401'), StackTrace.empty),
        ),
        isTrue,
      );
    });
  });

  group('once the session check answers', () {
    test('signed in: startup goes to Home', () {
      expect(redirect(AppRoutes.startup, authenticated: true), AppRoutes.home);
    });

    test('signed out: startup goes to /login', () {
      expect(redirect(AppRoutes.startup), AppRoutes.login);
    });

    test('signed out is sent to /login', () {
      expect(redirect(AppRoutes.home), AppRoutes.login);
      expect(redirect(AppRoutes.login), isNull);
    });

    test('signed in leaves /login for Home', () {
      expect(redirect(AppRoutes.login, authenticated: true), AppRoutes.home);
      expect(redirect(AppRoutes.home, authenticated: true), isNull);
    });
  });

  group('workspace (MOB-2)', () {
    test('a signed-in user without a workspace goes to selection', () {
      for (final location in [
        AppRoutes.home,
        AppRoutes.login,
        AppRoutes.startup,
      ]) {
        expect(
          redirect(location, authenticated: true, workspaceReady: false),
          AppRoutes.workspace,
          reason: location,
        );
      }
    });

    test('selection stays put until the workspace is resolved', () {
      expect(
        redirect(
          AppRoutes.workspace,
          authenticated: true,
          workspaceReady: false,
        ),
        isNull,
      );
    });

    test('a resolved workspace leaves selection for home', () {
      expect(
        redirect(AppRoutes.workspace, authenticated: true),
        AppRoutes.home,
      );
      expect(redirect(AppRoutes.home, authenticated: true), isNull);
    });

    test('signed out never reaches workspace selection', () {
      expect(
        redirect(AppRoutes.workspace, workspaceReady: false),
        AppRoutes.login,
      );
    });
  });
}
