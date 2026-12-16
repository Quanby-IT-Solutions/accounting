// The dashboard's tools follow the account's authority, as on the web: setup
// for an administrator, daily work for an Accountant (Cashier).
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_tools.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

import 'support/dashboard_harness.dart';

const _daily = ['Customers', 'Products and services'];
const _setup = ['Setup status', 'Invoice template', 'Branches and numbering'];

void main() {
  Future<void> pump(
    WidgetTester tester, {
    required bool isAdmin,
    required Set<String> routes,
  }) async {
    tester.view.physicalSize = const Size(390, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final facts = AccessFacts(
      allowedRoutes: routes,
      isReadOnlyWorkspace: false,
      isFirmAdmin: false,
      isAdmin: isAdmin,
      workspaceRole: null,
      isClientWorkspace: false,
      hasWorkspace: true,
      concreteBranch: true,
    );
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = ReportServer(),
          ),
          accessProvider.overrideWith(
            (ref) async => Access(facts, computeCapabilities(facts)),
          ),
          currentWorkspaceProvider.overrideWith((ref) => testWorkspace()),
        ],
        child: const MaterialApp(
          home: Scaffold(body: SingleChildScrollView(child: DashboardTools())),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  const granted = {
    '/dashboard',
    '/accounting/sales-invoice',
    '/accounting/credit-memo',
    '/accounting/customers',
    '/accounting/products-services',
    '/accounting/receipt-template',
  };

  testWidgets('an Accountant (Cashier) sees daily work and no setup', (
    tester,
  ) async {
    await pump(tester, isAdmin: false, routes: granted);
    for (final text in ['Create invoice', 'Credit memo', ..._daily]) {
      expect(find.text(text), findsOneWidget, reason: text);
    }
    for (final text in _setup) {
      expect(find.text(text), findsNothing, reason: text);
    }
  });

  testWidgets('a page that was not given is not offered', (tester) async {
    await pump(
      tester,
      isAdmin: false,
      routes: {'/dashboard', '/accounting/sales-invoice'},
    );
    expect(find.text('Create invoice'), findsOneWidget);
    for (final text in _daily) {
      expect(find.text(text), findsNothing, reason: text);
    }
  });

  testWidgets('an Admin sees the setup and no daily-only shortcuts', (
    tester,
  ) async {
    await pump(
      tester,
      isAdmin: true,
      routes: {...granted, '/accounting/company-profile'},
    );
    expect(find.text('Setup status'), findsOneWidget);
    expect(find.text('Branches and numbering'), findsOneWidget);
    for (final text in _daily) {
      expect(find.text(text), findsNothing, reason: text);
    }
  });
}
