// PUB-1 and PUB-2: the web's public pages and Ask Assistant in the app.
// The words are the web's (checked against the web sources here), the
// assistant answers with the web's rules on the phone, the pages are open
// signed out, and every outside link goes through `linkOpenerProvider`.
import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/legal_links.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/public_info/data/assistant.dart';
import 'package:mobile/features/public_info/data/marketing_content.g.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_pages.dart';
import 'package:mobile/features/public_info/presentation/public_info_routes.dart';

const _web = '../web/features/landing';

String _read(String path) =>
    File(path).readAsStringSync().replaceAll('\r\n', '\n');

/// A web file with every run of white space as one space, so text the web
/// wraps over JSX lines still matches.
String _flat(String path) => _read(path).replaceAll(RegExp(r'\s+'), ' ');

class _SignedOut implements AuthRepository {
  @override
  Future<SessionModel?> getSession() async => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeOpener implements LinkOpener {
  _FakeOpener({this.result = true});

  final bool result;
  final opened = <Uri>[];

  @override
  Future<bool> open(Uri uri) async {
    opened.add(uri);
    return result;
  }
}

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

/// The public pages under a small router, at [location].
Future<GoRouter> _pump(
  WidgetTester tester,
  String location, {
  _FakeOpener? opener,
  Set<String> hosts = const {'app.example.test'},
  Size size = const Size(390, 844),
  double scale = 1,
  bool dark = false,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = GoRouter(
    initialLocation: location,
    routes: [
      GoRoute(path: '/', builder: (_, _) => const Text('Home')),
      GoRoute(path: '/register', builder: (_, _) => const Text('Register')),
      GoRoute(path: '/onboarding', builder: (_, _) => const Text('Apply')),
      publicInfoRoute(),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        appLinkHostsProvider.overrideWithValue(hosts),
        linkOpenerProvider.overrideWithValue(opener ?? _FakeOpener()),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

Future<void> _tapText(WidgetTester tester, String text) async {
  final scrollable = find.byType(Scrollable).first;
  for (var i = 0; i < 60 && find.text(text).evaluate().isEmpty; i++) {
    await tester.drag(scrollable, const Offset(0, -200));
    await tester.pump();
  }
  final finder = find.text(text).first;
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

/// Taps a link inside a sentence.
Future<void> _tapLink(WidgetTester tester, String text) async {
  final link = find.textRange.ofSubstring(text);
  final scrollable = find.byType(Scrollable).first;
  for (var i = 0; i < 60 && link.evaluate().isEmpty; i++) {
    await tester.drag(scrollable, const Offset(0, -200));
    await tester.pump();
  }
  link.evaluate().first.renderObject.showOnScreen();
  await tester.pumpAndSettle();
  await tester.tapOnText(link.first);
  await tester.pumpAndSettle();
}

void main() {
  final content = MarketingContent.instance;

  group('PUB-1: the content is the web’s', () {
    test('generated from the current web sources (run '
        'tool/marketing_content.mjs after a web change)', () {
      final bytes = [
        for (final source in marketingContentSources) ...[
          ...utf8.encode('$source\n'),
          ...utf8.encode(_read('../../$source')),
        ],
      ];
      expect(sha256.convert(bytes).toString(), marketingContentSourceHash);
    });

    test('the generator agrees, where Node can run it', () async {
      final version = await Process.run(
        'node',
        ['--version'],
        runInShell: true,
      ).then((r) => '${r.stdout}'.trim(), onError: (_) => '');
      final match = RegExp(r'^v(\d+)\.(\d+)').firstMatch(version);
      final major = int.tryParse(match?.group(1) ?? '') ?? 0;
      final minor = int.tryParse(match?.group(2) ?? '') ?? 0;
      if (major < 22 || (major == 22 && minor < 18)) {
        markTestSkipped('Node 22.18 or later is needed to read the TS source');
        return;
      }
      final result = await Process.run('node', [
        'tool/marketing_content.mjs',
        '--check',
      ], runInShell: true);
      expect(result.exitCode, 0, reason: '${result.stdout}${result.stderr}');
    });

    test('every page the web lists is there', () {
      expect(content.howItWorks.title, 'From onboarding to e-invoices');
      expect(content.howItWorksSteps, hasLength(6));
      expect(content.pricingPlans.map((p) => p.title), ['Free', 'Contact us']);
      expect(content.documentChecklist, hasLength(4));
      expect(content.faqTopics.map((t) => t.id), [
        'deadline',
        'rules',
        'onboarding',
      ]);
      expect(content.articles, hasLength(8));
      expect(content.helpCenterArticles.map((a) => a.slug), [
        'what-is-bir-e-invoicing',
        'who-must-comply-e-invoicing-deadline',
        'pti-vs-eis-certification',
        'what-counts-as-a-valid-e-invoice',
        'documents-needed-e-invoicing-onboarding',
        'how-invoices-ph-onboarding-works',
        'after-your-onboarding-is-verified',
        'e-invoicing-penalties-start-early',
      ]);
      for (final article in content.articles) {
        for (final slug in article.related) {
          expect(content.article(slug), isNotNull, reason: slug);
        }
      }
    });

    test('the words written in the web components are copied exactly', () {
      final nav = _flat('$_web/components/marketing-navigation.tsx');
      final frame = _flat('$_web/components/marketing-frame.tsx');
      final home = _flat('$_web/components/marketing-home.tsx');
      final info = _flat('$_web/components/marketing-information.tsx');
      final knowledge = _flat('$_web/components/marketing-knowledge.tsx');
      final support = _flat('$_web/components/marketing-support.tsx');
      final assistant = _flat('$_web/components/marketing-assistant.tsx');
      final guide = _flat('$_web/components/marketing-resource-guide.tsx');
      final notFound = _flat(
        '../web/app/(site)/(public)/(marketing)/(public-pages)/not-found.tsx',
      );
      final copied = <String, List<String>>{
        nav: [
          NavCopy.howItWorks,
          NavCopy.pricing,
          NavCopy.requirements,
          NavCopy.faq,
          NavCopy.contact,
          NavCopy.helpCenter,
          NavCopy.resourceGuide,
        ],
        guide: [
          ResourceGuideCopy.deadlineLabel,
          ResourceGuideCopy.downloads,
          ResourceGuideCopy.download,
          ResourceGuideCopy.view,
          ResourceGuideCopy.questionsTitle,
          ResourceGuideCopy.coverageTitle,
          ResourceGuideCopy.coverageLead,
          ResourceGuideCopy.coverageIntro,
          ResourceGuideCopy.classificationsTitle,
          ResourceGuideCopy.classificationsNote,
          ResourceGuideCopy.laterTitle,
          ResourceGuideCopy.laterBody,
          ResourceGuideCopy.branchesTitle,
          ResourceGuideCopy.branchesBody,
          ResourceGuideCopy.requirementsTitle,
          ResourceGuideCopy.requirementsLead,
          ResourceGuideCopy.basis,
          ResourceGuideCopy.basicsTitle,
          ResourceGuideCopy.basicsBody,
          ResourceGuideCopy.withholdingTitle,
          ResourceGuideCopy.withholdingBody,
          ResourceGuideCopy.assign,
          ResourceGuideCopy.industriesTitle,
          ResourceGuideCopy.covered,
          ResourceGuideCopy.invoice,
          ResourceGuideCopy.actions,
          ResourceGuideCopy.whoIssues,
          ResourceGuideCopy.referencesTitle,
          ResourceGuideCopy.whoMustComply,
        ],
        frame: [
          NavCopy.trackTicket,
          NavCopy.articles,
          NavCopy.about,
          '"Product"',
          '"Support"',
          '"Company"',
          NavCopy.notBir,
          NavCopy.operatedBy,
        ],
        home: [
          RequirementsCopy.title,
          RequirementsCopy.intro,
          RequirementsCopy.required,
          RequirementsCopy.optional,
          'id="requirements"',
        ],
        info: [
          InformationCopy.documentChecklist,
          InformationCopy.createAccount,
          InformationCopy.onboardingGuide,
          InformationCopy.onboardingPlan,
          InformationCopy.servicePlan,
          InformationCopy.contactForPlans,
          InformationCopy.contactUs,
          InformationCopy.operatorSite,
        ],
        knowledge: [
          KnowledgeCopy.helpEyebrow,
          KnowledgeCopy.helpTitle,
          KnowledgeCopy.helpLead,
          KnowledgeCopy.searchLabel,
          KnowledgeCopy.searchPlaceholder,
          KnowledgeCopy.search,
          KnowledgeCopy.calloutTitle,
          KnowledgeCopy.calloutLead,
          KnowledgeCopy.deadline,
          KnowledgeCopy.resourceGuide,
          KnowledgeCopy.checkRequest,
          KnowledgeCopy.trackApplication,
          KnowledgeCopy.contactSupport,
          KnowledgeCopy.browseArticles,
          KnowledgeCopy.faqs,
          KnowledgeCopy.helpArticles,
          KnowledgeCopy.stillNeedHelp,
          KnowledgeCopy.stillNeedHelpLead,
          KnowledgeCopy.audienceTag,
          KnowledgeCopy.searchEyebrow,
          KnowledgeCopy.searchTitle,
          KnowledgeCopy.searchLead,
          KnowledgeCopy.audience,
          KnowledgeCopy.results,
          KnowledgeCopy.noResults,
          KnowledgeCopy.updated,
          KnowledgeCopy.updatedDate,
          KnowledgeCopy.filedUnder,
          KnowledgeCopy.sources,
          KnowledgeCopy.related,
          KnowledgeCopy.answered,
          KnowledgeCopy.answeredLead,
          '"article" : "articles"',
        ],
        notFound: [KnowledgeCopy.notFoundTitle, KnowledgeCopy.notFoundLead],
        support: [
          SupportCopy.contactEyebrow,
          SupportCopy.contactTitle,
          SupportCopy.contactLead,
          SupportCopy.nextTitle,
          SupportCopy.nextBody,
          SupportCopy.email,
          SupportCopy.company,
          SupportCopy.supportEmail,
          SupportCopy.salesTitle,
          SupportCopy.salesBody,
          SupportCopy.openContactForm,
          SupportCopy.contactFormTail,
          SupportCopy.attachment,
          SupportCopy.attachmentHelp,
          SupportCopy.attachmentTooBig,
          SupportCopy.trackEyebrow,
          SupportCopy.trackTitle,
          SupportCopy.trackLead,
          SupportCopy.openTracking,
          SupportCopy.trackingTail,
          SupportCopy.reference,
          SupportCopy.showTicket,
        ],
        assistant: [
          AssistantCopy.launcher,
          AssistantCopy.title,
          AssistantCopy.subtitle,
          AssistantCopy.introduction,
          AssistantCopy.language,
          AssistantCopy.newChat,
          AssistantCopy.newChatLabel,
          AssistantCopy.conversation,
          AssistantCopy.notAdvice,
          AssistantCopy.agreePrefix,
          AssistantCopy.privacyNotice,
          AssistantCopy.ask,
          AssistantCopy.send,
          AssistantCopy.talkToAgent,
          AssistantCopy.showConversation,
          AssistantCopy.hideConversation,
          AssistantCopy.handoffTail,
          AssistantCopy.handoffEmail,
          AssistantCopy.connect,
          AssistantCopy.cancel,
          'maxLength={${AssistantCopy.maxLength}}',
          for (final language in AssistantLanguage.values) ...[
            '<option value="${language.name}">${language.label}</option>',
          ],
        ],
      };
      for (final MapEntry(key: source, value: words) in copied.entries) {
        for (final text in words) {
          expect(source.contains(text), isTrue, reason: text);
        }
      }
      // UIUX-P5 sentence case for the web's upper-case kicker.
      expect(
        knowledge.contains(KnowledgeCopy.calloutKicker.toUpperCase()),
        isTrue,
      );
    });

    test('the support hand-off opens the web’s live pages', () {
      final handoff = _read('$_web/components/marketing-support-handoff.tsx');
      expect(
        handoff,
        contains('const officialOrigin = "$officialSupportOrigin"'),
      );
      expect(handoff, contains('contact: { path: "/contact"'));
      expect(handoff, contains('track: { path: "/track"'));
    });
  });

  group('PUB-2: the assistant answers with the web’s rules', () {
    final web = _read('$_web/components/marketing-assistant.tsx');

    test('the same keyword patterns, in the same order, to the same '
        'articles', () {
      var at = 0;
      for (final (pattern, slug) in assistantTopics) {
        final found = web.indexOf('/${pattern.pattern}/i', at);
        expect(found, greaterThan(-1), reason: pattern.pattern);
        expect(web.indexOf('slug: "$slug"', found), greaterThan(found));
        at = found;
        expect(content.article(slug), isNotNull, reason: slug);
      }
      for (final pattern in [
        ticketQuestion,
        resourceQuestion,
        priceQuestion,
        filipinoQuestion,
      ]) {
        expect(web, contains('/${pattern.pattern}/i'), reason: pattern.pattern);
      }
    });

    test('every reply is the web’s, in English and in Filipino', () {
      for (final question in [
        'ticket',
        'price',
        'documents',
        'something unrelated',
      ]) {
        for (final language in [AssistantLanguage.en, AssistantLanguage.fil]) {
          final reply = answerQuestion(question, language);
          expect(web, contains('"${reply.text}"'), reason: reply.text);
          expect(web, anyOf(contains(reply.route), contains('/articles/')));
        }
      }
    });

    test('a ticket question goes to Track a ticket, before price', () {
      final reply = answerQuestion(
        'How much is the ticket tracking?',
        AssistantLanguage.auto,
      );
      expect(reply.route, '/track');
      expect(reply.label, 'Track a ticket');
      expect(reply.text, startsWith('Use the reference number'));
    });

    test('a price question goes to Pricing; magkano answers in Filipino', () {
      expect(
        answerQuestion('What does it cost?', AssistantLanguage.auto).route,
        '/pricing',
      );
      final filipino = answerQuestion('Magkano po?', AssistantLanguage.auto);
      expect(filipino.route, '/pricing');
      expect(filipino.text, startsWith('Libre ang onboarding.'));
    });

    test('a topic goes to its article, named by its title', () {
      final reply = answerQuestion(
        'Which documents should I upload?',
        AssistantLanguage.en,
      );
      expect(reply.route, '/articles/documents-needed-e-invoicing-onboarding');
      expect(reply.label, 'Documents you need for onboarding');
      expect(reply.text, 'The Help Center has a guide on this topic.');
      expect(
        answerQuestion('What is the PTI?', AssistantLanguage.en).route,
        '/articles/pti-vs-eis-certification',
      );
      expect(
        answerQuestion('Kailan ang deadline?', AssistantLanguage.auto).text,
        'May gabay tungkol dito sa Help Center.',
      );
    });

    test('Auto picks Filipino only on whole Filipino words; a choice wins', () {
      expect(
        answerQuestion('Is a QR code valid?', AssistantLanguage.auto).text,
        'The Help Center has a guide on this topic.',
      );
      expect(
        answerQuestion('ano ba ang EIS', AssistantLanguage.en).text,
        'The Help Center has a guide on this topic.',
      );
      expect(
        answerQuestion('hello', AssistantLanguage.fil).text,
        startsWith('Tingnan ang mga artikulo'),
      );
    });

    test('anything else goes to the Help Center', () {
      final reply = answerQuestion('hello there', AssistantLanguage.auto);
      expect(reply.route, '/help');
      expect(reply.label, 'Open the Help Center');
    });

    test('the assistant has no way to send or store anything', () {
      for (final file in [
        'lib/features/public_info/data/assistant.dart',
        'lib/features/public_info/presentation/assistant_screen.dart',
      ]) {
        final code = _read(file);
        for (final word in [
          'dio',
          'http',
          'SharedPreferences',
          'Storage',
          'debugPrint',
          'print(',
          'log(',
          'Sentry',
          'Posthog',
        ]) {
          expect(code.contains(word), isFalse, reason: '$file: $word');
        }
      }
    });
  });

  group('PUB-1: the search and the inline links follow the web', () {
    test('every term must match; Partners and Businesses have none', () {
      expect(content.search('', 'all'), hasLength(content.articles.length));
      expect(content.search('', 'notaries'), isEmpty);
      expect(content.search('', 'business'), isEmpty);
      // The web's own `searchMarketingArticles('pti', 'clients')`.
      expect(content.search('pti', 'clients').map((a) => a.slug), [
        'documents-needed-e-invoicing-onboarding',
        'how-invoices-ph-onboarding-works',
        'e-invoicing-penalties-start-early',
        'pti-vs-eis-certification',
        'after-your-onboarding-is-verified',
        'what-is-bir-e-invoicing',
        'who-must-comply-e-invoicing-deadline',
      ]);
      expect(content.search('JSON  format', 'all').map((a) => a.slug), [
        'what-counts-as-a-valid-e-invoice',
      ]);
      expect(content.search('nothing-matches-this', 'all'), isEmpty);
    });

    test('an article sentence keeps bold, code and links', () {
      final parts = articleInline(
        'First **create** `x` [create an account](/register).',
      );
      expect(parts.map((p) => p.text), [
        'First ',
        'create',
        ' ',
        'x',
        ' ',
        'create an account',
        '.',
      ]);
      expect(parts[1].bold, isTrue);
      expect(parts[3].code, isTrue);
      expect(parts[5].href, '/register');
    });

    test('an information sentence links the web’s four pages and the '
        'support address', () {
      final parts = infoInline(
        'See the Help Center or email support@invoices.ph at '
        'invoices.ph/onboarding.',
      );
      expect(
        [
          for (final p in parts)
            if (p.href != null) p.href,
        ],
        ['/help', 'mailto:support@invoices.ph', '/onboarding'],
      );
    });

    test('web paths open the app’s pages; others leave the app', () {
      expect(appLocationFor('/pricing'), PublicInfoRoutes.pricing);
      expect(
        appLocationFor('/articles/pti-vs-eis-certification'),
        '/info/articles/pti-vs-eis-certification',
      );
      expect(appLocationFor('/register'), AppRoutes.register);
      expect(appLocationFor('https://eis-cert.bir.gov.ph'), isNull);
      expect(appLocationFor('mailto:support@invoices.ph'), isNull);
    });
  });

  group('PUB-1: signed out, signed in, every session state', () {
    test('the router lets the public pages through whatever the session', () {
      for (final location in [
        PublicInfoRoutes.hub,
        PublicInfoRoutes.pricing,
        PublicInfoRoutes.assistant,
        PublicInfoRoutes.article('what-is-bir-e-invoicing'),
      ]) {
        for (final (checked, authenticated, workspace) in [
          (false, false, false),
          (true, false, false),
          (true, true, false),
          (true, true, true),
        ]) {
          expect(
            appRedirect(
              location: location,
              sessionChecked: checked,
              authenticated: authenticated,
              workspaceReady: workspace,
            ),
            isNull,
            reason: '$location $checked $authenticated $workspace',
          );
        }
        expect(
          appRedirect(
            location: location,
            sessionChecked: true,
            authenticated: true,
            workspaceReady: true,
            passwordChangeRequired: true,
            applicantOnboarding: true,
          ),
          isNull,
        );
      }
      // Only the pages: a look-alike path is not let through.
      expect(isPublicInfoPath('/information'), isFalse);
    });

    testWidgets('sign-in → Help and information → Pricing, signed out', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 1400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(_SignedOut()),
          appLinkHostsProvider.overrideWithValue(const {}),
          linkOpenerProvider.overrideWithValue(_FakeOpener()),
        ],
      );
      addTearDown(c.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp.router(routerConfig: c.read(appRouterProvider)),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Sign in'), findsWidgets);
      await tester.tap(find.byTooltip(publicInfoTitle));
      await tester.pumpAndSettle();
      expect(find.text(NavCopy.requirements), findsOneWidget);
      await _tapText(tester, NavCopy.pricing);
      expect(find.text(content.pricing.title), findsOneWidget);
      // Back returns to the hub, then to sign-in.
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.byTooltip(publicInfoTitle), findsOneWidget);
      expect(find.text('Sign in'), findsWidgets);
    });

    testWidgets('More → About opens Help and information', (tester) async {
      tester.view.physicalSize = const Size(360, 1400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final router = GoRouter(
        initialLocation: '/more',
        routes: [
          GoRoute(
            path: '/more',
            builder: (_, _) => const Scaffold(body: MoreScreen()),
          ),
          publicInfoRoute(),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            appLinkHostsProvider.overrideWithValue(const {}),
            accessProvider.overrideWith((ref) async => _access()),
          ],
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        tester.getTopLeft(find.text(publicInfoTitle)).dy,
        lessThan(tester.getTopLeft(find.text('Open-source licences')).dy),
      );
      await tester.tap(find.text(publicInfoTitle));
      await tester.pumpAndSettle();
      expect(find.text(NavCopy.helpCenter), findsOneWidget);
    });
  });

  group('PUB-1: links', () {
    testWidgets('Contact opens the live support form and the support '
        'address, and nothing else', (tester) async {
      final opener = _FakeOpener();
      await _pump(tester, PublicInfoRoutes.contact, opener: opener);
      await _tapLink(tester, SupportCopy.openContactForm);
      await _tapText(tester, SupportCopy.supportEmail);
      expect(opener.opened, [
        Uri.parse('https://invoices.ph/contact'),
        Uri.parse('mailto:support@invoices.ph'),
      ]);
      // The link sits in "What happens next", above the form.
      await tester.drag(find.byType(Scrollable).first, const Offset(0, 5000));
      await tester.pumpAndSettle();
      await _tapText(tester, NavCopy.trackTicket);
      expect(find.text(SupportCopy.trackLead), findsOneWidget);
    });

    testWidgets('Track a ticket opens live ticket tracking', (tester) async {
      final opener = _FakeOpener();
      await _pump(tester, PublicInfoRoutes.track, opener: opener);
      await _tapLink(tester, SupportCopy.openTracking);
      expect(opener.opened, [Uri.parse('https://invoices.ph/track')]);
    });

    testWidgets('a failed open says so without the address', (tester) async {
      await _pump(
        tester,
        PublicInfoRoutes.track,
        opener: _FakeOpener(result: false),
      );
      await _tapLink(tester, SupportCopy.openTracking);
      expect(find.text(linkOpenFailedMessage), findsOneWidget);
      expect(find.textContaining('invoices.ph/track'), findsNothing);
    });

    testWidgets('an article opens its sources outside and its related '
        'articles inside', (tester) async {
      final opener = _FakeOpener();
      await _pump(
        tester,
        PublicInfoRoutes.article('pti-vs-eis-certification'),
        opener: opener,
      );
      expect(
        find.text('Permit to Issue (PTI) vs EIS Certification'),
        findsOneWidget,
      );
      await _tapLink(tester, 'eis-cert.bir.gov.ph');
      expect(opener.opened.first, Uri.parse('https://eis-cert.bir.gov.ph'));
      await _tapText(tester, 'Who must comply and by when');
      expect(
        find.text(
          content.article('who-must-comply-e-invoicing-deadline')!.description,
        ),
        findsWidgets,
      );
    });

    testWidgets('an unknown article is the web’s not-found page', (
      tester,
    ) async {
      await _pump(tester, PublicInfoRoutes.article('no-such-article'));
      expect(find.text(KnowledgeCopy.notFoundTitle), findsOneWidget);
    });

    testWidgets('the Help Center search finds articles; an audience with '
        'none says so', (tester) async {
      await _pump(tester, PublicInfoRoutes.help);
      await tester.enterText(find.byType(TextField).first, 'penalties');
      await _tapText(tester, KnowledgeCopy.search);
      expect(find.text('${KnowledgeCopy.results}  1 article'), findsOneWidget);
      expect(find.text('Penalties and why to start early'), findsOneWidget);
      await tester.tap(find.text('All audiences'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Partners').last);
      await tester.pumpAndSettle();
      await _tapText(tester, KnowledgeCopy.search);
      expect(find.text(KnowledgeCopy.noResults), findsOneWidget);
    });

    testWidgets('the FAQ opens an answer with its link', (tester) async {
      final opener = _FakeOpener();
      await _pump(tester, PublicInfoRoutes.faq, opener: opener);
      await _tapText(tester, 'What does "EIS" mean?');
      await _tapLink(tester, 'https://eis-cert.bir.gov.ph');
      expect(opener.opened, [Uri.parse('https://eis-cert.bir.gov.ph')]);
    });
  });

  group('PUB-2: Ask Assistant', () {
    testWidgets('answers on the phone, links to the page, starts a new chat '
        'and hands off to the live form', (tester) async {
      final opener = _FakeOpener();
      await _pump(tester, PublicInfoRoutes.assistant, opener: opener);
      expect(find.text(AssistantCopy.introduction), findsOneWidget);
      expect(find.text(AssistantCopy.notAdvice), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'How much does it cost?');
      await tester.pump();
      await _tapText(tester, AssistantCopy.send);
      expect(find.text('How much does it cost?'), findsOneWidget);
      expect(
        find.textContaining('Onboarding is free. For a quote'),
        findsOneWidget,
      );
      expect(opener.opened, isEmpty);

      await _tapText(tester, AssistantCopy.newChat);
      expect(find.text('How much does it cost?'), findsNothing);

      await _tapText(tester, AssistantCopy.talkToAgent);
      expect(find.text(AssistantCopy.introduction), findsNothing);
      await _tapText(tester, AssistantCopy.showConversation);
      expect(find.text(AssistantCopy.introduction), findsOneWidget);
      await _tapText(tester, AssistantCopy.connect);
      expect(opener.opened, [Uri.parse('https://invoices.ph/contact')]);
      await _tapText(tester, AssistantCopy.cancel);
      expect(find.text(AssistantCopy.talkToAgent), findsOneWidget);
    });

    testWidgets('Filipino answers in Filipino; a reply opens its page', (
      tester,
    ) async {
      await _pump(tester, PublicInfoRoutes.assistant);
      await tester.tap(find.text('Auto'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Filipino').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'ticket');
      await tester.pump();
      await _tapText(tester, AssistantCopy.send);
      expect(
        find.textContaining('Gamitin ang reference number'),
        findsOneWidget,
      );
      await _tapText(tester, 'Track a ticket');
      expect(find.text(SupportCopy.trackLead), findsOneWidget);
    });

    testWidgets('Send is off until there is a question', (tester) async {
      await _pump(tester, PublicInfoRoutes.assistant);
      final send = find.widgetWithText(FilledButton, AssistantCopy.send);
      expect(tester.widget<FilledButton>(send).onPressed, isNull);
      await tester.enterText(find.byType(TextField), '   ');
      await tester.pump();
      expect(tester.widget<FilledButton>(send).onPressed, isNull);
    });
  });

  group('UIUX-P5 and REL-2: 360 x 640 at 200 %, light and dark', () {
    for (final location in [
      PublicInfoRoutes.hub,
      PublicInfoRoutes.howItWorks,
      PublicInfoRoutes.pricing,
      PublicInfoRoutes.requirements,
      PublicInfoRoutes.faq,
      PublicInfoRoutes.contact,
      PublicInfoRoutes.track,
      PublicInfoRoutes.help,
      PublicInfoRoutes.search,
      PublicInfoRoutes.about,
      PublicInfoRoutes.assistant,
      PublicInfoRoutes.article('what-counts-as-a-valid-e-invoice'),
    ]) {
      testWidgets('$location: no overflow, 48 dp targets, labelled', (
        tester,
      ) async {
        for (final dark in [false, true]) {
          await _pump(
            tester,
            location,
            size: const Size(360, 640),
            scale: 2,
            dark: dark,
          );
          expect(tester.takeException(), isNull, reason: 'dark $dark');
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          // Down the whole page.
          final scrollable = find.byType(Scrollable).first;
          for (var i = 0; i < 40; i++) {
            final position = tester.state<ScrollableState>(scrollable).position;
            if (position.pixels >= position.maxScrollExtent) break;
            position.jumpTo(
              (position.pixels + 400).clamp(0, position.maxScrollExtent),
            );
            await tester.pump();
            expect(tester.takeException(), isNull, reason: 'dark $dark');
          }
        }
      });
    }
  });

  test('the generated content file is never edited by hand: it names its '
      'generator', () {
    final generated = _read(
      'lib/features/public_info/data/marketing_content.g.dart',
    );
    expect(generated, startsWith('// GENERATED by apps/mobile/tool/'));
    expect(json.decode(marketingContentJson), isA<Map<String, dynamic>>());
  });
}
