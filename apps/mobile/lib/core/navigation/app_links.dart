/// The app-link allowlist (ACC-3, DLV-4, RF-6).
///
/// A link from outside the app opens a screen only when it is `https`, its
/// host is one of `APP_LINK_HOSTS` and its path is listed here. Everything
/// else is ignored. A link never carries authority: only the query keys listed
/// for its path are passed on, and the server decides what they are worth.
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';

/// `--dart-define=APP_LINK_HOSTS=host[,host]`. Empty (the default) accepts no
/// link. `android/app/build.gradle.kts` reads the same define for the intent
/// filter.
const _definedHosts = String.fromEnvironment('APP_LINK_HOSTS');

/// The reset page the web already emails (`users.service.ts`).
const resetPasswordLinkPath = '/reset-password';

/// Each exact linkable path and the query keys its screen may read.
const _linkRoutes = <String, Set<String>>{
  resetPasswordLinkPath: {'email', 'token'},
};

/// The public buyer view (DLV-4): `/buyer-invoice/<token>`, opened in the
/// app at the same path. The token is the only authority; nothing else from
/// the link is passed on.
const buyerInvoiceLinkPrefix = '/buyer-invoice/';
final _buyerToken = RegExp(r'^[A-Za-z0-9_-]{20,128}$');

/// A printed invoice's scan destination (DLV-4, DLV-3):
/// `/accounting/sales-invoice/scan/<invoice id>`, opened at the same path. The
/// router signs in first if needed, then shows that invoice's detail, which
/// asks the server again.
const scanLinkPrefix = '/accounting/sales-invoice/scan/';
final _invoiceId = RegExp(r'^[1-9][0-9]{0,9}$');

/// Whether [path] is a scan destination for one invoice.
bool isScanLinkPath(String path) =>
    path.startsWith(scanLinkPrefix) &&
    _invoiceId.hasMatch(path.substring(scanLinkPrefix.length));

/// The in-app location for a buyer or scan path, or `null`.
String? _patternLocation(String path) {
  if (path.startsWith(buyerInvoiceLinkPrefix)) {
    final token = path.substring(buyerInvoiceLinkPrefix.length);
    return _buyerToken.hasMatch(token) ? '$buyerInvoiceLinkPrefix$token' : null;
  }
  if (path.startsWith(scanLinkPrefix)) {
    final id = path.substring(scanLinkPrefix.length);
    return _invoiceId.hasMatch(id) ? '$scanLinkPrefix$id' : null;
  }
  return null;
}

Set<String> parseAppLinkHosts(String value) => {
  for (final host in value.split(','))
    if (host.trim().isNotEmpty) host.trim().toLowerCase(),
};

final appLinkHostsProvider = Provider<Set<String>>(
  (ref) => parseAppLinkHosts(_definedHosts),
);

/// Whether [uri] came from outside the app. In-app locations are bare paths.
bool isExternalLink(Uri uri) => uri.hasScheme || uri.hasAuthority;

/// The in-app location for the external link [uri], or `null` to ignore it.
String? appLinkLocation(Uri uri, Set<String> hosts) {
  if (uri.scheme != 'https' ||
      uri.userInfo.isNotEmpty ||
      uri.port != 443 ||
      !hosts.contains(uri.host)) {
    return null;
  }
  // DLV-4: buyer and scan links carry no query and no fragment onward.
  final pattern = _patternLocation(uri.path);
  if (pattern != null) return pattern;
  final keys = _linkRoutes[uri.path];
  if (keys == null) return null;
  Map<String, String> query;
  try {
    query = {
      for (final entry in uri.queryParameters.entries)
        if (keys.contains(entry.key)) entry.key: entry.value,
    };
  } on FormatException {
    // Badly encoded query: open the screen, which asks for a new link.
    query = const {};
  }
  return Uri(
    path: uri.path,
    queryParameters: query.isEmpty ? null : query,
  ).toString();
}
