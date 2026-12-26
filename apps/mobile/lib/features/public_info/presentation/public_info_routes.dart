/// The public pages' routes (PUB-1, PUB-2): outside the shell, and open in
/// every session state (`appRedirect` lets [isPublicInfoPath] through, like
/// the public buyer view). Each page is a child of the hub, so a deep link
/// builds Help and information > page.
library;

import 'package:go_router/go_router.dart';
import 'package:mobile/core/legal/legal_links.dart';
import 'package:mobile/features/public_info/presentation/assistant_screen.dart';
import 'package:mobile/features/public_info/presentation/help_center_screens.dart';
import 'package:mobile/features/public_info/presentation/home_page_screen.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_pages.dart';
import 'package:mobile/features/public_info/presentation/resource_guide_screen.dart';
import 'package:mobile/features/public_info/presentation/support_screens.dart';

String _child(String path) => path.substring('${PublicInfoRoutes.hub}/'.length);

GoRoute publicInfoRoute() => GoRoute(
  path: PublicInfoRoutes.hub,
  builder: (context, state) => const PublicInfoHubScreen(),
  routes: [
    GoRoute(
      path: _child(PublicInfoRoutes.home),
      builder: (context, state) => const HomePageScreen(),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.howItWorks),
      builder: (context, state) => const HowItWorksScreen(),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.pricing),
      builder: (context, state) => const PricingScreen(),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.requirements),
      builder: (context, state) => const RequirementsScreen(),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.faq),
      builder: (context, state) => const FaqScreen(),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.contact),
      builder: (context, state) => const ContactScreen(),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.track),
      builder: (context, state) => const TrackTicketScreen(),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.help),
      builder: (context, state) => const HelpCenterScreen(),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.search),
      builder: (context, state) => ArticleSearchScreen(
        key: state.pageKey,
        query: state.uri.queryParameters['q'] ?? '',
        audience: state.uri.queryParameters['audience'],
      ),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.about),
      builder: (context, state) => const AboutScreen(),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.assistant),
      builder: (context, state) => const AssistantScreen(),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.privacyPolicy),
      builder: (context, state) =>
          const LegalScreen(page: LegalPage.privacyPolicy),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.termsOfUse),
      builder: (context, state) => const LegalScreen(page: LegalPage.terms),
    ),
    GoRoute(
      path: _child(PublicInfoRoutes.resources),
      builder: (context, state) => const ResourceGuideScreen(),
    ),
    GoRoute(
      path: 'articles/:slug',
      builder: (context, state) =>
          ArticleScreen(slug: state.pathParameters['slug'] ?? ''),
    ),
  ],
);
