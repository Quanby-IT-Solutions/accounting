// RON-337: the web's public home page and onboarding tutorial. The words are
// the web's (checked against the web sources) and the video opens outside.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/legal_links.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_routes.dart';

const _web = '../web/features/landing/components';

/// The web source as the reader sees it: JSX line breaks are spaces.
String _flat(String name) =>
    File('$_web/$name').readAsStringSync().replaceAll(RegExp(r'\s+'), ' ');

class _Opener implements LinkOpener {
  final opened = <Uri>[];

  @override
  Future<bool> open(Uri uri) async {
    opened.add(uri);
    return true;
  }
}

Future<void> _pump(
  WidgetTester tester,
  _Opener opener, {
  String location = PublicInfoRoutes.home,
  Size size = const Size(390, 844),
  double scale = 1,
  bool dark = false,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = GoRouter(
    initialLocation: location,
    routes: [
      GoRoute(path: '/', builder: (_, _) => const Text('Sign in page')),
      GoRoute(path: '/register', builder: (_, _) => const Text('Register')),
      publicInfoRoute(),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [linkOpenerProvider.overrideWithValue(opener)],
      child: MaterialApp.router(
        routerConfig: router,
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tapText(WidgetTester tester, String text) async {
  final finder = find.text(text);
  await tester.scrollUntilVisible(
    finder,
    200,
    scrollable: find.byType(Scrollable).first,
  );
  await tester.ensureVisible(finder.first);
  await tester.pumpAndSettle();
  await tester.tap(finder.first);
  await tester.pumpAndSettle();
}

void main() {
  test('the home page’s words are the web’s', () {
    final home = _flat('marketing-home.tsx');
    final words = [
      HomeCopy.eyebrow,
      HomeCopy.accreditation,
      HomeCopy.intro,
      HomeCopy.introStrong,
      HomeCopy.howItWorks,
      'BIR deadline:',
      for (final (title, body) in HomeCopy.atAGlance) ...[title, body],
      'invoices.ph is not the Bureau of Internal Revenue. Sources:',
      for (final (label, url) in HomeCopy.sources) ...[label, url],
      HomeCopy.servicesTitle,
      for (final (title, body) in HomeCopy.services) ...[title, body],
      for (final (title, body) in HomeCopy.steps) ...[title, body],
      HomeCopy.faqTitle,
      for (final (question, answer) in HomeCopy.questions) ...[
        question,
        answer,
      ],
      HomeCopy.allFaqs,
      HomeCopy.helpCenter,
      HomeCopy.ctaTitle,
      HomeCopy.ctaBody,
    ];
    for (final text in words) {
      expect(home, contains(text), reason: text);
    }
    expect(home, contains('Create an account to save your business details'));
    final links = _flat('marketing-account-links.tsx');
    expect(links, contains(HomeCopy.signIn));
    expect(links, contains(HomeCopy.createAccount));
  });

  test('the tutorial is the web’s', () {
    final video = _flat('marketing-video.tsx');
    for (final text in [
      TutorialCopy.title,
      TutorialCopy.lead,
      TutorialCopy.disclaimer,
      '"/${TutorialCopy.videoPath}"',
      TutorialCopy.eyebrow.toUpperCase(),
    ]) {
      expect(video, contains(text), reason: text);
    }
  });

  testWidgets('the hub opens the home page; the video opens outside', (
    tester,
  ) async {
    final opener = _Opener();
    await _pump(tester, opener, location: PublicInfoRoutes.hub);
    await _tapText(tester, HomeCopy.label);
    expect(find.text(HomeCopy.accreditation), findsOneWidget);
    await _tapText(tester, TutorialCopy.watch);
    expect(opener.opened, [
      Uri.parse(
        'https://invoices.ph/videos/'
        'invoicesph-onboarding-tutorial.mp4?v=20261209b',
      ),
    ]);
    await _tapText(tester, HomeCopy.signIn);
    expect(find.text('Sign in page'), findsOneWidget);
  });

  testWidgets('360 x 640 at 200 %, light and dark', (tester) async {
    for (final dark in [false, true]) {
      await _pump(
        tester,
        _Opener(),
        size: const Size(360, 640),
        scale: 2,
        dark: dark,
      );
      expect(tester.takeException(), isNull, reason: 'dark $dark');
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      final scrollable = find.byType(Scrollable).first;
      for (var i = 0; i < 80; i++) {
        final position = tester.state<ScrollableState>(scrollable).position;
        if (position.pixels >= position.maxScrollExtent) break;
        position.jumpTo(
          (position.pixels + 400).clamp(0, position.maxScrollExtent),
        );
        await tester.pump();
        expect(tester.takeException(), isNull, reason: 'dark $dark');
      }
    }
  });
}
