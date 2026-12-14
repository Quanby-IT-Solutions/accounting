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

  // ACC-9: an applicant with no company, and a dedicated reviewer.
  group('applicant onboarding', () {
    String? applicant(
      String location, {
      bool sessionChecked = true,
      bool authenticated = true,
      bool passwordChangeRequired = false,
      String? returnTo,
    }) => appRedirect(
      location: location,
      sessionChecked: sessionChecked,
      authenticated: authenticated,
      workspaceReady: false,
      passwordChangeRequired: passwordChangeRequired,
      applicantOnboarding: true,
      returnTo: returnTo,
    );

    test('after sign-in, registration or the session check the applicant '
        'lands on the application, not workspace selection', () {
      for (final from in [
        AppRoutes.startup,
        AppRoutes.login,
        AppRoutes.register,
        AppRoutes.twoFactor,
      ]) {
        expect(applicant(from), AppRoutes.applicantOnboarding);
      }
    });

    test('every other route goes to the application, with nothing '
        'remembered', () {
      for (final location in [
        AppRoutes.home,
        AppRoutes.workspace,
        '/invoices',
        '/more/account',
        AppRoutes.onboardingReview,
      ]) {
        expect(applicant(location), AppRoutes.applicantOnboarding);
      }
      expect(
        applicant(AppRoutes.login, returnTo: '/invoices'),
        AppRoutes.applicantOnboarding,
      );
      expect(applicant(AppRoutes.applicantOnboarding), isNull);
      expect(safeReturnTo(AppRoutes.applicantOnboarding), isNull);
      expect(safeReturnTo(AppRoutes.onboardingReview), isNull);
    });

    test('a required password change still comes first', () {
      expect(
        applicant(AppRoutes.applicantOnboarding, passwordChangeRequired: true),
        AppRoutes.changePassword,
      );
      expect(
        applicant(AppRoutes.changePassword, passwordChangeRequired: true),
        isNull,
      );
    });

    test('signed out, the application asks for sign-in and is not '
        'remembered', () {
      expect(
        applicant(AppRoutes.applicantOnboarding, authenticated: false),
        AppRoutes.login,
      );
      expect(
        applicant(AppRoutes.applicantOnboarding, sessionChecked: false),
        AppRoutes.startup,
      );
    });

    test('public routes stay open', () {
      expect(applicant(AppRoutes.forgotPassword), isNull);
      expect(applicant(AppRoutes.resetPassword), isNull);
    });

    test('once approved, the application sends the user on to their '
        'workspace', () {
      expect(
        redirect(
          AppRoutes.applicantOnboarding,
          authenticated: true,
          workspaceReady: false,
        ),
        AppRoutes.workspace,
      );
      expect(
        redirect(AppRoutes.applicantOnboarding, authenticated: true),
        AppRoutes.home,
      );
    });

    test('a dedicated reviewer is held on the review notice', () {
      String? reviewer(String location) => appRedirect(
        location: location,
        sessionChecked: true,
        authenticated: true,
        workspaceReady: false,
        onboardingReviewer: true,
      );
      expect(reviewer(AppRoutes.login), AppRoutes.onboardingReview);
      expect(reviewer(AppRoutes.workspace), AppRoutes.onboardingReview);
      expect(
        reviewer(AppRoutes.applicantOnboarding),
        AppRoutes.onboardingReview,
      );
      expect(reviewer(AppRoutes.onboardingReview), isNull);
      expect(
        redirect(AppRoutes.onboardingReview, authenticated: true),
        AppRoutes.home,
      );
    });
  });

  // PUB-1, PUB-2 (approved append): the web's public pages and Ask
  // Assistant are open in every session state, like the buyer view.
  group('public pages', () {
    test('stay put signed out, before the session check, without a '
        'workspace, and during a required password change', () {
      for (final location in ['/info', '/info/pricing', '/info/assistant']) {
        expect(redirect(location), isNull);
        expect(redirect(location, sessionChecked: false), isNull);
        expect(
          redirect(location, authenticated: true, workspaceReady: false),
          isNull,
        );
        expect(
          appRedirect(
            location: location,
            sessionChecked: true,
            authenticated: true,
            workspaceReady: true,
            passwordChangeRequired: true,
          ),
          isNull,
        );
        expect(
          appRedirect(
            location: location,
            sessionChecked: true,
            authenticated: true,
            workspaceReady: false,
            onboardingReviewer: true,
          ),
          isNull,
        );
      }
    });
  });
}
