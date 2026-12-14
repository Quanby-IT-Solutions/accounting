import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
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

/// The pages the app links to.
enum LegalPage {
  privacyPolicy('Privacy policy'),
  terms('Terms of service');

  const LegalPage(this.label);

  final String label;

  Uri get uri => switch (this) {
    LegalPage.privacyPolicy => LegalConstants.privacyPolicy,
    LegalPage.terms => LegalConstants.terms,
  };
}

/// Opens [page] outside the app, or says it could not.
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
class LegalLink extends ConsumerWidget {
  const LegalLink(this.page, {super.key, this.label});

  final LegalPage page;

  /// The words shown; [LegalPage.label] by default.
  final String? label;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    void open() => openLegalPage(context, ref, page);
    // One node for a screen reader: the page's name, as a link it can open.
    return Semantics(
      link: true,
      label: page.label,
      hint: 'Opens in the browser',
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
