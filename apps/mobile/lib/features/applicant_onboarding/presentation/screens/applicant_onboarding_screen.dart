import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_onboarding_repository.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_application_form.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_status.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// How soon a submitted application is read again after the last answer (the
/// web's 4 s, RON-398).
const applicantStatusPollInterval = Duration(seconds: 4);

/// The applicant's onboarding application (ACC-9, the web's `/onboarding`).
///
/// The router keeps an applicant here until the server gives the account a
/// company. A draft or returned application is the three-step form; a
/// submitted one shows what happens next and is read again every 4 seconds
/// while the page is open and the app is in use; an approved one offers "Open your workspace", which reads the session
/// again so the router can open workspace selection.
class ApplicantOnboardingScreen extends ConsumerStatefulWidget {
  const ApplicantOnboardingScreen({super.key});

  @override
  ConsumerState<ApplicantOnboardingScreen> createState() =>
      _ApplicantOnboardingScreenState();
}

class _ApplicantOnboardingScreenState
    extends ConsumerState<ApplicantOnboardingScreen> {
  ApplicantApplication? _application;
  bool _loaded = false;
  bool _loading = true;
  Object? _loadError;

  /// Bumped on a reload, so the form starts again from the saved version.
  int _revision = 0;
  Timer? _poll;

  /// A quiet read is on its way: no second one beside it.
  bool _checking = false;
  bool _opening = false;
  String? _openError;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  /// Reads the application. [quiet] keeps the current view while it loads
  /// (the poll) and ignores a failure.
  Future<void> _load({bool quiet = false}) async {
    if (!quiet) {
      setState(() {
        _loading = true;
        _loadError = null;
      });
    }
    try {
      final application = await ref
          .read(applicantOnboardingRepositoryProvider)
          .current();
      if (!mounted) return;
      setState(() {
        _application = application;
        _loaded = true;
        _loading = false;
        _loadError = null;
        if (!quiet) _revision++;
      });
    } on Object catch (error) {
      if (!mounted || quiet) return;
      // Still loading until the router opens their own screen.
      if (_isRefused(error) && await _isNoApplicant()) return;
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadError = error;
      });
    } finally {
      _schedulePoll();
    }
  }

  static bool _isRefused(Object error) =>
      error is DioException && error.response?.statusCode == 403;

  /// A sign-in answer carries the stored applicant path but does not name an
  /// onboarding reviewer; only the session check does. A designated reviewer
  /// can keep that path, and the server refuses them an application (403), so
  /// a refusal reads the session again. `true` when the account is not an
  /// applicant after all: the router then sends them on.
  Future<bool> _isNoApplicant() async {
    try {
      await ref.read(authStateProvider.notifier).refreshSession();
    } on Object {
      // No answer: the refusal stands, and Retry asks again.
      return false;
    }
    return !mounted ||
        !needsApplicantOnboarding(ref.read(authStateProvider).value?.user);
  }

  void _schedulePoll() {
    _poll?.cancel();
    _poll = null;
    if (!mounted ||
        _application?.status != ApplicantStatus.submitted ||
        !ref.read(appForegroundProvider)) {
      return;
    }
    _poll = Timer(applicantStatusPollInterval, _check);
  }

  /// Asks again, unless another page (a file, Contact support) covers this
  /// one.
  Future<void> _check() async {
    if (!mounted ||
        _checking ||
        _application?.status != ApplicantStatus.submitted) {
      return;
    }
    if (ModalRoute.of(context)?.isCurrent == false) return _schedulePoll();
    _checking = true;
    try {
      await _load(quiet: true);
    } finally {
      _checking = false;
    }
  }

  /// After approval (or with no application): read the session again. The
  /// server then no longer asks for onboarding, and the router moves on.
  Future<void> _openWorkspace() async {
    if (_opening) return;
    setState(() {
      _opening = true;
      _openError = null;
    });
    try {
      await ref.read(authStateProvider.notifier).refreshSession();
    } on SessionCheckFailed {
      if (mounted) {
        setState(
          () => _openError =
              'Could not reach the server. Check your connection and try '
              'again.',
        );
      }
    } on Object {
      if (mounted) {
        setState(
          () => _openError = 'Your workspace could not be opened. Try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _opening = false);
    }
  }

  void _updated(ApplicantApplication application) {
    setState(() => _application = application);
    _schedulePoll();
  }

  @override
  Widget build(BuildContext context) {
    // Back in the app: ask at once (the web does on focus). Away: stop.
    ref.listen(appForegroundProvider, (_, foreground) {
      if (foreground) {
        _check();
      } else {
        _poll?.cancel();
      }
    });
    final application = _application;
    final Widget body;
    if (_loading && !_loaded) {
      body = const StateView(
        ViewState.loading,
        message: 'Loading your application…',
      );
    } else if (_loadError != null) {
      final state = viewStateForError(_loadError);
      body = StateView(
        state == ViewState.offline ? ViewState.offline : ViewState.failed,
        title: 'We couldn’t load your application.',
        onRetry: _load,
      );
    } else if (application == null) {
      body = _Page(
        children: [
          const AuthHeading(
            'Your onboarding application',
            subtitle: 'There’s no onboarding application for this account.',
          ),
          const SizedBox(height: AppSpacing.s24),
          ..._openActions('Go to your workspace'),
        ],
      );
    } else if (application.status.editable) {
      body = ApplicantApplicationForm(
        key: ValueKey(
          '${application.userId}:${application.status.wire}:$_revision',
        ),
        application: application,
        onUpdate: _updated,
        onReload: _load,
      );
    } else {
      body = _statusPage(application);
    }
    return Scaffold(
      appBar: authBar(
        implyLeading: false,
        actions: [
          TextButton(
            style: authPillStyle(context),
            onPressed: () => signOutWithDraftCheck(context, ref),
            child: const Text('Sign out'),
          ),
          const SizedBox(width: AppSpacing.s8),
        ],
      ),
      body: SafeArea(top: false, child: body),
    );
  }

  List<Widget> _openActions(String label) => [
    if (_openError case final error?) ...[
      AuthError(error),
      const SizedBox(height: AppSpacing.s16),
    ],
    AppButton(
      onPressed: _opening ? null : _openWorkspace,
      isLoading: _opening,
      child: Text(label),
    ),
  ];

  Widget _statusPage(ApplicantApplication application) => _Page(
    children: [
      const AuthHeading(
        'Your onboarding application',
        subtitle: applicantStatusSubtitle,
      ),
      const SizedBox(height: AppSpacing.s16),
      ApplicantStatusView(
        application: application,
        openActions: _openActions('Open your workspace'),
      ),
    ],
  );
}

/// A scrolling page in the entry screens' column (UIUX-P5).
class _Page extends StatelessWidget {
  const _Page({required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Align(
    alignment: Alignment.topCenter,
    child: SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.s24,
        AppSpacing.s8,
        AppSpacing.s24,
        AppSpacing.s24,
      ),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: authMaxWidth),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: children,
        ),
      ),
    ),
  );
}
