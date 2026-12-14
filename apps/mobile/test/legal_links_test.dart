// ACC-10: the web's Privacy Policy and Terms of Use, opened in the browser
// from sign-in, registration and More → About. Hidden without an app link
// host, since the app can't know the web address then.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/core/navigation/legal_links.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';

class _FakeOpener implements LinkOpener {
  _FakeOpener({this.result = true});

  final bool result;
  final opened = <Uri>[];

  @override
  Future<bool> open(Uri uri) async {
    opened.add(uri);
    return result;
  }
}

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

Widget _app(
  Widget child, {
  required Set<String> hosts,
  required _FakeOpener opener,
}) => ProviderScope(
  overrides: [
    appLinkHostsProvider.overrideWithValue(hosts),
    linkOpenerProvider.overrideWithValue(opener),
    accessProvider.overrideWith((ref) async => _access()),
  ],
  child: MaterialApp(
    theme: FlexThemeConfig.light(AppColorScheme.brand),
    home: Scaffold(body: SingleChildScrollView(child: child)),
  ),
);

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

  group('footer', () {
    testWidgets('opens each web page in the browser', (tester) async {
      final opener = _FakeOpener();
      await tester.pumpWidget(
        _app(
          const LegalLinksFooter(),
          hosts: {'app.example.test'},
          opener: opener,
        ),
      );
      await tester.tap(find.text('Privacy Policy'));
      await tester.pump();
      await tester.tap(find.text('Terms of Use'));
      await tester.pump();
      expect(opener.opened, [
        Uri.parse('https://app.example.test/privacy-policy'),
        Uri.parse('https://app.example.test/terms-of-use'),
      ]);
    });

    testWidgets('is hidden without a configured host', (tester) async {
      final opener = _FakeOpener();
      await tester.pumpWidget(
        _app(const LegalLinksFooter(), hosts: const {}, opener: opener),
      );
      expect(find.text('Privacy Policy'), findsNothing);
      expect(find.text('Terms of Use'), findsNothing);
    });

    testWidgets('says so, without the address, when nothing opens it', (
      tester,
    ) async {
      final opener = _FakeOpener(result: false);
      await tester.pumpWidget(
        _app(
          const LegalLinksFooter(),
          hosts: {'app.example.test'},
          opener: opener,
        ),
      );
      await tester.tap(find.text('Privacy Policy'));
      await tester.pump();
      expect(find.text(linkOpenFailedMessage), findsOneWidget);
      expect(find.textContaining('example.test'), findsNothing);
    });

    testWidgets('each link is a 48 dp target', (tester) async {
      await tester.pumpWidget(
        _app(
          const LegalLinksFooter(),
          hosts: {'app.example.test'},
          opener: _FakeOpener(),
        ),
      );
      for (final label in ['Privacy Policy', 'Terms of Use']) {
        final size = tester.getSize(
          find.ancestor(
            of: find.text(label),
            matching: find.byType(TextButton),
          ),
        );
        expect(size.height, greaterThanOrEqualTo(48));
        expect(size.width, greaterThanOrEqualTo(48));
      }
    });
  });

  group('More → About', () {
    Future<void> pumpMore(
      WidgetTester tester, {
      required Set<String> hosts,
      required _FakeOpener opener,
    }) async {
      tester.view.physicalSize = const Size(360, 1200);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            appLinkHostsProvider.overrideWithValue(hosts),
            linkOpenerProvider.overrideWithValue(opener),
            accessProvider.overrideWith((ref) async => _access()),
          ],
          child: const MaterialApp(home: Scaffold(body: MoreScreen())),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('lists both pages above Sign out and opens them', (
      tester,
    ) async {
      final opener = _FakeOpener();
      await pumpMore(tester, hosts: {'app.example.test'}, opener: opener);
      expect(find.text('Privacy Policy'), findsOneWidget);
      expect(find.text('Terms of Use'), findsOneWidget);
      expect(
        tester.getTopLeft(find.text('Terms of Use')).dy,
        lessThan(tester.getTopLeft(find.text('Sign out')).dy),
      );
      await tester.tap(find.text('Terms of Use'));
      await tester.pump();
      expect(opener.opened, [
        Uri.parse('https://app.example.test/terms-of-use'),
      ]);
    });

    testWidgets('has neither row without a configured host', (tester) async {
      await pumpMore(tester, hosts: const {}, opener: _FakeOpener());
      expect(find.text('Privacy Policy'), findsNothing);
      expect(find.text('Open-source licences'), findsOneWidget);
    });
  });
}
