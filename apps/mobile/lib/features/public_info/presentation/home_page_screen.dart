/// The web's public home page and its onboarding tutorial (RON-337):
/// `marketing-home.tsx` and `marketing-video.tsx`. Nothing here calls the
/// server; the video opens outside the app, so no video SDK is added.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_pages.dart';
import 'package:mobile/features/public_info/presentation/public_info_widgets.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

class HomePageScreen extends ConsumerWidget {
  const HomePageScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);

    Widget section(String title) => Padding(
      padding: const EdgeInsets.only(
        top: AppSpacing.s16,
        bottom: AppSpacing.s12,
      ),
      child: Semantics(
        header: true,
        child: Text(title, style: AppTypography.sectionTitle(theme)),
      ),
    );

    Widget card((String, String) content, {int? step}) {
      final (title, body) = content;
      final text = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          PublicCardTitle(title),
          const SizedBox(height: AppSpacing.s4),
          Text(body, style: theme.textTheme.bodyMedium),
        ],
      );
      return PublicCard(
        children: [
          if (step == null)
            text
          else
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ExcludeSemantics(
                  child: AppAvatar(name: '$step', size: AppSizes.avatar),
                ),
                const SizedBox(width: AppSpacing.s12),
                Expanded(child: text),
              ],
            ),
        ],
      );
    }

    // The web's account links. "Sign in" leaves the public pages: the router
    // sends a signed-in user on to their own first screen.
    List<Widget> accountLinks() => [
      PublicPageAction(
        label: HomeCopy.createAccount,
        primary: true,
        onPressed: () => followPublicLink(context, ref, '/register'),
      ),
      PublicPageAction(
        label: HomeCopy.signIn,
        onPressed: () => context.go('/'),
      ),
    ];

    return PublicInfoScaffold(
      title: HomeCopy.label,
      // As on the web, the home page ends with its own.
      showCallout: false,
      children: [
        const PublicPageHeading(
          eyebrow: HomeCopy.eyebrow,
          title: HomeCopy.accreditation,
        ),
        Text.rich(
          const TextSpan(
            children: [
              TextSpan(text: '${HomeCopy.intro} '),
              TextSpan(
                text: HomeCopy.introStrong,
                style: TextStyle(fontWeight: FontWeight.w600),
              ),
              TextSpan(text: ' ${HomeCopy.introRest}'),
            ],
          ),
          style: theme.textTheme.bodyLarge,
        ),
        ...accountLinks(),
        const SizedBox(height: AppSpacing.s12),
        Text(KnowledgeCopy.deadline, style: AppTypography.groupLabel(theme)),
        const SizedBox(height: AppSpacing.s16),
        for (final item in HomeCopy.atAGlance) card(item),
        Text(HomeCopy.sourceNote, style: AppTypography.helper(theme)),
        Wrap(
          spacing: AppSpacing.s8,
          children: [
            for (final (label, url) in HomeCopy.sources)
              PublicLinkButton(label: label, href: url),
          ],
        ),
        const _Tutorial(),
        section(HomeCopy.servicesTitle),
        for (final item in HomeCopy.services) card(item),
        section(HomeCopy.howItWorks),
        for (final (index, item) in HomeCopy.steps.indexed)
          card(item, step: index + 1),
        section(RequirementsCopy.title),
        Text(RequirementsCopy.intro, style: theme.textTheme.bodyMedium),
        const SizedBox(height: AppSpacing.s12),
        const DocumentChecklist(),
        section(HomeCopy.faqTitle),
        GroupedListCard(
          children: [
            for (final (question, answer) in HomeCopy.questions)
              ExpansionTile(
                shape: const Border(),
                collapsedShape: const Border(),
                minTileHeight: AppSpacing.s48,
                expandedCrossAxisAlignment: CrossAxisAlignment.start,
                childrenPadding: const EdgeInsets.fromLTRB(
                  AppSpacing.s16,
                  0,
                  AppSpacing.s16,
                  AppSpacing.s12,
                ),
                title: Text(question, style: AppTypography.rowTitle(theme)),
                children: [LinkedText(infoInline(answer))],
              ),
          ],
        ),
        const Wrap(
          spacing: AppSpacing.s8,
          children: [
            PublicLinkButton(label: HomeCopy.allFaqs, href: '/faq'),
            PublicLinkButton(label: HomeCopy.helpCenter, href: '/help'),
          ],
        ),
        section(HomeCopy.ctaTitle),
        Text(HomeCopy.ctaBody, style: theme.textTheme.bodyMedium),
        ...accountLinks(),
      ],
    );
  }
}

class _Tutorial extends ConsumerWidget {
  const _Tutorial();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s16),
      child: PublicCard(
        children: [
          Text(TutorialCopy.eyebrow, style: AppTypography.groupLabel(theme)),
          const SizedBox(height: AppSpacing.s4),
          const PublicCardTitle(TutorialCopy.title),
          const SizedBox(height: AppSpacing.s4),
          Text(TutorialCopy.lead, style: theme.textTheme.bodyMedium),
          PublicPageAction(
            label: TutorialCopy.watch,
            external: true,
            onPressed: () => openOutside(
              context,
              ref,
              officialSupportUrl(TutorialCopy.videoPath),
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          Text(TutorialCopy.disclaimer, style: AppTypography.helper(theme)),
        ],
      ),
    );
  }
}
