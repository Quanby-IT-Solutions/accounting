import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_onboarding_repository.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_application_form.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_application_parts.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// How often a submitted application is read again (the web's 30 s).
const applicantStatusPollInterval = Duration(seconds: 30);

/// The applicant's onboarding application (ACC-9, the web's `/onboarding`).
///
/// The router keeps an applicant here until the server gives the account a
/// company. A draft or returned application is the three-step form; a
/// submitted one shows "Under review" and is read again every 30 seconds;
/// an approved one offers "Open your workspace", which reads the session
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
  bool _refreshing = false;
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
  /// (the poll and Refresh status) and ignores a failure.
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
      setState(() {
        _loading = false;
        _loadError = error;
      });
    } finally {
      _schedulePoll();
    }
  }

  void _schedulePoll() {
    _poll?.cancel();
    _poll = null;
    if (!mounted || _application?.status != ApplicantStatus.submitted) return;
    _poll = Timer.periodic(
      applicantStatusPollInterval,
      (_) => _load(quiet: true),
    );
  }

  Future<void> _refreshStatus() async {
    if (_refreshing) return;
    setState(() => _refreshing = true);
    try {
      await _load(quiet: true);
    } finally {
      if (mounted) setState(() => _refreshing = false);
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
            style: authLinkStyle,
            onPressed: () => signOutWithDraftCheck(context, ref),
            child: const Text('Sign out'),
          ),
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

  Widget _statusPage(ApplicantApplication application) {
    final approved = application.status == ApplicantStatus.approved;
    return _Page(
      children: [
        const AuthHeading('Your onboarding application'),
        const SizedBox(height: AppSpacing.s16),
        ApplicantStatusLine(status: application.status),
        const SizedBox(height: AppSpacing.s16),
        AuthStatus(
          icon: approved ? Icons.verified_outlined : Icons.hourglass_top,
          title: application.status.label,
          message: approved
              ? 'Your application was approved. Your accounting workspace is '
                    'ready.'
              : 'Our team is reviewing your application. Check this page for '
                    'approval or a request for changes.',
        ),
        const SizedBox(height: AppSpacing.s24),
        if (approved)
          ..._openActions('Open your workspace')
        else
          AppButton(
            isSecondary: true,
            onPressed: _refreshing ? null : _refreshStatus,
            isLoading: _refreshing,
            child: const Text('Refresh status'),
          ),
        const SizedBox(height: AppSpacing.s24),
        ExpansionTile(
          tilePadding: EdgeInsets.zero,
          childrenPadding: const EdgeInsets.only(bottom: AppSpacing.s16),
          title: const Text('View submitted details and documents'),
          children: [
            ApplicantDetailsReview(application: application),
            const SizedBox(height: AppSpacing.s16),
            ApplicantDocumentsReview(application: application),
          ],
        ),
      ],
    );
  }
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
