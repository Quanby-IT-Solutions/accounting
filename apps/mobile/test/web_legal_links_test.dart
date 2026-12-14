// The web pages' addresses (ACC-10), used by the public pages, Ask Assistant
// and the applicant consent. The sign-in, registration and About links are
// STR-3's (`legal_links_test.dart`).
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/legal_links.dart';

void main() {
  group('legalPageUrl', () {
    test('is the first app link host with the web path, over https', () {
      expect(
        legalPageUrl({'app.example.test', 'other.test'}, privacyPolicyPath),
        Uri.parse('https://app.example.test/privacy-policy'),
      );
      expect(
        legalPageUrl({'app.example.test'}, termsOfUsePath),
        Uri.parse('https://app.example.test/terms-of-use'),
      );
    });

    test('is null without a configured host', () {
      expect(legalPageUrl(const {}, privacyPolicyPath), isNull);
    });
  });
}
