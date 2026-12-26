// RON-468: Prepare for offline says what a reserved number block allows.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {'/dashboard', '/accounting/sales-invoice'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

Future<void> _pump(WidgetTester tester, OfflineNumberStock? stock) async {
  tester.view.physicalSize = const Size(800, 2000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        accessProvider.overrideWith((ref) async => _access()),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        offlineLeaseProvider.overrideWith(
          (ref) async => const LeaseCheck(null),
        ),
        offlineNumberStockProvider.overrideWith((ref) async => stock),
      ],
      child: const MaterialApp(
        home: Scaffold(body: OfflinePreparationScreen()),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('with no reserved number the copy is unchanged', (tester) async {
    for (final stock in [
      null,
      const OfflineNumberStock(available: 0, taken: 0, used: 20),
    ]) {
      await _pump(tester, stock);
      expect(find.text('Draft invoices only'), findsOneWidget);
      expect(find.text('Nothing'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('with a reserved block it says invoices can be issued, and how '
      'many', (tester) async {
    await _pump(
      tester,
      const OfflineNumberStock(available: 20, taken: 0, used: 0),
    );
    expect(find.text('Draft invoices and invoice issuing'), findsOneWidget);
    expect(
      find.text('Invoices with a reserved number: 20 left'),
      findsOneWidget,
    );
    expect(find.text('Draft invoices only'), findsNothing);
    expect(find.text('Nothing'), findsNothing);
  });
}
