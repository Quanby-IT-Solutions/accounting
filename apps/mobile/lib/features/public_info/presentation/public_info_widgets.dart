/// The building blocks of the public pages (PUB-1): one scaffold, the page
/// heading, a sentence with its links, and a card. UIUX-P5: hairline cards,
/// sentence case, tokens only; REL-2: every link is a 48 dp button of its
/// own (a link inside a sentence would be a smaller target).
library;

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/night_scope.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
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
    this.barTitle = false,
    this.showCallout = true,
  });

  /// Names the page in the bar, for one with no heading of its own.
  final bool barTitle;

  final String title;
  final List<Widget> children;

  /// The web's footer callout, on every page of the web but the home page.
  final bool showCallout;

  /// Off on the assistant's own screen.
  final bool showAssistant;

  @override
  Widget build(BuildContext context) {
    final canPop = context.canPop();
    final floating = showAssistant ? assistantLauncher(context) : null;
    return NightScope(
      child: CentredPage(
        child: Scaffold(
          // Each page names itself in its heading; the bar only goes back.
          appBar: AppCompactHeader.sub(
            title: barTitle ? title : '',
            leading: canPop
                ? null
                : CloseButton(onPressed: () => context.go('/')),
          ),
          floatingActionButton: floating,
          // The page runs under the system's gesture bar, like sign-in; the
          // list's end padding keeps its last rows above it.
          body: SafeArea(
            top: false,
            bottom: false,
            child: ListView(
              // The Ask Assistant button floats over the page; the space at
              // the end lets the last rows scroll clear of it (RON-474).
              padding: EdgeInsets.fromLTRB(
                AppSpacing.s16,
                AppSpacing.s8,
                AppSpacing.s16,
                (floating != null
                        ? assistantLauncherClearance
                        : AppSpacing.s32) +
                    MediaQuery.paddingOf(context).bottom,
              ),
              children: [...children, if (showCallout) const _FooterCallout()],
            ),
          ),
        ),
      ),
    );
  }
}

/// The web's `MarketingFooterCallout`, with its account links.
class _FooterCallout extends ConsumerWidget {
  const _FooterCallout();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s24),
      child: Material(
        color: theme.colorScheme.primaryContainer,
        borderRadius: BorderRadius.circular(AppRadii.card),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(CalloutCopy.eyebrow, style: AppTypography.groupLabel(theme)),
              const SizedBox(height: AppSpacing.s8),
              Text(HomeCopy.ctaTitle, style: AppTypography.sectionTitle(theme)),
              const SizedBox(height: AppSpacing.s8),
              Text(CalloutCopy.body, style: theme.textTheme.bodyMedium),
              PublicPageAction(
                label: HomeCopy.createAccount,
                primary: true,
                onPressed: () => followPublicLink(context, ref, '/register'),
              ),
              PublicPageAction(
                label: HomeCopy.signIn,
                onPressed: () => context.go('/'),
              ),
            ],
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
    this.deadline = false,
  });

  PublicPageHeading.copy(PageCopy copy, {Key? key})
    : this(key: key, eyebrow: copy.eyebrow, title: copy.title, lead: copy.lead);

  /// The BIR date in a pill, at the end of the eyebrow's line.
  final bool deadline;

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
          if (eyebrow != null || deadline) ...[
            SizedBox(
              width: double.infinity,
              child: Wrap(
                alignment: eyebrow == null
                    ? WrapAlignment.end
                    : WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: AppSpacing.s8,
                children: [
                  if (eyebrow case final line?)
                    Text(
                      line,
                      style: AppTypography.groupLabel(
                        theme,
                      ).copyWith(color: theme.colorScheme.primaryFixedDim),
                    ),
                  if (deadline)
                    const StatusPill(
                      KnowledgeCopy.deadline,
                      tone: StatusTone.tag,
                    ),
                ],
              ),
            ),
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

/// A sentence in [parts], its links tappable in place as on the web, then one
/// button per link in [extraLinks].
class LinkedText extends ConsumerStatefulWidget {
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
  ConsumerState<LinkedText> createState() => _LinkedTextState();
}

class _LinkedTextState extends ConsumerState<LinkedText> {
  final _taps = <TapGestureRecognizer>[];

  void _disposeTaps() {
    for (final tap in _taps) {
      tap.dispose();
    }
    _taps.clear();
  }

  @override
  void dispose() {
    _disposeTaps();
    super.dispose();
  }

  TapGestureRecognizer _tap(String href) {
    final tap = TapGestureRecognizer()
      ..onTap = () => followPublicLink(context, ref, href);
    _taps.add(tap);
    return tap;
  }

  TextSpan _span(ThemeData theme, InlinePart part) {
    if (part.href case final href? when canFollow(ref, href)) {
      return TextSpan(
        text: part.text,
        style: TextStyle(
          fontWeight: FontWeight.w600,
          color: theme.colorScheme.primary,
          decoration: TextDecoration.underline,
          decorationColor: theme.colorScheme.primary,
        ),
        recognizer: _tap(href),
      );
    }
    return TextSpan(
      text: part.text,
      style: part.bold
          ? const TextStyle(fontWeight: FontWeight.w600)
          : part.code
          ? TextStyle(
              fontFamily: 'monospace',
              backgroundColor: theme.colorScheme.surfaceContainerHighest,
            )
          : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    _disposeTaps();
    final links = [
      for (final part in widget.extraLinks)
        if (part.href case final href? when canFollow(ref, href)) part,
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text.rich(
          TextSpan(
            style: widget.style ?? theme.textTheme.bodyMedium,
            children: [for (final part in widget.parts) _span(theme, part)],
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

/// One section of the privacy policy or the terms of use.
List<Widget> legalSection(ThemeData theme, LegalSection section) => [
  const SizedBox(height: AppSpacing.s24),
  Semantics(
    header: true,
    child: Text(section.title, style: AppTypography.sectionTitle(theme)),
  ),
  for (final paragraph in section.paragraphs) ...[
    const SizedBox(height: AppSpacing.s8),
    LinkedText(infoInline(paragraph)),
  ],
  for (final item in section.items) ...[
    const SizedBox(height: AppSpacing.s8),
    Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ExcludeSemantics(child: Text('•', style: theme.textTheme.bodyMedium)),
        const SizedBox(width: AppSpacing.s8),
        Expanded(child: LinkedText(infoInline(item))),
      ],
    ),
  ],
];
