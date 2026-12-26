/// Where the public pages' links go (PUB-1, PUB-2): a web page the app also
/// has opens in the app; the support pages, `mailto:` and outside sites open
/// in the browser or mail app through `linkOpenerProvider`; the privacy
/// policy and terms are read in the app.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/legal/legal_links.dart';
import 'package:mobile/core/navigation/legal_links.dart';

/// The public pages, outside the shell and open in every session state.
class PublicInfoRoutes {
  PublicInfoRoutes._();

  static const hub = '/info';
  static const home = '/info/home';
  static const howItWorks = '/info/how-it-works';
  static const pricing = '/info/pricing';
  static const requirements = '/info/requirements';
  static const faq = '/info/faq';
  static const contact = '/info/contact';
  static const track = '/info/track';
  static const help = '/info/help';
  static const search = '/info/search';
  static const about = '/info/about';
  static const assistant = '/info/assistant';
  static const privacyPolicy = '/info/privacy-policy';
  static const termsOfUse = '/info/terms-of-use';
  static const resources = '/info/resources';

  static String article(String slug) => '/info/articles/$slug';

  static String searchFor(String query, String audience) => Uri(
    path: search,
    queryParameters: {'q': query, 'audience': audience},
  ).toString();
}

/// Whether [location] is one of the public pages.
bool isPublicInfoPath(String location) =>
    location == PublicInfoRoutes.hub ||
    location.startsWith('${PublicInfoRoutes.hub}/');

/// The live support site the web hands Contact and Track a ticket to
/// (`marketing-support-handoff.tsx`). The app is never on that host, so,
/// like the web off it, it opens the page rather than an email.
const officialSupportOrigin = 'https://invoices.ph';

Uri officialSupportUrl(String destination) =>
    Uri.parse('$officialSupportOrigin/$destination');

const _webPages = {
  '/how-it-works': PublicInfoRoutes.howItWorks,
  '/pricing': PublicInfoRoutes.pricing,
  '/faq': PublicInfoRoutes.faq,
  '/contact': PublicInfoRoutes.contact,
  '/track': PublicInfoRoutes.track,
  '/help': PublicInfoRoutes.help,
  '/search': PublicInfoRoutes.search,
  '/about': PublicInfoRoutes.about,
  '/resources': PublicInfoRoutes.resources,
  // The applicant's application (ACC-9) and account creation (ACC-4): the
  // router sends a signed-in user on as usual.
  '/onboarding': '/onboarding',
  '/register': '/register',
};

/// The web's legal pages, read in the app like from Create account and
/// About.
const _legalPages = {
  privacyPolicyPath: LegalPage.privacyPolicy,
  termsOfUsePath: LegalPage.terms,
};

/// The app location for a web path the app has, or null.
String? appLocationFor(String href) {
  if (href.startsWith('/articles/')) {
    return PublicInfoRoutes.article(href.substring('/articles/'.length));
  }
  return _webPages[href];
}

/// Whether a link to [href] can be followed here. Every link can: the legal
/// pages always have an address (STR-3's defaults or build settings).
bool canFollow(WidgetRef ref, String href) => true;

/// Follows a link of the public pages.
Future<void> followPublicLink(
  BuildContext context,
  WidgetRef ref,
  String href,
) async {
  if (_legalPages[href] case final page?) {
    showLegalPage(context, page);
    return;
  }
  final location = appLocationFor(href);
  if (location != null) {
    context.push(location);
    return;
  }
  final uri = Uri.tryParse(href);
  if (uri == null || !(uri.isScheme('https') || uri.isScheme('mailto'))) {
    return;
  }
  await openOutside(context, ref, uri);
}

/// Opens [uri] in the browser or mail app; says so, without the address
/// (P14), when nothing can.
Future<void> openOutside(BuildContext context, WidgetRef ref, Uri uri) async {
  final opened = await ref.read(linkOpenerProvider).open(uri);
  if (!opened && context.mounted) {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text(linkOpenFailedMessage)));
  }
}
