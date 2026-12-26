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
  static const resourceGuide = 'Resource Guide';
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
  static const deadline = 'BIR deadline: Apr 30, 2027';
  static const resourceGuide = 'Resource Guide: e-invoicing by industry';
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
  static const attachment = 'Attachment';
  static const attachmentHelp =
      'Optional. PDF, image, text, or Word file, up to 25 MB.';
  static const attachmentTooBig = 'Choose a file up to 25 MB.';
  static const trackEyebrow = 'Support';
  static const trackTitle = 'Track a ticket';
  static const trackLead =
      'Enter the reference from your confirmation and the email address you '
      'used. You can also open the link from the acknowledgement email.';
  static const openTracking = 'Open live ticket tracking';
  static const trackingTail = 'to look up your reference securely.';
  static const reference = 'Reference';
  static const showTicket = 'Show ticket on invoices.ph';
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

/// `marketing-home.tsx` (RON-337): the public home page.
class HomeCopy {
  HomeCopy._();

  /// The hub's row; the web's page is its root.
  static const label = 'Home';
  static const eyebrow = 'BIR Electronic Invoicing';
  static const accreditation =
      'One of the first 10 BIR-accredited e-invoicing providers in the '
      'Philippines';
  static const intro = 'Get BIR e-invoicing ready before April 30, 2027.';
  static const introStrong = 'Free onboarding.';
  static const introRest =
      'Create an account to save your business details, upload your '
      'documents, and track your application.';
  static const signIn = 'Sign in';
  static const createAccount = 'Create an account';
  static const howItWorks = 'How it works';
  static const atAGlance = [
    (
      'Who must comply',
      'Online sellers, Large Taxpayers (LTS or EOPT) and businesses using a '
          'CAS, CBA or other invoicing software. POS users come in a later '
          'rollout unless they are also in a covered group (RR No. 26-2025). '
          'Micro taxpayers (below PHP 3 million in gross sales) are not '
          'required, but may join voluntarily.',
    ),
    (
      'The deadline',
      'Under RMC No. 123-2026, covered taxpayers have until April 30, 2027 '
          'to prepare and comply, and newly covered taxpayers must start '
          'issuing electronic invoices on May 1, 2027. Existing pilot '
          'taxpayers must continue complying.',
    ),
    (
      'Two BIR approvals',
      'A Permit to Issue (PTI) Electronic Invoice before the first '
          'e-invoice, then EIS Certification within 6 months of the PTI.',
    ),
  ];
  static const sourceNote =
      'invoices.ph is not the Bureau of Internal Revenue. Sources:';
  static const sources = [
    (
      'RMC No. 98-2026',
      'https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20Digest.pdf',
    ),
    (
      'RR No. 26-2025',
      'https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%2026-2025.pdf',
    ),
  ];
  static const servicesTitle =
      'What we do for you as your e-invoicing provider';
  static const services = [
    (
      'Issuing e-invoices',
      'Generate and send structured electronic invoices to your customers '
          'through our e-invoicing solution.',
    ),
    (
      'Transmitting sales data to the BIR EIS',
      'Sales data is prepared in the format the BIR prescribes for '
          'electronic sales reporting.',
    ),
    (
      'EIS Certification support',
      'We support you through the EIS Certification of your e-invoicing '
          'setup, which is due within 6 months of your PTI Electronic '
          'Invoice.',
    ),
  ];
  static const steps = [
    (
      'Create an account',
      'Create an account and open your e-invoicing application.',
    ),
    (
      'Submit your details and documents',
      'Save your business details and upload your BIR Certificate of '
          'Registration (Form 2303), plus the representative’s valid '
          'government ID.',
    ),
    (
      'Track the review',
      'Our team reviews your application. Sign in to see its status and make '
          'any requested corrections.',
    ),
    (
      'Open your workspace',
      'When your application is approved, you can open your accounting '
          'workspace and set up e-invoicing.',
    ),
  ];
  static const faqTitle = 'Frequently asked questions';
  static const questions = [
    ('Is onboarding free?', 'Yes. Onboarding with invoices.ph is free.'),
    (
      'Who has to issue e-invoices starting May 1, 2027?',
      'Covered taxpayers, except Micro taxpayers: online sellers, Large '
          'Taxpayers, and businesses using a CAS, CBA or other invoicing '
          'software. POS users are not covered by this deadline unless they '
          'also belong to a covered group; they come in a later rollout (RR '
          'No. 26-2025).',
    ),
    (
      'Which documents do I need?',
      'The BIR Certificate of Registration (Form 2303) and a valid ID of the '
          'authorized representative are required. Other documents on the '
          'checklist are optional for now.',
    ),
    (
      'What happens after I submit?',
      'Sign in to track your review and see any requested corrections. When '
          'your application is approved, your accounting workspace becomes '
          'available.',
    ),
  ];
  static const allFaqs = 'See all FAQs';
  static const helpCenter = 'Visit the Help Center';
  static const ctaTitle = 'Get BIR e-invoicing ready — Free onboarding';
  static const ctaBody =
      'Covered businesses must issue electronic invoices starting May 1, '
      '2027. The deadline to prepare and comply is April 30, 2027. Create an '
      'account to start your application.';
}

/// `marketing-video.tsx` (RON-337): the onboarding tutorial.
class TutorialCopy {
  TutorialCopy._();

  /// The web writes it in upper case.
  static const eyebrow = 'Video tutorial · about 2½ minutes';
  static const title = 'How to onboard with invoices.ph';
  static const lead =
      'Watch the steps from the first click to your support ticket. The video '
      'has on-screen captions and a voiceover, so turn your sound on to hear '
      'it.';
  static const watch = 'Watch the video';
  static const disclaimer =
      'Demo walkthrough with fake data. invoices.ph is not the Bureau of '
      'Internal Revenue.';

  /// The web's file, opened in the phone's browser or video player.
  static const videoPath =
      'videos/invoicesph-onboarding-tutorial.mp4?v=20261209b';
}

/// `marketing-resource-guide.tsx`; the guide's own words are generated.
class ResourceGuideCopy {
  ResourceGuideCopy._();
  static const deadlineLabel = 'BIR e-invoicing deadline';
  static const downloads = 'Downloadable Guides (PDF)';
  static const download = 'Download PDF';
  static const view = 'View in browser';
  static const questionsTitle = 'Three questions for every organization';
  static const coverageTitle = 'Who is required to comply?';
  static const coverageLead =
      'Coverage depends on the taxpayer, not simply the industry.';
  static const coverageIntro =
      'The current mandate covers non-micro taxpayers that meet any of these '
      'conditions:';
  static const classificationsTitle =
      'Annual gross sales classifications (RR No. 8-2024)';
  static const classificationsNote =
      'Annual gross sales, net of VAT where applicable. Confirm actual BIR '
      'classification; reclassification may not end an existing obligation.';
  static const laterTitle = 'Who may be in a later phase?';
  static const laterBody =
      'Exporters, certain incentive-availing registered businesses and users '
      'of point-of-sale systems alone that are not otherwise covered await '
      'separate BIR rules. Existing sales reporting duties continue.';
  static const branchesTitle = 'Branches and existing pilot taxpayers';
  static const branchesBody =
      'If the taxpayer is covered, its head office and registered branches are '
      'included. Existing e-invoicing pilot taxpayers must continue '
      'complying; the extension is not a suspension.';
  static const requirementsTitle = 'What your organization must do';
  static const requirementsLead =
      'A short checklist for every covered taxpayer.';
  static const basis =
      'Basis: RMC No. 98-2026, RMC No. 123-2026, RMC No. 110-2026 and RR No. '
      '7-2024.';
  static const basicsTitle = 'Remember the basics';
  static const basicsBody =
      'A payment receipt or PDF by itself is not a compliant e-invoice. Do not '
      'overwrite an issued invoice; document corrections through authorized '
      'adjustments and keep a compliant fallback for outages.';
  static const withholdingTitle = 'Withholding tax, where applicable';
  static const withholdingBody =
      'Show applicable creditable withholding tax separately from the full '
      'sale. Update covered systems by April 30, 2027; other existing cash '
      'register/point-of-sale systems and invoicing systems not subject to the '
      'mandate have a separate March 31, 2027 update deadline, subject to '
      'later BIR rules (RR No. 6-2026, RMC No. 112-2026).';
  static const assign =
      'Assign a finance/compliance lead and ask IT to confirm the system can '
      'meet the required approval, issuance and reporting steps. An accredited '
      'provider does not replace your own permits.';
  static const industriesTitle = 'Compliance by industry';
  static const covered = 'When covered';
  static const invoice = 'What to invoice';
  static const actions = 'What to do';
  static const whoIssues = 'Who issues the invoice?';
  static const referencesTitle = 'Regulatory references';
  static const whoMustComply = 'Who must comply and by when';
}

/// `marketing-navigation.tsx`: the callout above the web's footer.
class CalloutCopy {
  CalloutCopy._();

  /// The web writes it in upper case.
  static const eyebrow = 'BIR e-invoicing · Deadline Apr 30, 2027';
  static const body =
      'Covered businesses must issue electronic invoices starting May 1, 2027. '
      'The deadline to prepare and comply is April 30, 2027. Create an account '
      'to prepare and track your application.';
}
