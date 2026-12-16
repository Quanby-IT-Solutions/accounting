// RON-398: the submitted and approved application page has the web's parts,
// order and words (`marketing-onboarding-status.tsx`), and updates by itself.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/presentation/screens/applicant_onboarding_screen.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_status.dart';

import 'support/applicant_harness.dart';

Map<String, Object?> _sent({
  String status = 'submitted',
  Map<String, Object?> details = completeApplicantDetails,
  List<Map<String, Object?>>? documents,
  String? submittedAt = '2026-12-17T01:05:00.000Z',
}) => applicantJson(
  status: status,
  details: details,
  documents: documents ?? requiredApplicantDocuments,
  more: {'submittedAt': submittedAt},
);

/// Each text is below the one before it.
void _inOrder(WidgetTester tester, List<String> texts) {
  var last = double.negativeInfinity;
  for (final text in texts) {
    final top = tester.getTopLeft(find.text(text, findRichText: true)).dy;
    expect(top, greaterThan(last), reason: text);
    last = top;
  }
}

void main() {
  test('the submitted date is the Manila day, in the web\'s long format', () {
    expect(
      formatManilaInstantLong(DateTime.parse('2026-12-16T16:00:00.000Z')),
      'December 17, 2026 at 12:00 AM',
    );
    expect(
      ApplicantApplication.fromJson(_sent())!.submittedAt,
      DateTime.utc(2026, 12, 17, 1, 5),
    );
    expect(
      ApplicantApplication.fromJson(_sent(submittedAt: null))!.submittedAt,
      isNull,
    );
  });

  test('the words are the web\'s', () {
    String flat(String name) => File(
      '../web/features/landing/components/$name',
    ).readAsStringSync().replaceAll(RegExp(r'\s+'), ' ');
    final status = flat('marketing-onboarding-status.tsx');
    for (final words in [
      'Congratulations, your application is in!',
      'Congratulations, you’re approved!',
      'Thank you for choosing invoices.ph. We received the application',
      'and it’s now with our team.',
      'The accounting workspace',
      'What happens next',
      'Your progress',
      'Application submitted',
      'We have your application.',
      'Under review',
      'Our team is checking your details and documents.',
      'Review complete',
      'Your details and documents were approved.',
      'Workspace ready',
      'Opens here once your application is approved.',
      'You can open your accounting workspace now.',
      applicantStatusNote,
      'Submitted details and documents',
      'Open your workspace',
    ]) {
      expect(status, contains(words));
    }
    final page = flat('marketing-onboarding.tsx');
    expect(page, contains(applicantStatusSubtitle));
    expect(page, contains('Need help?'));
    expect(page, contains('Contact support'));
    expect(page, contains('4_000'));
    expect(applicantStatusPollInterval, const Duration(seconds: 4));
  });

  testWidgets('submitted: the web\'s parts in order, with no Refresh status', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await pumpApplicant(tester, FakeApplicantRepository(_sent()));
    _inOrder(tester, [
      'Your onboarding application',
      applicantStatusSubtitle,
      'Congratulations, your application is in!',
      'Thank you for choosing invoices.ph. We received the application for '
          'Example Trading and it’s now with our team.',
      'What happens next',
      'Application submitted',
      'December 17, 2026 at 9:05 AM',
      'Under review',
      'Our team is checking your details and documents.',
      'Workspace ready',
      'Opens here once your application is approved.',
      applicantStatusNote,
      'Submitted details and documents',
      '2 documents uploaded',
      'Need help?',
    ]);
    expect(find.text('Refresh status'), findsNothing);
    expect(find.text('Open your workspace'), findsNothing);
    // Each step's state in words.
    expect(
      find.semantics.byLabel(RegExp(r'^Application submitted \(done\)')),
      findsOneWidget,
    );
    expect(
      find.semantics.byLabel(RegExp(r'^Under review \(current step\)')),
      findsOneWidget,
    );
    expect(find.semantics.byLabel(RegExp(r'^Workspace ready\n')), findsOne);
    // And by shape: a tick, then numbers.
    expect(find.text('1'), findsNothing);
    expect(find.text('2'), findsOneWidget);
    expect(find.text('3'), findsOneWidget);

    await tester.tap(find.text('Submitted details and documents'));
    await tester.pumpAndSettle();
    expect(find.text('cor.pdf'), findsOneWidget);
    expect(find.byTooltip('Remove cor.pdf'), findsNothing);
    handle.dispose();
  });

  testWidgets('approved: every step is done and the workspace opens here', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await pumpApplicant(
      tester,
      FakeApplicantRepository(
        _sent(
          status: 'approved',
          documents: [requiredApplicantDocuments.first],
        ),
      ),
    );
    _inOrder(tester, [
      'Congratulations, you’re approved!',
      'The accounting workspace for Example Trading is ready.',
      'Open your workspace',
      'Your progress',
      'Application submitted',
      'Review complete',
      'Your details and documents were approved.',
      'Workspace ready',
      'You can open your accounting workspace now.',
      'Submitted details and documents',
      '1 document uploaded',
    ]);
    expect(find.semantics.byLabel(RegExp(r'\(done\)')), findsExactly(3));
    expect(find.text(applicantStatusNote), findsNothing);
    handle.dispose();
  });

  testWidgets('without a business name or date it still reads correctly', (
    tester,
  ) async {
    final repository = FakeApplicantRepository(
      _sent(details: const {}, documents: const [], submittedAt: null),
    );
    await pumpApplicant(tester, repository);
    expect(
      find.text(
        'Thank you for choosing invoices.ph. We received the application and '
        'it’s now with our team.',
        findRichText: true,
      ),
      findsOneWidget,
    );
    expect(find.text('We have your application.'), findsOneWidget);
    expect(find.text('0 documents uploaded'), findsOneWidget);

    repository.json = {...repository.json, 'status': 'approved'};
    await tester.pump(applicantStatusPollInterval);
    await tester.pumpAndSettle();
    expect(
      find.text('The accounting workspace is ready.', findRichText: true),
      findsOneWidget,
    );
  });

  testWidgets('a request for changes opens the form by itself', (tester) async {
    final repository = FakeApplicantRepository(_sent());
    await pumpApplicant(tester, repository);
    repository.json = {
      ...repository.json,
      'status': 'changes_requested',
      'corrections': [
        {'item': 'tin', 'remark': 'Wrong number.'},
      ],
    };
    await tester.pump(applicantStatusPollInterval);
    await tester.pumpAndSettle();
    expect(find.text('Your application needs corrections'), findsOneWidget);
  });

  testWidgets('a failed check changes nothing, and checking goes on', (
    tester,
  ) async {
    final repository = FakeApplicantRepository(_sent());
    await pumpApplicant(tester, repository);
    repository.readError = StateError('offline');
    await tester.pump(applicantStatusPollInterval);
    await tester.pumpAndSettle();
    expect(
      find.text('Congratulations, your application is in!'),
      findsOneWidget,
    );
    final reads = repository.reads;
    repository.readError = null;
    await tester.pump(applicantStatusPollInterval);
    expect(repository.reads, reads + 1);
  });

  testWidgets('it asks only while the app is in use and the page is open, '
      'and at once on return', (tester) async {
    final repository = FakeApplicantRepository(_sent());
    final container = await pumpApplicant(tester, repository);
    final reads = repository.reads;
    final foreground = container.read(appForegroundProvider.notifier);

    foreground.set(false);
    await tester.pump(const Duration(minutes: 1));
    expect(repository.reads, reads);
    foreground.set(true);
    await tester.pump();
    await tester.pump();
    expect(repository.reads, reads + 1);
    await tester.pump(applicantStatusPollInterval);
    await tester.pump();
    expect(repository.reads, reads + 2);

    // Contact support covers the page.
    await tester.ensureVisible(find.text('Contact support'));
    await tester.tap(find.text('Contact support'));
    await tester.pumpAndSettle();
    expect(find.text(applicantContactStub), findsOneWidget);
    final before = repository.reads;
    await tester.pump(const Duration(minutes: 1));
    expect(repository.reads, before);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await tester.pump(applicantStatusPollInterval);
    expect(repository.reads, greaterThan(before));
  });

  testWidgets('an approved application is not asked about again', (
    tester,
  ) async {
    final repository = FakeApplicantRepository(_sent(status: 'approved'));
    await pumpApplicant(tester, repository);
    final reads = repository.reads;
    await tester.pump(const Duration(minutes: 1));
    expect(repository.reads, reads);
  });

  for (final status in ['submitted', 'approved']) {
    for (final dark in [false, true]) {
      for (final (size, scale) in [
        (applicantSmallPhone, 2.0),
        (applicantTablet, 1.0),
      ]) {
        testWidgets('$status fits ${size.width}x${size.height} at $scale, '
            '${dark ? 'dark' : 'light'}', (tester) async {
          final handle = tester.ensureSemantics();
          await pumpApplicant(
            tester,
            FakeApplicantRepository(_sent(status: status)),
            size: size,
            scale: scale,
            dark: dark,
          );
          expect(tester.takeException(), isNull);
          await expectLater(tester, meetsGuideline(textContrastGuideline));
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          final details = find.text('Submitted details and documents');
          await tester.ensureVisible(details);
          await tester.pumpAndSettle();
          await tester.tap(details);
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          await tester.ensureVisible(find.text('Contact support'));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          await expectLater(tester, meetsGuideline(textContrastGuideline));
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          handle.dispose();
        });
      }
    }
  }
}
