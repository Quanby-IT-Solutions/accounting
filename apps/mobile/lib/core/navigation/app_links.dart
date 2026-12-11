/// The app-link allowlist (ACC-3, RF-6).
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

/// Each linkable path and the query keys its screen may read. DLV-4 adds the
/// buyer and scan routes here.
const _linkRoutes = <String, Set<String>>{
  resetPasswordLinkPath: {'email', 'token'},
};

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
  final keys = _linkRoutes[uri.path];
  if (keys == null ||
      uri.scheme != 'https' ||
      uri.userInfo.isNotEmpty ||
      uri.port != 443 ||
      !hosts.contains(uri.host)) {
    return null;
  }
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
