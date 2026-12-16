// RON-368: who may open the system administration pages, and the overview.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/admin/data/system_admin.dart';
import 'package:mobile/features/admin/presentation/system_admin_routes.dart';
import 'package:mobile/features/admin/presentation/system_overview_screen.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';

import 'support/admin_harness.dart';
import 'support/system_admin_harness.dart';

void main() {
  SystemServer server({bool empty = false}) =>
      SystemServer({'overview': (_) => overviewAnswer(empty: empty)});

  test('both session facts are needed, and nothing else opens it', () {
    expect(canViewSystemData(systemAdmin), isTrue);
    expect(canViewSystemData(null), isFalse);
    for (final user in [
      systemAdmin.copyWith(canViewSystemData: false),
      systemAdmin.copyWith(isOnboardingAdmin: false),
      systemAdmin.copyWith(mustChangePassword: true),
      // A role name never unlocks it (D6).
      systemAdmin.copyWith(
        canViewSystemData: false,
        isAdmin: true,
        isFirmAdmin: true,
        workspaceRole: 'system_administrator',
      ),
    ]) {
      expect(canViewSystemData(user), isFalse);
    }
  });

  test('the fact is read from the session answer, false when absent', () {
    final json = {'id': 'r1', 'name': 'R', 'email': 'r@example.test'};
    expect(UserModel.fromJson(json).canViewSystemData, isFalse);
    expect(
      UserModel.fromJson({
        ...json,
        'canViewSystemData': true,
      }).canViewSystemData,
      isTrue,
    );
  });

  test('the router keeps the pages with the reviewer, off everyone else', () {
    String? go({required bool reviewer}) => appRedirect(
      location: systemAdminPath,
      sessionChecked: true,
      authenticated: true,
      workspaceReady: !reviewer,
      onboardingReviewer: reviewer,
    );
    expect(systemReviewPath, AppRoutes.onboardingReview);
    expect(go(reviewer: true), isNull);
    expect(go(reviewer: false), AppRoutes.home);
  });

  testWidgets('anyone else is denied and nothing is asked', (tester) async {
    final s = server();
    await pumpSystem(
      tester,
      s,
      user: systemAdmin.copyWith(canViewSystemData: false),
    );
    expect(find.text('You don’t have access'), findsOneWidget);
    expect(s.requests, isEmpty);
  });

  testWidgets('shows the figures, latest invoices and latest activity', (
    tester,
  ) async {
    final s = server();
    await pumpSystem(tester, s);
    for (final label in [
      'Applications to review, 3',
      'Branch requests to review, 4',
      'Active companies, 1,200',
      'Issued invoices, 56',
      'Users, 34',
    ]) {
      expect(find.bySemanticsLabel(label), findsOneWidget, reason: label);
    }
    expect(find.text('0000000042 · Dec 10, 2026'), findsOneWidget);
    expect(find.text('Partially paid'), findsOneWidget);
    expect(find.bySemanticsLabel(RegExp('₱1,234,567.89')), findsOneWidget);
    expect(find.text('Saved onboarding application'), findsOneWidget);
    expect(
      find.text('System · Alpha Sample Trading · Dec 10, 2026, 8:30 AM'),
      findsOneWidget,
    );
    // Read only, never from a cache, and with no workspace header.
    expect(s.requests, isNotEmpty);
    for (final request in s.requests) {
      expect(request.method, 'GET');
      expect(request.headers['Cache-Control'], 'no-store');
      expect(
        request.headers.keys.where((k) => k.startsWith('x-workspace')),
        isEmpty,
      );
    }
    await tapAdmin(tester, find.text('Applications to review'));
    expect(find.text('Review queue'), findsOneWidget);
  });

  testWidgets('the branch request count opens the review list (RON-367)', (
    tester,
  ) async {
    await pumpSystem(tester, server());
    await tapAdmin(tester, find.text('Branch requests to review'));
    expect(find.text('Branch queue'), findsOneWidget);
  });

  testWidgets('a system with nothing yet', (tester) async {
    await pumpSystem(tester, server(empty: true));
    expect(find.text('No invoices yet.'), findsOneWidget);
    expect(find.text('No activity yet.'), findsOneWidget);
  });

  testWidgets('a failure offers Retry and never server words', (tester) async {
    final s = server()..status = 500;
    await pumpSystem(tester, s);
    expect(find.text('We couldn’t load the overview.'), findsOneWidget);
    expect(find.textContaining('Server words'), findsNothing);
    s.status = 200;
    await tapAdmin(tester, find.text('Retry'));
    expect(find.text('Latest invoices'), findsOneWidget);
  });

  testWidgets('no connection is not a denial', (tester) async {
    await pumpSystem(tester, server()..offline = true);
    expect(find.text('You’re offline'), findsOneWidget);
  });

  testWidgets('reads again every 30 seconds, and a refusal drops the figures', (
    tester,
  ) async {
    final s = server();
    await pumpSystem(tester, s);
    expect(s.to('overview'), hasLength(1));
    await tester.pump(systemOverviewInterval);
    await settleAdmin(tester);
    expect(s.to('overview'), hasLength(2));
    s.status = 403;
    await tester.pump(systemOverviewInterval);
    await settleAdmin(tester);
    expect(find.text('You don’t have access'), findsOneWidget);
    expect(find.text('Alpha Sample Trading'), findsNothing);
    // Denied asks nothing more.
    final asked = s.requests.length;
    await tester.pump(systemOverviewInterval);
    await settleAdmin(tester);
    expect(s.requests, hasLength(asked));
  });

  testWidgets('signing out drops the figures', (tester) async {
    final app = await pumpSystem(tester, server());
    expect(app.container.exists(systemOverviewProvider), isTrue);
    app.container.read(app.user.notifier).set(null);
    await settleAdmin(tester);
    expect(find.text('Alpha Sample Trading'), findsNothing);
    expect(app.container.exists(systemOverviewProvider), isFalse);
  });

  for (final brightness in Brightness.values) {
    testWidgets('fits 360x640 at 200 % text, ${brightness.name}', (
      tester,
    ) async {
      await pumpSystem(
        tester,
        server(),
        size: const Size(360, 640),
        textScale: 2,
        theme: ThemeData(brightness: brightness),
      );
      expect(tester.takeException(), isNull);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await tester.scrollUntilVisible(find.text('Latest activity'), 300);
      expect(tester.takeException(), isNull);
    });
  }
}
