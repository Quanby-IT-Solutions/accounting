/// The web's public page content (PUB-1), read from the generated
/// `marketing_content.g.dart` (`tool/marketing_content.mjs`), and the web's
/// own rules over it: the Help Center's article order, the article search
/// with its audience filter, and the inline links of a paragraph.
///
/// Web sources: `apps/web/features/landing/components/
/// marketing-information-content.ts`, `marketing-information.tsx`,
/// `marketing-knowledge.tsx` and `apps/web/features/landing/lib/
/// marketing-knowledge.ts`.
library;

import 'dart:convert';

import 'package:mobile/features/public_info/data/marketing_content.g.dart';

/// A page heading: the small line above, the title and the lead.
class PageCopy {
  const PageCopy({required this.eyebrow, required this.title, this.lead});

  final String eyebrow;
  final String title;
  final String? lead;

  factory PageCopy._fromJson(Map<String, dynamic> json) => PageCopy(
    eyebrow: json['eyebrow'] as String,
    title: json['title'] as String,
    lead: json['description'] as String?,
  );
}

/// A step, plan or card: a title, a sentence and an optional check list.
class InfoCard {
  const InfoCard({
    required this.title,
    this.description,
    this.items = const [],
  });

  final String title;
  final String? description;
  final List<String> items;

  factory InfoCard._fromJson(Map<String, dynamic> json) => InfoCard(
    title: json['title'] as String,
    description: json['description'] as String?,
    items: [...?(json['items'] as List?)?.cast<String>()],
  );
}

/// A FAQ question, with the web's trailing link when it has one.
class FaqItem {
  const FaqItem({
    required this.question,
    required this.answer,
    this.href,
    this.linkLabel,
  });

  final String question;
  final String answer;
  final String? href;
  final String? linkLabel;
}

class FaqTopic {
  const FaqTopic({
    required this.id,
    required this.title,
    required this.questions,
  });

  final String id;
  final String title;
  final List<FaqItem> questions;
}

/// One numbered part of a legal page (the web's `LegalSection`).
class LegalSection {
  const LegalSection({
    required this.title,
    this.paragraphs = const [],
    this.items = const [],
  });

  final String title;
  final List<String> paragraphs;
  final List<String> items;
}

/// A legal page's title, dates and text (the privacy policy and the terms of use).
class LegalCopy {
  const LegalCopy({
    required this.title,
    required this.updated,
    required this.sections,
  });

  final String title;

  /// The web's line with the effective and last updated dates.
  final String updated;
  final List<LegalSection> sections;

  factory LegalCopy._fromJson(Map<String, dynamic> json) => LegalCopy(
    title: json['title'] as String,
    updated: json['updated'] as String,
    sections: [
      for (final section in (json['sections'] as List))
        LegalSection(
          title: section['title'] as String,
          paragraphs: [...?(section['paragraphs'] as List?)?.cast<String>()],
          items: [...?(section['items'] as List?)?.cast<String>()],
        ),
    ],
  );
}

/// One block of an article body.
sealed class ArticleBlock {
  const ArticleBlock();
}

class ArticleParagraph extends ArticleBlock {
  const ArticleParagraph(this.text);
  final String text;
}

class ArticleHeading extends ArticleBlock {
  const ArticleHeading(this.text);
  final String text;
}

class ArticleList extends ArticleBlock {
  const ArticleList(this.items, {this.ordered = false});
  final List<String> items;
  final bool ordered;
}

class ArticleSource {
  const ArticleSource({
    required this.label,
    required this.url,
    required this.host,
  });

  final String label;
  final String url;
  final String host;
}

class Article {
  const Article({
    required this.slug,
    required this.title,
    required this.category,
    required this.description,
    required this.body,
    required this.sources,
    required this.related,
  });

  final String slug;
  final String title;
  final String category;
  final String description;
  final List<ArticleBlock> body;
  final List<ArticleSource> sources;
  final List<String> related;
}

/// The search page's audience choice.
class ArticleAudience {
  const ArticleAudience(this.label, this.value);
  final String label;
  final String value;
}

/// Everything the web's public pages show, from the generated content.
class MarketingContent {
  MarketingContent._(Map<String, dynamic> json)
    : howItWorks = _page(json, 'howItWorks'),
      pricing = _page(json, 'pricing'),
      faq = _page(json, 'faq'),
      about = _page(json, 'about'),
      howItWorksSteps = _cards(json['howItWorksSteps']),
      documentChecklist = [
        for (final item in (json['documentChecklist'] as List))
          (item as Map<String, dynamic>)['title'] as String,
      ],
      pricingPlans = _cards(json['pricingPlans']),
      aboutParagraphs = (json['aboutParagraphs'] as List).cast<String>(),
      aboutDisclaimer = json['aboutDisclaimer'] as String,
      aboutCards = _cards(json['aboutCards']),
      faqTopics = [
        for (final topic in (json['faqTopics'] as List))
          FaqTopic(
            id: topic['id'] as String,
            title: topic['title'] as String,
            questions: [
              for (final q in (topic['questions'] as List))
                FaqItem(
                  question: q['question'] as String,
                  answer: q['answer'] as String,
                  href: q['href'] as String?,
                  linkLabel: q['linkLabel'] as String?,
                ),
            ],
          ),
      ],
      privacy = LegalCopy._fromJson(json['privacy'] as Map<String, dynamic>),
      terms = LegalCopy._fromJson(json['terms'] as Map<String, dynamic>),
      resourceGuide = ResourceGuide._fromJson(
        json['resourceGuide'] as Map<String, dynamic>,
      ),
      articles = [
        for (final a in (json['articles'] as List)) _article(a as Map),
      ],
      helpCenterSlugs = (json['helpCenterArticles'] as List).cast<String>(),
      audiences = [
        for (final a in (json['articleAudiences'] as List))
          ArticleAudience(a['label'] as String, a['value'] as String),
      ];

  /// The content, parsed once.
  static final MarketingContent instance = MarketingContent._(
    jsonDecode(marketingContentJson) as Map<String, dynamic>,
  );

  final PageCopy howItWorks;
  final PageCopy pricing;
  final PageCopy faq;
  final PageCopy about;
  final List<InfoCard> howItWorksSteps;

  /// The document titles; the first two are required (the web's
  /// `index < 2`).
  final List<String> documentChecklist;
  final List<InfoCard> pricingPlans;
  final List<String> aboutParagraphs;
  final String aboutDisclaimer;
  final List<InfoCard> aboutCards;
  final List<FaqTopic> faqTopics;
  final LegalCopy privacy;
  final LegalCopy terms;
  final ResourceGuide resourceGuide;
  final List<Article> articles;
  final List<String> helpCenterSlugs;
  final List<ArticleAudience> audiences;

  /// How many checklist documents are required (the web marks the first
  /// two).
  static const requiredDocuments = 2;

  static PageCopy _page(Map<String, dynamic> json, String key) =>
      PageCopy._fromJson((json['pages'] as Map<String, dynamic>)[key]);

  static List<InfoCard> _cards(Object? list) => [
    for (final card in (list as List))
      InfoCard._fromJson(card as Map<String, dynamic>),
  ];

  static Article _article(Map json) => Article(
    slug: json['slug'] as String,
    title: json['title'] as String,
    category: json['category'] as String,
    description: json['description'] as String,
    body: [
      for (final block in (json['body'] as List))
        switch (block) {
          final String text => ArticleParagraph(text),
          {'heading': final String heading} => ArticleHeading(heading),
          {'items': final List items} => ArticleList(
            items.cast<String>(),
            ordered: block['ordered'] == true,
          ),
          _ => throw FormatException('Unknown article block: $block'),
        },
    ],
    sources: [
      for (final s in (json['sources'] as List? ?? const []))
        ArticleSource(
          label: s['label'] as String,
          url: s['url'] as String,
          host: s['host'] as String,
        ),
    ],
    related: (json['related'] as List).cast<String>(),
  );

  /// The web's `findMarketingArticle`.
  Article? article(String slug) =>
      articles.where((a) => a.slug == slug).firstOrNull;

  /// The Help Center's list, in the web's order.
  List<Article> get helpCenterArticles => [
    for (final slug in helpCenterSlugs) ?article(slug),
  ];

  /// The web's `searchMarketingArticles`: every term of [query] (lower
  /// case, split on spaces) must appear in the title, category, description
  /// or body. The Partners and Businesses audiences have no articles.
  List<Article> search(String query, String audience) {
    if (audience == 'notaries' || audience == 'business') return const [];
    final terms = query
        .toLowerCase()
        .trim()
        .split(RegExp(r'\s+'))
        .where((term) => term.isNotEmpty)
        .toList();
    return articles.where((article) {
      final body = article.body.expand(
        (block) => switch (block) {
          ArticleParagraph(:final text) => [text],
          ArticleHeading(:final text) => [text],
          ArticleList(:final items) => items,
        },
      );
      final index = [
        article.title,
        article.category,
        article.description,
        ...body,
      ].join(' ').toLowerCase();
      return terms.every(index.contains);
    }).toList();
  }
}

/// One piece of a paragraph: plain, bold or code text, or a link.
class InlinePart {
  const InlinePart(
    this.text, {
    this.bold = false,
    this.code = false,
    this.href,
  });

  final String text;
  final bool bold;
  final bool code;

  /// The web address the link points to (a web path, `mailto:` or `https`).
  final String? href;
}

final _articleInline = RegExp(r'(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))');
final _articleLink = RegExp(r'^\[([^\]]+)\]\(([^)]+)\)$');

List<String> _splitKeeping(String value, RegExp pattern) {
  final parts = <String>[];
  var at = 0;
  for (final match in pattern.allMatches(value)) {
    parts
      ..add(value.substring(at, match.start))
      ..add(match.group(0)!);
    at = match.end;
  }
  parts.add(value.substring(at));
  return parts.where((part) => part.isNotEmpty).toList();
}

/// An article's paragraph, as the web's `InlineContent` reads it: `**bold**`,
/// `` `code` `` and `[label](href)`.
List<InlinePart> articleInline(String value) => [
  for (final part in _splitKeeping(value, _articleInline))
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**'))
      InlinePart(part.substring(2, part.length - 2), bold: true)
    else if (part.length > 2 && part.startsWith('`') && part.endsWith('`'))
      InlinePart(part.substring(1, part.length - 1), code: true)
    else if (_articleLink.firstMatch(part) case final link?)
      InlinePart(link.group(1)!, href: link.group(2))
    else
      InlinePart(part),
];

final _infoInline = RegExp(
  r'(invoices\.ph\/onboarding|support@invoices\.ph|https:\/\/privacy\.gov\.ph|'
  r'Privacy Policy|Pricing page|Help Center|`[^`]+`)',
);

const _infoRoutes = {
  'invoices.ph/onboarding': '/onboarding',
  'Privacy Policy': '/privacy-policy',
  'Pricing page': '/pricing',
  'Help Center': '/help',
};

/// A How it works, Pricing, About or FAQ sentence, as the web's
/// `InlineCopy` reads it: the support address, the privacy commission's
/// site and four page names are links.
List<InlinePart> infoInline(String value) => [
  for (final part in _splitKeeping(value, _infoInline))
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`'))
      InlinePart(part.substring(1, part.length - 1), code: true)
    else if (part == 'support@invoices.ph')
      InlinePart(part, href: 'mailto:support@invoices.ph')
    else if (part == 'https://privacy.gov.ph')
      InlinePart(part, href: part)
    else if (_infoRoutes[part] case final route?)
      InlinePart(part, href: route)
    else
      InlinePart(part),
];

List<T> _each<T>(Object? list, T Function(Map<String, dynamic>) of) => [
  for (final item in (list as List)) of(item as Map<String, dynamic>),
];

List<String> _strings(Object? list) => [...?(list as List?)?.cast<String>()];

/// The web's Resource Guide (`marketing-resource-guide-content.ts`). Each
/// record keeps the web's field names.
class ResourceGuide {
  ResourceGuide._fromJson(Map<String, dynamic> json)
    : eyebrow = json['copy']['eyebrow'] as String,
      title = json['copy']['title'] as String,
      description = json['copy']['description'] as String,
      deadlineDate = json['deadline']['date'] as String,
      deadlineLines = _strings(json['deadline']['lines']),
      questions = _each(
        json['questions'],
        (q) => (q['title'] as String, q['description'] as String),
      ),
      coverageConditions = _strings(json['coverageConditions']),
      salesClassifications = _each(
        json['salesClassifications'],
        (row) => (
          size: row['size'] as String,
          sales: row['sales'] as String,
          status: row['status'] as String,
        ),
      ),
      coreRequirements = _each(
        json['coreRequirements'],
        (step) => (step['title'] as String, step['description'] as String),
      ),
      industryGroups = _each(
        json['industryGroups'],
        (group) => (
          id: group['id'] as String,
          title: group['title'] as String,
          intro: group['intro'] as String?,
          entries: _each(
            group['entries'],
            (entry) => (
              name: entry['name'] as String,
              examples: entry['examples'] as String?,
              covered: entry['covered'] as String,
              invoice: entry['invoice'] as String,
              actions: _strings(entry['actions']),
            ),
          ),
          notes: _strings(group['notes']),
        ),
      ),
      marketplaceInvoiceTable = _each(
        json['marketplaceInvoiceTable'],
        (row) => (row['sale'] as String, row['issuer'] as String),
      ),
      regulatoryReferences = _strings(json['regulatoryReferences']),
      disclaimer = json['disclaimer'] as String,
      downloads = _each(
        json['downloads'],
        (d) => (
          title: d['title'] as String,
          description: d['description'] as String,
          meta: d['meta'] as String,
          href: d['href'] as String,
        ),
      );

  final String eyebrow;
  final String title;
  final String description;
  final String deadlineDate;
  final List<String> deadlineLines;
  final List<(String, String)> questions;
  final List<String> coverageConditions;
  final List<({String size, String sales, String status})> salesClassifications;
  final List<(String, String)> coreRequirements;
  final List<
    ({
      String id,
      String title,
      String? intro,
      List<
        ({
          String name,
          String? examples,
          String covered,
          String invoice,
          List<String> actions,
        })
      >
      entries,
      List<String> notes,
    })
  >
  industryGroups;
  final List<(String, String)> marketplaceInvoiceTable;
  final List<String> regulatoryReferences;
  final String disclaimer;
  final List<({String title, String description, String meta, String href})>
  downloads;
}
