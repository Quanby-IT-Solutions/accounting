// RON-333: an administrator who has not finished onboarding stays in setup,
// as on the web, and nobody is held without the server's answer (P11).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_wizard_gate.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/connection_monitor.dart';

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'Example',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

/// `/setup/state` that fails until [fail] is cleared.
class _Server implements HttpClientAdapter {
  bool fail = true;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async => ResponseBody.fromString(
    jsonEncode({
      'isComplete': false,
      'onboardingFinished': false,
      'skippedSteps': <String>[],
      'setupSteps': <String, Object?>{},
      'requirements': <String, Object?>{},
    }),
    fail ? 500 : 200,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );

  @override
  void close({bool force = false}) {}
}

Access _administrator() {
  const facts = AccessFacts(
    allowedRoutes: {'/accounting/company-profile'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

String? _redirect(
  String location, {
  bool setupRequired = true,
  bool authenticated = true,
  bool workspaceReady = true,
  String? returnTo,
}) => appRedirect(
  location: location,
  sessionChecked: true,
  authenticated: authenticated,
  workspaceReady: workspaceReady,
  setupRequired: setupRequired,
  returnTo: returnTo,
);

void main() {
  tearDown(() => connectionMonitor.value = null);

  testWidgets('a failed check holds nobody; the answer after the connection '
      'returns does', (tester) async {
    final server = _Server();
    final router = GoRouter(
      initialLocation: '/',
      routes: [
        GoRoute(path: '/', builder: (_, _) => const Text('home page')),
        GoRoute(path: '/setup', builder: (_, _) => const Text('wizard')),
      ],
    );
    addTearDown(router.dispose);
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(Dio()..httpClientAdapter = server),
        accessProvider.overrideWith((ref) async => _administrator()),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        appRouterProvider.overrideWithValue(router),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(
          routerConfig: router,
          builder: (context, child) => SetupWizardGate(child: child!),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(container.read(setupRequiredProvider), isNull);
    expect(find.text('home page'), findsOneWidget);

    server.fail = false;
    connectionMonitor.value = false;
    connectionMonitor.value = true;
    await tester.pumpAndSettle();
    expect(container.read(setupRequiredProvider), 'u1|c1');
    expect(find.text('wizard'), findsOneWidget);
  });

  test('workspace screens go to the wizard', () {
    for (final location in [
      '/',
      '/invoices',
      '/invoices/new',
      '/invoices/7',
      '/credit-memos',
      '/more',
      '/more/account',
      '/more/offline-queue',
      '/more/pos-terminals',
      '/search',
      '/accounting/sales-invoice/scan/7',
    ]) {
      expect(_redirect(location), '/setup', reason: location);
    }
  });

  test('setup screens and account-level screens stay open', () {
    for (final location in [
      '/setup',
      '/more/company-profile',
      '/more/branch-numbering',
      '/more/tax-settings',
      '/more/invoice-setup',
      '/more/products-services',
      '/more/customers',
      '/more/user-management',
      '/more/support',
      '/more/service-notices',
      '/more/client-workspaces',
      '/more/client-workspaces/c2/staff',
      '/more/release-log',
      '/more/incident-reports',
      '/more/operations-report',
      '/more/onboarding-applications',
      '/more/account/delete',
      '/forgot-password',
    ]) {
      expect(_redirect(location), isNull, reason: location);
    }
  });

  test('sign-in and workspace steps land in the wizard', () {
    expect(_redirect('/login'), '/setup');
    expect(_redirect('/workspace', returnTo: '/invoices'), '/setup');
    expect(_redirect('/workspace', returnTo: '/more/support'), '/more/support');
    // Signing out and choosing a workspace are never taken over.
    expect(_redirect('/login', authenticated: false), isNull);
    expect(_redirect('/workspace', workspaceReady: false), isNull);
  });

  test('not required, nothing changes', () {
    for (final location in ['/', '/invoices', '/more', '/setup']) {
      expect(_redirect(location, setupRequired: false), isNull);
    }
  });
}
