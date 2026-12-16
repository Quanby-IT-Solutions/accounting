/// The building blocks of the public pages (PUB-1): one scaffold, the page
/// heading, a sentence with its links, and a card. UIUX-P5: hairline cards,
/// sentence case, tokens only; REL-2: every link is a 48 dp button of its
/// own (a link inside a sentence would be a smaller target).
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';
import 'package:mobile/features/public_info/presentation/assistant_launcher.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';

/// A public page: the bar with back (or close when nothing is under it),
/// then the page's content in one scroll view.
class PublicInfoScaffold extends StatelessWidget {
  const PublicInfoScaffold({
    super.key,
    required this.title,
    required this.children,
    this.showAssistant = true,
  });

  final String title;
  final List<Widget> children;

  /// Off on the assistant's own screen.
  final bool showAssistant;

  @override
  Widget build(BuildContext context) {
    final canPop = context.canPop();
    return CentredPage(
      child: Scaffold(
        appBar: AppCompactHeader.sub(
          title: title,
          leading: canPop
              ? null
              : CloseButton(onPressed: () => context.go('/')),
        ),
        floatingActionButton: showAssistant ? assistantLauncher(context) : null,
        body: SafeArea(
          top: false,
          child: ListView(
            padding: EdgeInsets.fromLTRB(
              AppSpacing.s16,
              AppSpacing.s8,
              AppSpacing.s16,
              AppSpacing.s32 + (showAssistant ? assistantLauncherClearance : 0),
            ),
            children: children,
          ),
        ),
      ),
    );
  }
}

/// The web's page heading: the small line, the title and the lead.
class PublicPageHeading extends StatelessWidget {
  const PublicPageHeading({
    super.key,
    this.eyebrow,
    required this.title,
    this.lead,
  });

  PublicPageHeading.copy(PageCopy copy, {Key? key})
    : this(key: key, eyebrow: copy.eyebrow, title: copy.title, lead: copy.lead);

  final String? eyebrow;
  final String title;
  final String? lead;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (eyebrow case final line?) ...[
            Text(line, style: AppTypography.groupLabel(theme)),
            const SizedBox(height: AppSpacing.s4),
          ],
          Semantics(
            header: true,
            child: Text(title, style: AppTypography.pageHeading(theme)),
          ),
          if (lead case final line?) ...[
            const SizedBox(height: AppSpacing.s8),
            Text(
              line,
              style: theme.textTheme.bodyLarge?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// A sentence in [parts], then one button per link in it.
class LinkedText extends ConsumerWidget {
  const LinkedText(
    this.parts, {
    super.key,
    this.style,
    this.extraLinks = const [],
  });

  final List<InlinePart> parts;
  final TextStyle? style;

  /// Links after the sentence that are not in it (a FAQ's source link).
  final List<InlinePart> extraLinks;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final base = style ?? theme.textTheme.bodyMedium;
    final links = [
      for (final part in [...parts, ...extraLinks])
        if (part.href case final href? when canFollow(ref, href)) part,
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text.rich(
          TextSpan(
            style: base,
            children: [
              for (final part in parts)
                TextSpan(
                  text: part.text,
                  style: part.bold || part.href != null
                      ? const TextStyle(fontWeight: FontWeight.w600)
                      : part.code
                      ? TextStyle(
                          fontFamily: 'monospace',
                          backgroundColor:
                              theme.colorScheme.surfaceContainerHighest,
                        )
                      : null,
                ),
            ],
          ),
        ),
        if (links.isNotEmpty)
          Wrap(
            spacing: AppSpacing.s8,
            children: [
              for (final link in links)
                PublicLinkButton(label: link.text, href: link.href!),
            ],
          ),
      ],
    );
  }
}

/// A link of the public pages as a 48 dp text button: an outside page
/// carries the external-link icon.
class PublicLinkButton extends ConsumerWidget {
  const PublicLinkButton({super.key, required this.label, required this.href});

  final String label;
  final String href;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final outside = appLocationFor(href) == null;
    return TextButton.icon(
      style: TextButton.styleFrom(
        minimumSize: const Size(48, AppSpacing.s48),
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s8),
        alignment: AlignmentDirectional.centerStart,
      ),
      onPressed: () => followPublicLink(context, ref, href),
      icon: Icon(
        outside ? LucideIcons.externalLink : LucideIcons.arrowRight,
        size: 16,
      ),
      label: Text(label),
    );
  }
}

/// One hairline card (UIUX-P5) around [children].
class PublicCard extends StatelessWidget {
  const PublicCard({super.key, required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    margin: const EdgeInsets.only(bottom: AppSpacing.s12),
    padding: const EdgeInsets.all(AppSpacing.s16),
    decoration: AppSurfaces.card(Theme.of(context).colorScheme),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: children,
    ),
  );
}

/// A card's title, announced as a header.
class PublicCardTitle extends StatelessWidget {
  const PublicCardTitle(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    child: Text(text, style: AppTypography.rowTitle(Theme.of(context))),
  );
}

/// The web's `CardCopy`: the sentence with its links, then the check list.
class InfoCardBody extends StatelessWidget {
  const InfoCardBody(this.card, {super.key});

  final InfoCard card;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (card.description case final text?) ...[
          const SizedBox(height: AppSpacing.s4),
          LinkedText(infoInline(text)),
        ],
        for (final item in card.items)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s8),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ExcludeSemantics(
                  child: Icon(
                    LucideIcons.circleCheck,
                    size: 16,
                    color: theme.colorScheme.primary,
                  ),
                ),
                const SizedBox(width: AppSpacing.s8),
                Expanded(child: Text(item, style: theme.textTheme.bodyMedium)),
              ],
            ),
          ),
      ],
    );
  }
}

/// A full-width secondary or primary button at the end of a page.
class PublicPageAction extends StatelessWidget {
  const PublicPageAction({
    super.key,
    required this.label,
    required this.onPressed,
    this.primary = false,
    this.external = false,
  });

  final String label;

  /// Null disables the button.
  final VoidCallback? onPressed;
  final bool primary;

  /// Opens outside the app: the external-link icon says so.
  final bool external;

  @override
  Widget build(BuildContext context) {
    final style = ButtonStyle(
      minimumSize: const WidgetStatePropertyAll(Size(48, AppSizes.control)),
      shape: const WidgetStatePropertyAll(StadiumBorder()),
    );
    final child = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Flexible(child: Text(label, textAlign: TextAlign.center)),
        if (external) ...[
          const SizedBox(width: AppSpacing.s8),
          const Icon(LucideIcons.externalLink, size: 18),
        ],
      ],
    );
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s12),
      // Full width inside a card too, whose column does not stretch.
      child: SizedBox(
        width: double.infinity,
        child: primary
            ? FilledButton(style: style, onPressed: onPressed, child: child)
            : OutlinedButton(style: style, onPressed: onPressed, child: child),
      ),
    );
  }
}
