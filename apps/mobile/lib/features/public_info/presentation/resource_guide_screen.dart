/// The web's Resource Guide (`marketing-resource-guide.tsx`). The web's two
/// tables are rows here, and each PDF opens on invoices.ph in the browser.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_widgets.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';

class ResourceGuideScreen extends ConsumerStatefulWidget {
  const ResourceGuideScreen({super.key});

  @override
  ConsumerState<ResourceGuideScreen> createState() =>
      _ResourceGuideScreenState();
}

class _ResourceGuideScreenState extends ConsumerState<ResourceGuideScreen> {
  final _guide = MarketingContent.instance.resourceGuide;
  late final _groups = {
    for (final group in _guide.industryGroups) group.id: GlobalKey(),
  };

  void _jumpTo(String id) {
    if (_groups[id]?.currentContext case final target?) {
      Scrollable.ensureVisible(
        target,
        duration: AppMotion.reduced(context)
            ? Duration.zero
            : AppMotion.durationPage,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final body = theme.textTheme.bodyMedium;

    Widget heading(String title) => Padding(
      padding: const EdgeInsets.only(
        top: AppSpacing.s24,
        bottom: AppSpacing.s12,
      ),
      child: Semantics(
        header: true,
        child: Text(title, style: AppTypography.sectionTitle(theme)),
      ),
    );

    Widget text(String value, [TextStyle? style]) => Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s8),
      child: Text(value, style: style ?? body),
    );

    Widget card(String title, List<Widget> children) => PublicCard(
      children: [
        PublicCardTitle(title),
        const SizedBox(height: AppSpacing.s4),
        ...children,
      ],
    );

    Widget bullet(String value) => Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(child: Text('•', style: body)),
          const SizedBox(width: AppSpacing.s8),
          Expanded(child: Text(value, style: body)),
        ],
      ),
    );

    Widget label(String value) => Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s8, bottom: AppSpacing.s4),
      child: Text(value, style: AppTypography.groupLabel(theme)),
    );

    return PublicInfoScaffold(
      title: NavCopy.resourceGuide,
      children: [
        PublicPageHeading(
          eyebrow: _guide.eyebrow,
          title: _guide.title,
          lead: _guide.description,
        ),
        // The web's filled block.
        Material(
          color: theme.colorScheme.primaryContainer,
          borderRadius: BorderRadius.circular(AppRadii.card),
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.s16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  ResourceGuideCopy.deadlineLabel,
                  style: AppTypography.groupLabel(theme),
                ),
                const SizedBox(height: AppSpacing.s4),
                Text(_guide.deadlineDate, style: theme.textTheme.headlineSmall),
                const SizedBox(height: AppSpacing.s8),
                for (final line in _guide.deadlineLines) text(line),
              ],
            ),
          ),
        ),
        heading(ResourceGuideCopy.downloads),
        for (final file in _guide.downloads)
          card(file.title, [
            text(file.description),
            text(file.meta, AppTypography.helper(theme)),
            // The phone's browser downloads or shows the file.
            for (final (label, primary) in const [
              (ResourceGuideCopy.download, true),
              (ResourceGuideCopy.view, false),
            ])
              PublicPageAction(
                label: label,
                primary: primary,
                external: true,
                onPressed: () => openOutside(
                  context,
                  ref,
                  officialSupportUrl(file.href.substring(1)),
                ),
              ),
          ]),
        heading(ResourceGuideCopy.questionsTitle),
        for (final (title, description) in _guide.questions)
          card(title, [text(description)]),
        heading(ResourceGuideCopy.coverageTitle),
        text(ResourceGuideCopy.coverageLead),
        text(ResourceGuideCopy.coverageIntro),
        for (final condition in _guide.coverageConditions) bullet(condition),
        heading(ResourceGuideCopy.classificationsTitle),
        for (final row in _guide.salesClassifications)
          card(row.size, [text(row.sales), text(row.status)]),
        text(
          ResourceGuideCopy.classificationsNote,
          AppTypography.helper(theme),
        ),
        card(ResourceGuideCopy.laterTitle, [text(ResourceGuideCopy.laterBody)]),
        card(ResourceGuideCopy.branchesTitle, [
          text(ResourceGuideCopy.branchesBody),
        ]),
        heading(ResourceGuideCopy.requirementsTitle),
        text(ResourceGuideCopy.requirementsLead),
        for (final (index, (title, description))
            in _guide.coreRequirements.indexed)
          PublicCard(
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ExcludeSemantics(
                    child: AppAvatar(
                      name: '${index + 1}',
                      size: AppSizes.avatar,
                    ),
                  ),
                  const SizedBox(width: AppSpacing.s12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        PublicCardTitle(title),
                        const SizedBox(height: AppSpacing.s4),
                        Text(description, style: body),
                      ],
                    ),
                  ),
                ],
              ),
            ],
          ),
        text(ResourceGuideCopy.basis, AppTypography.helper(theme)),
        card(ResourceGuideCopy.basicsTitle, [
          text(ResourceGuideCopy.basicsBody),
        ]),
        card(ResourceGuideCopy.withholdingTitle, [
          text(ResourceGuideCopy.withholdingBody),
        ]),
        text(ResourceGuideCopy.assign),
        // One child, so every group a jump link names is built with it.
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            heading(ResourceGuideCopy.industriesTitle),
            Wrap(
              spacing: AppSpacing.s8,
              children: [
                for (final group in _guide.industryGroups)
                  TextButton(
                    onPressed: () => _jumpTo(group.id),
                    child: Text(group.title),
                  ),
              ],
            ),
            for (final group in _guide.industryGroups) ...[
              KeyedSubtree(key: _groups[group.id], child: heading(group.title)),
              if (group.intro case final intro?) text(intro),
              for (final entry in group.entries)
                card(entry.name, [
                  if (entry.examples case final examples?)
                    text(examples, AppTypography.helper(theme)),
                  label(ResourceGuideCopy.covered),
                  text(entry.covered),
                  label(ResourceGuideCopy.invoice),
                  text(entry.invoice),
                  label(ResourceGuideCopy.actions),
                  for (final action in entry.actions) bullet(action),
                  if (group.id == 'online-marketplaces') ...[
                    label(ResourceGuideCopy.whoIssues),
                    for (final (sale, issuer) in _guide.marketplaceInvoiceTable)
                      MergeSemantics(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            text(sale),
                            text(issuer, AppTypography.helper(theme)),
                          ],
                        ),
                      ),
                  ],
                ]),
              for (final note in group.notes) text(note),
            ],
          ],
        ),
        heading(ResourceGuideCopy.referencesTitle),
        for (final reference in _guide.regulatoryReferences) bullet(reference),
        const SizedBox(height: AppSpacing.s12),
        text(_guide.disclaimer, AppTypography.helper(theme)),
        PublicPageAction(
          label: InformationCopy.createAccount,
          primary: true,
          onPressed: () => followPublicLink(context, ref, '/register'),
        ),
        PublicPageAction(
          label: ResourceGuideCopy.whoMustComply,
          onPressed: () => followPublicLink(
            context,
            ref,
            '/articles/who-must-comply-e-invoicing-deadline',
          ),
        ),
      ],
    );
  }
}
