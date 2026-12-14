// RON-321: onboarding application review, web parity: queue, private
// documents, approve or request corrections, for reviewers only.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/admin/presentation/onboarding_review_screens.dart';

import 'support/admin_harness.dart';

const _documentId = '11111111-1111-4111-8111-111111111111';

/// A 1x1 transparent PNG.
final _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGA'
  'WjR9awAAAABJRU5ErkJggg==',
);

Map<String, Object?> _application({String status = 'submitted'}) => {
  'userId': 'a1',
  'email': 'owner@example.invalid',
  'name': 'Owner Person',
  'status': status,
  'version': 3,
  'details': {
    'legalName': 'Sample Trading',
    'tin': '123-456-789',
    'categories': ['None of these / not sure'],
  },
  'documents': [
    {
      'id': _documentId,
      'kind': 'bir-registration',
      'name': 'cor.png',
      'size': 70,
      'mimeType': 'image/png',
    },
  ],
  'reviewNote': null,
};

AdminServer _server() {
  var status = 'submitted';
  return AdminServer((options) {
    final path = options.uri.path;
    if (options.method == 'POST') {
      status = (options.data as Map)['decision'] == 'approve'
          ? 'approved'
          : 'changes_requested';
      return _application(status: status);
    }
    if (path.endsWith('/documents/$_documentId')) return _png;
    if (path.endsWith('/onboarding/review/a1')) {
      return _application(status: status);
    }
    return {
      'items': [
        {
          'userId': 'a1',
          'email': 'owner@example.invalid',
          'name': 'Owner Person',
          'legalName': 'Sample Trading',
          'status': status,
          'submittedAt': '2026-12-10T02:00:00.000Z',
        },
      ],
      'nextCursor': null,
    };
  });
}

void main() {
  test('only reviewers see the destination', () {
    bool sees({bool reviewer = false, bool platform = false}) =>
        shellDestinations
            .singleWhere((d) => d.id == 'onboarding-applications')
            .visible(adminAccess(reviewer: reviewer, platform: platform));
    expect(sees(), isFalse);
    expect(sees(platform: true), isFalse);
    expect(sees(reviewer: true), isTrue);
  });

  test('a dedicated reviewer may open only the review screens', () {
    String? go(String location) => appRedirect(
      location: location,
      sessionChecked: true,
      authenticated: true,
      workspaceReady: false,
      onboardingReviewer: true,
    );
    expect(go('/onboarding-review/a1'), isNull);
    expect(go('/onboarding-review/a1/documents/$_documentId'), isNull);
    expect(go('/more/onboarding-applications'), AppRoutes.onboardingReview);
    expect(go('/invoices'), AppRoutes.onboardingReview);
    // Anyone else is sent on from the reviewer's screens.
    expect(
      appRedirect(
        location: '/onboarding-review/a1',
        sessionChecked: true,
        authenticated: true,
        workspaceReady: true,
      ),
      AppRoutes.home,
    );
  });

  testWidgets('a non-reviewer is denied and nothing is asked', (tester) async {
    final server = _server();
    await pumpAdmin(
      tester,
      server,
      const OnboardingApplicationsScreen(),
      access: adminAccess(platform: true),
    );
    expect(find.text('You don’t have access'), findsOneWidget);
    expect(server.requests, isEmpty);
  });

  testWidgets('the queue lists applications', (tester) async {
    await pumpAdmin(
      tester,
      _server(),
      const OnboardingApplicationsScreen(),
      access: adminAccess(reviewer: true),
    );
    expect(find.text('Sample Trading'), findsOneWidget);
    expect(find.text('Pending review'), findsOneWidget);
  });

  testWidgets('request corrections needs a note', (tester) async {
    final server = _server();
    await pumpAdmin(
      tester,
      server,
      const ApplicationReviewScreen(userId: 'a1'),
      access: adminAccess(reviewer: true),
    );
    final corrections = find.widgetWithText(
      OutlinedButton,
      'Request corrections',
    );
    expect(find.text('BIR Certificate of Registration'), findsOneWidget);
    expect(tester.widget<OutlinedButton>(corrections).onPressed, isNull);
    await tester.enterText(find.byType(TextField), ' Upload a clearer copy ');
    await tester.pump();
    await tapAdmin(tester, corrections);
    expect(server.writes.single.uri.path, endsWith('/review/a1/decision'));
    expect(server.writes.single.data, {
      'version': 3,
      'decision': 'request_changes',
      'note': 'Upload a clearer copy',
    });
    expect(server.writes.single.headers['Idempotency-Key'], isNotNull);
    expect(find.text('Corrections requested.'), findsOneWidget);
    // As on the web, documents are hidden until the applicant resubmits.
    expect(find.text('BIR Certificate of Registration'), findsNothing);
  });

  testWidgets('approve is confirmed; a lost answer is not resent', (
    tester,
  ) async {
    final server = _server()..writeAnswers.add(null);
    await pumpAdmin(
      tester,
      server,
      const ApplicationReviewScreen(userId: 'a1'),
      access: adminAccess(reviewer: true),
    );
    await tapAdmin(
      tester,
      find.widgetWithText(FilledButton, 'Approve and create workspace'),
    );
    expect(server.writes, isEmpty);
    await tapAdmin(
      tester,
      find.widgetWithText(FilledButton, 'Approve and create workspace').last,
    );
    expect(server.writes, hasLength(1));
    expect(find.textContaining('could not be confirmed'), findsOneWidget);
    expect(find.text('Refresh application'), findsOneWidget);
  });

  testWidgets('a document is shown from the private download', (tester) async {
    final server = _server();
    await pumpAdmin(
      tester,
      server,
      const ApplicantDocumentScreen(userId: 'a1', documentId: _documentId),
      access: adminAccess(reviewer: true),
    );
    expect(find.byType(Image), findsOneWidget);
    expect(
      server.requests.last.uri.path,
      endsWith('/onboarding/applications/a1/documents/$_documentId'),
    );
  });

  testWidgets('fits a small screen at 200 % text', (tester) async {
    await pumpAdmin(
      tester,
      _server(),
      const ApplicationReviewScreen(userId: 'a1'),
      access: adminAccess(reviewer: true),
      size: const Size(360, 640),
      textScale: 2,
    );
    expect(tester.takeException(), isNull);
  });
}
