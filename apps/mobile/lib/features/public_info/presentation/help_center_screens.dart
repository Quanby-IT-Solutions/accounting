/// The web's Help Center (PUB-1): the help page, the article search with
/// its audience filter, and an article (`marketing-knowledge.tsx`). The
/// search runs on the phone over the same articles, with the web's rule.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_widgets.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

MarketingContent get _content => MarketingContent.instance;

/// An article in a list: category, title, description and audience, as the
/// web lists it. One tap target.
class _ArticleRow extends StatelessWidget {
  const _ArticleRow(this.article);

  final Article article;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return InkWell(
      onTap: () => context.push(PublicInfoRoutes.article(article.slug)),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(article.category, style: AppTypography.helper(theme)),
            const SizedBox(height: AppSpacing.s4),
            Text(article.title, style: AppTypography.rowTitle(theme)),
            const SizedBox(height: AppSpacing.s4),
            Text(article.description, style: theme.textTheme.bodyMedium),
            const SizedBox(height: AppSpacing.s4),
            Text(KnowledgeCopy.audienceTag, style: AppTypography.helper(theme)),
          ],
        ),
      ),
    );
  }
}

Widget _articleList(List<Article> articles) => GroupedListCard(
  children: [for (final article in articles) _ArticleRow(article)],
);

/// The search field of the help and search pages: Search opens the results.
class _SearchField extends StatelessWidget {
  const _SearchField({required this.controller, required this.onSearch});

  final TextEditingController controller;
  final VoidCallback onSearch;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      TextField(
        controller: controller,
        textInputAction: TextInputAction.search,
        onSubmitted: (_) => onSearch(),
        decoration: const InputDecoration(
          labelText: KnowledgeCopy.searchLabel,
          hintText: KnowledgeCopy.searchPlaceholder,
          prefixIcon: Icon(LucideIcons.search),
        ),
      ),
      PublicPageAction(
        label: KnowledgeCopy.search,
        primary: true,
        onPressed: onSearch,
      ),
    ],
  );
}

/// The web's Help Center page.
class HelpCenterScreen extends ConsumerStatefulWidget {
  const HelpCenterScreen({super.key});

  @override
  ConsumerState<HelpCenterScreen> createState() => _HelpCenterScreenState();
}

class _HelpCenterScreenState extends ConsumerState<HelpCenterScreen> {
  final _query = TextEditingController();

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    EntityRowTile row(String title, String href) => EntityRowTile(
      title: title,
      showChevron: true,
      onTap: () => followPublicLink(context, ref, href),
    );
    return PublicInfoScaffold(
      title: NavCopy.helpCenter,
      children: [
        const PublicPageHeading(
          eyebrow: KnowledgeCopy.helpEyebrow,
          title: KnowledgeCopy.helpTitle,
          lead: KnowledgeCopy.helpLead,
        ),
        _SearchField(
          controller: _query,
          onSearch: () =>
              context.push(PublicInfoRoutes.searchFor(_query.text, 'all')),
        ),
        PublicPageAction(
          label: AssistantCopy.launcher,
          onPressed: () => context.push(PublicInfoRoutes.assistant),
        ),
        const SizedBox(height: AppSpacing.s16),
        PublicCard(
          children: [
            Text(
              KnowledgeCopy.calloutKicker,
              style: AppTypography.groupLabel(theme),
            ),
            const SizedBox(height: AppSpacing.s4),
            Semantics(
              header: true,
              child: Text(
                KnowledgeCopy.calloutTitle,
                style: AppTypography.sectionTitle(theme),
              ),
            ),
            const SizedBox(height: AppSpacing.s8),
            Text(KnowledgeCopy.calloutLead, style: theme.textTheme.bodyMedium),
            PublicPageAction(
              label: InformationCopy.createAccount,
              primary: true,
              onPressed: () => followPublicLink(context, ref, '/register'),
            ),
            const SizedBox(height: AppSpacing.s8),
            Text(KnowledgeCopy.deadline, style: AppTypography.helper(theme)),
          ],
        ),
        const AppGroupLabel(KnowledgeCopy.checkRequest),
        GroupedListCard(
          children: [
            row(KnowledgeCopy.trackApplication, '/onboarding'),
            row(NavCopy.trackTicket, '/track'),
            row(KnowledgeCopy.contactSupport, '/contact'),
            row(KnowledgeCopy.browseArticles, '/search'),
            row(KnowledgeCopy.faqs, '/faq'),
          ],
        ),
        const SizedBox(height: AppSpacing.s16),
        const AppGroupLabel(KnowledgeCopy.helpArticles),
        _articleList(_content.helpCenterArticles),
        const SizedBox(height: AppSpacing.s16),
        PublicCard(
          children: [
            const PublicCardTitle(KnowledgeCopy.stillNeedHelp),
            const SizedBox(height: AppSpacing.s4),
            Text(
              KnowledgeCopy.stillNeedHelpLead,
              style: theme.textTheme.bodyMedium,
            ),
            PublicPageAction(
              label: InformationCopy.contactUs,
              onPressed: () => followPublicLink(context, ref, '/contact'),
            ),
          ],
        ),
      ],
    );
  }
}

/// The web's article search: a query, an audience and the results.
class ArticleSearchScreen extends StatefulWidget {
  const ArticleSearchScreen({super.key, this.query = '', this.audience});

  final String query;
  final String? audience;

  @override
  State<ArticleSearchScreen> createState() => _ArticleSearchScreenState();
}

class _ArticleSearchScreenState extends State<ArticleSearchScreen> {
  late final _field = TextEditingController(text: widget.query);
  late String _query = widget.query;

  /// An unknown audience is All audiences, as on the web.
  late String _audience =
      _content.audiences
          .where((a) => a.value == widget.audience)
          .firstOrNull
          ?.value ??
      'all';
  late String _searchedAudience = _audience;

  @override
  void dispose() {
    _field.dispose();
    super.dispose();
  }

  void _search() => setState(() {
    _query = _field.text;
    _searchedAudience = _audience;
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final results = _content.search(_query, _searchedAudience);
    return PublicInfoScaffold(
      title: NavCopy.articles,
      children: [
        const PublicPageHeading(
          eyebrow: KnowledgeCopy.searchEyebrow,
          title: KnowledgeCopy.searchTitle,
          lead: KnowledgeCopy.searchLead,
        ),
        DropdownButtonFormField<String>(
          initialValue: _audience,
          isExpanded: true,
          decoration: const InputDecoration(labelText: KnowledgeCopy.audience),
          items: [
            for (final audience in _content.audiences)
              DropdownMenuItem(
                value: audience.value,
                child: Text(audience.label),
              ),
          ],
          onChanged: (value) => setState(() => _audience = value ?? 'all'),
        ),
        const SizedBox(height: AppSpacing.s12),
        _SearchField(controller: _field, onSearch: _search),
        const SizedBox(height: AppSpacing.s16),
        Semantics(
          header: true,
          liveRegion: true,
          child: Text(
            '${KnowledgeCopy.results}  ${KnowledgeCopy.resultCount(results.length)}',
            style: AppTypography.groupLabel(theme),
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        if (results.isEmpty)
          const PublicCard(children: [Text(KnowledgeCopy.noResults)])
        else
          _articleList(results),
      ],
    );
  }
}

/// The web's article page.
class ArticleScreen extends ConsumerWidget {
  const ArticleScreen({super.key, required this.slug});

  final String slug;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final article = _content.article(slug);
    if (article == null) {
      return Scaffold(
        appBar: const AppCompactHeader.sub(title: NavCopy.helpCenter),
        body: const StateView(
          ViewState.empty,
          title: KnowledgeCopy.notFoundTitle,
          message: KnowledgeCopy.notFoundLead,
        ),
      );
    }
    final theme = Theme.of(context);
    final related = [for (final s in article.related) ?_content.article(s)];
    return PublicInfoScaffold(
      title: NavCopy.helpCenter,
      children: [
        Text(article.category, style: AppTypography.helper(theme)),
        const SizedBox(height: AppSpacing.s4),
        PublicPageHeading(title: article.title, lead: article.description),
        Text(
          '${KnowledgeCopy.updated} ${KnowledgeCopy.updatedDate} · '
          '${KnowledgeCopy.filedUnder} ${KnowledgeCopy.audienceTag}',
          style: AppTypography.helper(theme),
        ),
        const SizedBox(height: AppSpacing.s16),
        for (final block in article.body) _ArticleBlockView(block),
        if (article.sources.isNotEmpty) ...[
          Text(
            KnowledgeCopy.sources,
            style: theme.textTheme.bodyMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          for (final source in article.sources)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.s8),
              child: LinkedText([
                InlinePart('${source.label}: '),
                InlinePart(source.host, href: source.url),
              ]),
            ),
        ],
        const SizedBox(height: AppSpacing.s16),
        if (related.isNotEmpty) ...[
          const AppGroupLabel(KnowledgeCopy.related),
          _articleList(related),
          const SizedBox(height: AppSpacing.s16),
        ],
        PublicCard(
          children: [
            const PublicCardTitle(KnowledgeCopy.answered),
            const SizedBox(height: AppSpacing.s4),
            Text(KnowledgeCopy.answeredLead, style: theme.textTheme.bodyMedium),
            PublicPageAction(
              label: KnowledgeCopy.contactSupport,
              onPressed: () => followPublicLink(context, ref, '/contact'),
            ),
          ],
        ),
      ],
    );
  }
}

class _ArticleBlockView extends StatelessWidget {
  const _ArticleBlockView(this.block);

  final ArticleBlock block;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s12),
      child: switch (block) {
        ArticleParagraph(:final text) => LinkedText(articleInline(text)),
        ArticleHeading(:final text) => Semantics(
          header: true,
          child: Text(text, style: AppTypography.sectionTitle(theme)),
        ),
        ArticleList(:final items, :final ordered) => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final (index, item) in items.indexed)
              Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.s8),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SizedBox(
                      width: AppSpacing.s24,
                      child: Text(
                        ordered ? '${index + 1}.' : '•',
                        style: theme.textTheme.bodyMedium,
                      ),
                    ),
                    Expanded(child: LinkedText(articleInline(item))),
                  ],
                ),
              ),
          ],
        ),
      },
    );
  }
}
