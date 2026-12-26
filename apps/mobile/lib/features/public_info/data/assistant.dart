/// Ask Assistant (PUB-2): the web's `answerQuestion`
/// (`apps/web/features/landing/components/marketing-assistant.tsx`), ported
/// rule for rule. It answers on the phone from the Help Center's articles:
/// no network, and nothing is stored or logged.
library;

import 'package:mobile/features/public_info/data/public_info_content.dart';

/// The assistant's language choice.
enum AssistantLanguage {
  auto('Auto'),
  en('English'),
  fil('Filipino');

  const AssistantLanguage(this.label);
  final String label;
}

/// One reply: the words and the page it points to (a web path such as
/// `/articles/<slug>`, `/track`, `/pricing` or `/help`) with its label.
class AssistantReply {
  const AssistantReply({
    required this.text,
    required this.route,
    required this.label,
  });

  final String text;
  final String route;
  final String label;
}

/// The web's keyword topics, in its order: the first match wins.
final assistantTopics = <(RegExp, String)>[
  (
    RegExp(
      r'document|papel|form 2303|valid id|upload|requirements',
      caseSensitive: false,
    ),
    'documents-needed-e-invoicing-onboarding',
  ),
  (
    RegExp(r'deadline|when|date|covered|kailan|sino', caseSensitive: false),
    'who-must-comply-e-invoicing-deadline',
  ),
  (
    RegExp(r'verified|incomplete|after|status|approved', caseSensitive: false),
    'after-your-onboarding-is-verified',
  ),
  (
    RegExp(
      r'onboarding|start|application|register|sign up|magsimula',
      caseSensitive: false,
    ),
    'how-invoices-ph-onboarding-works',
  ),
  (
    RegExp(r'penalt|fine|multa', caseSensitive: false),
    'e-invoicing-penalties-start-early',
  ),
  (
    RegExp(r'pti|certifi|permit', caseSensitive: false),
    'pti-vs-eis-certification',
  ),
  (
    RegExp(r'valid invoice|paper|pdf|format|qr', caseSensitive: false),
    'what-counts-as-a-valid-e-invoice',
  ),
  (
    RegExp(r'e-invoic|electronic invoic|eis|bir', caseSensitive: false),
    'what-is-bir-e-invoicing',
  ),
];

/// Auto answers in Filipino when the question has one of these words.
final filipinoQuestion = RegExp(
  r'\b(ano|paano|kailan|sino|magkano|ba|ko|po)\b',
  caseSensitive: false,
);

/// A question about a support ticket.
final ticketQuestion = RegExp(
  r'ticket|reference number|tracking',
  caseSensitive: false,
);

/// A question about the Resource Guide.
final resourceQuestion = RegExp(
  r'resource|industry|industries|sector|guide by|executive guide|gabay',
  caseSensitive: false,
);

/// A question about price.
final priceQuestion = RegExp(
  r'pricing|cost|how much|price|magkano',
  caseSensitive: false,
);

/// The web's `answerQuestion(question, language)`.
AssistantReply answerQuestion(
  String question,
  AssistantLanguage language, {
  MarketingContent? content,
}) {
  final useFilipino =
      language == AssistantLanguage.fil ||
      (language == AssistantLanguage.auto &&
          filipinoQuestion.hasMatch(question));
  AssistantReply reply(
    String english,
    String filipino,
    String route,
    String label,
  ) => AssistantReply(
    text: useFilipino ? filipino : english,
    route: route,
    label: label,
  );

  if (ticketQuestion.hasMatch(question)) {
    return reply(
      'Use the reference number and email address from your confirmation to track a ticket.',
      'Gamitin ang reference number at email address mula sa kumpirmasyon para masubaybayan ang ticket.',
      '/track',
      'Track a ticket',
    );
  }
  if (resourceQuestion.hasMatch(question)) {
    return reply(
      'Our Resource Guide explains BIR e-invoicing by industry. Under RMC No. 123-2026, covered taxpayers have until April 30, 2027 to prepare and comply, and newly covered taxpayers must start issuing e-invoices on May 1, 2027.',
      'Ipinapaliwanag ng aming Resource Guide ang BIR e-invoicing ayon sa industriya. Ayon sa RMC No. 123-2026, hanggang April 30, 2027 ang mga sakop na taxpayer para maghanda, at magsisimula ang mga bagong sakop na taxpayer sa pag-isyu ng e-invoice sa May 1, 2027.',
      '/resources',
      'Open the Resource Guide',
    );
  }
  if (priceQuestion.hasMatch(question)) {
    return reply(
      'Onboarding is free. For a quote on invoicing, contact the team about your business and invoicing setup.',
      'Libre ang onboarding. Makipag-ugnayan sa team para sa presyo ng invoicing para sa iyong negosyo.',
      '/pricing',
      'Pricing',
    );
  }
  final slug = assistantTopics
      .where((topic) => topic.$1.hasMatch(question))
      .firstOrNull
      ?.$2;
  final article = slug == null
      ? null
      : (content ?? MarketingContent.instance).article(slug);
  if (article != null) {
    return reply(
      'The Help Center has a guide on this topic.',
      'May gabay tungkol dito sa Help Center.',
      '/articles/${article.slug}',
      article.title,
    );
  }
  return reply(
    'Try the Help Center articles, or choose Talk to an agent for personal help.',
    'Tingnan ang mga artikulo sa Help Center o piliin ang Talk to an agent para sa tulong.',
    '/help',
    'Open the Help Center',
  );
}
