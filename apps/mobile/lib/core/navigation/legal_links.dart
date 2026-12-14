/// The web's Privacy Policy and Terms of Use pages, opened from the app
/// (ACC-10).
///
/// The app shows no copy of its own: both pages live on the web, in the
/// marketing footer (`apps/web/features/landing/components/marketing-frame.tsx`),
/// and the app opens the same addresses in the browser. The address is the
/// first app link host (`APP_LINK_HOSTS`, the web host that serves the
/// `.well-known` files), like the staff QR (QR-1). Without a configured host
/// the app can't know it, and the links are hidden.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:url_launcher/url_launcher.dart';

/// The web's privacy policy page.
const privacyPolicyPath = '/privacy-policy';

/// The web's terms of use page.
const termsOfUsePath = '/terms-of-use';

/// The `https` address of the web page at [path], or `null` when no app link
/// host is configured.
Uri? legalPageUrl(Set<String> hosts, String path) =>
    hosts.isEmpty ? null : Uri.https(hosts.first, path);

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

/// Opens the web page at [path] and says so when that fails.
Future<void> openLegalPage(
  BuildContext context,
  WidgetRef ref,
  String path,
) async {
  final url = legalPageUrl(ref.read(appLinkHostsProvider), path);
  if (url == null) return;
  final opened = await ref.read(linkOpenerProvider).open(url);
  if (!opened && context.mounted) {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text(linkOpenFailedMessage)));
  }
}

/// "Privacy Policy · Terms of Use" under the sign-in and registration forms.
/// Hidden when no app link host is configured.
class LegalLinksFooter extends ConsumerWidget {
  const LegalLinksFooter({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(appLinkHostsProvider).isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final style = TextButton.styleFrom(
      foregroundColor: theme.colorScheme.onSurfaceVariant,
      textStyle: theme.textTheme.bodySmall,
      minimumSize: const Size(48, 48),
    );
    return Wrap(
      alignment: WrapAlignment.center,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        TextButton(
          style: style,
          onPressed: () => openLegalPage(context, ref, privacyPolicyPath),
          child: const Text('Privacy Policy'),
        ),
        ExcludeSemantics(
          child: Text(
            '·',
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ),
        TextButton(
          style: style,
          onPressed: () => openLegalPage(context, ref, termsOfUsePath),
          child: const Text('Terms of Use'),
        ),
      ],
    );
  }
}

/// The two rows for More → About. Empty when no app link host is
/// configured.
List<Widget> legalLinkRows(BuildContext context, WidgetRef ref) {
  if (ref.watch(appLinkHostsProvider).isEmpty) return const [];
  return [
    EntityRowTile(
      icon: LucideIcons.shieldCheck,
      title: 'Privacy Policy',
      trailing: const Icon(LucideIcons.externalLink, size: 18),
      onTap: () => openLegalPage(context, ref, privacyPolicyPath),
    ),
    EntityRowTile(
      icon: LucideIcons.fileText,
      title: 'Terms of Use',
      trailing: const Icon(LucideIcons.externalLink, size: 18),
      onTap: () => openLegalPage(context, ref, termsOfUsePath),
    ),
  ];
}
