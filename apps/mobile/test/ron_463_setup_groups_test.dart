// RON-463: the Setup tab's items are in labelled groups, in the web's order.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';

void main() {
  testWidgets('groups are labelled and keep the web order', (tester) async {
    tester.view.physicalSize = const Size(390, 2000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    const facts = AccessFacts(
      allowedRoutes: {
        '/accounting/company-profile',
        '/accounting/customers',
        '/accounting/tax-configuration',
      },
      isReadOnlyWorkspace: false,
      isFirmAdmin: false,
      isAdmin: false,
      workspaceRole: null,
      isClientWorkspace: false,
      hasWorkspace: true,
      concreteBranch: true,
    );
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          accessProvider.overrideWith(
            (ref) async => Access(facts, computeCapabilities(facts)),
          ),
        ],
        child: const MaterialApp(home: Scaffold(body: MoreScreen())),
      ),
    );
    await tester.pumpAndSettle();

    double y(String text) => tester.getTopLeft(find.text(text)).dy;
    expect(y('Invoicing'), lessThan(y('Company Profile')));
    expect(y('Tax Settings'), lessThan(y('Records')));
    expect(y('Records'), lessThan(y('Customers')));
    // A group with nothing to open has no label.
    expect(find.text('Compliance'), findsNothing);
    expect(find.text('Administration'), findsNothing);
  });
}
