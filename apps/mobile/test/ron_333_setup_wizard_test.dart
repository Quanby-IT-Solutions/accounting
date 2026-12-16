// RON-333: the first-run setup wizard, as the web's onboarding: Company, Tax,
// Template with Previous, Save and Continue, Skip and Finish.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/setup/presentation/screens/setup_wizard_screen.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_wizard_gate.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  final saved = <String>{};
  final skipped = <String>{};
  bool finished = false;

  ResponseBody _json(Object? body, [int status = 200]) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  Map<String, Object?> get _state => {
    'companyId': 'c1',
    'isComplete': false,
    'onboardingFinished': finished,
    'skippedSteps': skipped.toList(),
    'setupSteps': {for (final s in saved) s: true},
    'requirements': <String, Object?>{},
  };

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/setup/state')) return _json(_state);
    if (path.endsWith('/setup/module-records') &&
        options.uri.queryParameters['module'] == 'company-profile') {
      return _json({
        'records': [
          {
            'id': 'c1',
            'referenceNo': 'CP-1',
            'legalName': 'Example Corp.',
            'tradeName': 'Example',
            'tin': '123-456-789-00000',
            'branchCode': '00000',
            // RON-399: setup checks the required details before it sends.
            'status': 'Active',
            'registeringOffice': 'Head office',
            'rdoCode': '044',
            'businessAddress': '1 Example St',
            'zipCode': '1000',
            'registeredEmail': 'a@example.com',
            'registeredPhone': '09170000000',
            'businessTaxRegime': 'VAT registered',
            'vatTaxpayerClassification': 'micro',
            'issuingScope': 'Goods',
            'tinIssuanceDate': '2020-01-15',
            'taxRelief': 'no',
          },
        ],
        'managedFields': <String, Object?>{},
      });
    }
    if (path.endsWith('/setup/save-step')) {
      saved.add((options.data as Map)['step'] as String);
      return _json({'ok': true}, 201);
    }
    if (path.endsWith('/setup/skip-step')) {
      skipped.add((options.data as Map)['step'] as String);
      return _json(_state, 201);
    }
    if (path.endsWith('/setup/finish-onboarding')) {
      finished = true;
      return _json(_state, 201);
    }
    return _json({'message': 'not in this test'}, 404);
  }

  List<String> get posts => [
    for (final r in requests)
      if (r.method == 'POST') r.uri.pathSegments.last,
  ];

  @override
  void close({bool force = false}) {}
}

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

Access _access({bool admin = true}) {
  final facts = AccessFacts(
    allowedRoutes: const {
      '/accounting/company-profile',
      '/accounting/tax-configuration',
      '/accounting/invoice-setup',
      '/accounting/receipt-template',
    },
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: admin,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

void main() {
  late _Server server;
  setUp(() => server = _Server());

  Future<GoRouter> pump(
    WidgetTester tester, {
    bool gate = false,
    bool admin = true,
    Size size = const Size(400, 1400),
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = GoRouter(
      initialLocation: gate ? '/start' : setupWizardRoute,
      routes: [
        GoRoute(path: '/', builder: (_, _) => const Text('home page')),
        GoRoute(path: '/start', builder: (_, _) => const Text('start page')),
        GoRoute(path: '/invoices', builder: (_, _) => const Text('invoices')),
        GoRoute(
          path: setupWizardRoute,
          builder: (_, _) => const SetupWizardScreen(),
        ),
      ],
    );
    addTearDown(router.dispose);
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        accessProvider.overrideWith((ref) async => _access(admin: admin)),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        appRouterProvider.overrideWithValue(router),
      ],
    );
    addTearDown(c.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: MaterialApp.router(
          routerConfig: router,
          builder: (context, child) =>
              gate ? SetupWizardGate(child: child!) : child!,
        ),
      ),
    );
    await tester.pumpAndSettle();
    return router;
  }

  Future<void> press(WidgetTester tester, String label) async {
    await tester.tap(find.text(label));
    await tester.pumpAndSettle();
  }

  testWidgets('walks the steps: save, tax check, skip and finish', (
    tester,
  ) async {
    await pump(tester);
    expect(find.text('Step 1 of 3'), findsOneWidget);
    // The wizard's button saves; the form's own is not shown.
    expect(find.text('Save company profile'), findsNothing);

    await press(tester, 'Save and Continue');
    expect(server.posts, ['save-step']);
    expect(find.text('Step 2 of 3'), findsOneWidget);

    await press(tester, 'Save and Continue');
    expect(find.text(taxNotReadyMessage), findsOneWidget);
    expect(find.text('Step 2 of 3'), findsOneWidget);

    await press(tester, 'Previous');
    expect(find.text('Step 1 of 3'), findsOneWidget);
    server.saved.add('tax');
    await press(tester, 'Save and Continue');
    await press(tester, 'Save and Continue');
    expect(find.text('Step 3 of 3'), findsOneWidget);

    await press(tester, 'Skip and open invoices');
    expect(server.skipped, {'template'});
    expect(server.finished, isTrue);
    expect(find.text('home page'), findsOneWidget);
  });

  testWidgets('skip for now moves on and records the skip', (tester) async {
    await pump(tester);
    await press(tester, 'Skip for now');
    await press(tester, 'Skip for now');
    expect(server.skipped, {'company', 'tax'});
    expect(find.text('Step 3 of 3'), findsOneWidget);
    expect(server.finished, isFalse);
  });

  testWidgets('fits a small phone at 200% text', (tester) async {
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await pump(tester, size: const Size(360, 640));
    expect(tester.takeException(), isNull);
    expect(find.textContaining('Step 1 of 3'), findsOneWidget);
    expect(find.text('Save and Continue'), findsOneWidget);
  });

  testWidgets('the gate opens it for an administrator not yet onboarded', (
    tester,
  ) async {
    await pump(tester, gate: true);
    expect(find.text('Workspace setup'), findsOneWidget);
  });

  testWidgets('the gate leaves a finished company and staff alone', (
    tester,
  ) async {
    server.finished = true;
    await pump(tester, gate: true);
    expect(find.text('start page'), findsOneWidget);
  });

  testWidgets('the gate never asks for staff', (tester) async {
    await pump(tester, gate: true, admin: false);
    expect(find.text('start page'), findsOneWidget);
    expect(server.requests, isEmpty);
  });
}
