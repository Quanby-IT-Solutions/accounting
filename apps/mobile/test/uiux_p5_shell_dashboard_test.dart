// UIUX-P5, area A: the floating navigation, the dashboard, the More hub and
// the workspace switcher, rebuilt. Each layout shows its main elements and
// fits 360x640 at 200 % text, light and dark, with its action reachable.
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/navigation/shell/floating_pill_nav.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/screens/dashboard_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/workspace/presentation/widgets/workspace_banner.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/connection_monitor.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/display/connection_indicator.dart';
import 'package:mobile/shared/widgets/theme_mode_toggle.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/shared/widgets/cards/composition_bar.dart';
import 'package:mobile/shared/widgets/cards/hero_summary_card.dart';
import 'package:mobile/shared/widgets/cards/unified_kpi_card.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

import 'support/dashboard_harness.dart';

final _themes = {
  'light': FlexThemeConfig.light(AppColorScheme.brand),
  'dark': FlexThemeConfig.dark(AppColorScheme.brand),
};

const _small = Size(360, 640);

void _view(WidgetTester tester, Size size) {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
}

Widget _scaled(double scale, Widget child) => Builder(
  builder: (context) => MediaQuery(
    data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
    child: child,
  ),
);

Access _access({bool account = true}) {
  final facts = AccessFacts(
    allowedRoutes: {
      '/dashboard',
      '/accounting/sales-invoice',
      '/accounting/customers',
      if (account) GrantRoutes.account,
      GrantRoutes.clientWorkspaces,
    },
    isReadOnlyWorkspace: false,
    isFirmAdmin: true,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

const _user = UserModel(
  id: 'u1',
  name: 'Sam Staff',
  email: 'sam.staff.with.a.long.address@example.com',
);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: '00001 · Main',
  canSwitchCompany: true,
  canSwitchBranch: true,
);

class _Workspaces extends WorkspaceController {
  @override
  Future<WorkspaceStep> build() async => const WorkspaceReady(_workspace);

  @override
  Future<SwitchOptions> loadSwitchOptions() async => const SwitchOptions(
    companies: [
      ClientWorkspace(
        id: 'c1',
        name: 'North Trading Demo',
        tradeName: null,
        isHome: true,
        isArchived: false,
        canEnter: true,
        invoiceCount: 12,
      ),
      ClientWorkspace(
        id: 'c2',
        name: 'Client Company With A Very Long Registered Name Inc.',
        tradeName: null,
        isHome: false,
        isArchived: false,
        canEnter: true,
        invoiceCount: 1,
      ),
    ],
    branches: BranchWorkspaceDirectory(
      companyId: 'c1',
      isAdmin: true,
      assignedBranchId: null,
      branches: [
        BranchWorkspace(id: 1, name: 'Main', code: '00001', isHeadOffice: true),
        BranchWorkspace(
          id: 2,
          name: 'Downtown Branch With A Long Name',
          code: '00002',
          isHeadOffice: false,
        ),
      ],
    ),
  );
}

void main() {
  group('header controls', headerControlsTests);
  // UIUX-P5 polish: a sub-screen's bar names the screen, not its tab.
  group('bar titles', () {
    test('every sub-screen has its own title', () {
      for (final (location, title) in [
        ('/invoices/7/receipts', 'Payments and receipts'),
        ('/invoices/7/receipts/41', 'Receipt'),
        ('/invoices/7/edit', 'Edit draft'),
        ('/invoices/historical/new', 'Historical invoice'),
        ('/invoices/7/collect', 'Collect payment'),
        ('/more/downtime-report/record', 'Record paper invoice'),
        ('/more/downtime-records/paper-3', 'Paper record'),
        ('/more/downtime-records/legacy-3', 'Manual invoice'),
        ('/more/offline-queue/prepare', 'Prepare for offline'),
        ('/more/offline-queue/new', 'New offline draft'),
      ]) {
        expect(routeTitle(location), title, reason: location);
      }
      // A tab root and a plain destination keep their own name.
      for (final location in [
        '/invoices',
        '/invoices/7',
        '/more/downtime-report',
        '/more/downtime-records',
        '/more/offline-queue',
      ]) {
        expect(routeTitle(location), isNull, reason: location);
      }
    });

    test('no title is a gated action (REL-1)', () {
      for (final location in [
        '/invoices/7/receipts',
        '/invoices/7/receipts/41',
        '/invoices/7/collect',
      ]) {
        final title = routeTitle(location)!.toLowerCase();
        expect(title, isNot(contains('record payment')));
        expect(title, isNot(contains('record collection')));
      }
    });

    testWidgets('a long number in the bar is scaled down, not cut', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(360, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      const title = 'Invoice SI-B001-000003';
      await tester.pumpWidget(
        MaterialApp(
          theme: FlexThemeConfig.light(AppColorScheme.brand),
          home: const Scaffold(
            appBar: AppCompactHeader.sub(title: title),
            body: SizedBox(),
          ),
        ),
      );
      expect(tester.takeException(), isNull);
      final text = find.text(title);
      expect(
        find.ancestor(of: text, matching: find.byType(FittedBox)),
        findsOneWidget,
      );
      expect(tester.widget<Text>(text).overflow, isNot(TextOverflow.ellipsis));
      expect(tester.getRect(text).right, lessThanOrEqualTo(360));
      // A short title is drawn as it is.
      await tester.pumpWidget(
        MaterialApp(
          theme: FlexThemeConfig.light(AppColorScheme.brand),
          home: const Scaffold(
            appBar: AppCompactHeader.sub(title: 'Receipt'),
            body: SizedBox(),
          ),
        ),
      );
      expect(
        find.ancestor(
          of: find.text('Receipt'),
          matching: find.byType(FittedBox),
        ),
        findsNothing,
      );
    });
  });

  group('composition bar', () {
    test('the share is whole-number arithmetic on the server strings', () {
      expect(CompositionBar.share('250.50', '1500.00'), 167);
      expect(CompositionBar.share('0', '1500.00'), 0);
      expect(CompositionBar.share('1500', '1500.00'), 1000);
      // Beyond double precision, still exact.
      expect(
        CompositionBar.share(
          '100000000000000000000.01',
          '400000000000000000000.04',
        ),
        250,
      );
    });

    test('it is not drawn when the totals cannot be compared', () {
      expect(CompositionBar.share('abc', '1500.00'), isNull);
      expect(CompositionBar.share('10.00', '0.00'), isNull);
      expect(CompositionBar.share('10.00', '-5.00'), isNull);
      expect(CompositionBar.share('-1.00', '5.00'), isNull);
      expect(CompositionBar.share('6.00', '5.00'), isNull);
    });

    test('no money is turned into a floating-point number', () {
      final source = File(
        'lib/shared/widgets/cards/composition_bar.dart',
      ).readAsStringSync();
      expect(
        RegExp(
          r'double\.(try)?[pP]arse|num\.(try)?[pP]arse|toDouble\(\)',
        ).hasMatch(source),
        isFalse,
      );
    });

    testWidgets('shows no figure and is hidden from screen readers', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await tester.pumpWidget(
        MaterialApp(
          theme: _themes['light'],
          home: const Scaffold(
            body: CompositionBar(
              total: '1500.00',
              part: '250.50',
              title: 'Share of original invoiced',
              restLabel: 'Kept as net',
              partLabel: 'Credited',
            ),
          ),
        ),
      );
      expect(find.text('Kept as net'), findsOneWidget);
      expect(find.text('Credited'), findsOneWidget);
      expect(find.textContaining(RegExp(r'[0-9₱%]')), findsNothing);
      expect(find.semantics.byLabel('Kept as net'), findsNothing);
      semantics.dispose();
    });
  });

  group('dashboard', () {
    late ReportServer server;
    late Directory dir;
    setUp(() {
      server = ReportServer();
      dir = Directory.systemTemp.createTempSync('uiux-p5');
    });
    tearDown(() => dir.deleteSync(recursive: true));

    Future<void> pump(
      WidgetTester tester, {
      required ThemeData theme,
      Size size = const Size(390, 3000),
      double scale = 1,
      Workspace? workspace,
    }) async {
      _view(tester, size);
      final container = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith((ref) async => testAccess()),
          currentWorkspaceProvider.overrideWithValue(
            workspace ?? testWorkspace(),
          ),
          dashboardClockProvider.overrideWithValue(
            () => DateTime.utc(2026, 12, 10, 2),
          ),
          csvSharePlatformProvider.overrideWithValue(FakeSharePlatform()),
          csvExportDirectoryProvider.overrideWithValue((_) async => dir),
        ],
      );
      addTearDown(container.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: theme,
            home: _scaled(scale, const Scaffold(body: DashboardScreen())),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('period, figure, export, amounts, counts, then the search '
        'with its invoices', (tester) async {
      await pump(tester, theme: _themes['light']!);
      double top(Finder f) => tester.getTopLeft(f).dy;
      final hero = find.byType(HeroSummaryCard);
      final order = [
        top(find.byTooltip('Filters')),
        top(hero),
        top(find.text('Export CSV')),
        top(find.text('Amounts')),
        top(find.byType(UnifiedKpiCard)),
        top(find.text('Invoice counts')),
        top(find.text('Matching invoices')),
        top(find.byType(TextField)),
        top(find.text('2 matching invoices.')),
        top(find.byType(GroupedListCard).last),
      ];
      expect(order, [...order]..sort());
      // The figure, its caption and the bar are one panel.
      for (final inside in [
        find.text('Net invoiced'),
        find.text('Original invoiced less posted credits.'),
        find.byType(CompositionBar),
        find.text('North Branch'),
      ]) {
        expect(find.descendant(of: hero, matching: inside), findsOneWidget);
      }
      // Sentence case throughout: no upper-case kicker is left.
      for (final label in ['NET INVOICED', 'AMOUNTS', 'ORIGINAL INVOICED']) {
        expect(find.text(label), findsNothing);
      }
      // The period chip and the filter button share the first row.
      expect(
        tester.getCenter(find.byTooltip('Filters')).dy,
        moreOrLessEquals(
          tester.getCenter(find.text('Dec 11, 2025 – Dec 10, 2026')).dy,
          epsilon: 1,
        ),
      );
      // 16 dp side margins.
      expect(tester.getTopLeft(hero).dx, 16);
      expect(tester.getTopRight(hero).dx, 390 - 16);
    });

    testWidgets('the bar is left out when credits exceed the original', (
      tester,
    ) async {
      server.totals = {...reportTotals, 'credits': '2000.00'};
      await pump(tester, theme: _themes['light']!);
      expect(find.text('Share of original invoiced'), findsNothing);
      expect(find.text('Net invoiced'), findsOneWidget);
    });

    testWidgets('the search still sends the report query from its new '
        'place', (tester) async {
      await pump(tester, theme: _themes['light']!);
      await tester.enterText(find.byType(TextField), 'ACME');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      expect(server.overviews.last.queryParameters['search'], 'ACME');
      expect(find.byType(TextField), findsOneWidget);
    });

    for (final entry in _themes.entries) {
      testWidgets('${entry.key}: 360x640 at 200 % text, no overflow, Export '
          'reachable', (tester) async {
        server.rows = [
          reportRow(
            1,
            extra: {
              'customerName': 'A very long customer name Incorporated',
              'netAmount': '12345678901.25',
            },
          ),
        ];
        await pump(
          tester,
          theme: entry.value,
          size: _small,
          scale: 2,
          workspace: testWorkspace(branchId: null),
        );
        expect(tester.takeException(), isNull);
        final export = find.widgetWithText(FilledButton, 'Export CSV');
        await tester.scrollUntilVisible(
          export,
          120,
          scrollable: find.byType(Scrollable).first,
        );
        expect(tester.takeException(), isNull);
        expect(tester.widget<FilledButton>(export).onPressed, isNotNull);
        expect(tester.getSize(export).height, greaterThanOrEqualTo(48));
        await tester.scrollUntilVisible(
          find.byType(TextField),
          200,
          scrollable: find.byType(Scrollable).first,
        );
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('floating navigation', () {
    const items = <PillNavItem>[
      (path: '/dashboard', label: 'Dashboard', icon: Icons.home),
      (path: '/invoices', label: 'Invoices', icon: Icons.receipt_long),
      (path: '/credit-memos', label: 'Credit Memos', icon: Icons.undo),
      (path: '/more', label: 'More', icon: Icons.more_horiz),
    ];

    Future<List<int>> pump(
      WidgetTester tester, {
      required ThemeData theme,
      Size size = const Size(390, 844),
      double scale = 1,
      int selected = 1,
    }) async {
      _view(tester, size);
      final taps = <int>[];
      await tester.pumpWidget(
        MaterialApp(
          theme: theme,
          home: _scaled(
            scale,
            Scaffold(
              extendBody: true,
              body: const SizedBox.expand(),
              bottomNavigationBar: FloatingPillBottomNav(
                items: items,
                selectedIndex: selected,
                onSelected: taps.add,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      return taps;
    }

    for (final entry in _themes.entries) {
      testWidgets('${entry.key}: the selected tab is one tinted pill around '
          'its icon and label, in bold accent; the rest are muted', (
        tester,
      ) async {
        final theme = entry.value;
        final colors = theme.colorScheme;
        await pump(tester, theme: theme);
        final tint = theme.navigationBarTheme.indicatorColor!;
        final pill = find.descendant(
          of: find.byType(FloatingPillBottomNav),
          matching: find.byWidgetPredicate(
            (w) =>
                w is DecoratedBox &&
                w.decoration is BoxDecoration &&
                (w.decoration as BoxDecoration).color == tint,
          ),
        );
        expect(pill, findsOneWidget);
        final rect = tester.getRect(pill);
        // One pill around the whole tab, not a lozenge behind the icon.
        expect(rect.height, greaterThanOrEqualTo(56));
        expect(rect.contains(tester.getCenter(find.text('Invoices'))), isTrue);
        expect(
          rect.contains(tester.getCenter(find.byIcon(Icons.receipt_long))),
          isTrue,
        );
        expect(rect.contains(tester.getCenter(find.text('Dashboard'))), false);
        // It stays inside the bar.
        final bar = tester.getRect(find.byType(NavigationBar));
        expect(bar.contains(rect.topLeft), isTrue);
        expect(bar.contains(rect.bottomRight), isTrue);

        TextStyle styleOf(String text) => DefaultTextStyle.of(
          tester.element(find.text(text)),
        ).style.merge(tester.widget<Text>(find.text(text)).style);
        expect(styleOf('Invoices').fontWeight, FontWeight.w700);
        expect(styleOf('Invoices').color, colors.primary);
        expect(styleOf('More').fontWeight, FontWeight.w500);
        expect(styleOf('More').color, colors.onSurfaceVariant);
        // The bar's own lozenge is off: one indicator, not two.
        expect(
          tester
              .widget<NavigationBar>(find.byType(NavigationBar))
              .indicatorColor,
          Colors.transparent,
        );
      });

      testWidgets('${entry.key}: 360x640 at 200 % text, no overflow, every '
          'tab reachable', (tester) async {
        final taps = await pump(
          tester,
          theme: entry.value,
          size: _small,
          scale: 2,
        );
        expect(tester.takeException(), isNull);
        for (final label in ['Dashboard', 'Invoices', 'Credit Memos']) {
          final tab = find.ancestor(
            of: find.text(label),
            matching: find.byType(NavigationDestination),
          );
          expect(tester.getSize(tab).height, greaterThanOrEqualTo(48));
          expect(tester.getSize(tab).width, greaterThanOrEqualTo(48));
        }
        await tester.tap(find.text('More'));
        expect(taps, [3]);
      });
    }

    testWidgets('the tint follows the selected tab', (tester) async {
      final theme = _themes['light']!;
      await pump(tester, theme: theme, selected: 3);
      final tint = theme.navigationBarTheme.indicatorColor!;
      final pill = find.byWidgetPredicate(
        (w) =>
            w is DecoratedBox &&
            w.decoration is BoxDecoration &&
            (w.decoration as BoxDecoration).color == tint,
      );
      expect(
        tester.getRect(pill).contains(tester.getCenter(find.text('More'))),
        isTrue,
      );
    });
  });

  group('More hub', () {
    Future<GoRouter> pump(
      WidgetTester tester, {
      required ThemeData theme,
      Size size = const Size(390, 1600),
      double scale = 1,
      UserModel? user = _user,
      bool account = true,
    }) async {
      _view(tester, size);
      final container = ProviderContainer(
        overrides: [
          accessProvider.overrideWith((ref) async => _access(account: account)),
          if (user != null) currentUserProvider.overrideWithValue(user),
        ],
      );
      addTearDown(container.dispose);
      // The session in memory, as in the running app.
      if (user != null) container.read(currentUserProvider);
      final router = GoRouter(
        initialLocation: '/more',
        routes: [
          GoRoute(
            path: '/more',
            builder: (context, state) => const Scaffold(body: MoreScreen()),
            routes: [
              GoRoute(
                path: ':page',
                builder: (context, state) =>
                    Text('page ${state.pathParameters['page']}'),
              ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(
            theme: theme,
            routerConfig: router,
            builder: (context, child) => _scaled(scale, child!),
          ),
        ),
      );
      await tester.pumpAndSettle();
      return router;
    }

    testWidgets('who is signed in, sections in sentence case, licences, '
        'then Sign out alone', (tester) async {
      final semantics = tester.ensureSemantics();
      final router = await pump(tester, theme: _themes['light']!);
      double top(Finder f) => tester.getTopLeft(f).dy;
      final order = [
        top(find.text('Sam Staff')),
        top(find.text('Setup')),
        top(find.text('Customers')),
        top(find.text('About')),
        top(find.text('Open-source licences')),
        top(find.text('Sign out')),
      ];
      expect(order, [...order]..sort());
      expect(find.text(_user.email), findsOneWidget);
      expect(
        find.descendant(of: find.byType(AppAvatar), matching: find.text('SS')),
        findsOneWidget,
      );
      expect(find.text('SETUP'), findsNothing);
      // The card is the way to Account, so no second Account row.
      expect(find.text('Account'), findsNothing);
      expect(
        find.semantics.byLabel('Account, Sam Staff, ${_user.email}'),
        findsOne,
      );
      // Sign out stands in its own card, in the error ink.
      final signOut = tester.widget<Text>(find.text('Sign out'));
      expect(
        signOut.style!.color,
        Theme.of(tester.element(find.text('Sign out'))).colorScheme.error,
      );
      expect(
        find.descendant(
          of: find.ancestor(
            of: find.text('Sign out'),
            matching: find.byType(GroupedListCard),
          ),
          matching: find.text('Open-source licences'),
        ),
        findsNothing,
      );
      await tester.tap(find.text('Sam Staff'));
      await tester.pumpAndSettle();
      expect(
        router.routerDelegate.currentConfiguration.uri.path,
        '/more/account',
      );
      semantics.dispose();
    });

    testWidgets('without the Account grant the card is not a button', (
      tester,
    ) async {
      final router = await pump(
        tester,
        theme: _themes['light']!,
        account: false,
      );
      expect(find.text('Sam Staff'), findsOneWidget);
      await tester.tap(find.text('Sam Staff'));
      await tester.pumpAndSettle();
      expect(router.routerDelegate.currentConfiguration.uri.path, '/more');
    });

    testWidgets('with no session in memory nothing is asked for: no card, '
        'and Account stays a row', (tester) async {
      await pump(tester, theme: _themes['light']!, user: null);
      expect(find.byType(AppAvatar), findsNothing);
      expect(find.text('Account'), findsNWidgets(2)); // the label and the row
    });

    for (final entry in _themes.entries) {
      testWidgets('${entry.key}: 360x640 at 200 % text, no overflow, Sign '
          'out reachable', (tester) async {
        await pump(tester, theme: entry.value, size: _small, scale: 2);
        expect(tester.takeException(), isNull);
        await tester.scrollUntilVisible(
          find.text('Sign out'),
          200,
          scrollable: find.byType(Scrollable).first,
        );
        expect(tester.takeException(), isNull);
        final row = find.ancestor(
          of: find.text('Sign out'),
          matching: find.byType(InkWell),
        );
        expect(tester.getSize(row.first).height, greaterThanOrEqualTo(48));
      });
    }
  });

  group('workspace switcher', () {
    Future<void> open(
      WidgetTester tester, {
      required ThemeData theme,
      Size size = const Size(390, 1400),
      double scale = 1,
    }) async {
      _view(tester, size);
      final container = ProviderContainer(
        overrides: [
          accessProvider.overrideWith((ref) async => _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace),
          workspaceControllerProvider.overrideWith(_Workspaces.new),
        ],
      );
      addTearDown(container.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: theme,
            builder: (context, child) => _scaled(scale, child!),
            home: Scaffold(
              body: Consumer(
                builder: (context, ref, _) {
                  ref.watch(accessProvider);
                  return TextButton(
                    onPressed: () => openWorkspaceSwitcher(context, ref),
                    child: const Text('open'),
                  );
                },
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
    }

    testWidgets('title, sellers with initials, branches as a radio list, '
        'All branches set apart', (tester) async {
      await open(tester, theme: _themes['light']!);
      Finder inSheet(Finder f) =>
          find.descendant(of: find.byType(BottomSheet), matching: f);
      // The check's own label: "Current" or "Selected".
      Finder marked(String label) =>
          find.byWidgetPredicate((w) => w is Icon && w.semanticLabel == label);
      double top(Finder f) => tester.getTopLeft(f).dy;
      final order = [
        top(inSheet(find.text('Switch workspace'))),
        top(inSheet(find.text('Seller'))),
        top(inSheet(find.text('Branch of North Trading Demo'))),
        top(inSheet(find.text('00001 · Main'))),
        top(inSheet(find.text('All branches (reporting)'))),
        top(inSheet(find.widgetWithText(FilledButton, 'Switch'))),
      ];
      expect(order, [...order]..sort());
      expect(inSheet(find.byType(AppAvatar)), findsNWidgets(2));
      expect(inSheet(find.text('Your firm · 12 invoices')), findsOneWidget);
      expect(
        inSheet(find.text('Reports only. Invoices need one branch.')),
        findsOneWidget,
      );
      // The current seller and the current branch carry the check; every
      // other row an empty ring.
      expect(inSheet(marked('Current')), findsNWidgets(2));
      expect(
        inSheet(find.byIcon(Icons.radio_button_unchecked)),
        findsNWidgets(3),
      );
      // "All branches" stands in a card of its own, apart from the branches.
      final allCard = find.ancestor(
        of: find.text('All branches (reporting)'),
        matching: find.byType(GroupedListCard),
      );
      expect(
        find.descendant(of: allCard, matching: find.byType(ListTile)),
        findsOneWidget,
      );
      // Nothing picked: Switch is off. Picking a row turns it on.
      final button = find.widgetWithText(FilledButton, 'Switch');
      expect(tester.widget<FilledButton>(button).onPressed, isNull);
      await tester.tap(inSheet(find.text('All branches (reporting)')));
      await tester.pump();
      expect(tester.widget<FilledButton>(button).onPressed, isNotNull);
      expect(inSheet(marked('Selected')), findsOneWidget);
      expect(tester.getSize(button).height, greaterThanOrEqualTo(56));
      await tester.tap(button);
      await tester.pumpAndSettle();
      expect(find.text('Switch to All branches (reporting)?'), findsOneWidget);
    });

    for (final entry in _themes.entries) {
      testWidgets('${entry.key}: 360x640 at 200 % text, no overflow, Switch '
          'reachable', (tester) async {
        await open(tester, theme: entry.value, size: _small, scale: 2);
        expect(tester.takeException(), isNull);
        final button = find.widgetWithText(FilledButton, 'Switch');
        expect(button, findsOneWidget);
        expect(tester.getRect(button).bottom, lessThanOrEqualTo(_small.height));
        await tester.scrollUntilVisible(
          find.text('All branches (reporting)'),
          120,
          scrollable: find.descendant(
            of: find.byType(BottomSheet),
            matching: find.byType(Scrollable),
          ),
        );
        await tester.ensureVisible(find.text('All branches (reporting)'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await tester.tap(find.text('All branches (reporting)'));
        await tester.pump();
        expect(tester.widget<FilledButton>(button).onPressed, isNotNull);
      });
    }
  });
}

// UIUX-P5 (header): light or dark only, and the online or offline word.
void headerControlsTests() {
  late SharedPreferences prefs;
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
  });

  Widget host(Widget child, {Brightness platform = Brightness.light}) =>
      ProviderScope(
        overrides: [sharedPreferencesProvider.overrideWithValue(prefs)],
        child: MediaQuery(
          data: MediaQueryData(platformBrightness: platform),
          child: MaterialApp(
            theme: FlexThemeConfig.light(AppColorScheme.brand),
            home: Scaffold(body: Center(child: child)),
          ),
        ),
      );

  testWidgets('the theme button is light or dark, never a third state', (
    tester,
  ) async {
    await tester.pumpWidget(host(const ThemeModeIconButton()));
    // Following the phone (light): it says Light and offers dark.
    expect(find.byTooltip('Theme: Light. Tap to change'), findsOneWidget);
    expect(find.byIcon(Icons.light_mode), findsOneWidget);
    await tester.tap(find.byType(ThemeModeIconButton));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Theme: Dark. Tap to change'), findsOneWidget);
    expect(find.byIcon(Icons.dark_mode), findsOneWidget);
    await tester.tap(find.byType(ThemeModeIconButton));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Theme: Light. Tap to change'), findsOneWidget);
    expect(find.byIcon(Icons.brightness_auto), findsNothing);
  });

  testWidgets('a phone set to dark starts on Dark and switches to light', (
    tester,
  ) async {
    await tester.pumpWidget(
      host(const ThemeModeIconButton(), platform: Brightness.dark),
    );
    expect(find.byTooltip('Theme: Dark. Tap to change'), findsOneWidget);
    await tester.tap(find.byType(ThemeModeIconButton));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Theme: Light. Tap to change'), findsOneWidget);
  });

  testWidgets('the indicator says Online or Offline with its own icon', (
    tester,
  ) async {
    final monitor = ConnectionMonitor();
    addTearDown(monitor.dispose);
    await tester.pumpWidget(host(ConnectionIndicator(monitor: monitor)));
    // Nothing asked yet: nothing claimed.
    expect(find.text('Online'), findsNothing);
    expect(find.text('Offline'), findsNothing);

    monitor.answered();
    await tester.pump();
    expect(find.text('Online'), findsOneWidget);
    expect(find.byIcon(LucideIcons.wifi), findsOneWidget);

    monitor.unreachable();
    await tester.pump();
    expect(find.text('Offline'), findsOneWidget);
    expect(find.byIcon(LucideIcons.wifiOff), findsOneWidget);
    expect(
      tester.getSize(find.byType(InkWell)).height,
      greaterThanOrEqualTo(48),
    );
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  });

  test(
    'a request that got no answer is offline; any answer is online',
    () async {
      final monitor = ConnectionMonitor();
      final adapter = _ScriptedAdapter();
      final dio = Dio(BaseOptions(baseUrl: 'http://sandbox.test'))
        ..httpClientAdapter = adapter
        ..interceptors.add(ConnectionMonitorInterceptor(monitor));

      adapter.next = () => throw DioException(
        requestOptions: RequestOptions(path: '/x'),
        type: DioExceptionType.connectionError,
      );
      await expectLater(dio.get<void>('/x'), throwsA(isA<DioException>()));
      expect(monitor.value, isFalse);

      // A refusal is still an answer from the server.
      adapter.next = () => ResponseBody.fromString('', 403);
      await expectLater(dio.get<void>('/x'), throwsA(isA<DioException>()));
      expect(monitor.value, isTrue);

      adapter.next = () => throw DioException(
        requestOptions: RequestOptions(path: '/x'),
        type: DioExceptionType.receiveTimeout,
      );
      await expectLater(dio.get<void>('/x'), throwsA(isA<DioException>()));
      expect(monitor.value, isFalse);

      adapter.next = () => ResponseBody.fromString('', 200);
      await dio.get<void>('/x');
      expect(monitor.value, isTrue);
    },
  );
}

/// Answers each request with whatever [next] gives or throws.
class _ScriptedAdapter implements HttpClientAdapter {
  late ResponseBody Function() next;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async => next();

  @override
  void close({bool force = false}) {}
}
