// RON-369: "Setup status" and "Quick actions" on the dashboard, as on the
// web: the same steps, words and actions, from the existing GET /setup/state.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/screens/dashboard_screen.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_summary.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_tools.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

import 'support/dashboard_harness.dart';

const _allRoutes = {
  '/dashboard',
  '/accounting/sales-invoice',
  '/accounting/credit-memo',
  '/accounting/invoice-setup',
  '/accounting/company-profile',
  '/accounting/manual-invoices',
};

Access _access({
  Set<String> routes = _allRoutes,
  bool concrete = true,
  bool readOnly = false,
}) {
  final facts = AccessFacts(
    allowedRoutes: routes,
    isReadOnlyWorkspace: readOnly,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: concrete,
  );
  return Access(facts, computeCapabilities(facts));
}

/// The reports of [ReportServer], and `/setup/state`.
class _Server extends ReportServer {
  String? companyId = 'north';
  bool complete = true;
  Map<String, Object?> steps = {'company': true, 'tax': true, 'template': true};
  List<String> skipped = [];
  int status = 200;
  Completer<void>? gate;
  final setupReads = <RequestOptions>[];
  int reportStatus = 200;

  ResponseBody _answer(Object? body, int status) => ResponseBody.fromString(
    jsonEncode(body),
    status,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (options.uri.path.endsWith('/setup/state')) {
      setupReads.add(options);
      await gate?.future;
      if (status != 200) return _answer({'message': 'down'}, status);
      return _answer({
        'companyId': companyId,
        'isComplete': complete,
        'onboardingFinished': complete,
        'requirements': <String, Object?>{},
        'setupSteps': steps,
        'skippedSteps': skipped,
      }, 200);
    }
    if (reportStatus != 200 && options.uri.path.endsWith('/invoice-reports')) {
      return _answer({'message': 'down'}, reportStatus);
    }
    return super.fetch(options, requestStream, cancelFuture);
  }
}

void main() {
  // The app's own fonts: the test font is far wider, so it would cut text
  // that fits on a phone.
  setUpAll(() async {
    final manifest =
        jsonDecode(await rootBundle.loadString('FontManifest.json')) as List;
    for (final family in manifest.cast<Map<String, dynamic>>()) {
      final loader = FontLoader(family['family'] as String);
      for (final font in family['fonts'] as List) {
        loader.addFont(rootBundle.load((font as Map)['asset'] as String));
      }
      await loader.load();
    }
  });

  late _Server server;
  setUp(() => server = _Server());

  Future<ProviderContainer> pump(
    WidgetTester tester, {
    Access? access,
    Workspace? workspace,
    Size size = const Size(390, 3000),
    double scale = 1,
    ThemeData? theme,
    bool settle = true,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith((ref) async => access ?? _access()),
        testWorkspaceProvider.overrideWith(
          () => TestWs(workspace ?? testWorkspace()),
        ),
        currentWorkspaceProvider.overrideWith(
          (ref) => ref.watch(testWorkspaceProvider),
        ),
        dashboardClockProvider.overrideWithValue(
          () => DateTime.utc(2026, 12, 10, 2),
        ),
      ],
    );
    addTearDown(container.dispose);
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) =>
              const Scaffold(body: DashboardScreen(tools: DashboardTools())),
        ),
        for (final path in [
          '/invoices/new',
          '/credit-memos',
          '/more/invoice-setup',
          '/more/branch-numbering',
          '/more/downtime-records',
        ])
          GoRoute(path: path, builder: (_, _) => Text('opened $path')),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(
          theme: theme ?? FlexThemeConfig.light(AppColorScheme.brand),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(scale)),
            child: child!,
          ),
          routerConfig: router,
        ),
      ),
    );
    if (settle) {
      await tester.pumpAndSettle();
    } else {
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }
    return container;
  }

  final tools = find.byType(DashboardTools);
  Finder tool(String text) =>
      find.descendant(of: tools, matching: find.text(text));
  SemanticsFinder spoken(String label) => find.semantics.byLabel(label);

  void expectSteps(String company, String tax, String template) {
    expect(spoken('Company profile: $company'), findsOne);
    expect(spoken('Tax settings: $tax'), findsOne);
    expect(spoken('Invoice template: $template'), findsOne);
  }

  /// As on the web, the card goes once all three steps are saved.
  void expectAllReady() => expect(tool('Setup status'), findsNothing);

  test('the dashboard tab has the tools', () {
    final dashboard = shellDestinations.firstWhere((d) => d.id == 'dashboard');
    final screen = destinationScreen(dashboard) as DashboardScreen;
    expect(screen.tools, isA<DashboardTools>());
  });

  test('the labels, words and actions are the web’s', () {
    final web = File(
      '../web/features/dashboard/components/invoice-dashboard.tsx',
    ).readAsStringSync();
    final mobile = File(
      'lib/features/dashboard/presentation/widgets/dashboard_tools.dart',
    ).readAsStringSync();
    for (final words in [
      'Setup status',
      'Company profile',
      'Tax settings',
      'Invoice template',
      'Ready',
      'Needs setup',
      'Not loaded',
      'Quick actions',
      'Create invoice',
      'Start a new invoice for a customer.',
      'Credit memo',
      'Correct or return an issued invoice.',
      'Review how your invoice looks.',
      'Branches and numbering',
      'Check your branches and number ranges.',
      'Paper invoices',
      'View invoices issued on paper.',
    ]) {
      expect(web, contains(words));
      expect(mobile, contains("'$words'"));
    }
  });

  group('setup status', () {
    testWidgets('reads GET /setup/state once, under the summary cards', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      server
        ..complete = false
        ..steps = {'company': true, 'tax': false, 'template': false}
        ..skipped = ['template'];
      await pump(tester);
      // A skipped step still needs setup, as on the web.
      expectSteps('Ready', 'Needs setup', 'Needs setup');
      expect(server.setupReads, hasLength(1));
      expect(server.setupReads.single.method, 'GET');
      expect(
        tester.getRect(tools).top,
        greaterThan(tester.getRect(find.byType(DashboardSummary)).bottom),
      );
      expect(tool('Retry'), findsNothing);
      semantics.dispose();
    });

    testWidgets('loading claims nothing', (tester) async {
      final semantics = tester.ensureSemantics();
      server.gate = Completer<void>();
      await pump(tester, settle: false);
      expectSteps('Checking', 'Checking', 'Checking');
      server.gate!.complete();
      await tester.pumpAndSettle();
      expectAllReady();
      semantics.dispose();
    });

    testWidgets(
      'a failed refresh drops the earlier answer; Retry reads again',
      (tester) async {
        final semantics = tester.ensureSemantics();
        final container = await pump(tester);
        expectAllReady();

        server.status = 503;
        container.invalidate(setupReadinessProvider);
        await tester.pumpAndSettle();
        expectSteps('Not loaded', 'Not loaded', 'Not loaded');
        expect(tool('Ready'), findsNothing);

        server.status = 200;
        await tester.tap(tool('Retry'));
        await tester.pumpAndSettle();
        expectAllReady();
        semantics.dispose();
      },
    );

    testWidgets('an answer for another company is not shown', (tester) async {
      final semantics = tester.ensureSemantics();
      server.companyId = 'south';
      await pump(tester);
      expectSteps('Not loaded', 'Not loaded', 'Not loaded');
      semantics.dispose();
    });

    testWidgets('it stays when the report fails, with no figure', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      server
        ..reportStatus = 503
        ..steps = {'company': true, 'tax': false, 'template': true};
      await pump(tester);
      expectSteps('Ready', 'Needs setup', 'Ready');
      // The three cards stay, with dashes and no earlier figure.
      expect(
        find.descendant(
          of: find.byType(DashboardSummary),
          matching: find.text('—'),
        ),
        findsNWidgets(3),
      );
      expect(find.textContaining('₱'), findsNothing);
      semantics.dispose();
    });

    testWidgets('pulling the dashboard down reads it again', (tester) async {
      await pump(tester, size: const Size(390, 844));
      await tester.fling(
        find.byType(DashboardScreen),
        const Offset(0, 400),
        1000,
      );
      await tester.pumpAndSettle();
      expect(server.overviews, hasLength(2));
      expect(server.setupReads, hasLength(2));
    });
  });

  group('quick actions', () {
    const titles = {
      'Create invoice': '/invoices/new',
      'Credit memo': '/credit-memos',
      'Branches and numbering': '/more/branch-numbering',
      'Paper invoices': '/more/downtime-records',
    };

    for (final MapEntry(key: title, value: path) in titles.entries) {
      testWidgets('$title opens $path', (tester) async {
        await pump(tester);
        await tester.tap(tool(title));
        await tester.pumpAndSettle();
        expect(find.text('opened $path'), findsOneWidget);
      });
    }

    testWidgets('Invoice template opens Invoice Setup', (tester) async {
      await pump(tester);
      await tester.tap(tool('Review how your invoice looks.'));
      await tester.pumpAndSettle();
      expect(find.text('opened /more/invoice-setup'), findsOneWidget);
    });

    testWidgets('each shows only with its page grant', (tester) async {
      await pump(
        tester,
        access: _access(routes: {'/dashboard', '/accounting/manual-invoices'}),
      );
      expect(tool('Paper invoices'), findsOneWidget);
      for (final hidden in [
        'Create invoice',
        'Credit memo',
        'Branches and numbering',
        'Review how your invoice looks.',
      ]) {
        expect(tool(hidden), findsNothing);
      }
    });

    testWidgets('no grant: no empty card', (tester) async {
      server.steps = {'company': true, 'tax': false, 'template': true};
      await pump(tester, access: _access(routes: {'/dashboard'}));
      expect(tool('Quick actions'), findsNothing);
      expect(tool('Setup status'), findsOneWidget);
    });

    Future<void> expectCreateOff(WidgetTester tester, String reason) async {
      expect(tool(reason), findsOneWidget);
      expect(spoken('Create invoice. $reason'), findsOne);
      await tester.tap(tool('Create invoice'));
      await tester.pumpAndSettle();
      expect(find.text('opened /invoices/new'), findsNothing);
    }

    testWidgets('All branches can’t issue: Create invoice says why (P04)', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pump(
        tester,
        access: _access(concrete: false),
        workspace: testWorkspace(branchId: null),
      );
      await expectCreateOff(tester, allBranchesReason);
      expect(tool('Credit memo'), findsOneWidget);
      semantics.dispose();
    });

    testWidgets('read-only, unfinished setup and a failed check say why too', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      server.complete = false;
      final container = await pump(tester);
      await expectCreateOff(tester, setupIncompleteReason);
      server.status = 503;
      container.invalidate(setupReadinessProvider);
      await tester.pumpAndSettle();
      await expectCreateOff(tester, setupUnavailableReason);
      semantics.dispose();
    });

    testWidgets('a read-only workspace says so', (tester) async {
      final semantics = tester.ensureSemantics();
      await pump(tester, access: _access(readOnly: true));
      await expectCreateOff(tester, readOnlyReason);
      semantics.dispose();
    });
  });

  testWidgets('expanded: side by side', (tester) async {
    server.steps = {'company': true, 'tax': false, 'template': true};
    await pump(tester, size: const Size(1280, 800));
    expect(
      tester.getTopLeft(tool('Setup status')).dy,
      tester.getTopLeft(tool('Quick actions')).dy,
    );
  });

  for (final (mode, theme) in [
    ('light', FlexThemeConfig.light(AppColorScheme.brand)),
    ('dark', FlexThemeConfig.dark(AppColorScheme.brand)),
  ]) {
    for (final (size, scale) in const [
      (Size(360, 640), 1.0),
      (Size(360, 640), 2.0),
      (Size(600, 960), 1.0),
      (Size(800, 1280), 1.0),
      (Size(1280, 800), 1.0),
    ]) {
      testWidgets('$mode ${size.width.toInt()}x${size.height.toInt()} at '
          '${(scale * 100).toInt()} %: nothing overflows or is cut, targets '
          'are labelled and 48 dp', (tester) async {
        final semantics = tester.ensureSemantics();
        server.status = 503;
        await pump(
          tester,
          size: size,
          scale: scale,
          theme: theme,
          access: _access(concrete: false),
          workspace: testWorkspace(branchId: null),
        );
        for (final text in ['Retry', allBranchesReason, 'Paper invoices']) {
          await tester.ensureVisible(tool(text));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        }
        for (final paragraph in tester.renderObjectList<RenderParagraph>(
          find.descendant(of: tools, matching: find.byType(RichText)),
        )) {
          expect(
            paragraph.didExceedMaxLines,
            isFalse,
            reason: paragraph.text.toPlainText(),
          );
        }
        semantics.dispose();
      });
    }
  }
}
