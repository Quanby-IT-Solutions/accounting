// UIUX-P4: the shell-level rules of the polish pass. Two ready actions on a
// tab share one row (P2), and a status word maps to the right tone (P1).
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

Workspace _workspace({int? branchId = 1}) => Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'Example',
  branchId: branchId,
  branchName: branchId == null ? 'All branches' : 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access({bool concreteBranch = true}) {
  final facts = AccessFacts(
    allowedRoutes: const {'/accounting/sales-invoice'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: concreteBranch,
  );
  return Access(facts, computeCapabilities(facts));
}

/// The Invoices actions as two buttons. Invoices itself now keeps Post
/// invoice in its title menu (UX-021); the layout rule is for any tab with two.
Destination _twoActions() {
  final invoices = shellDestinations.firstWhere((d) => d.id == 'invoices');
  return Destination(
    id: 'two-actions',
    label: invoices.label,
    icon: invoices.icon,
    path: invoices.path,
    group: invoices.group,
    visible: invoices.visible,
    ticket: invoices.ticket,
    actions: [
      for (final action in invoices.actions)
        GatedActionSpec(
          action.label,
          action.capability,
          action.icon,
          route: action.route,
        ),
    ],
  );
}

Future<void> _pump(
  WidgetTester tester, {
  bool concreteBranch = true,
  double textScale = 1,
  double width = 360,
}) async {
  tester.view.physicalSize = Size(width, 640);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        accessProvider.overrideWith(
          (ref) async => _access(concreteBranch: concreteBranch),
        ),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        setupReadinessProvider.overrideWith(
          (ref) async => parseSetupReadiness({
            'isComplete': true,
            'onboardingFinished': true,
            'requirements': const <String, Object?>{},
            'setupSteps': const {
              'company': true,
              'tax': true,
              'template': true,
            },
            'skippedSteps': const <Object?>[],
          }),
        ),
        currentWorkspaceProvider.overrideWithValue(
          _workspace(branchId: concreteBranch ? 1 : null),
        ),
      ],
      child: MaterialApp(
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
        home: Scaffold(
          body: ListView(
            padding: const EdgeInsets.all(16),
            children: [DestinationActions(_twoActions())],
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('tab actions (P2)', () {
    testWidgets('two ready actions share one row, the main one first', (
      tester,
    ) async {
      await _pump(tester);
      final first = tester.getRect(find.text('New invoice'));
      final second = tester.getRect(find.text('Post invoice'));
      expect(first.center.dy, moreOrLessEquals(second.center.dy, epsilon: 1));
      expect(first.left, lessThan(second.left));
      for (final label in ['New invoice', 'Post invoice']) {
        final button = find.ancestor(
          of: find.text(label),
          matching: find.bySubtype<ButtonStyleButton>(),
        );
        expect(tester.getSize(button.first).height, greaterThanOrEqualTo(48));
      }
      expect(tester.takeException(), isNull);
    });

    testWidgets('at large text each action keeps its own line', (tester) async {
      await _pump(tester, textScale: 2, width: 320);
      final first = tester.getRect(find.text('New invoice'));
      final second = tester.getRect(find.text('Post invoice'));
      expect(second.top, greaterThan(first.bottom));
      expect(tester.takeException(), isNull);
    });

    testWidgets('with a reason to show (All branches) each keeps its line, '
        'reason under it', (tester) async {
      await _pump(tester, concreteBranch: false);
      final first = tester.getRect(find.text('New invoice'));
      final second = tester.getRect(find.text('Post invoice'));
      expect(second.top, greaterThan(first.bottom));
      expect(tester.takeException(), isNull);
    });
  });

  test('a live record reads as done, a draft as waiting (P1)', () {
    expect(statusToneFor('Active'), StatusTone.info);
    expect(statusToneFor('Posted'), StatusTone.info);
    expect(statusToneFor('Draft'), StatusTone.neutral);
    expect(statusToneFor('Archived'), StatusTone.neutral);
    expect(
      statusIconFor(StatusTone.info),
      isNot(statusIconFor(StatusTone.neutral)),
    );
  });
}
