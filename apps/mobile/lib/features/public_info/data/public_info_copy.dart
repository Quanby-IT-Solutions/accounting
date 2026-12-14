/// The words the web's public pages write in their components rather than
/// in the content modules (PUB-1, PUB-2). Each is the web's text, copied
/// exactly; `test/public_info_test.dart` checks every one against the web
/// file named beside it, so a web change fails the app's tests.
library;

/// `apps/web/features/landing/components/marketing-navigation.tsx` and
/// `marketing-frame.tsx`.
class NavCopy {
  NavCopy._();
  static const howItWorks = 'How it works';
  static const pricing = 'Pricing';
  static const requirements = 'Requirements';
  static const faq = 'FAQ';
  static const contact = 'Contact';
  static const helpCenter = 'Help Center';
  static const trackTicket = 'Track a ticket';
  static const articles = 'Articles';
  static const about = 'About';
  static const notBir =
      'invoices.ph is not the Bureau of Internal Revenue (BIR).';
  static const operatedBy =
      '© 2026 invoices.ph · Operated by Quanby Solutions, Inc.';
}

/// `marketing-home.tsx`: the Requirements link opens the home page's
/// documents checklist section.
class RequirementsCopy {
  RequirementsCopy._();
  static const title = 'Documents checklist';
  static const intro =
      'Have these ready before you start. Only the first two are required. '
      'The BIR has not yet published its final document checklist for the '
      'PTI Electronic Invoice, so optional items may change.';
  static const required = 'Required';
  static const optional = 'Optional';
}

/// `marketing-information.tsx`.
class InformationCopy {
  InformationCopy._();
  static const documentChecklist = 'Document checklist';
  static const createAccount = 'Create an account';
  static const onboardingGuide = 'Read the onboarding guide';
  static const onboardingPlan = 'Onboarding';
  static const servicePlan = 'E-invoicing service';
  static const contactForPlans = 'Contact us for plans';
  static const contactUs = 'Contact us';
  static const operatorSite = 'quanbyit.com';
}

/// `marketing-knowledge.tsx`.
class KnowledgeCopy {
  KnowledgeCopy._();
  static const helpEyebrow = 'invoices.ph Help Center';
  static const helpTitle = 'How can we help?';
  static const helpLead =
      'Search the help center, ask Assistant (available 24/7), or contact our '
      'support team.';
  static const searchLabel = 'Search articles';
  static const searchPlaceholder = 'Try invoice, payment, billing, or account';
  static const search = 'Search';
  static const calloutKicker = 'BIR e-invoicing';
  static const calloutTitle = 'Get your business ready for e-invoicing';
  static const calloutLead =
      'Create an account to submit your business information, upload BIR '
      'documents, and track the review.';
  static const deadline = 'BIR deadline: Dec 31, 2026';
  static const checkRequest = 'Check a request';
  static const trackApplication = 'Track your application';
  static const contactSupport = 'Contact support';
  static const browseArticles = 'Browse articles';
  static const faqs = 'Frequently asked questions';
  static const helpArticles = 'Help articles';
  static const stillNeedHelp = 'Still need help?';
  static const stillNeedHelpLead =
      'Send us a message and our team will get back to you as soon as '
      'possible.';
  static const audienceTag = 'Clients';
  static const searchEyebrow = 'Articles';
  static const searchTitle = 'Search the knowledge base';
  static const searchLead = 'Search answers and video guides.';
  static const audience = 'Audience';
  static const results = 'Results';
  static const noResults =
      'No articles found. Try a different search or change the audience '
      'filter.';
  static const updated = 'Updated';
  static const updatedDate = 'Dec 8, 2026';
  static const filedUnder = 'Filed under';
  static const sources = 'Sources';
  static const related = 'Related articles';
  static const answered = 'Did this answer your question?';
  static const answeredLead =
      'If it did not, send a ticket and include the article title.';

  /// The public pages' `not-found.tsx`.
  static const notFoundTitle = 'Page not found';
  static const notFoundLead = 'That page is not in the help center.';

  static String resultCount(int count) =>
      '$count ${count == 1 ? 'article' : 'articles'}';
}

/// `marketing-support.tsx`. The web's forms send nothing to this app's
/// server: they open the live support pages on invoices.ph
/// (`marketing-support-handoff.tsx`), and so does the app.
class SupportCopy {
  SupportCopy._();
  static const contactEyebrow = 'Contact';
  static const contactTitle = 'Contact support';
  static const contactLead =
      'Tell us who you are and what you need. The live support form stores '
      'your ticket so the team can follow up.';
  static const nextTitle = 'What happens next';
  static const nextBody =
      'After you send a ticket on invoices.ph, you will get a reference '
      'number. Keep it with the email address you used so you can track the '
      'ticket.';
  static const email = 'Email';
  static const company = 'Quanby Solutions, Inc.';
  static const supportEmail = 'support@invoices.ph';
  static const salesTitle = 'Sales and agreements';
  static const salesBody = 'Pricing is available on request.';
  static const openContactForm = 'Open the live support form';
  static const contactFormTail =
      'to send your details and attachments securely.';
  static const trackEyebrow = 'Support';
  static const trackTitle = 'Track a ticket';
  static const trackLead =
      'Enter the reference from your confirmation and the email address you '
      'used. You can also open the link from the acknowledgement email.';
  static const openTracking = 'Open live ticket tracking';
  static const trackingTail = 'to look up your reference securely.';
}

/// `marketing-assistant.tsx`.
class AssistantCopy {
  AssistantCopy._();
  static const launcher = 'Ask Assistant';
  static const title = 'Assistant';
  static const subtitle = 'Help center';
  static const introduction =
      "Hi, I'm Assistant, your virtual assistant. Ask me a question and I'll "
      'answer from this help center.';
  static const language = 'Assistant language';
  static const newChat = 'New chat';
  static const newChatLabel = 'Start a new chat';
  static const conversation = 'Assistant conversation';
  static const notAdvice =
      'Assistant is an automated assistant. Answers are not legal, tax or '
      'financial advice.';
  static const agreePrefix = 'By chatting you agree to our';
  static const privacyNotice = 'Privacy notice';
  static const ask = 'Ask a question';
  static const send = 'Send';
  static const talkToAgent = 'Talk to an agent';
  static const showConversation = 'View Assistant conversation';
  static const hideConversation = 'Hide Assistant conversation';
  static const handoffTail = 'to send your question to an agent.';
  static const handoffEmail =
      'Enter your email on the live form so an agent can reply.';
  static const connect = 'Connect me';
  static const cancel = 'Cancel';

  /// The web's `maxLength` on the question.
  static const maxLength = 1000;
}
