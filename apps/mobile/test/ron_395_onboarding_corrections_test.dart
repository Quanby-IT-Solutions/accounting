// RON-395: what the reviewer marked for correction, as the web shows it
// (`marketing-onboarding-corrections.tsx`, `marketing-onboarding.tsx`).
import 'dart:io';

import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_application_parts.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_corrections.dart';

import 'support/applicant_harness.dart';

const _title = 'Your application needs corrections';
const _start = 'Start correcting';

Map<String, Object?> _returned({
  List<Map<String, Object?>>? corrections,
  String? note,
}) => applicantJson(
  status: 'changes_requested',
  documents: requiredApplicantDocuments,
  more: {'reviewNote': note, 'corrections': ?corrections},
);

Finder _inDialog(Finder matching) =>
    find.descendant(of: find.byType(AlertDialog), matching: matching);

Finder _field(String label) => find.descendant(
  of: find.widgetWithText(FieldLabel, label),
  matching: find.byType(TextField),
);

void main() {
  test('parses the corrections; without any there are none', () {
    final none = ApplicantApplication.fromJson(_returned(note: 'Fix it.'))!;
    expect(none.corrections, isEmpty);
    final some = ApplicantApplication.fromJson(
      _returned(
        corrections: [
          {'item': 'tin', 'remark': ' Wrong number. '},
          {'item': 'bir-registration'},
          {'item': 'rdo', 'remark': ''},
        ],
      ),
    )!;
    expect(
      [for (final c in some.corrections) (c.item, c.remark)],
      [('tin', 'Wrong number.'), ('bir-registration', null), ('rdo', null)],
    );
  });

  test('items are in form order, details first, with the form\'s labels', () {
    final application = ApplicantApplication.fromJson(
      _returned(
        corrections: [
          for (final item in [
            'sample-invoice',
            'bir-registration',
            'notes',
            'categories',
            'phone',
            'tin',
            'legalName',
          ])
            {'item': item},
        ],
      ),
    )!;
    expect(
      applicantCorrectionsInOrder(application).map(applicantCorrectionLabel),
      [
        'Registered business name',
        'TIN',
        'Mobile or phone',
        'Which of these apply to your business?',
        'Anything we should know?',
        'BIR Certificate of Registration (BIR Form 2303)',
        // No longer asked for (RON-394), still named.
        'Sample invoice from your current system',
      ],
    );
  });

  test('the words are the web\'s', () {
    String flat(String name) => File('../web/features/landing/components/$name')
        .readAsStringSync()
        .replaceAll(RegExp(r'\s+'), ' ')
        .replaceAll(r'${subject}', 'application')
        .replaceAll('{subject}', 'application');
    final notice = flat('marketing-onboarding-corrections.tsx');
    for (final words in [
      _title,
      applicantCorrectionsLead,
      applicantNoteLead,
      applicantCorrectionsSaved,
      'Note from our team',
      _start,
      'Update my application',
    ]) {
      expect(notice, contains(words));
    }
    final form = flat('marketing-onboarding.tsx');
    expect(form, contains('Changes requested by our team'));
    expect(form, contains(applicantNeedsCorrection));
  });

  testWidgets('marked items without a note: the message opens by itself, the '
      'box lists them, and each field says so', (tester) async {
    await pumpApplicant(
      tester,
      FakeApplicantRepository(
        _returned(
          corrections: [
            {'item': 'representative-id', 'remark': 'The photo is blurred.'},
            {'item': 'phone'},
            {'item': 'tin', 'remark': 'It does not match your COR.'},
          ],
        ),
      ),
    );
    expect(_inDialog(find.text(_title)), findsOneWidget);
    expect(_inDialog(find.text(applicantCorrectionsLead)), findsOneWidget);
    expect(_inDialog(find.text('TIN')), findsOneWidget);
    expect(_inDialog(find.text('It does not match your COR.')), findsOneWidget);
    expect(_inDialog(find.text('Mobile or phone')), findsOneWidget);
    expect(
      _inDialog(find.text(ApplicantDocumentKind.representativeId.title)),
      findsOneWidget,
    );
    expect(_inDialog(find.text(applicantCorrectionsSaved)), findsOneWidget);
    expect(_inDialog(find.text('Note from our team')), findsNothing);
    expect(
      tester.getTopLeft(_inDialog(find.text('TIN'))).dy,
      lessThan(tester.getTopLeft(_inDialog(find.text('Mobile or phone'))).dy),
    );

    await tester.tap(find.text(_start));
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsNothing);
    final box = find.byType(ApplicantReviewNote);
    expect(
      find.descendant(
        of: box,
        matching: find.text('Changes requested by our team'),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: box,
        matching: find.textContaining('TIN: It does not match your COR.'),
      ),
      findsOneWidget,
    );
    // Beside its own field, with and without a remark.
    Finder mark(String id) => find.descendant(
      of: find.byKey(ValueKey('applicant-correction-$id')),
      matching: find.textContaining(applicantNeedsCorrection),
    );
    expect(mark('tin'), findsOneWidget);
    expect(mark('phone'), findsOneWidget);
    expect(mark('rdo'), findsNothing);
    expect(
      tester.getTopLeft(mark('tin')).dy,
      greaterThan(tester.getTopLeft(_field('TIN')).dy),
    );
  });

  testWidgets('Start correcting focuses the first marked field', (
    tester,
  ) async {
    await pumpApplicant(
      tester,
      FakeApplicantRepository(
        _returned(
          corrections: [
            {'item': 'bir-registration'},
            {'item': 'phone', 'remark': 'We could not reach you.'},
          ],
        ),
      ),
      size: applicantSmallPhone,
    );
    await tester.tap(find.text(_start));
    await tester.pumpAndSettle();
    final phone = _field('Mobile or phone');
    expect(tester.widget<TextField>(phone).focusNode!.hasFocus, isTrue);
    expect(
      tester.getRect(phone).top,
      inInclusiveRange(0, applicantSmallPhone.height - 100),
    );
  });

  testWidgets('with only a document marked, Start correcting opens Documents '
      'at that document', (tester) async {
    await pumpApplicant(
      tester,
      FakeApplicantRepository(
        _returned(
          corrections: [
            {'item': 'business-permit', 'remark': 'It expired.'},
          ],
        ),
      ),
      size: applicantSmallPhone,
    );
    await tester.tap(find.text(_start));
    await tester.pumpAndSettle();
    final row = find.byWidgetPredicate(
      (widget) =>
          widget is ApplicantDocumentRow &&
          widget.kind == ApplicantDocumentKind.businessPermit,
    );
    expect(
      tester.getRect(row).top,
      inInclusiveRange(0, applicantSmallPhone.height - 100),
    );
    expect(
      find.descendant(
        of: row,
        matching: find.textContaining('$applicantNeedsCorrection It expired.'),
      ),
      findsOneWidget,
    );
  });

  testWidgets('a marked type the form no longer asks for is named, and Start '
      'correcting still opens Documents', (tester) async {
    await pumpApplicant(
      tester,
      FakeApplicantRepository(
        _returned(
          corrections: [
            {'item': 'sample-invoice', 'remark': 'Not readable.'},
          ],
        ),
      ),
    );
    const title = 'Sample invoice from your current system';
    expect(_inDialog(find.text(title)), findsOneWidget);
    await tester.tap(find.text(_start));
    await tester.pumpAndSettle();
    expect(find.text('2. Documents'), findsOneWidget);
    expect(find.textContaining(title), findsOneWidget);
  });

  testWidgets('a note alone: its own words and button, and the form starts at '
      'the top', (tester) async {
    await pumpApplicant(
      tester,
      FakeApplicantRepository(_returned(note: 'Call us first.')),
    );
    expect(_inDialog(find.text(applicantNoteLead)), findsOneWidget);
    expect(_inDialog(find.text('Call us first.')), findsOneWidget);
    expect(find.text(_start), findsNothing);
    await tester.tap(find.text('Update my application'));
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsNothing);
    expect(find.text('1. Business details'), findsOneWidget);
    expect(find.text('Call us first.'), findsOneWidget);
  });

  testWidgets('items and a note show both, and closing the message another '
      'way moves nothing', (tester) async {
    await pumpApplicant(
      tester,
      FakeApplicantRepository(
        _returned(
          corrections: [
            {'item': 'bir-registration'},
          ],
          note: 'Thank you.',
        ),
      ),
    );
    expect(_inDialog(find.text('Note from our team')), findsOneWidget);
    expect(_inDialog(find.text('Thank you.')), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsNothing);
    expect(find.text('1. Business details'), findsOneWidget);
    expect(find.text('Thank you.'), findsOneWidget);
  });

  testWidgets('a draft opens with no message', (tester) async {
    await pumpApplicant(tester, FakeApplicantRepository(applicantJson()));
    expect(find.byType(AlertDialog), findsNothing);
  });

  for (final dark in [false, true]) {
    testWidgets('fits 360x640 at 200 % text, ${dark ? 'dark' : 'light'}', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpApplicant(
        tester,
        FakeApplicantRepository(
          _returned(
            corrections: [
              for (final item in ['tin', 'branchCode', 'categories', 'notes'])
                {'item': item, 'remark': 'Please check this again. ' * 6},
              {'item': 'bir-registration', 'remark': 'Please check. ' * 8},
            ],
            note: 'A longer note from the team. ' * 8,
          ),
        ),
        size: applicantSmallPhone,
        scale: 2,
        dark: dark,
      );
      expect(tester.takeException(), isNull);
      // The button stays on the screen while the list scrolls.
      expect(find.text(_start).hitTestable(), findsOneWidget);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await tester.tap(find.text(_start));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      final list = tester.state<ScrollableState>(applicantFormList).position;
      list.jumpTo(0);
      await tester.pump();
      while (list.extentAfter > 0) {
        list.jumpTo(
          (list.pixels + 300).clamp(0, list.maxScrollExtent).toDouble(),
        );
        await tester.pump();
        expect(tester.takeException(), isNull);
      }
      handle.dispose();
    });
  }
}
