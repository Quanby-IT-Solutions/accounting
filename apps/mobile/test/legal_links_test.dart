// STR-3: the privacy policy and terms of service, linked inside the app.
// The launcher is replaced: no browser opens in a test.
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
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
      child: MaterialApp(home: screen),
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

Finder _link(String label) =>
    find.descendant(of: find.byType(LegalLink), matching: find.text(label));

void main() {
  setUpAll(BrandFonts.registerLicence);

  group('addresses', () {
    test('without defines the Quanby pages are used', () {
      expect(
        LegalConstants.privacyPolicy,
        Uri.parse('https://quanbyit.com/privacy-policy'),
      );
      expect(
        LegalConstants.terms,
        Uri.parse('https://quanbyit.com/terms-of-service'),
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
      expect(arguments['url'], 'https://quanbyit.com/privacy-policy');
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

      await _tap(tester, find.text('Privacy policy'));
      await _tap(tester, find.text('Terms of service'));
      expect(launcher.opened, [
        LegalConstants.privacyPolicy,
        LegalConstants.terms,
      ]);
      // Below the licences, in the same card.
      expect(
        tester.getTopLeft(find.text('Privacy policy')).dy,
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
        await _tap(tester, find.text('Terms of service'));
        expect(find.text('Couldn’t open the page.'), findsOneWidget);
        expect(find.textContaining('quanbyit.com'), findsNothing);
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

      for (final label in ['Terms of service', 'Privacy policy']) {
        final size = tester.getSize(
          find.ancestor(of: _link(label), matching: find.byType(TextButton)),
        );
        expect(size.width, greaterThanOrEqualTo(48), reason: label);
        expect(size.height, greaterThanOrEqualTo(48), reason: label);
      }

      await _tap(tester, _link('Terms of service'));
      await _tap(tester, _link('Privacy policy'));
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
      for (final label in ['Terms of service', 'Privacy policy']) {
        expect(
          tester.getSemantics(
            find.byWidgetPredicate(
              (widget) =>
                  widget is Semantics &&
                  widget.properties.link == true &&
                  widget.properties.label == label,
            ),
          ),
          isSemantics(
            label: label,
            hint: 'Opens in the browser',
            isLink: true,
            hasTapAction: true,
          ),
        );
      }
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      handle.dispose();
    });
  });

  group('sign-in', () {
    testWidgets('a privacy policy link sits under the form', (tester) async {
      final launcher = _Launcher();
      await _pump(tester, const LoginScreen(), launcher);

      expect(_link('Privacy policy'), findsOneWidget);
      expect(_link('Terms of service'), findsNothing);
      expect(
        tester.getTopLeft(_link('Privacy policy')).dy,
        greaterThan(
          tester.getBottomLeft(find.widgetWithText(FilledButton, 'Sign in')).dy,
        ),
      );
      await _tap(tester, _link('Privacy policy'));
      expect(launcher.opened, [LegalConstants.privacyPolicy]);
    });
  });
}
