/// Opening outside pages from the public pages (PUB-1, PUB-2) and the web's
/// paths for its legal pages. The legal pages themselves open at the
/// addresses STR-3 configures (`core/legal/legal_links.dart`), the same ones
/// as sign-in, registration and About.
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

/// The web's path for its privacy policy page (a link in the web's copy).
const privacyPolicyPath = '/privacy-policy';

/// The web's path for its terms of use page (a link in the web's copy).
const termsOfUsePath = '/terms-of-use';

/// Opens a web page outside the app. Behind a provider so tests use a fake
/// (like `pdfPlatformProvider`).
class LinkOpener {
  const LinkOpener();

  /// Opens [uri] in the browser. False when nothing could open it.
  Future<bool> open(Uri uri) async {
    try {
      return await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  }
}

final linkOpenerProvider = Provider<LinkOpener>((ref) => const LinkOpener());

/// The one message shown when the browser can't be opened. No address is
/// shown (P14 keeps URLs out of messages).
const linkOpenFailedMessage =
    'The page couldn’t be opened. Check that a browser is installed and try '
    'again.';
