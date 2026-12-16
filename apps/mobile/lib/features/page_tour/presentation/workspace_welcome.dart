import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_page_transitions.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';
import 'package:mobile/features/page_tour/data/sample_terms.dart';
import 'package:mobile/features/page_tour/data/welcome_progress.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';

/// Opens the welcome over the whole app. `true` once the terms are agreed
/// to; `null` when the app took it away (a sign-out).
Future<bool?> showWorkspaceWelcome(
  BuildContext context, {
  required WelcomeStage stage,
  required VoidCallback onContinue,
}) => Navigator.of(context, rootNavigator: true).push<bool>(
  PageRouteBuilder<bool>(
    transitionDuration: AppMotion.of(context, AppMotion.durationPage),
    reverseTransitionDuration: AppMotion.of(context, AppMotion.durationPage),
    transitionsBuilder: AppPageTransitions.fadeThrough,
    pageBuilder: (_, _, _) =>
        WorkspaceWelcome(stage: stage, onContinue: onContinue),
  ),
);

/// Shown once after setup (RON-370): congratulations, then the terms. It
/// closes only when the terms are agreed to, or by signing out.
class WorkspaceWelcome extends ConsumerStatefulWidget {
  const WorkspaceWelcome({
    super.key,
    required this.stage,
    required this.onContinue,
  });

  final WelcomeStage stage;

  /// The congratulations were read.
  final VoidCallback onContinue;

  @override
  ConsumerState<WorkspaceWelcome> createState() => _WorkspaceWelcomeState();
}

class _WorkspaceWelcomeState extends ConsumerState<WorkspaceWelcome> {
  late WelcomeStage _stage = widget.stage;
  bool _readToEnd = false;
  bool _signingOut = false;

  static const _tall = Size.fromHeight(AppSizes.control);

  void _continue() {
    widget.onContinue();
    setState(() => _stage = WelcomeStage.terms);
  }

  Future<void> _signOut() async {
    setState(() => _signingOut = true);
    try {
      await signOutWithDraftCheck(context, ref);
    } finally {
      if (mounted) setState(() => _signingOut = false);
    }
  }

  /// Also when all the terms fit without scrolling.
  bool _onMetrics(ScrollMetrics metrics) {
    if (!_readToEnd && metrics.extentAfter < 1) {
      setState(() => _readToEnd = true);
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final terms = _stage == WelcomeStage.terms;
    return PopScope(
      canPop: false,
      child: CentredPage(
        child: Semantics(
          scopesRoute: true,
          namesRoute: true,
          explicitChildNodes: true,
          label: terms ? 'Terms and conditions' : 'Welcome',
          child: Scaffold(
            key: ValueKey(_stage),
            body: SafeArea(
              bottom: false,
              child: terms ? _terms(context) : _congratulations(context),
            ),
          ),
        ),
      ),
    );
  }

  Widget _congratulations(BuildContext context) {
    final theme = Theme.of(context);
    return ActionFooterLayout(
      actions: [
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: _tall),
          onPressed: _continue,
          child: const Text('Continue'),
        ),
      ],
      builder: (context, inline) => LayoutBuilder(
        builder: (context, box) {
          final padding = _padding(context);
          return SingleChildScrollView(
            padding: padding,
            child: ConstrainedBox(
              constraints: BoxConstraints(
                minHeight: (box.maxHeight - padding.vertical).clamp(
                  0,
                  double.infinity,
                ),
              ),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Center(child: _Seal()),
                  const SizedBox(height: AppSpacing.s24),
                  Semantics(
                    header: true,
                    // Already large: more would break its longest word.
                    child: MediaQuery.withClampedTextScaling(
                      maxScaleFactor: 1.2,
                      child: Text(
                        'Congratulations, you’re all set!',
                        textAlign: TextAlign.center,
                        style: AppTypography.pageHeading(theme),
                      ),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s12),
                  Text(
                    'You’ve finished setting up your invoicing workspace. '
                    'Next, review the terms and conditions, then we’ll take '
                    'you to your dashboard.',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  ...inline,
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _terms(BuildContext context) {
    final theme = Theme.of(context);
    return ActionFooterLayout(
      actions: [
        Semantics(
          liveRegion: true,
          container: true,
          child: Text(
            _readToEnd
                ? 'You’ve reached the end.'
                : 'Scroll to the end to continue.',
            style: AppTypography.helper(theme),
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: _tall),
          onPressed: _readToEnd && !_signingOut
              ? () => Navigator.of(context).pop(true)
              : null,
          child: const Text('I’ve read and agree'),
        ),
        const SizedBox(height: AppSpacing.s4),
        TextButton(
          style: TextButton.styleFrom(
            minimumSize: const Size.fromHeight(AppSizes.controlSmall),
          ),
          onPressed: _signingOut ? null : _signOut,
          child: Text(_signingOut ? 'Signing out…' : 'Sign out'),
        ),
      ],
      builder: (context, inline) =>
          NotificationListener<ScrollMetricsNotification>(
            onNotification: (n) => _onMetrics(n.metrics),
            child: NotificationListener<ScrollUpdateNotification>(
              onNotification: (n) => _onMetrics(n.metrics),
              child: Scrollbar(
                child: SingleChildScrollView(
                  primary: true,
                  padding: _padding(context),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const AuthHeading(
                        'Terms and conditions',
                        subtitle:
                            'Please read and agree to these terms to use your '
                            'workspace. This is sample text.',
                      ),
                      for (final (title, body) in sampleTerms) ...[
                        const SizedBox(height: AppSpacing.s24),
                        Semantics(
                          header: true,
                          child: Text(
                            title,
                            style: AppTypography.rowTitle(theme),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.s4),
                        Text(
                          body,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                      ...inline,
                    ],
                  ),
                ),
              ),
            ),
          ),
    );
  }

  EdgeInsets _padding(BuildContext context) => AppLayout.scrollPadding(
    context,
    const EdgeInsets.fromLTRB(
      AppSpacing.s16,
      AppSpacing.s24,
      AppSpacing.s16,
      AppSpacing.s16,
    ),
  );
}

/// The tick over the congratulations. It settles in once, as a new state's
/// icon does; with reduced motion it is simply there.
class _Seal extends StatelessWidget {
  const _Seal();

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final seal = ExcludeSemantics(
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: colors.primary,
          shape: BoxShape.circle,
        ),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.s20),
          child: Icon(Icons.check_rounded, size: 40, color: colors.onPrimary),
        ),
      ),
    );
    if (AppMotion.reduced(context)) return seal;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: AppMotion.durationStandard,
      curve: AppMotion.decelerate,
      child: seal,
      builder: (context, t, child) => Opacity(
        opacity: 0.3 + 0.7 * t,
        child: Transform.scale(scale: 0.85 + 0.15 * t, child: child),
      ),
    );
  }
}
