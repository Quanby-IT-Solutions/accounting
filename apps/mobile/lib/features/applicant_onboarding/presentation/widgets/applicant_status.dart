import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_application_parts.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';

/// The web's words (`marketing-onboarding-status.tsx`).
const applicantStatusSubtitle = 'Track your application here.';
const applicantStatusNote =
    'This page updates on its own. We’ll email you once you’re approved, and '
    'if we need any changes, you’ll see the request here.';

typedef _Stage = ({String title, String text, bool done});

/// What the applicant sees once the application is sent, until and after it
/// is approved (RON-398, the web's `ApplicationStatus`). Its confetti is left
/// out: the app has no decorative motion.
class ApplicantStatusView extends StatelessWidget {
  const ApplicantStatusView({
    super.key,
    required this.application,
    required this.openActions,
  });

  final ApplicantApplication application;

  /// "Open your workspace", shown once approved.
  final List<Widget> openActions;

  @override
  Widget build(BuildContext context) {
    final approved = application.status == ApplicantStatus.approved;
    final submittedAt = application.submittedAt;
    final stages = <_Stage>[
      (
        title: 'Application submitted',
        text: submittedAt == null
            ? 'We have your application.'
            : formatManilaInstantLong(submittedAt),
        done: true,
      ),
      (
        title: approved ? 'Review complete' : 'Under review',
        text: approved
            ? 'Your details and documents were approved.'
            : 'Our team is checking your details and documents.',
        done: approved,
      ),
      (
        title: 'Workspace ready',
        text: approved
            ? 'You can open your accounting workspace now.'
            : 'Opens here once your application is approved.',
        done: approved,
      ),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        _Card(child: _message(context, approved)),
        const SizedBox(height: AppSpacing.s16),
        _Card(child: _progress(context, approved, stages)),
        const SizedBox(height: AppSpacing.s16),
        _Details(application: application),
        const SizedBox(height: AppSpacing.s8),
        Wrap(
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: AppSpacing.s4,
          children: [
            Text('Need help?', style: AppTypography.helper(Theme.of(context))),
            TextButton(
              style: authLinkStyle,
              onPressed: () => context.push(PublicInfoRoutes.contact),
              child: const Text('Contact support'),
            ),
          ],
        ),
      ],
    );
  }

  Widget _message(BuildContext context, bool approved) {
    final theme = Theme.of(context);
    final (fill, ink) = BrandColors.status(
      theme.colorScheme,
      StatusHue.positive,
    );
    final business = applicantText(application.details, 'legalName');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ExcludeSemantics(
          child: CircleAvatar(
            radius: 28,
            backgroundColor: fill,
            child: Icon(Icons.check_rounded, size: 32, color: ink),
          ),
        ),
        const SizedBox(height: AppSpacing.s16),
        // Announced when the page turns from under review to approved.
        Semantics(
          header: true,
          liveRegion: true,
          child: Text(
            approved
                ? 'Congratulations, you’re approved!'
                : 'Congratulations, your application is in!',
            style: AppTypography.sectionTitle(theme),
            textAlign: TextAlign.center,
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        Text.rich(
          TextSpan(
            children: [
              TextSpan(
                text: approved
                    ? 'The accounting workspace'
                    : 'Thank you for choosing invoices.ph. We received the '
                          'application',
              ),
              if (business.isNotEmpty) ...[
                const TextSpan(text: ' for '),
                TextSpan(
                  text: business,
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ],
              TextSpan(
                text: approved ? ' is ready.' : ' and it’s now with our team.',
              ),
            ],
          ),
          style: theme.textTheme.bodyMedium,
          textAlign: TextAlign.center,
        ),
        if (approved) ...[
          const SizedBox(height: AppSpacing.s16),
          ...openActions,
        ],
      ],
    );
  }

  Widget _progress(BuildContext context, bool approved, List<_Stage> stages) {
    final theme = Theme.of(context);
    // The first stage that is not done is the current one.
    final current = stages.indexWhere((stage) => !stage.done);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            approved ? 'Your progress' : 'What happens next',
            style: AppTypography.sectionTitle(theme),
          ),
        ),
        for (final (index, stage) in stages.indexed) ...[
          const SizedBox(height: AppSpacing.s16),
          _StageRow(number: index + 1, stage: stage, current: index == current),
        ],
        if (!approved) ...[
          const SizedBox(height: AppSpacing.s16),
          Text(applicantStatusNote, style: AppTypography.helper(theme)),
        ],
      ],
    );
  }
}

/// One stage. Done is a tick, current a filled number, next an outlined one,
/// and a screen reader hears the state in words.
class _StageRow extends StatelessWidget {
  const _StageRow({
    required this.number,
    required this.stage,
    required this.current,
  });

  final int number;
  final _Stage stage;
  final bool current;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final (doneFill, doneInk) = BrandColors.status(colors, StatusHue.positive);
    final (fill, ink) = stage.done
        ? (doneFill, doneInk)
        : current
        ? (colors.primary, colors.onPrimary)
        : (colors.surface, colors.onSurfaceVariant);
    return MergeSemantics(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(
            child: Container(
              width: 28,
              height: 28,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: fill,
                shape: BoxShape.circle,
                border: stage.done || current
                    ? null
                    : Border.all(color: colors.outline),
              ),
              child: stage.done
                  ? Icon(Icons.check_rounded, size: 18, color: ink)
                  : Text(
                      '$number',
                      // The circle does not grow with the text.
                      textScaler: TextScaler.noScaling,
                      style: theme.textTheme.labelLarge?.copyWith(color: ink),
                    ),
            ),
          ),
          const SizedBox(width: AppSpacing.s12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  stage.title,
                  semanticsLabel: stage.done
                      ? '${stage.title} (done)'
                      : current
                      ? '${stage.title} (current step)'
                      : stage.title,
                  style: AppTypography.rowTitle(theme),
                ),
                Text(stage.text, style: AppTypography.helper(theme)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// The submitted details and documents, closed until asked for.
class _Details extends StatelessWidget {
  const _Details({required this.application});

  final ApplicantApplication application;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final count = application.documents.length;
    return Material(
      color: AppSurfaces.cardFill(colors),
      shape: AppSurfaces.cardShape(colors),
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        // The card has the only outline.
        shape: const Border(),
        collapsedShape: const Border(),
        childrenPadding: const EdgeInsets.fromLTRB(
          AppSpacing.s12,
          0,
          AppSpacing.s12,
          AppSpacing.s16,
        ),
        title: Text(
          'Submitted details and documents',
          style: AppTypography.rowTitle(theme),
        ),
        subtitle: Text(
          '$count ${count == 1 ? 'document' : 'documents'} uploaded',
        ),
        children: [ApplicantReview(application: application)],
      ),
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Material(
      color: AppSurfaces.cardFill(colors),
      shape: AppSurfaces.cardShape(colors),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: child,
      ),
    );
  }
}
