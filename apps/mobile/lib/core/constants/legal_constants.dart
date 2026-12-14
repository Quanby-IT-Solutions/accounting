import 'package:flutter/foundation.dart';

/// The privacy policy and terms of service the app links to (STR-3).
///
/// From `--dart-define=PRIVACY_POLICY_URL` and `--dart-define=TERMS_URL`.
/// Without them the Quanby pages below are used. Like `API_BASE_URL`, a
/// release build with a value that is not `https://` refuses to start
/// ([check], called from `main`).
class LegalConstants {
  LegalConstants._();

  static const defaultPrivacyPolicyUrl = 'https://quanbyit.com/privacy-policy';
  static const defaultTermsUrl = 'https://quanbyit.com/terms-of-service';

  static const String _privacyPolicyUrl = String.fromEnvironment(
    'PRIVACY_POLICY_URL',
    defaultValue: defaultPrivacyPolicyUrl,
  );
  static const String _termsUrl = String.fromEnvironment(
    'TERMS_URL',
    defaultValue: defaultTermsUrl,
  );

  static Uri get privacyPolicy =>
      resolve('PRIVACY_POLICY_URL', _privacyPolicyUrl, release: kReleaseMode);

  static Uri get terms =>
      resolve('TERMS_URL', _termsUrl, release: kReleaseMode);

  /// Throws in a release build when either page is not `https://`.
  static void check() {
    privacyPolicy;
    terms;
  }

  /// [value] as a page address. A release build accepts only an absolute
  /// `https://` address with a host; a debug build also takes `http://`.
  @visibleForTesting
  static Uri resolve(String key, String value, {required bool release}) {
    final uri = Uri.tryParse(value.trim());
    final secure = uri != null && uri.scheme == 'https' && uri.host.isNotEmpty;
    final local = uri != null && uri.scheme == 'http' && uri.host.isNotEmpty;
    if (secure || (!release && local)) return uri;
    throw StateError(
      '$key must be an https:// address in release builds. Rebuild with '
      '--dart-define=$key=https://<host>/<page>',
    );
  }
}
