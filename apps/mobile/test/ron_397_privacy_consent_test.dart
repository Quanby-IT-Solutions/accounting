// RON-397: the web's privacy policy inside the onboarding form, and a consent
// box that can be checked only after its end (`marketing-onboarding-consent.tsx`).
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/legal_links.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_privacy_consent.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';

import 'support/applicant_harness.dart';

const _updated =
    'Effective date: December 8, 2026 · Last updated: December 13, 2026';

class _Opener implements LinkOpener {
  final opened = <Uri>[];

  @override
  Future<bool> open(Uri uri) async {
    opened.add(uri);
    return true;
  }
}

final _box = find.byType(CheckboxListTile);
final _agree = applicantPrimary(applicantPolicyAgree);

bool _checked(WidgetTester tester) =>
    tester.widget<CheckboxListTile>(_box).value!;

bool _canAgree(WidgetTester tester) =>
    tester.widget<FilledButton>(_agree).onPressed != null;

Future<FakeApplicantRepository> _toConsent(
  WidgetTester tester, {
  Size size = const Size(390, 844),
  double scale = 1,
  bool dark = false,
  _Opener? opener,
}) async {
  final repository = FakeApplicantRepository(
    applicantJson(documents: requiredApplicantDocuments),
  );
  await pumpApplicant(
    tester,
    repository,
    size: size,
    scale: scale,
    dark: dark,
    overrides: [linkOpenerProvider.overrideWithValue(opener ?? _Opener())],
  );
  await toApplicantReview(tester);
  await tester.scrollUntilVisible(_box, 200, scrollable: applicantFormList);
  await tester.ensureVisible(_box);
  await tester.pumpAndSettle();
  return repository;
}

void main() {
  final policy = MarketingContent.instance.privacy;

  test('the policy is the web\'s text and dates, and its links leave the '
      'app', () {
    expect(policy.title, 'Privacy Policy');
    expect(policy.updated, _updated);
    expect(policy.sections.first.title, '1. Who we are');
    expect(policy.sections.last.title, '10. Contact us');
    expect(policy.sections, hasLength(11));
    final hrefs = {
      for (final section in policy.sections)
        for (final text in [...section.paragraphs, ...section.items])
          for (final part in infoInline(text)) ?part.href,
    };
    expect(hrefs, {'mailto:support@invoices.ph', 'https://privacy.gov.ph'});
  });

  test('the words are the web\'s', () {
    final web = File(
      '../web/features/landing/components/marketing-onboarding-consent.tsx',
    ).readAsStringSync();
    for (final words in [
      applicantPolicyScroll,
      applicantPolicyEnd,
      applicantPolicyAgree,
      applicantConsentUnreadHint,
      applicantConsentReadHint,
      applicantConsentAgreedHint,
    ]) {
      expect(web, contains(words));
    }
  });

  testWidgets('the box opens the policy instead of being checked; scrolling '
      'to the end turns on the button, which checks it', (tester) async {
    final repository = await _toConsent(tester);
    expect(find.text('Read the privacy policy'), findsNothing);
    expect(find.text(applicantConsentUnreadHint), findsOneWidget);

    await tester.tap(_box);
    await tester.pumpAndSettle();
    expect(find.byType(ApplicantPolicyReader), findsOneWidget);
    expect(find.text(_updated), findsOneWidget);
    expect(find.text('1. Who we are'), findsOneWidget);
    expect(find.text(applicantPolicyScroll), findsOneWidget);
    expect(_canAgree(tester), isFalse);

    // Part of the way is not the end.
    final page = find.descendant(
      of: find.byType(ApplicantPolicyReader),
      matching: find.byType(Scrollable),
    );
    await tester.drag(page.first, const Offset(0, -600));
    await tester.pumpAndSettle();
    expect(_canAgree(tester), isFalse);

    await tester.scrollUntilVisible(
      find.textContaining('Questions about this policy'),
      600,
      scrollable: page.first,
    );
    await tester.fling(page.first, const Offset(0, -2000), 5000);
    await tester.pumpAndSettle();
    expect(find.text(applicantPolicyEnd), findsOneWidget);
    await tester.tap(_agree);
    await tester.pumpAndSettle();
    expect(find.byType(ApplicantPolicyReader), findsNothing);
    expect(_checked(tester), isTrue);
    expect(find.text(applicantConsentAgreedHint), findsOneWidget);

    await tester.tap(applicantPrimary('Submit application'));
    await tester.pumpAndSettle();
    expect(repository.writes.last, 'submit');
  });

  testWidgets('closing the policy another way does not check the box; once '
      'read, the box works by itself', (tester) async {
    await _toConsent(tester);
    await tester.tap(_box);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Close'));
    await tester.pumpAndSettle();
    expect(_checked(tester), isFalse);
    expect(find.text(applicantConsentUnreadHint), findsOneWidget);

    // Read to the end, then closed with Back.
    await tester.tap(_box);
    await tester.pumpAndSettle();
    await scrollPolicyToEnd(tester);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(_checked(tester), isFalse);
    expect(find.text(applicantConsentReadHint), findsOneWidget);

    await tester.tap(_box);
    await tester.pumpAndSettle();
    expect(find.byType(ApplicantPolicyReader), findsNothing);
    expect(_checked(tester), isTrue);
    await tester.tap(_box);
    await tester.pumpAndSettle();
    expect(_checked(tester), isFalse);

    // The policy can be opened again, already read.
    await tapApplicant(tester, find.widgetWithText(TextButton, policy.title));
    expect(find.byType(ApplicantPolicyReader), findsOneWidget);
    expect(_canAgree(tester), isTrue);
  });

  testWidgets('a policy that fits on the screen counts as read', (
    tester,
  ) async {
    var read = 0;
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          home: ApplicantPolicyReader(
            policy: const LegalCopy(
              title: 'Privacy Policy',
              updated: 'Today',
              sections: [
                LegalSection(title: 'One', paragraphs: ['Short.']),
              ],
            ),
            read: false,
            onReachEnd: () => read++,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text(applicantPolicyEnd), findsOneWidget);
    expect(_canAgree(tester), isTrue);
    expect(read, 1);
  });

  testWidgets('a link opens outside the app, and the applicant keeps their '
      'place', (tester) async {
    final opener = _Opener();
    await _toConsent(tester, opener: opener);
    await tester.tap(_box);
    await tester.pumpAndSettle();
    final link = find.textRange.ofSubstring('https://privacy.gov.ph');
    link.evaluate().first.renderObject.showOnScreen();
    await tester.pumpAndSettle();
    await tester.tapOnText(link.first);
    await tester.pumpAndSettle();
    expect(opener.opened, [Uri.parse('https://privacy.gov.ph')]);
    expect(find.byType(ApplicantPolicyReader), findsOneWidget);
    await tester.tap(find.byTooltip('Close'));
    await tester.pumpAndSettle();
    expect(find.text('3. Review and submit'), findsNothing); // Scrolled past.
    expect(_box.hitTestable(), findsOneWidget);
  });

  testWidgets('a screen reader can scroll to the end and agree', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await _toConsent(tester);
    await tester.tap(_box);
    await tester.pumpAndSettle();
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    // The end's own node, as TalkBack and VoiceOver bring it on screen.
    final last = find.textContaining('4500 Albay').last;
    tester.semantics.performAction(
      find.semantics.byLabel(RegExp('4500 Albay')).last,
      SemanticsAction.showOnScreen,
      checkForAction: false, // Implicit on every node.
    );
    await tester.pumpAndSettle();
    expect(last.hitTestable(), findsOneWidget);
    expect(_canAgree(tester), isTrue);
    expect(
      tester.getSemantics(find.text(applicantPolicyEnd)),
      isSemantics(label: applicantPolicyEnd, isLiveRegion: true),
    );
    handle.dispose();
  });

  for (final dark in [false, true]) {
    testWidgets('fits 360x640 at 200 % text, ${dark ? 'dark' : 'light'}', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await _toConsent(tester, size: applicantSmallPhone, scale: 2, dark: dark);
      expect(tester.takeException(), isNull);
      // Its words are taller than the room above the footer.
      await tester.tapAt(tester.getTopLeft(_box) + const Offset(80, 24));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(_agree.hitTestable(), findsOneWidget);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      await scrollPolicyToEnd(tester);
      expect(tester.takeException(), isNull);
      await tester.tap(_agree);
      await tester.pumpAndSettle();
      expect(_checked(tester), isTrue);
      handle.dispose();
    });
  }
}
