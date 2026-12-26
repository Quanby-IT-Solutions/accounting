// STR-3: the privacy policy and terms of service, linked inside the app.
// The launcher is replaced: no browser opens in a test.
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/core/app_info/mobile_app_info.dart';
import 'package:mobile/core/constants/legal_constants.dart';
import 'package:mobile/core/legal/legal_links.dart';
import 'package:mobile/core/theme/brand_typography.dart';
import 'package:mobile/features/about/presentation/about_screen.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/password_recovery_repository.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';
import 'package:mobile/features/public_info/presentation/public_info_pages.dart'
    show LegalScreen;
import 'package:mobile/features/public_info/presentation/public_info_routes.dart';
import 'package:mobile/features/registration/presentation/screens/register_screen.dart';

class _Auth implements AuthRepository {
  @override
  Future<SessionModel?> getSession() async => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Recovery extends PasswordRecoveryRepository {
  _Recovery() : super(Dio());
}

/// Records each page asked for, and answers [opens] (or throws).
class _Launcher {
  _Launcher({this.opens = true, this.fails = false});

  final bool opens;
  final bool fails;
  final opened = <Uri>[];

  Future<bool> call(Uri uri) async {
    opened.add(uri);
    if (fails) throw PlatformException(code: 'ACTIVITY_NOT_FOUND');
    return opens;
  }
}

Future<void> _pump(
  WidgetTester tester,
  Widget screen,
  _Launcher launcher, {
  Size size = const Size(390, 844),
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        openLegalPageProvider.overrideWithValue(launcher.call),
        authRepositoryProvider.overrideWithValue(_Auth()),
        passwordRecoveryRepositoryProvider.overrideWithValue(_Recovery()),
        installedAppProvider.overrideWithValue(null),
        mobileAppInfoProvider.overrideWith(
          (ref) async => const MobileAppInfo(
            softwareName: 'Registered Software Name',
            softwareVersion: '1.0.0',
            softwareVersionLabel: 'Version 1',
          ),
        ),
      ],
      child: MaterialApp.router(
        routerConfig: GoRouter(
          routes: [
            GoRoute(path: '/', builder: (_, _) => screen),
            publicInfoRoute(),
          ],
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

/// Follows [finder] to the page in the app, taps its web button, and goes
/// back.
Future<void> _readAndOpen(
  WidgetTester tester,
  Finder finder,
  LegalPage page,
) async {
  await _tap(tester, finder);
  final copy = page == LegalPage.terms
      ? MarketingContent.instance.terms
      : MarketingContent.instance.privacy;
  expect(find.byType(LegalScreen), findsOneWidget);
  expect(find.text(copy.updated), findsOneWidget);
  expect(find.text(copy.sections.first.title), findsOneWidget);
  final web = find.text(legalPageOnWeb);
  await tester.scrollUntilVisible(
    web,
    400,
    scrollable: find
        .descendant(
          of: find.byType(LegalScreen),
          matching: find.byType(Scrollable),
        )
        .first,
  );
  await _tap(tester, web);
  if (find.text(legalPageFailure).evaluate().isNotEmpty) return;
  GoRouter.of(tester.element(find.byType(LegalScreen))).pop();
  await tester.pumpAndSettle();
}

Finder _link(String label) =>
    find.descendant(of: find.byType(LegalLink), matching: find.text(label));

void main() {
  setUpAll(BrandFonts.registerLicence);

  group('addresses', () {
    test('without defines the invoices.ph pages are used', () {
      expect(
        LegalConstants.privacyPolicy,
        Uri.parse('https://invoices.ph/privacy-policy'),
      );
      expect(
        LegalConstants.terms,
        Uri.parse('https://invoices.ph/terms-of-use'),
      );
      expect(LegalConstants.check, returnsNormally);
    });

    test('a release build takes only an https:// address', () {
      expect(
        LegalConstants.resolve(
          'TERMS_URL',
          'https://example.test/terms',
          release: true,
        ),
        Uri.parse('https://example.test/terms'),
      );
      for (final bad in [
        'http://example.test/terms',
        '',
        'example.test/terms',
        'https://',
        'javascript:alert(1)',
      ]) {
        expect(
          () => LegalConstants.resolve('TERMS_URL', bad, release: true),
          throwsStateError,
          reason: bad,
        );
      }
    });

    test('a debug build also takes a local http:// page', () {
      expect(
        LegalConstants.resolve(
          'PRIVACY_POLICY_URL',
          'http://10.0.2.2:3001/privacy',
          release: false,
        ),
        Uri.parse('http://10.0.2.2:3001/privacy'),
      );
      expect(
        () => LegalConstants.resolve('PRIVACY_POLICY_URL', '', release: false),
        throwsStateError,
      );
    });
  });

  group('the platform launcher', () {
    TestWidgetsFlutterBinding.ensureInitialized();

    test('opens the page in the system browser', () async {
      final calls = <MethodCall>[];
      const channel = MethodChannel('plugins.flutter.io/url_launcher');
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(channel, (call) async {
        calls.add(call);
        return true;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));

      final container = ProviderContainer();
      addTearDown(container.dispose);
      final opened = await container.read(openLegalPageProvider)(
        LegalPage.privacyPolicy.uri,
      );

      expect(opened, isTrue);
      expect(calls, hasLength(1));
      final arguments = calls.single.arguments as Map<Object?, Object?>;
      expect(arguments['url'], 'https://invoices.ph/privacy-policy');
      // LaunchMode.externalApplication: neither an in-app browser nor a
      // web view.
      expect(arguments['useSafariVC'], isFalse);
      expect(arguments['useWebView'], isFalse);
    });
  });

  group('About', () {
    testWidgets('privacy policy and terms rows open their pages', (
      tester,
    ) async {
      final launcher = _Launcher();
      await _pump(tester, const Scaffold(body: AboutScreen()), launcher);

      await _readAndOpen(
        tester,
        find.text('Privacy Policy'),
        LegalPage.privacyPolicy,
      );
      await _readAndOpen(tester, find.text('Terms of Use'), LegalPage.terms);
      expect(launcher.opened, [
        LegalConstants.privacyPolicy,
        LegalConstants.terms,
      ]);
      // Below the licences, in the same card.
      expect(
        tester.getTopLeft(find.text('Privacy Policy')).dy,
        greaterThan(tester.getTopLeft(find.text('Open-source licences')).dy),
      );
    });

    testWidgets('a page that cannot open says so, without the address', (
      tester,
    ) async {
      for (final launcher in [
        _Launcher(opens: false),
        _Launcher(fails: true),
      ]) {
        await _pump(tester, const Scaffold(body: AboutScreen()), launcher);
        await _readAndOpen(tester, find.text('Terms of Use'), LegalPage.terms);
        expect(find.text('Couldn’t open the page.'), findsOneWidget);
        expect(find.textContaining('https://invoices.ph'), findsNothing);
        expect(find.textContaining('https://'), findsNothing);
      }
    });
  });

  group('registration', () {
    testWidgets('the notice under the button links both pages', (tester) async {
      final launcher = _Launcher();
      await _pump(tester, const RegisterScreen(), launcher);

      final button = find.widgetWithText(FilledButton, 'Create account');
      final notice = find.text('By creating an account you agree to the');
      expect(notice, findsOneWidget);
      expect(
        tester.getTopLeft(notice).dy,
        greaterThan(tester.getBottomLeft(button).dy),
      );

      for (final label in ['Terms of Use', 'Privacy Policy']) {
        final size = tester.getSize(
          find.ancestor(of: _link(label), matching: find.byType(TextButton)),
        );
        expect(size.width, greaterThanOrEqualTo(48), reason: label);
        expect(size.height, greaterThanOrEqualTo(48), reason: label);
      }

      await _readAndOpen(tester, _link('Terms of Use'), LegalPage.terms);
      await _readAndOpen(
        tester,
        _link('Privacy Policy'),
        LegalPage.privacyPolicy,
      );
      expect(launcher.opened, [
        LegalConstants.terms,
        LegalConstants.privacyPolicy,
      ]);
    });

    testWidgets('each link is one named link for a screen reader', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await _pump(tester, const RegisterScreen(), _Launcher());
      for (final label in ['Terms of Use', 'Privacy Policy']) {
        expect(
          tester.getSemantics(
            find.byWidgetPredicate(
              (widget) =>
                  widget is Semantics &&
                  widget.properties.link == true &&
                  widget.properties.label == label,
            ),
          ),
          isSemantics(label: label, isLink: true, hasTapAction: true),
        );
      }
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      handle.dispose();
    });
  });

  group('sign-in', () {
    testWidgets('no legal links: they are on Create account and About', (
      tester,
    ) async {
      await _pump(tester, const LoginScreen(), _Launcher());

      expect(_link('Privacy Policy'), findsNothing);
      expect(_link('Terms of Use'), findsNothing);
    });
  });
}
