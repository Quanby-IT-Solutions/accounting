import 'dart:async';

import 'package:flutter/material.dart';
import 'package:mobile/core/theme/night_scope.dart';
import 'package:go_router/go_router.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:mobile/features/accounting_audit/presentation/accounting_audit_screen.dart';
import 'package:mobile/features/offline/presentation/downtime_paper_record_screen.dart';
import 'package:mobile/features/offline/presentation/downtime_report_screen.dart';
import 'package:mobile/features/offline/presentation/manual_invoice_history_screen.dart';
import 'package:mobile/features/offline/presentation/offline_draft_details_screen.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/offline/presentation/audit_trail_screen.dart';
import 'package:mobile/features/offline/presentation/offline_number_pool_screen.dart';
import 'package:mobile/features/offline/presentation/offline_reconciliation_screen.dart';
import 'package:mobile/features/offline/presentation/saved_records_screen.dart';
import 'package:mobile/features/delivery/presentation/invoice_scan_screen.dart';
import 'package:mobile/features/delivery/presentation/public_buyer_invoice_screen.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_routes.dart';
import 'package:mobile/features/about/presentation/about_screen.dart';
import 'package:mobile/features/admin/presentation/client_staff_screen.dart';
import 'package:mobile/features/admin/presentation/client_workspaces_screen.dart';
import 'package:mobile/features/account/presentation/screens/account_screen.dart';
import 'package:mobile/features/security/presentation/screens/security_screen.dart';
import 'package:mobile/features/search/data/global_search.dart';
import 'package:mobile/features/search/presentation/global_search_screen.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/screens/branch_numbering_screen.dart';
import 'package:mobile/features/setup/presentation/screens/branch_request_screen.dart';
import 'package:mobile/features/setup/presentation/screens/company_profile_screen.dart';
import 'package:mobile/features/setup/presentation/screens/customers_screen.dart';
import 'package:mobile/features/setup/presentation/screens/invoice_setup_screen.dart';
import 'package:mobile/features/setup/presentation/screens/pos_terminals_screen.dart';
import 'package:mobile/features/setup/presentation/screens/products_services_screen.dart';
import 'package:mobile/features/setup/presentation/screens/setup_wizard_screen.dart';
import 'package:mobile/features/setup/presentation/screens/tax_settings_screen.dart';
import 'package:mobile/features/setup/presentation/screens/user_management_screen.dart';
import 'package:mobile/features/setup/presentation/screens/taxpayer_export_screen.dart';
import 'package:mobile/features/support/presentation/service_notices_screen.dart';
import 'package:mobile/features/support/presentation/support_screen.dart';
import 'package:mobile/core/widgets/startup_screen.dart';
import 'package:mobile/features/account_deletion/presentation/screens/delete_account_screen.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/features/auth/presentation/screens/forgot_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/reset_password_screen.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/change_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/auth/presentation/screens/two_factor_screen.dart';
import 'package:mobile/features/registration/presentation/screens/register_screen.dart';
import 'package:mobile/features/applicant_onboarding/presentation/screens/applicant_onboarding_screen.dart';
import 'package:mobile/features/admin/presentation/incident_reports_screen.dart';
import 'package:mobile/features/admin/presentation/branch_review_screens.dart';
import 'package:mobile/features/admin/presentation/onboarding_review_screens.dart';
import 'package:mobile/features/admin/presentation/operations_report_screen.dart';
import 'package:mobile/features/admin/presentation/platform_tools_screen.dart';
import 'package:mobile/features/admin/presentation/release_log_screen.dart';
import 'package:mobile/features/admin/presentation/system_admin_routes.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/under_invoices.dart';
import 'package:mobile/core/theme/app_page_transitions.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/collections/presentation/screens/collection_history_screen.dart';
import 'package:mobile/features/collections/presentation/screens/collection_screen.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memos_screen.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memo_document_screen.dart';
import 'package:mobile/features/credits/presentation/screens/credit_memo_template_screen.dart';
import 'package:mobile/features/credits/presentation/screens/credit_request_screen.dart';
import 'package:mobile/features/credits/presentation/screens/refund_request_screen.dart';
import 'package:mobile/features/credits/presentation/screens/invoice_credits_screen.dart';
import 'package:mobile/features/credits/presentation/screens/refund_detail_screen.dart';
import 'package:mobile/features/dashboard/presentation/screens/dashboard_screen.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_header.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_tools.dart';
import 'package:mobile/features/invoices/presentation/screens/historical_record_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_edit_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_editor_screen.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/workspace/presentation/screens/workspace_screen.dart';
import 'package:mobile/services/api/connection_monitor.dart';

part 'app_router.g.dart';

/// Named route paths used across the app.
class AppRoutes {
  AppRoutes._();

  static const login = '/login';
  static const home = '/';

  /// Account creation, open only while signed out (ACC-4).
  static const register = '/register';

  /// Shown until the launch's session check answers, and with a retry while
  /// it can't get an answer (P01).
  static const startup = '/startup';

  /// The new-invoice editor (INV-4). Also the Invoices destination's
  /// "New invoice" action route in `destinations.dart`.
  static const newInvoice = '/invoices/new';

  /// The editor's historical mode (INV-14): evidence of a past sale.
  static const newHistoricalInvoice = historicalRecordRoute;

  /// Company and branch selection, and its loading and retry states (MOB-2).
  static const workspace = '/workspace';

  /// The emailed sign-in code, while a sign-in waits for it (ACC-1).
  static const twoFactor = '/two-factor';

  /// The required password change, before any protected work (ACC-2).
  static const changePassword = '/change-password';

  /// Session status, two-factor and password (ACC-7).
  static const security = '/more/account/security';

  /// The applicant's onboarding application (ACC-9), the web's `/onboarding`.
  /// The only screen of an applicant who has no company yet.
  static const applicantOnboarding = '/onboarding';

  /// A dedicated onboarding reviewer's only screens (ACC-9, RON-321): the
  /// review queue, an application and its documents.
  static const onboardingReview = '/onboarding-review';

  /// The only screens of a platform administrator with no company, outside
  /// the shell: the web's account-level administration.
  static const platform = '/platform';

  /// Password recovery (ACC-3). Open in any session state.
  static const forgotPassword = '/forgot-password';

  /// Also the path of the emailed link (`app_links.dart`).
  static const resetPassword = resetPasswordLinkPath;

  /// Pages a user may be returned to after sign-in. A remembered `from`
  /// that is not one of these is dropped, so a deep link to a page the app
  /// does not have never ends on "Page not found". Feature tickets add their
  /// routes here as they register them.
  static final destinations = <String>{
    '/more',
    security,
    // About this app (REL-7): open to every signed-in user.
    aboutRoute,
    for (final destination in shellDestinations) destination.path,
  };

  /// Query parameter carrying where the user was heading before sign-in.
  static const returnToParameter = 'from';
}

/// [from] when it names a registered destination ([AppRoutes.destinations])
/// and is safe ([safeReturnTo]); otherwise `null`.
String? registeredReturnTo(String? from) {
  final safe = safeReturnTo(from);
  if (safe == null) return null;
  final path = Uri.tryParse(safe)?.path;
  return AppRoutes.destinations.contains(path) ||
          // DLV-4: a scan link, opened after sign-in and checked again.
          (path != null && isScanLinkPath(path))
      ? safe
      : null;
}

/// [location] when it is a safe in-app destination to return to after
/// sign-in: an absolute app path that is not one of the sign-in steps.
String? safeReturnTo(String? location) {
  if (location == null ||
      !location.startsWith('/') ||
      location.startsWith('//')) {
    return null;
  }
  final path = Uri.tryParse(location)?.path;
  // A buyer link's token is never remembered as a destination (P14).
  if (path == null || path.startsWith(buyerInvoiceLinkPrefix)) return null;
  const steps = {
    AppRoutes.startup,
    AppRoutes.login,
    AppRoutes.register,
    AppRoutes.twoFactor,
    AppRoutes.changePassword,
    AppRoutes.workspace,
    AppRoutes.home,
    AppRoutes.forgotPassword,
    AppRoutes.resetPassword,
    AppRoutes.applicantOnboarding,
    AppRoutes.onboardingReview,
    AppRoutes.platform,
  };
  return steps.contains(path) ? null : location;
}

/// The account-level screens that don't wait for a company's setup, as the
/// web's client directory, platform reports, reviews, support tickets and
/// service notices.
const setupAccountPaths = [
  supportPath,
  serviceNoticesPath,
  clientWorkspacesPath,
  releaseLogPath,
  incidentReportsPath,
  operationsReportPath,
  onboardingApplicationsPath,
];

/// Whether an administrator who has not finished onboarding may open
/// [location]: the wizard, the web's `isSetupRoute` screens (its branch setup
/// is part of the company profile), [setupAccountPaths], and account deletion,
/// which the stores require to be reachable in the app.
bool allowedWhileSetupUnfinished(String location) {
  final path = Uri.tryParse(location)?.path ?? location;
  return const [
    setupWizardRoute,
    '/more/company-profile',
    '/more/branch-numbering',
    '/more/tax-settings',
    '/more/invoice-setup',
    '/more/products-services',
    '/more/customers',
    '/more/user-management',
    ...setupAccountPaths,
    deleteAccountRoute,
  ].any((allowed) => path == allowed || path.startsWith('$allowed/'));
}

String _withReturnTo(String route, String? returnTo) => returnTo == null
    ? route
    : Uri(
        path: route,
        queryParameters: {AppRoutes.returnToParameter: returnTo},
      ).toString();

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
///
/// [secondFactorPending] is whether a sign-in waits for its emailed code
/// (ACC-1): the signed-out user is held on [AppRoutes.twoFactor] until the
/// code is verified or the challenge is dropped.
///
/// [passwordChangeRequired] is whether the signed-in account must set a new
/// password first (ACC-2): every route, deep links included, goes to
/// [AppRoutes.changePassword] until it is done, remembering the destination.
///
/// Password recovery ([AppRoutes.forgotPassword], [AppRoutes.resetPassword])
/// stays whatever the session says (ACC-3): it asks the server for nothing but
/// the reset, and a link opened at launch must survive the session check.
///
/// [returnTo] is where the user was heading before sign-in (the `from`
/// query parameter, see [safeReturnTo]). After sign-in and workspace
/// selection the user lands there instead of [AppRoutes.home].
///
/// [applicantOnboarding] is whether the signed-in account is an applicant
/// with no company yet (ACC-9): after any required password change, every
/// route goes to [AppRoutes.applicantOnboarding], and nothing is remembered.
/// [onboardingReviewer] is whether it is a dedicated onboarding reviewer:
/// every route goes to [AppRoutes.onboardingReview]. Once neither holds, both
/// screens send the user on like a finished sign-in step.
///
/// [platformOnly] is whether it is a platform administrator with no company:
/// every route goes to [AppRoutes.platform] and its sub-screens. Otherwise
/// those routes send the user on in the same way.
///
/// [setupRequired] is whether the server has answered that this administrator
/// has not finished the company's onboarding (RON-333): every workspace screen
/// but [allowedWhileSetupUnfinished] goes to the wizard. It is `false` while
/// that is loading, failed or unknown offline, so nobody is held then (P11).
String? appRedirect({
  required String location,
  required bool sessionChecked,
  required bool authenticated,
  required bool workspaceReady,
  bool secondFactorPending = false,
  bool passwordChangeRequired = false,
  bool applicantOnboarding = false,
  bool onboardingReviewer = false,
  bool platformOnly = false,
  bool setupRequired = false,
  String? returnTo,
}) {
  if (location == AppRoutes.forgotPassword ||
      location == AppRoutes.resetPassword ||
      // DLV-4: the public buyer view needs no session, workspace or account.
      location.startsWith(buyerInvoiceLinkPrefix) ||
      // PUB-1, PUB-2: the web's public pages and Ask Assistant, likewise.
      isPublicInfoPath(location)) {
    return null;
  }
  final isOnStartup = location == AppRoutes.startup;
  final isOnLogin = location == AppRoutes.login;
  final isOnTwoFactor = location == AppRoutes.twoFactor;
  final isOnRegister = location == AppRoutes.register;
  final isOnWorkspace = location == AppRoutes.workspace;
  final target = safeReturnTo(returnTo);
  // go_router does not redirect a redirect's result again, so a scan
  // destination (DLV-4) lands straight on its invoice's detail.
  var landing = target == null ? AppRoutes.home : _scanDetail(target);
  if (setupRequired && !allowedWhileSetupUnfinished(landing)) {
    landing = setupWizardRoute;
  }
  // ACC-9: an applicant or a reviewer has no workspace to land in.
  final onboardingHome = passwordChangeRequired
      ? null
      : applicantOnboarding
      ? AppRoutes.applicantOnboarding
      : onboardingReviewer
      ? AppRoutes.onboardingReview
      : null;
  final signedInHome =
      onboardingHome ??
      (platformOnly
          ? AppRoutes.platform
          : workspaceReady
          ? landing
          : _withReturnTo(AppRoutes.workspace, target));

  // 1. Session check not answered → wait on the startup screen.
  if (!sessionChecked) {
    return isOnStartup ? null : AppRoutes.startup;
  }

  // 2. Leaving startup → wherever the session says. A scan destination held
  //    through a cold start is still remembered at sign-in (DLV-4).
  if (isOnStartup) {
    if (authenticated) return signedInHome;
    final scan = target != null && isScanLinkPath(Uri.parse(target).path);
    return _withReturnTo(AppRoutes.login, scan ? target : null);
  }

  // 3. Not authenticated → the code screen while a code is pending, else
  //    login, remembering a deeper destination.
  if (!authenticated) {
    if (secondFactorPending) {
      return isOnTwoFactor ? null : _withReturnTo(AppRoutes.twoFactor, target);
    }
    if (isOnLogin || isOnRegister) return null;
    if (isOnTwoFactor) return _withReturnTo(AppRoutes.login, target);
    return _withReturnTo(AppRoutes.login, safeReturnTo(location));
  }

  // 4. A required password change comes before anything else.
  final isOnChangePassword = location == AppRoutes.changePassword;
  if (passwordChangeRequired) {
    if (isOnChangePassword) return null;
    final destination =
        target ?? (isOnLogin || isOnTwoFactor ? null : safeReturnTo(location));
    return _withReturnTo(AppRoutes.changePassword, destination);
  }

  // 4b. ACC-9: an applicant stays on the onboarding application, and a
  //     dedicated reviewer on the review notice, whatever was asked for.
  // RON-321: the reviewer's application and document screens are its own.
  final isUnderReview = location.startsWith('${AppRoutes.onboardingReview}/');
  if (onboardingHome != null) {
    return location == onboardingHome ||
            (isUnderReview && onboardingHome == AppRoutes.onboardingReview)
        ? null
        : onboardingHome;
  }
  final isOnOnboarding =
      location == AppRoutes.applicantOnboarding ||
      location == AppRoutes.onboardingReview ||
      isUnderReview;

  // 4c. A platform administrator with no company has these screens only.
  final isOnPlatform =
      location == AppRoutes.platform ||
      location.startsWith('${AppRoutes.platform}/');
  if (platformOnly) return isOnPlatform ? null : AppRoutes.platform;

  // 5. Authenticated but on a sign-in step (or an onboarding screen that no
  //    longer applies) → home or the destination, or workspace selection
  //    first.
  if (isOnLogin ||
      isOnRegister ||
      isOnTwoFactor ||
      isOnChangePassword ||
      isOnOnboarding ||
      isOnPlatform) {
    return signedInHome;
  }

  // 6. No workspace yet → selection; a resolved one leaves selection.
  if (!workspaceReady) {
    return isOnWorkspace ? null : _withReturnTo(AppRoutes.workspace, target);
  }
  if (isOnWorkspace) return landing;

  // 7. DLV-4: a scan destination becomes its invoice's detail only here,
  //    after every sign-in and workspace rule above; the detail then asks
  //    the server (AC4).
  final destination = _scanDetail(location);
  // 8. RON-333: an unfinished administrator stays in setup.
  if (setupRequired && !allowedWhileSetupUnfinished(destination)) {
    return setupWizardRoute;
  }
  return destination == location ? null : destination;
}

/// The invoice detail for a scan destination; any other location unchanged.
String _scanDetail(String location) => isScanLinkPath(location)
    ? '/invoices/${location.substring(scanLinkPrefix.length)}'
    : location;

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
  ref.listen(secondFactorChallengeProvider, (_, _) => refreshNotifier.value++);
  ref.listen(passwordChangeRequiredProvider, (_, _) => refreshNotifier.value++);
  ref.listen(setupRequiredProvider, (_, _) => refreshNotifier.value++);
  // Offline holds nobody in setup, whatever was last answered.
  void connectionChanged() => refreshNotifier.value++;
  connectionMonitor.addListener(connectionChanged);

  bool setupRequired() {
    final held = ref.read(setupRequiredProvider);
    if (held == null || connectionMonitor.value == false) return false;
    final workspace = ref.read(currentWorkspaceProvider);
    return workspace != null && setupKey(workspace) == held;
  }

  final shellForms = ShellFormObserver();
  final router = GoRouter(
    initialLocation: AppRoutes.home,
    refreshListenable: refreshNotifier,
    // An ignored link leaves the user where they are (ACC-3).
    onEnter: (context, current, next, router) =>
        isExternalLink(next.uri) &&
            appLinkLocation(next.uri, ref.read(appLinkHostsProvider)) == null &&
            router.routerDelegate.currentConfiguration.isNotEmpty
        ? const Block.stop()
        : const Allow(),
    redirect: (context, state) {
      String? rules(Uri uri, String location) {
        // DLV-4: a scan link that launches the app waits on startup with its
        // destination in `from`, so the session's answer can return to it.
        if (!sessionChecked && isScanLinkPath(location)) {
          return _withReturnTo(AppRoutes.startup, location);
        }
        final authState = ref.read(authStateProvider);
        return appRedirect(
          location: location,
          sessionChecked: sessionChecked,
          authenticated: !authState.isLoading && authState.value != null,
          workspaceReady: workspaceRoutable(
            ref.read(workspaceControllerProvider),
          ),
          secondFactorPending: ref.read(secondFactorChallengeProvider) != null,
          passwordChangeRequired: ref.read(passwordChangeRequiredProvider),
          applicantOnboarding: needsApplicantOnboarding(authState.value?.user),
          onboardingReviewer: isOnboardingReviewerOnly(authState.value?.user),
          platformOnly: ref.read(noCompanyProvider) != null,
          setupRequired: setupRequired(),
          returnTo: registeredReturnTo(
            uri.queryParameters[AppRoutes.returnToParameter],
          ),
        );
      }

      // A link from outside becomes its in-app location, or home when it
      // launched the app and is not allowed. go_router does not run this
      // redirect again on the location returned here, so the rules below
      // are applied to it now (DLV-4: a signed-out scan link asks for
      // sign-in first).
      if (isExternalLink(state.uri)) {
        final location =
            appLinkLocation(state.uri, ref.read(appLinkHostsProvider)) ??
            AppRoutes.home;
        final uri = Uri.parse(location);
        return rules(uri, uri.path) ?? location;
      }
      return rules(state.uri, state.matchedLocation);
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
        path: AppRoutes.register,
        builder: (context, state) =>
            const NightScope(child: CentredPage(child: RegisterScreen())),
      ),
      GoRoute(
        path: AppRoutes.twoFactor,
        builder: (context, state) =>
            const NightScope(child: CentredPage(child: TwoFactorScreen())),
      ),
      GoRoute(
        path: AppRoutes.changePassword,
        builder: (context, state) =>
            const NightScope(child: CentredPage(child: ChangePasswordScreen())),
      ),
      // ACC-9: the applicant's onboarding application, outside the shell.
      GoRoute(
        path: AppRoutes.applicantOnboarding,
        builder: (context, state) => const NightScope(
          child: CentredPage(child: ApplicantOnboardingScreen()),
        ),
      ),
      GoRoute(
        path: AppRoutes.onboardingReview,
        builder: (context, state) => _reviewerPage(
          'Onboarding applications',
          const OnboardingApplicationsScreen(
            basePath: AppRoutes.onboardingReview,
            signOut: true,
          ),
        ),
        routes: [
          // RON-368: before `:applicant`, so "system" is never an account ID.
          systemAdminRoute(_reviewerPage),
          ...onboardingReviewRoutes(
            AppRoutes.onboardingReview,
            wrap: _reviewerPage,
          ),
        ],
      ),
      // A platform administrator with no company, outside the shell.
      platformRoute(),
      GoRoute(
        path: AppRoutes.forgotPassword,
        builder: (context, state) => NightScope(
          child: CentredPage(
            child: ForgotPasswordScreen(
              initialEmail: state.extra is String
                  ? state.extra as String
                  : null,
            ),
          ),
        ),
      ),
      GoRoute(
        path: AppRoutes.resetPassword,
        builder: (context, state) {
          final email = state.uri.queryParameters['email'] ?? '';
          final token = state.uri.queryParameters['token'] ?? '';
          // A second link starts a new form, never reuses the first one's.
          return NightScope(
            child: CentredPage(
              child: ResetPasswordScreen(
                key: ValueKey((email, token)),
                email: email,
                token: token,
              ),
            ),
          );
        },
      ),
      // DLV-4: a scan destination. `appRedirect` sends it to sign-in first
      // and turns it into the invoice's detail only once signed in with a
      // workspace (step 7); this page only shows while that happens. DLV-3
      // builds on this route.
      GoRoute(
        path: '$scanLinkPrefix:id',
        builder: (context, state) =>
            const Scaffold(body: StateView(ViewState.loading)),
      ),
      // DLV-4: the public buyer view, outside the staff shell.
      GoRoute(
        path: '$buyerInvoiceLinkPrefix:token',
        builder: (context, state) => CentredPage(
          child: PublicBuyerInvoiceScreen(
            key: ValueKey(state.pathParameters['token']),
            token: state.pathParameters['token'] ?? '',
          ),
        ),
      ),
      // PUB-1, PUB-2: the web's public pages, outside the staff shell.
      publicInfoRoute(),
      GoRoute(
        path: AppRoutes.workspace,
        // Swapped without a transition, like the shell below: a workspace
        // choice can leave the shell and return within one transition, and
        // an exiting shell page would still hold the shell's navigator key
        // ("Multiple widgets used the same GlobalKey"). WSP-1.
        pageBuilder: (context, state) => NoTransitionPage(
          key: state.pageKey,
          child: const NightScope(onlyInDark: true, child: WorkspaceScreen()),
        ),
      ),
      // Search (RON-332), full-screen. The results follow the page grants.
      GoRoute(
        path: searchRoute,
        builder: (context, state) =>
            const CentredPage(child: GlobalSearchScreen()),
      ),
      // Delete my account, full-screen (ACC-5). The screen gates itself.
      GoRoute(
        path: deleteAccountRoute,
        builder: (context, state) =>
            const CentredPage(child: DeleteAccountScreen()),
      ),
      // Saved PDF versions and a draft's preview, full-screen (INV-2).
      GoRoute(
        path: '/invoices/:id/documents/:documentId',
        builder: (context, state) {
          final id = int.tryParse(state.pathParameters['id'] ?? '');
          final document = state.pathParameters['documentId'] ?? '';
          return id == null || id <= 0
              ? const Scaffold(body: StateView(ViewState.failed))
              : PdfViewerScreen.saved(invoiceId: id, documentId: document);
        },
      ),
      GoRoute(
        path: '/invoices/:id/draft-pdf',
        builder: (context, state) {
          final id = int.tryParse(state.pathParameters['id'] ?? '');
          return id == null || id <= 0
              ? const Scaffold(body: StateView(ViewState.failed))
              : PdfViewerScreen.draft(invoiceId: id);
        },
      ),
      // A posted credit memo's PDF, full-screen (CRD-1).
      GoRoute(
        path: '/credit-memos/memos/:memoId/pdf',
        builder: (context, state) {
          final id = int.tryParse(state.pathParameters['memoId'] ?? '');
          return id == null || id <= 0
              ? const Scaffold(body: StateView(ViewState.failed))
              : CreditMemoPdfScreen(memoId: id);
        },
      ),
      // The credit memo layout with example data, full-screen (CRD-9).
      GoRoute(
        path: '/credit-memos/template',
        builder: (context, state) => const CreditMemoTemplateScreen(),
      ),
      // RON-333: the first-run setup wizard, outside the tabs.
      GoRoute(
        path: setupWizardRoute,
        builder: (context, state) => const NightScope(
          onlyInDark: true,
          child: CentredPage(child: SetupWizardScreen()),
        ),
      ),
      ShellRoute(
        observers: [shellForms],
        pageBuilder: (context, state, child) => NoTransitionPage(
          key: state.pageKey,
          child: AppShell(formOpen: shellForms, sideRail: true, child: child),
        ),
        routes: [
          GoRoute(
            path: AppRoutes.home,
            builder: (context, state) => const ShellHome(),
          ),
          // Setup and its sub-screens (U1): each sub-screen is a child of
          // /more, so going to one builds the stack Setup > sub-screen and
          // Android Back pops to Setup instead of leaving the app.
          GoRoute(
            path: '/more',
            // UIUX-P4 (P6): a tab replaces a tab with a fade through.
            pageBuilder: (context, state) =>
                _tabPage(state, const MoreScreen()),
            routes: [
              // About this app (REL-7): no page grant.
              GoRoute(
                path: aboutRoute.substring('/more/'.length),
                builder: (context, state) => const AboutScreen(),
              ),
              for (final destination in shellDestinations)
                // RON-416: the Audit Trail is a tab; it keeps its /more path.
                if (destination.path.startsWith('/more/') &&
                    destination.group != DestinationGroup.tab)
                  GoRoute(
                    path: destination.path.substring('/more/'.length),
                    builder: _listPaneWords.containsKey(destination.path)
                        ? null
                        : destination.group == DestinationGroup.offline
                        ? (context, state) => UnderInvoices(
                            isQueue: destination.id == 'offline-queue',
                            pushed: state.pageKey.value != destination.path,
                            child: destinationScreen(destination),
                          )
                        : (context, state) => destinationScreen(destination),
                    // RON-379: the open record shows beside its list.
                    pageBuilder: _listPaneWords.containsKey(destination.path)
                        ? (context, state) =>
                              _listPane(state, destination, tabRoot: false)
                        : null,
                    routes: [
                      // Account security (ACC-7), under Account. The screen
                      // gates itself.
                      // Offline preparation (OFF-1), under Offline Queue.
                      if (destination.path == '/more/offline-queue')
                        GoRoute(
                          path: 'prepare',
                          builder: (context, state) => OfflinePreparationScreen(
                            onPrepared: () {
                              ref.invalidate(offlineCustomersRefreshProvider);
                              unawaited(
                                ref.read(
                                  offlineCustomersRefreshProvider.future,
                                ),
                              );
                            },
                          ),
                        ),
                      // Saved records to browse offline (RON-335).
                      if (destination.path == '/more/offline-queue')
                        GoRoute(
                          path: 'records',
                          builder: (context, state) =>
                              const SavedRecordsScreen(),
                        ),
                      // One offline draft's details, from this phone only.
                      if (destination.path == '/more/offline-queue')
                        GoRoute(
                          path: 'draft/:operation',
                          builder: (context, state) =>
                              OfflineDraftDetailsScreen(
                                operationUuid:
                                    state.pathParameters['operation']!,
                              ),
                        ),
                      // Offline draft capture (OFF-2), under Offline Queue.
                      if (destination.path == '/more/offline-queue')
                        GoRoute(
                          path: 'new',
                          builder: (context, state) => OfflineDraftScreen(
                            prefill: state.extra is String
                                ? state.extra as String
                                : null,
                            // RON-339: the draft it was edited from.
                            editedFrom: state.extra is String
                                ? state.uri.queryParameters['from']
                                : null,
                          ),
                        ),
                      // The branch request form (RON-366), with the web's
                      // `id` and `branch`.
                      if (destination.path == '/more/branch-numbering')
                        GoRoute(
                          path: 'request',
                          builder: (context, state) => BranchRequestScreen(
                            key: ValueKey(state.uri.query),
                            requestId: state.uri.queryParameters['id'],
                            branchId: int.tryParse(
                              state.uri.queryParameters['branch'] ?? '',
                            ),
                          ),
                        ),
                      // A client's staff access (RON-320).
                      if (destination.path == clientWorkspacesPath)
                        GoRoute(
                          path: ':client/staff',
                          builder: (context, state) => ClientStaffScreen(
                            clientId: state.pathParameters['client']!,
                          ),
                        ),
                      // An application and its documents (RON-321).
                      if (destination.path == onboardingApplicationsPath)
                        ...onboardingReviewRoutes(onboardingApplicationsPath),
                      // Manual invoice record and its copy (OFF-5).
                      if (destination.path == manualHistoryPath)
                        GoRoute(
                          path: ':record',
                          builder: (context, state) =>
                              ManualInvoiceDetailScreen(
                                recordKey: state.pathParameters['record']!,
                              ),
                          routes: [
                            GoRoute(
                              path: 'copy',
                              builder: (context, state) {
                                final key = state.pathParameters['record']!;
                                final id = key.startsWith('paper-')
                                    ? int.tryParse(key.substring(6))
                                    : null;
                                return id == null
                                    ? const StateView(
                                        ViewState.empty,
                                        title: 'No copy',
                                        message:
                                            'Only a paper register record has '
                                            'a source-record copy.',
                                      )
                                    : PaperSourceCopyScreen(recordId: id);
                              },
                            ),
                          ],
                        ),
                      // The paper register form (OFF-8).
                      if (destination.path == downtimeReportPath)
                        GoRoute(
                          path: 'record',
                          builder: (context, state) =>
                              const DowntimePaperRecordScreen(),
                        ),
                      // An adjustment notice and its PDF (OFF-6).
                      if (destination.path == reconciliationPath)
                        GoRoute(
                          path: 'notices/:notice',
                          builder: (context, state) {
                            final id = int.tryParse(
                              state.pathParameters['notice']!,
                            );
                            return id == null
                                ? const StateView(
                                    ViewState.empty,
                                    title: 'Notice not found',
                                  )
                                : OfflineNoticeScreen(noticeId: id);
                          },
                        ),
                      if (destination.path == '/more/account')
                        GoRoute(
                          path: AppRoutes.security.substring(
                            '/more/account/'.length,
                          ),
                          builder: (context, state) => const SecurityScreen(),
                        ),
                    ],
                  ),
            ],
          ),
          for (final destination in shellDestinations)
            if (!destination.path.startsWith('/more/') ||
                destination.group == DestinationGroup.tab)
              GoRoute(
                path: destination.path,
                pageBuilder: (context, state) =>
                    // RON-382: an open record shows beside its list.
                    _listPaneWords.containsKey(destination.path)
                    ? _listPane(state, destination)
                    : _tabPage(state, destinationScreen(destination)),
                routes: [
                  // Invoice screens opened from the register or the
                  // dashboard (U1b): children of /invoices, so going to one
                  // builds Invoices > screen and Android Back returns to the
                  // Invoices list instead of leaving the app.
                  if (destination.path == '/invoices') ...invoiceChildRoutes,
                  // Credit memo screens (U1b): children of /credit-memos.
                  if (destination.path == '/credit-memos') ...[
                    ...creditMemoRegisterRoutes,
                    ...creditMemoChildRoutes,
                  ],
                  // One audit entry (RON-364).
                  if (destination.path == accountingAuditPath)
                    GoRoute(
                      path: ':entry',
                      builder: (context, state) => AccountingAuditEntryScreen(
                        entryId: state.pathParameters['entry']!,
                      ),
                    ),
                ],
              ),
        ],
      ),
    ],
    errorBuilder: (context, state) =>
        const Scaffold(body: Center(child: Text('Page not found'))),
  );

  ref.onDispose(() {
    connectionMonitor.removeListener(connectionChanged);
    refreshNotifier.dispose();
    router.dispose();
  });

  return router;
}

/// The screen for [destination] in the shell.
Widget destinationScreen(Destination destination) => switch (destination.id) {
  // Offline drafts and their actions (OFF-2; sync is OFF-3).
  'offline-queue' => OfflineQueueScreen(destination),
  // Manual invoices recorded during downtime (OFF-5).
  'downtime-records' => const ManualInvoiceHistoryScreen(),
  // Offline invoice number pool (RON-456).
  'offline-number-pool' => const OfflineNumberPoolScreen(),
  // Offline numbers and reconciliation (OFF-6).
  'reconciliation' => const OfflineReconciliationScreen(),
  // The administrator-only audit trail (RON-360).
  'audit-trail' => const AuditTrailScreen(),
  // The general accounting audit trail (RON-364).
  'accounting-audit' => const AccountingAuditScreen(),
  // The downtime report and its export (OFF-7).
  'downtime-report' => const DowntimeReportScreen(),
  // Own profile, avatar and signature (ACC-6). Gated by the
  // screen: without the grant it opens read-only.
  'account' => const AccountScreen(appearance: ThemeRow()),
  // The dashboard's own screen (DSH-1).
  // RON-369: with setup status and quick actions under the figures.
  'dashboard' => const DashboardScreen(
    header: DashboardHeader(),
    tools: DashboardTools(),
  ),
  // The invoice register (INV-1).
  'invoices' => const InvoiceRegisterScreen(),
  // Credit memos and refunds, by source invoice (CRD-1).
  'credit-memos' => const CreditMemosScreen(),
  // Company identity and registration (SET-1).
  'company-profile' => const CompanyProfileScreen(),
  // Branches and numbering series (SET-5).
  'branch-numbering' => const BranchNumberingScreen(),
  // Invoice setup and template (SET-3).
  'invoice-setup' => const InvoiceSetupScreen(),
  // Customers (SET-7).
  'customers' => const CustomersScreen(),
  // POS terminals (SET-6).
  'terminals' => const PosTerminalsScreen(),
  // Products and services (SET-8).
  'products-services' => const ProductsServicesScreen(),
  // Tax settings (SET-4).
  'tax-settings' => const TaxSettingsScreen(),
  // Staff accounts (SET-9).
  'user-management' => const UserManagementScreen(),
  // The company's taxpayer data export (SET-17).
  'taxpayer-export' => const TaxpayerExportScreen(),
  // Support tickets (SUP-1) and service notices (SUP-2).
  'support' => const SupportScreen(),
  'service-notices' => const ServiceNoticesScreen(),
  // Client workspaces (RON-320).
  'client-workspaces' => const ClientWorkspacesScreen(),
  // Onboarding application review (RON-321).
  'onboarding-applications' => const OnboardingApplicationsScreen(),
  // Platform administration (RON-322).
  'operations-report' => const OperationsReportScreen(),
  'incident-reports' => const IncidentReportsScreen(),
  'release-log' => const ReleaseLogScreen(),
  _ => DestinationPage(destination),
};

/// The account-level screens of a platform administrator with no company.
/// Incident and operations reports belong to a company, so, as on the web,
/// they only ask for a workspace.
GoRoute platformRoute() {
  const applications = '${AppRoutes.platform}/onboarding-applications';
  GoRoute page(String path, String title, Widget body) => GoRoute(
    path: path,
    builder: (context, state) => _reviewerPage(title, body),
  );
  return GoRoute(
    path: AppRoutes.platform,
    builder: (context, state) =>
        const CentredPage(child: PlatformToolsScreen()),
    routes: [
      page(
        'client-workspaces',
        'Client Workspaces',
        const ClientWorkspacesScreen(),
      ),
      page('release-log', 'Release Log', const ReleaseLogScreen()),
      page(
        'incident-reports',
        'Incident Reports',
        const ChooseWorkspaceNotice(chooseForIncidentsText),
      ),
      page(
        'operations-report',
        'Operations Report',
        const ChooseWorkspaceNotice(chooseForOperationsText),
      ),
      GoRoute(
        path: 'onboarding-applications',
        builder: (context, state) => _reviewerPage(
          'Onboarding Applications',
          const OnboardingApplicationsScreen(basePath: applications),
        ),
        routes: onboardingReviewRoutes(applications, wrap: _reviewerPage),
      ),
    ],
  );
}

/// A dedicated reviewer's screens have no shell, so they bring their own bar.
Widget _reviewerPage(String title, Widget body) => CentredPage(
  child: Scaffold(
    appBar: AppBar(title: Text(title)),
    body: SafeArea(child: body),
  ),
);

/// An application and one of its documents, under [basePath] (RON-321).
List<RouteBase> onboardingReviewRoutes(
  String basePath, {
  Widget Function(String title, Widget body)? wrap,
}) => [
  // RON-367: the branch requests, before `:applicant` takes the segment.
  GoRoute(
    path: 'branches',
    builder: (context, state) {
      final screen = BranchReviewScreen(basePath: basePath);
      return wrap?.call('Branch requests', screen) ?? screen;
    },
    routes: [
      GoRoute(
        path: ':request',
        builder: (context, state) {
          final id = state.pathParameters['request']!;
          final screen = BranchRequestReviewScreen(
            key: ValueKey(id),
            requestId: id,
            basePath: basePath,
          );
          return wrap?.call('Branch request', screen) ?? screen;
        },
        routes: [
          GoRoute(
            path: 'documents/:document',
            builder: (context, state) {
              final screen = BranchReviewDocumentScreen(
                requestId: state.pathParameters['request']!,
                documentId: state.pathParameters['document']!,
              );
              return wrap?.call('Branch document', screen) ?? screen;
            },
          ),
        ],
      ),
    ],
  ),
  GoRoute(
    path: ':applicant',
    builder: (context, state) {
      final screen = ApplicationReviewScreen(
        userId: state.pathParameters['applicant']!,
        basePath: basePath,
      );
      return wrap?.call('Application', screen) ?? screen;
    },
    routes: [
      GoRoute(
        path: 'documents/:document',
        builder: (context, state) {
          final screen = ApplicantDocumentScreen(
            userId: state.pathParameters['applicant']!,
            documentId: state.pathParameters['document']!,
          );
          return wrap?.call('Document', screen) ?? screen;
        },
      ),
    ],
  ),
];

/// Screens under Invoices (U1b). Paths are relative to /invoices.
final invoiceChildRoutes = <RouteBase>[
  // The new-invoice editor (INV-4 buyer and lines, INV-5 header,
  // quantities and server preview). The screen gates itself, so a
  // deep link meets the same rules as the New invoice button.
  // Registered before :id so "new" is never read as an invoice ID.
  GoRoute(
    path: 'new',
    builder: (context, state) => const InvoiceEditorScreen(),
  ),
  // The editor's historical mode (INV-14). Gated by the screen; also
  // registered before :id.
  GoRoute(
    path: 'historical/new',
    builder: (context, state) => const HistoricalRecordScreen(),
  ),
  // A saved historical draft in its form (INV-19). Gated by the screen;
  // registered before :id.
  GoRoute(
    path: 'historical/:id/edit',
    builder: (context, state) {
      final id = int.tryParse(state.pathParameters['id'] ?? '');
      return id == null || id <= 0
          ? const StateView(ViewState.failed)
          : HistoricalRecordEditScreen(id: id);
    },
  ),
  // Scan a printed invoice QR (DLV-3); registered before :id. The screen
  // asks the server before opening any invoice.
  GoRoute(path: 'scan', builder: (context, state) => const InvoiceScanScreen()),
  // A saved draft in the editor, Save & Post mode (INV-8). Gated by
  // the screen; registered before :id.
  GoRoute(
    path: ':id/edit',
    builder: (context, state) {
      final id = int.tryParse(state.pathParameters['id'] ?? '');
      return id == null || id <= 0
          ? const StateView(ViewState.failed)
          : InvoiceDraftEditScreen(id: id);
    },
  ),
  // An invoice opened from the register or an old link: its saved
  // facts and PDF versions (INV-1 AC4, INV-2).
  GoRoute(
    path: ':id',
    pageBuilder: (context, state) {
      final id = int.tryParse(state.pathParameters['id'] ?? '');
      return DetailPanePage(
        key: state.pageKey,
        location: state.matchedLocation,
        child: id == null || id <= 0
            ? const StateView(ViewState.failed)
            : InvoiceDetailScreen(
                key: ValueKey(id),
                id: id,
                buyerHint: state.extra is String ? state.extra as String : null,
              ),
      );
    },
    routes: [
      // Collect a payment on a charge invoice (COL-1).
      GoRoute(
        path: 'collect',
        builder: (context, state) {
          final id = int.tryParse(state.pathParameters['id'] ?? '');
          return id == null || id <= 0
              ? const StateView(ViewState.failed)
              : CollectionScreen(invoiceId: id);
        },
      ),
      // Its payments and receipts, and one receipt (COL-2).
      GoRoute(
        path: 'receipts',
        builder: (context, state) {
          final id = int.tryParse(state.pathParameters['id'] ?? '');
          return id == null || id <= 0
              ? const StateView(ViewState.failed)
              : CollectionHistoryScreen(invoiceId: id);
        },
        routes: [
          GoRoute(
            path: ':receipt',
            builder: (context, state) {
              final id = int.tryParse(state.pathParameters['id'] ?? '');
              final receipt = int.tryParse(
                state.pathParameters['receipt'] ?? '',
              );
              return id == null || id <= 0 || receipt == null || receipt <= 0
                  ? const StateView(ViewState.failed)
                  : CollectionReceiptScreen(invoiceId: id, paymentId: receipt);
            },
          ),
        ],
      ),
    ],
  ),
];

/// Screens opened from the credit memo register, which is the tab itself
/// (RON-415).
final creditMemoRegisterRoutes = <RouteBase>[
  // The register's old address (CRD-8).
  GoRoute(path: 'register', redirect: (_, _) => '/credit-memos'),
  // RON-406: a new credit memo, its invoice picked on the form.
  GoRoute(path: 'new', builder: (_, _) => const CreditRequestScreen()),
  // RON-407: a memo of the register as its document.
  GoRoute(
    path: 'memos/:memoId',
    pageBuilder: (context, state) {
      final id = int.tryParse(state.pathParameters['memoId'] ?? '');
      return DetailPanePage(
        key: state.pageKey,
        location: state.matchedLocation,
        child: id == null || id <= 0
            ? const StateView(ViewState.failed)
            : CreditMemoDocumentScreen(key: ValueKey(id), memoId: id),
      );
    },
  ),
  // RON-379: a memo opened from the list of every memo is a child of that
  // list, so it shows beside it and Back returns to it. Registered before
  // the same path under invoices/:id, which it answers for.
  GoRoute(
    path: 'invoices/:id/memos/:memoId',
    pageBuilder: (context, state) => DetailPanePage(
      key: state.pageKey,
      location: state.matchedLocation,
      child: _memoDetail(state),
    ),
  ),
];

Widget _memoDetail(GoRouterState state) {
  final id = int.tryParse(state.pathParameters['id'] ?? '');
  final memo = int.tryParse(state.pathParameters['memoId'] ?? '');
  return id == null || id <= 0 || memo == null || memo <= 0
      ? const StateView(ViewState.failed)
      : CreditMemoDetailScreen(
          key: ValueKey(memo),
          invoiceId: id,
          memoId: memo,
        );
}

/// Screens under Credit Memos (U1b). Paths are relative to /credit-memos.
final creditMemoChildRoutes = <RouteBase>[
  // An invoice's credit memo and refund histories, and one memo (CRD-1).
  GoRoute(
    path: 'invoices/:id',
    pageBuilder: (context, state) {
      final id = int.tryParse(state.pathParameters['id'] ?? '');
      // RON-379: beside the Credit Memos on a wide window.
      return DetailPanePage(
        key: state.pageKey,
        location: state.matchedLocation,
        child: id == null || id <= 0
            ? const StateView(ViewState.failed)
            : InvoiceCreditsScreen(
                key: ValueKey(id),
                invoiceId: id,
                invoiceNo: state.extra is String ? state.extra as String : null,
              ),
      );
    },
    routes: [
      // Request a credit memo for one of the invoice's lines (CRD-2).
      GoRoute(
        path: 'request',
        builder: (context, state) {
          final id = int.tryParse(state.pathParameters['id'] ?? '');
          return id == null || id <= 0
              ? const StateView(ViewState.failed)
              : CreditRequestScreen(invoiceId: id);
        },
      ),
      // Request a refund linked to a posted credit memo (CRD-5);
      // `?memo=<id>` picks the memo.
      GoRoute(
        path: 'refund',
        builder: (context, state) {
          final id = int.tryParse(state.pathParameters['id'] ?? '');
          return id == null || id <= 0
              ? const StateView(ViewState.failed)
              : RefundRequestScreen(
                  invoiceId: id,
                  memoId: int.tryParse(state.uri.queryParameters['memo'] ?? ''),
                );
        },
      ),
      // CRD-6: one refund, with approve, reject and post.
      GoRoute(
        path: 'refunds/:refundId',
        builder: (context, state) {
          final id = int.tryParse(state.pathParameters['id'] ?? '');
          final refund = int.tryParse(state.pathParameters['refundId'] ?? '');
          return id == null || id <= 0 || refund == null || refund <= 0
              ? const StateView(ViewState.failed)
              : RefundDetailScreen(invoiceId: id, refundId: refund);
        },
      ),
      GoRoute(
        path: 'memos/:memoId',
        builder: (context, state) => _memoDetail(state),
      ),
    ],
  ),
];

/// The lists that show their open record beside them on a wide window, and
/// the words of their empty right pane (RON-382, RON-379).
const _listPaneWords = {
  '/invoices': ('No invoice open', 'Choose an invoice to see it here.'),
  '/credit-memos': ('Nothing open', 'Choose a credit memo to see it here.'),
  '/more/customers': ('No customer open', 'Choose a customer to see it here.'),
  '/more/products-services': ('No item open', 'Choose an item to see it here.'),
};

Page<void> _listPane(
  GoRouterState state,
  Destination destination, {
  bool tabRoot = true,
}) {
  final (title, message) = _listPaneWords[destination.path]!;
  return ListPanePage(
    key: state.pageKey,
    tabRoot: tabRoot,
    emptyTitle: title,
    emptyMessage: message,
    child: destinationScreen(destination),
  );
}

/// A tab root's page (UIUX-P4, P6): tabs are unrelated destinations, so one
/// fades through to the next instead of sliding in like a sub-screen.
Page<void> _tabPage(GoRouterState state, Widget child) =>
    CustomTransitionPage<void>(
      key: state.pageKey,
      transitionDuration: AppMotion.durationPage,
      reverseTransitionDuration: AppMotion.durationPage,
      transitionsBuilder: AppPageTransitions.fadeThrough,
      child: child,
    );
