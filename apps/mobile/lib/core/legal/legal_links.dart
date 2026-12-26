import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/constants/legal_constants.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:url_launcher/url_launcher.dart';

/// Opens a page in the system browser; false when nothing could open it.
typedef OpenLegalPage = Future<bool> Function(Uri uri);

/// The platform's launcher (STR-3). Tests replace it.
final openLegalPageProvider = Provider<OpenLegalPage>(
  (ref) =>
      (uri) => launchUrl(uri, mode: LaunchMode.externalApplication),
);

/// The fixed words when no browser opened the page. The address is never
/// shown.
const legalPageFailure = 'Couldn’t open the page.';

/// The words of the button that opens a page's web address.
const legalPageOnWeb = 'View on invoices.ph';

/// The pages the app links to, named as on the web. Each is read in the app
/// at [location], in the web's words, with its web address as a second way.
enum LegalPage {
  privacyPolicy('Privacy Policy', '/info/privacy-policy'),
  terms('Terms of Use', '/info/terms-of-use');

  const LegalPage(this.label, this.location);

  final String label;
  final String location;

  Uri get uri => switch (this) {
    LegalPage.privacyPolicy => LegalConstants.privacyPolicy,
    LegalPage.terms => LegalConstants.terms,
  };
}

/// Opens [page] in the app.
void showLegalPage(BuildContext context, LegalPage page) =>
    context.push(page.location);

/// Opens [page] on the web, outside the app, or says it could not.
Future<void> openLegalPage(
  BuildContext context,
  WidgetRef ref,
  LegalPage page,
) async {
  final messenger = ScaffoldMessenger.maybeOf(context);
  var opened = false;
  try {
    opened = await ref.read(openLegalPageProvider)(page.uri);
  } on Object {
    opened = false;
  }
  if (!opened) {
    messenger
      ?..hideCurrentSnackBar()
      ..showSnackBar(const SnackBar(content: Text(legalPageFailure)));
  }
}

/// A text link to [page]: at least 48 x 48, named for a screen reader.
class LegalLink extends StatelessWidget {
  const LegalLink(this.page, {super.key, this.label});

  final LegalPage page;

  /// The words shown; [LegalPage.label] by default.
  final String? label;

  @override
  Widget build(BuildContext context) {
    void open() => showLegalPage(context, page);
    // One node for a screen reader: the page's name, as a link it can open.
    return Semantics(
      link: true,
      label: page.label,
      excludeSemantics: true,
      onTap: open,
      child: TextButton(
        style: TextButton.styleFrom(
          minimumSize: const Size(AppSizes.controlSmall, AppSizes.controlSmall),
        ),
        onPressed: open,
        child: Text(label ?? page.label),
      ),
    );
  }
}
