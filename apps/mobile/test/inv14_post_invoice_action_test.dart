// INV-14: Post invoice on the Invoices tab opens the editor (where
// Create & Post lives) instead of saying the screen arrives with INV-6.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'Example',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

const _facts = AccessFacts(
  allowedRoutes: {'/accounting/sales-invoice'},
  isReadOnlyWorkspace: false,
  isFirmAdmin: false,
  isAdmin: false,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

void main() {
  group('Post invoice on the Invoices tab', () {
    testWidgets('opens the editor, where Create & Post lives, and shows no '
        'stub toast', (tester) async {
      final c = ProviderContainer(
        overrides: [
          accessProvider.overrideWith(
            (ref) async => Access(_facts, computeCapabilities(_facts)),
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
          currentWorkspaceProvider.overrideWithValue(_workspace),
        ],
      );
      addTearDown(c.dispose);
      final router = GoRouter(
        initialLocation: '/invoices',
        routes: [
          GoRoute(
            path: '/invoices',
            builder: (context, state) => Scaffold(
              body: ListView(
                children: [
                  const TabRootTitleSlot('/invoices'),
                  DestinationActions(
                    shellDestinations.firstWhere((d) => d.id == 'invoices'),
                  ),
                ],
              ),
            ),
            routes: [
              GoRoute(
                path: 'new',
                builder: (context, state) =>
                    const Scaffold(body: Text('editor screen')),
              ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();

      // UX-021: one button on the screen; Post invoice is in the ⋯ menu.
      expect(find.text('Post invoice'), findsNothing);
      await tester.tap(find.byTooltip('More actions'));
      await tester.pumpAndSettle();
      final post = tester.widget<PopupMenuItem<String>>(
        find.ancestor(
          of: find.text('Post invoice'),
          matching: find.byType(PopupMenuItem<String>),
        ),
      );
      expect(post.enabled, isTrue);
      await tester.tap(find.text('Post invoice'));
      await tester.pumpAndSettle();

      expect(find.text('editor screen'), findsOneWidget);
      expect(find.textContaining('arrives with'), findsNothing);
      expect(find.byType(SnackBar), findsNothing);
    });

    test('every Invoices action opens a screen', () {
      final invoices = shellDestinations.firstWhere((d) => d.id == 'invoices');
      for (final action in invoices.actions) {
        expect(action.route, isNotNull, reason: action.label);
      }
    });
  });
}
