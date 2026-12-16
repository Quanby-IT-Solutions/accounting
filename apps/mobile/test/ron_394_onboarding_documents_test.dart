// RON-394: the Documents step asks for the web's four documents
// (`documentChecklist`), and still shows a file of a type it no longer asks
// for (`requestedDocumentKinds`).
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/data/onboarding_review.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_application_parts.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';

import 'support/applicant_harness.dart';

List<ApplicantDocumentKind> _shown(WidgetTester tester) => tester
    .widgetList<ApplicantDocumentRow>(find.byType(ApplicantDocumentRow))
    .map((row) => row.kind)
    .toList();

void main() {
  test('the requested kinds are the web\'s checklist, in its order', () {
    final requested = ApplicantDocumentKind.values
        .where((kind) => kind.requested)
        .toList();
    expect(requested.map((kind) => kind.wire), [
      'bir-registration',
      'representative-id',
      'business-registration',
      'business-permit',
    ]);
    // The generated checklist follows the web's file, so a web change that
    // is not ported fails here.
    String plain(String title) => title.replaceAll('’', "'");
    expect(
      requested.map((kind) => plain(kind.title)),
      MarketingContent.instance.documentChecklist.map(plain),
    );
    // The contract and the reviewer still know all nine.
    expect(ApplicantDocumentKind.values, hasLength(9));
    expect(reviewDocumentLabels.keys, ApplicantDocumentKind.values);
  });

  testWidgets('with no older file the step shows exactly four documents: two '
      'required, two optional', (tester) async {
    await pumpApplicant(tester, FakeApplicantRepository(applicantJson()));
    await toApplicantDocuments(tester);
    expect(_shown(tester), [
      ApplicantDocumentKind.birRegistration,
      ApplicantDocumentKind.representativeId,
      ApplicantDocumentKind.businessRegistration,
      ApplicantDocumentKind.businessPermit,
    ]);
    int rowsIn(String group) => find
        .descendant(
          of: find.widgetWithText(ApplicantGroup, group),
          matching: find.byType(ApplicantDocumentRow),
        )
        .evaluate()
        .length;
    expect(rowsIn('Required documents'), 2);
    expect(rowsIn('Optional documents'), 2);
  });

  testWidgets('a file of a type no longer asked for still shows, can be '
      'removed, and then its row goes', (tester) async {
    final repository = FakeApplicantRepository(
      applicantJson(
        documents: [
          ...requiredApplicantDocuments,
          applicantDocumentJson('old', 'system-details', name: 'system.pdf'),
        ],
      ),
    );
    await pumpApplicant(tester, repository);
    await toApplicantDocuments(tester);
    expect(_shown(tester), [
      ApplicantDocumentKind.birRegistration,
      ApplicantDocumentKind.representativeId,
      ApplicantDocumentKind.systemDetails,
      ApplicantDocumentKind.businessRegistration,
      ApplicantDocumentKind.businessPermit,
    ]);

    // Review lists it too.
    await tapApplicant(tester, applicantPrimary('Next: review and submit'));
    expect(
      find.text(ApplicantDocumentKind.systemDetails.title),
      findsOneWidget,
    );
    expect(find.text('system.pdf'), findsOneWidget);

    await tapApplicant(tester, find.text('Back'));
    await tapApplicant(tester, find.byTooltip('Remove system.pdf'));
    expect(repository.writes.last, 'remove old');
    expect(
      _shown(tester),
      isNot(contains(ApplicantDocumentKind.systemDetails)),
    );
    expect(_shown(tester), hasLength(4));
  });
}
