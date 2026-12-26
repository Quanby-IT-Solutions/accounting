/// The hub and the web's information pages (PUB-1): How it works, Pricing,
/// Requirements (the home page's documents checklist), FAQ and About. The
/// words come from the web (`marketing-information.tsx`,
/// `marketing-home.tsx`); nothing here calls the server.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/legal/legal_links.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_widgets.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

/// The hub's title.
const publicInfoTitle = 'Help and information';

/// Help and information: the web's menu and footer pages, and Ask
/// Assistant. Reached from sign-in and from Setup → About.
class PublicInfoHubScreen extends StatelessWidget {
  const PublicInfoHubScreen({super.key});

  @override
  Widget build(BuildContext context) {
    EntityRowTile row(IconData icon, String title, String location) =>
        EntityRowTile(
          icon: icon,
          title: title,
          showChevron: true,
          onTap: () => context.push(location),
        );
    final theme = Theme.of(context);
    return PublicInfoScaffold(
      title: publicInfoTitle,
      showCallout: false,
      children: [
        const PublicPageHeading(
          title: publicInfoTitle,
          lead: 'Guides, pricing, and support for invoices.ph',
          deadline: true,
        ),
        // The two things people come here for, side by side when they fit.
        LayoutBuilder(
          builder: (context, box) {
            final wide =
                box.maxWidth >= 300 &&
                MediaQuery.textScalerOf(context).scale(1) <= 1.3;
            final tiles = [
              _HubTile(
                icon: LucideIcons.mail,
                label: 'Contact support',
                onTap: () => context.push(PublicInfoRoutes.contact),
              ),
              _HubTile(
                icon: LucideIcons.ticket,
                label: NavCopy.trackTicket,
                onTap: () => context.push(PublicInfoRoutes.track),
              ),
            ];
            if (!wide) {
              return Column(
                children: [
                  tiles[0],
                  const SizedBox(height: AppSpacing.s8),
                  tiles[1],
                ],
              );
            }
            return IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(child: tiles[0]),
                  const SizedBox(width: AppSpacing.s8),
                  Expanded(child: tiles[1]),
                ],
              ),
            );
          },
        ),
        const SizedBox(height: AppSpacing.s16),
        const AppGroupLabel('Product'),
        GroupedListCard(
          dividerIndent: 68,
          children: [
            row(LucideIcons.house, HomeCopy.label, PublicInfoRoutes.home),
            row(
              LucideIcons.route,
              NavCopy.howItWorks,
              PublicInfoRoutes.howItWorks,
            ),
            row(LucideIcons.tag, NavCopy.pricing, PublicInfoRoutes.pricing),
            row(
              LucideIcons.listChecks,
              NavCopy.requirements,
              PublicInfoRoutes.requirements,
            ),
            row(LucideIcons.circleHelp, NavCopy.faq, PublicInfoRoutes.faq),
          ],
        ),
        const SizedBox(height: AppSpacing.s16),
        const AppGroupLabel('Support'),
        GroupedListCard(
          dividerIndent: 68,
          children: [
            row(
              LucideIcons.lifeBuoy,
              NavCopy.helpCenter,
              PublicInfoRoutes.help,
            ),
            row(
              LucideIcons.mail,
              KnowledgeCopy.contactSupport,
              PublicInfoRoutes.contact,
            ),
            row(
              LucideIcons.library,
              NavCopy.resourceGuide,
              PublicInfoRoutes.resources,
            ),
            row(
              LucideIcons.ticket,
              NavCopy.trackTicket,
              PublicInfoRoutes.track,
            ),
            row(
              LucideIcons.bookOpen,
              NavCopy.articles,
              PublicInfoRoutes.search,
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.s16),
        const AppGroupLabel('Company'),
        GroupedListCard(
          dividerIndent: 68,
          children: [
            row(LucideIcons.info, NavCopy.about, PublicInfoRoutes.about),
          ],
        ),
        const SizedBox(height: AppSpacing.s24),
        Text(NavCopy.operatedBy, style: AppTypography.helper(theme)),
        const SizedBox(height: AppSpacing.s4),
        Text(NavCopy.notBir, style: AppTypography.helper(theme)),
      ],
    );
  }
}

/// One of the hub's two shortcuts.
class _HubTile extends StatelessWidget {
  const _HubTile({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Material(
      color: AppSurfaces.cardFill(colors),
      shape: AppSurfaces.cardShape(colors),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.s12),
          child: Row(
            children: [
              ExcludeSemantics(child: AppAvatar(icon: icon, size: 32)),
              const SizedBox(width: AppSpacing.s8),
              Expanded(
                child: Text(label, style: AppTypography.rowTitle(theme)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

MarketingContent get _content => MarketingContent.instance;

/// Required or Optional beside a checklist document (a word, not colour
/// alone).
Widget _requiredPill(int index) => StatusPill(
  index < MarketingContent.requiredDocuments
      ? RequirementsCopy.required
      : RequirementsCopy.optional,
  tone: index < MarketingContent.requiredDocuments
      ? StatusTone.info
      : StatusTone.tag,
);

/// The document titles, each with Required or Optional.
class DocumentChecklist extends StatelessWidget {
  const DocumentChecklist({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final documents = _content.documentChecklist;
    return GroupedListCard(
      children: [
        for (final (index, title) in documents.indexed)
          Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s16,
              vertical: AppSpacing.s12,
            ),
            child: MergeSemantics(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ExcludeSemantics(
                    child: Icon(
                      LucideIcons.circleCheck,
                      size: 18,
                      color: theme.colorScheme.primaryFixedDim,
                    ),
                  ),
                  const SizedBox(width: AppSpacing.s8),
                  Expanded(
                    child: Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      spacing: AppSpacing.s8,
                      runSpacing: AppSpacing.s4,
                      children: [
                        Text(title, style: theme.textTheme.bodyMedium),
                        _requiredPill(index),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

/// The web's How it works page.
class HowItWorksScreen extends ConsumerWidget {
  const HowItWorksScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return PublicInfoScaffold(
      title: NavCopy.howItWorks,
      children: [
        PublicPageHeading.copy(_content.howItWorks),
        for (final (index, step) in _content.howItWorksSteps.indexed)
          PublicCard(
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  AppAvatar(name: '${index + 1}', size: AppSizes.avatar),
                  const SizedBox(width: AppSpacing.s12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        PublicCardTitle(step.title),
                        InfoCardBody(step),
                      ],
                    ),
                  ),
                ],
              ),
            ],
          ),
        const SizedBox(height: AppSpacing.s12),
        Semantics(
          header: true,
          child: Text(
            InformationCopy.documentChecklist,
            style: AppTypography.sectionTitle(theme),
          ),
        ),
        const SizedBox(height: AppSpacing.s12),
        const DocumentChecklist(),
        const SizedBox(height: AppSpacing.s12),
        PublicPageAction(
          label: InformationCopy.createAccount,
          primary: true,
          onPressed: () => followPublicLink(context, ref, '/register'),
        ),
        PublicPageAction(
          label: InformationCopy.onboardingGuide,
          onPressed: () => followPublicLink(
            context,
            ref,
            '/articles/how-invoices-ph-onboarding-works',
          ),
        ),
      ],
    );
  }
}

/// The web's Pricing page: informational, no price is computed here.
class PricingScreen extends ConsumerWidget {
  const PricingScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return PublicInfoScaffold(
      title: NavCopy.pricing,
      children: [
        PublicPageHeading.copy(_content.pricing),
        for (final (index, plan) in _content.pricingPlans.indexed)
          PublicCard(
            children: [
              Text(
                index == 0
                    ? InformationCopy.onboardingPlan
                    : InformationCopy.servicePlan,
                style: AppTypography.groupLabel(theme),
              ),
              const SizedBox(height: AppSpacing.s4),
              Semantics(
                header: true,
                child: Text(
                  plan.title,
                  style: AppTypography.sectionTitle(theme),
                ),
              ),
              InfoCardBody(plan),
              index == 0
                  ? PublicPageAction(
                      label: InformationCopy.createAccount,
                      primary: true,
                      onPressed: () =>
                          followPublicLink(context, ref, '/register'),
                    )
                  : PublicPageAction(
                      label: InformationCopy.contactForPlans,
                      onPressed: () =>
                          followPublicLink(context, ref, '/contact'),
                    ),
            ],
          ),
      ],
    );
  }
}

/// The web's Requirements link: the home page's documents checklist.
class RequirementsScreen extends StatelessWidget {
  const RequirementsScreen({super.key});

  @override
  Widget build(BuildContext context) => const PublicInfoScaffold(
    title: NavCopy.requirements,
    children: [
      PublicPageHeading(
        title: RequirementsCopy.title,
        lead: RequirementsCopy.intro,
      ),
      DocumentChecklist(),
    ],
  );
}

/// The web's FAQ page: topics, each question opening to its answer.
class FaqScreen extends StatelessWidget {
  const FaqScreen({super.key});

  @override
  Widget build(BuildContext context) => PublicInfoScaffold(
    title: NavCopy.faq,
    children: [
      PublicPageHeading.copy(_content.faq),
      for (final topic in _content.faqTopics) ...[
        AppGroupLabel(topic.title),
        GroupedListCard(
          children: [for (final item in topic.questions) _FaqQuestion(item)],
        ),
        const SizedBox(height: AppSpacing.s16),
      ],
    ],
  );
}

class _FaqQuestion extends StatelessWidget {
  const _FaqQuestion(this.item);

  final FaqItem item;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final label = item.linkLabel;
    final href = item.href;
    // The web writes the link after the answer: "… is <link>."
    final parts = [
      ...infoInline(item.answer),
      if (label != null && href != null) ...[
        const InlinePart(' '),
        InlinePart(label, href: href),
        const InlinePart('.'),
      ],
    ];
    return ExpansionTile(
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
      title: Text(item.question, style: AppTypography.rowTitle(theme)),
      children: [LinkedText(parts)],
    );
  }
}

/// The web's About page.
class AboutScreen extends ConsumerWidget {
  const AboutScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return PublicInfoScaffold(
      title: NavCopy.about,
      children: [
        PublicPageHeading.copy(_content.about),
        for (final paragraph in _content.aboutParagraphs)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.s12),
            child: Text(paragraph, style: theme.textTheme.bodyMedium),
          ),
        for (final card in _content.aboutCards)
          PublicCard(
            children: [PublicCardTitle(card.title), InfoCardBody(card)],
          ),
        LinkedText([
          InlinePart('${_content.aboutDisclaimer} '),
          const InlinePart(
            InformationCopy.operatorSite,
            href: 'https://quanbyit.com/',
          ),
          const InlinePart('.'),
        ], style: AppTypography.helper(theme)),
        PublicPageAction(
          label: InformationCopy.createAccount,
          primary: true,
          onPressed: () => followPublicLink(context, ref, '/register'),
        ),
        PublicPageAction(
          label: InformationCopy.contactUs,
          onPressed: () => followPublicLink(context, ref, '/contact'),
        ),
      ],
    );
  }
}

/// "Help and information" under the sign-in form (PUB-1): open signed out.
class PublicInfoLink extends StatelessWidget {
  const PublicInfoLink({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      // As wide as its words when it shares a line with other links.
      widthFactor: 1,
      child: TextButton.icon(
        style: TextButton.styleFrom(
          foregroundColor: theme.colorScheme.onSurfaceVariant,
          minimumSize: const Size(48, AppSpacing.s48),
        ),
        onPressed: () => context.push(PublicInfoRoutes.hub),
        icon: const Icon(LucideIcons.lifeBuoy, size: 18),
        label: const Text(publicInfoTitle),
      ),
    );
  }
}

/// The web's Privacy Policy or Terms of Use, with its address on
/// invoices.ph as a second way to read it (STR-3).
class LegalScreen extends ConsumerWidget {
  const LegalScreen({super.key, required this.page});

  final LegalPage page;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final copy = switch (page) {
      LegalPage.privacyPolicy => MarketingContent.instance.privacy,
      LegalPage.terms => MarketingContent.instance.terms,
    };
    return PublicInfoScaffold(
      title: copy.title,
      showAssistant: false,
      children: [
        PublicPageHeading(title: copy.title, lead: copy.updated),
        for (final section in copy.sections) ...legalSection(theme, section),
        const SizedBox(height: AppSpacing.s24),
        OutlinedButton.icon(
          onPressed: () => openLegalPage(context, ref, page),
          icon: const Icon(LucideIcons.externalLink, size: 18),
          label: const Text(legalPageOnWeb),
        ),
      ],
    );
  }
}
