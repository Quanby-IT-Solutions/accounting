import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions options) handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => handler(options);

  @override
  void close({bool force = false}) {}
}

ResponseBody _json(Object? body, {int status = 200}) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

/// Every page grant a company administrator gets (COMPANY_ADMIN_APP_ROUTE_PATHS).
const _adminRoutes = {
  '/dashboard',
  '/account',
  '/accounting',
  '/accounting/company-profile',
  '/accounting/invoice-setup',
  '/accounting/tax-configuration',
  '/accounting/products-services',
  '/accounting/customers',
  '/accounting/pos-terminals',
  '/accounting/user-management',
  '/accounting/users-roles',
  '/accounting/receipt-template',
  '/accounting/sales-invoice',
  '/accounting/credit-memo',
  '/accounting/manual-invoices',
  '/accounting/offline-official-numbers',
  '/accounting/offline-reconciliation',
  '/accounting/audit-trail', // RON-364 (approved append)
  '/accounting/reports/invoices-issued-during-downtime',
  '/accounting/branch-setup',
  '/accounting/sales-invoice-official-receipt',
};

AccessFacts _facts({
  Set<String> routes = _adminRoutes,
  bool readOnly = false,
  bool firmAdmin = false,
  bool admin = true,
  String? role,
  bool client = false,
  bool concreteBranch = true,
}) => AccessFacts(
  allowedRoutes: routes,
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: firmAdmin,
  isAdmin: admin,
  workspaceRole: role,
  isClientWorkspace: client,
  hasWorkspace: true,
  concreteBranch: concreteBranch,
);

Access _access(AccessFacts facts) => Access(facts, computeCapabilities(facts));

void main() {
  group('capability keys = the DOMAIN-MODEL table', () {
    final table = File('../../docs/DOMAIN-MODEL.md').readAsStringSync();
    final section = table.substring(
      table.indexOf('## Permission-key convention'),
      table.indexOf('## Entities and relationships'),
    );
    final documented = RegExp(
      r'^\| `([a-z]+\.[a-z]+\.[a-z]+)` \|',
      multiLine: true,
    ).allMatches(section).map((m) => m.group(1)!).toSet();

    test('every documented key, and no other, is in capabilities.dart', () {
      expect(documented, isNotEmpty);
      expect(Capability.all, documented);
    });

    test(
      // COL-1: collections are no longer gated (was "every key but collections").
      'a business administrator in a concrete branch gets every key',
      () {
        final keys = computeCapabilities(_facts());
        expect(
          keys,
          Capability.all.difference({Capability.workspaceCompanySwitch}),
        );
      },
    );

    test(
      'a read-only workspace keeps every view key and loses every write',
      () {
        final keys = computeCapabilities(
          _facts(readOnly: true, admin: false, role: 'viewer', client: true),
        );
        expect(
          keys,
          containsAll([
            Capability.dashboardReportView,
            Capability.invoiceRegisterView,
            Capability.creditMemoView,
            Capability.downtimeReportView,
          ]),
        );
        for (final write in [
          Capability.invoiceDraftWrite,
          Capability.invoicePostWrite,
          Capability.invoiceDocumentRetry,
          Capability.invoiceDeliverySend,
          Capability.creditMemoRequest,
          Capability.creditRefundManage,
          Capability.setupCompanyManage,
          Capability.setupBranchManage,
          Capability.setupUserManage,
          Capability.downtimePaperRecord,
        ]) {
          expect(keys, isNot(contains(write)), reason: write);
        }
      },
    );

    test(
      '"All branches" cannot draft or post, but can retry documents (P04)',
      () {
        final keys = computeCapabilities(_facts(concreteBranch: false));
        expect(keys, isNot(contains(Capability.invoiceDraftWrite)));
        expect(keys, isNot(contains(Capability.invoicePostWrite)));
        expect(keys, contains(Capability.invoiceDocumentRetry));
      },
    );

    test('company switching needs a firm administrator; the chooser page is '
        'always reachable, as on the web', () {
      expect(
        computeCapabilities(_facts(firmAdmin: true)),
        contains(Capability.workspaceCompanySwitch),
      );
      expect(
        computeCapabilities(_facts(firmAdmin: false)),
        isNot(contains(Capability.workspaceCompanySwitch)),
      );
    });

    test(
      'user management and branches need administrator authority, not just a grant',
      () {
        final staff = computeCapabilities(_facts(admin: false));
        expect(staff, isNot(contains(Capability.setupUserManage)));
        expect(staff, isNot(contains(Capability.setupBranchManage)));
        expect(staff, contains(Capability.setupCustomerManage));
        final clientAdmin = computeCapabilities(
          _facts(admin: false, client: true, role: 'administrator'),
        );
        expect(clientAdmin, contains(Capability.setupUserManage));
      },
    );

    // COL-1 replaces "collections stay gated whatever the grants": the key
    // follows the server's rule for `POST /payments`.
    test('collections need invoice write authority in a concrete branch', () {
      expect(
        computeCapabilities(_facts()),
        contains(Capability.collectionPaymentRecord),
      );
      expect(
        computeCapabilities(_facts(routes: {'/accounting/payments'})),
        isNot(contains(Capability.collectionPaymentRecord)),
      );
    });
  });

  test(
    'the repository reads route-access and the session for the workspace',
    () async {
      final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
        ..httpClientAdapter = _StubAdapter((options) async {
          if (options.uri.path.endsWith('route-access')) {
            return _json({
              'userId': 'u1',
              'allowedRoutes': ['/dashboard', '/accounting/sales-invoice'],
              'restrictedRedirectPath': '/dashboard',
            });
          }
          expect(options.uri.queryParameters['disableRefresh'], 'true');
          return _json({
            'session': {'token': 't'},
            'user': {
              'id': 'u1',
              'name': 'Viewer',
              'email': 'v@x.test',
              'isReadOnlyWorkspace': true,
              'workspaceRole': 'viewer',
              'isClientWorkspace': true,
            },
          });
        });
      final access = await AccessRepository(dio).load(
        const Workspace(
          userId: 'u1',
          companyId: 'c1',
          companyName: 'Client',
          branchId: null,
          branchName: 'All branches',
          canSwitchCompany: false,
          canSwitchBranch: false,
        ),
      );
      expect(access.readOnly, isTrue);
      expect(access.facts.concreteBranch, isFalse);
      expect(access.can(Capability.invoiceRegisterView), isTrue);
      // CRD-1: the invoice grant opens credit memos, as on the server.
      expect(access.can(Capability.creditMemoView), isTrue);
      expect(access.can(Capability.invoiceDocumentRetry), isFalse);
    },
  );

  group('destinations', () {
    // RON-416
    test('a tab shows only with its *.view key; Setup is always there', () {
      final dashboardOnly = _access(
        _facts(routes: {'/dashboard'}, admin: false),
      );
      expect(
        shellDestinations
            .where(
              (d) =>
                  d.group == DestinationGroup.tab && d.visible(dashboardOnly),
            )
            .map((d) => d.id),
        ['dashboard'],
      );
      expect(firstVisibleTab(dashboardOnly), '/dashboard');
      expect(
        firstVisibleTab(_access(_facts(routes: {}, admin: false))),
        '/more',
      );
    });

    test('the eight setup destinations follow the approved navigation', () {
      expect(
        shellDestinations
            .where((d) => d.group == DestinationGroup.setup)
            .map((d) => d.label),
        [
          'Company Profile',
          'Invoice Setup',
          'Tax Settings',
          'Branch & Numbering',
          // RON-416: Terminals is found by search only.
          'Customers',
          'Products and Services',
          'User Management',
          'Taxpayer Data Export', // SET-17 (approved append)
          // RON-416: the audit trail (RON-364) is a tab.
          'Client Workspaces', // RON-320 (approved append)
          'Onboarding Applications', // RON-321 (approved append)
          'Operations Report', // RON-322 (approved append)
          'Incident Reports', // RON-322 (approved append)
          'Release Log', // RON-322 (approved append)
        ],
      );
    });

    test('an action is enabled, disabled with a reason, or hidden', () {
      expect(
        actionAvailability(_access(_facts()), Capability.invoiceDraftWrite),
        ActionAvailability.enabled,
      );
      expect(
        actionAvailability(
          _access(_facts(readOnly: true)),
          Capability.invoiceDraftWrite,
        ),
        ActionAvailability.readOnly,
      );
      expect(
        actionAvailability(
          _access(_facts(routes: {'/dashboard'})),
          Capability.invoiceDraftWrite,
        ),
        ActionAvailability.hidden,
      );
      expect(
        actionAvailability(
          _access(_facts(concreteBranch: false)),
          Capability.invoicePostWrite,
        ),
        ActionAvailability.allBranches,
      );
      expect(
        actionAvailability(
          _access(_facts(concreteBranch: false, readOnly: true)),
          Capability.invoiceDraftWrite,
        ),
        ActionAvailability.readOnly,
        reason: 'read-only is the stronger reason',
      );
    });
  });

  test('server failures map to the P11 states by status, not text', () {
    DioException failure(DioExceptionType type, [int? status]) => DioException(
      type: type,
      requestOptions: RequestOptions(path: '/x'),
      response: status == null
          ? null
          : Response(
              requestOptions: RequestOptions(path: '/x'),
              statusCode: status,
            ),
    );
    expect(
      viewStateForError(failure(DioExceptionType.badResponse, 403)),
      ViewState.denied,
    );
    expect(
      viewStateForError(failure(DioExceptionType.badResponse, 500)),
      ViewState.failed,
    );
    expect(
      viewStateForError(failure(DioExceptionType.connectionError)),
      ViewState.offline,
    );
    expect(
      viewStateForError(failure(DioExceptionType.receiveTimeout)),
      ViewState.offline,
    );
  });

  group('shell', () {
    late Access current;
    late ProviderContainer container;
    late GoRouter router;

    Future<void> pump(
      WidgetTester tester,
      Access initial,
      String location, {
      bool canSwitch = false,
    }) async {
      current = initial;
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      container = ProviderContainer(
        overrides: [
          accessProvider.overrideWith((ref) async => current),
          sharedPreferencesProvider.overrideWithValue(prefs),
          currentWorkspaceProvider.overrideWithValue(
            Workspace(
              userId: 'u1',
              companyId: 'c1',
              companyName: 'North Trading Demo',
              branchId: 3,
              branchName: 'North Branch',
              canSwitchCompany: canSwitch,
              canSwitchBranch: canSwitch,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);
      router = GoRouter(
        initialLocation: location,
        routes: [
          ShellRoute(
            builder: (context, state, child) => AppShell(child: child),
            routes: [
              GoRoute(
                path: '/',
                builder: (context, state) => const ShellHome(),
              ),
              GoRoute(
                path: '/more',
                builder: (context, state) => const MoreScreen(),
              ),
              for (final destination in shellDestinations)
                GoRoute(
                  path: destination.path,
                  builder: (context, state) => DestinationPage(destination),
                ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();
    }

    Finder tab(String label) => find.descendant(
      of: find.byType(NavigationBar),
      matching: find.text(label),
    );

    testWidgets('shows only allowed tabs and starts on the first', (
      tester,
    ) async {
      await pump(
        tester,
        _access(
          _facts(
            routes: {'/dashboard', '/accounting/sales-invoice'},
            admin: false,
          ),
        ),
        '/',
      );
      expect(tab('Dashboard'), findsOneWidget);
      expect(tab('Invoices'), findsOneWidget);
      // CRD-1: the invoice grant opens Credit Memos, as on the server.
      expect(tab('Credit Memos'), findsOneWidget);
      expect(tab('Setup'), findsOneWidget); // RON-416
      expect(router.routeInformationProvider.value.uri.path, '/dashboard');
    });

    testWidgets('a deep link to a hidden destination shows the denied state', (
      tester,
    ) async {
      await pump(
        tester,
        _access(_facts(routes: {'/dashboard'}, admin: false)),
        '/credit-memos',
      );
      expect(find.text('You don’t have access'), findsOneWidget);
      expect(find.text('New credit memo'), findsNothing); // RON-415
    });

    testWidgets('a read-only workspace disables actions and says why', (
      tester,
    ) async {
      await pump(tester, _access(_facts(readOnly: true)), '/invoices');
      final button = tester.widget<FilledButton>(
        find.ancestor(
          of: find.text('New invoice'),
          matching: find.byType(FilledButton),
        ),
      );
      expect(button.onPressed, isNull);
      // UX-021: Post invoice is in the title's ⋯ menu.
      await tester.tap(find.byTooltip('More actions'));
      await tester.pumpAndSettle();
      final post = tester.widget<PopupMenuItem<String>>(
        find.ancestor(
          of: find.text('Post invoice'),
          matching: find.byType(PopupMenuItem<String>),
        ),
      );
      expect(post.enabled, isFalse);
      // One reason under the button, one under the menu item.
      expect(find.text(readOnlyReason), findsNWidgets(2));
    });

    testWidgets('"All branches" disables create and post and says why (P04)', (
      tester,
    ) async {
      await pump(tester, _access(_facts(concreteBranch: false)), '/invoices');
      final button = tester.widget<FilledButton>(
        find.ancestor(
          of: find.text('New invoice'),
          matching: find.byType(FilledButton),
        ),
      );
      expect(button.onPressed, isNull);
      // UX-021: Post invoice is in the title's ⋯ menu.
      await tester.tap(find.byTooltip('More actions'));
      await tester.pumpAndSettle();
      final post = tester.widget<PopupMenuItem<String>>(
        find.ancestor(
          of: find.text('Post invoice'),
          matching: find.byType(PopupMenuItem<String>),
        ),
      );
      expect(post.enabled, isFalse);
      expect(find.text(allBranchesReason), findsNWidgets(2));
      expect(find.text(readOnlyReason), findsNothing);
    });

    // RON-416
    testWidgets('Setup lists only allowed setup and offline destinations', (
      tester,
    ) async {
      await pump(
        tester,
        _access(
          _facts(routes: {'/dashboard', '/accounting/customers'}, admin: false),
        ),
        '/more',
      );
      expect(find.text('Customers'), findsOneWidget);
      expect(find.text('User Management'), findsNothing);
      expect(find.text('Downtime Report'), findsNothing);
      // SUP-1 (owner decision 2026-12-14): Support sits above About, so
      // Sign out, still the last row, is scrolled to first.
      await tester.scrollUntilVisible(
        find.text('Sign out'),
        300,
        scrollable: find.byType(Scrollable).last,
      );
      expect(find.text('Sign out'), findsOneWidget);
    });

    testWidgets('screen readers get the workspace banner and its switch '
        '(WSP-1)', (tester) async {
      final semantics = tester.ensureSemantics();
      await pump(
        tester,
        _access(_facts(firmAdmin: true)),
        '/dashboard',
        canSwitch: true,
      );
      // The live semantics tree, as TalkBack and VoiceOver read it.
      expect(
        find.semantics.byLabel('Workspace: North Trading Demo, North Branch'),
        findsOne,
      );
      expect(
        tester.getSemantics(
          find.widgetWithIcon(IconButton, LucideIcons.chevronsUpDown),
        ),
        matchesSemantics(
          tooltip: 'Switch workspace',
          isButton: true,
          hasEnabledState: true,
          isEnabled: true,
          isFocusable: true,
          hasTapAction: true,
          hasFocusAction: true,
        ),
      );
      // The page below stays readable too.
      expect(find.semantics.byLabel('Dashboard'), findsWidgets);
      semantics.dispose();
    });

    testWidgets('the switch works from the keyboard: Tab reaches it, Enter '
        'opens the switcher, Escape closes it (WSP-1)', (tester) async {
      await pump(
        tester,
        _access(_facts(firmAdmin: true)),
        '/dashboard',
        canSwitch: true,
      );
      final switchButton = find.widgetWithIcon(
        IconButton,
        LucideIcons.chevronsUpDown,
      );
      var reached = false;
      for (var i = 0; i < 20 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        reached =
            focused != null &&
            find
                .descendant(
                  of: find.byElementPredicate((e) => identical(e, focused)),
                  matching: find.byIcon(LucideIcons.chevronsUpDown),
                )
                .evaluate()
                .isNotEmpty;
      }
      expect(reached, isTrue, reason: 'Tab reaches Switch');
      expect(switchButton, findsOneWidget);

      // Onward to the tabs, then Shift-Tab comes back.
      bool focusIn(Finder area) {
        final focused = FocusManager.instance.primaryFocus?.context;
        return focused != null &&
            find
                .ancestor(
                  of: find.byElementPredicate((e) => identical(e, focused)),
                  matching: area,
                )
                .evaluate()
                .isNotEmpty;
      }

      var tabs = 0;
      while (!focusIn(find.byType(NavigationBar)) && tabs < 20) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        tabs++;
      }
      expect(focusIn(find.byType(NavigationBar)), isTrue);
      for (var i = 0; i < tabs; i++) {
        await tester.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
        await tester.pump();
      }
      expect(focusIn(switchButton), isTrue, reason: 'Shift-Tab returns');
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pump();
      expect(find.byType(BottomSheet), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(find.byType(BottomSheet), findsNothing);
    });

    testWidgets('losing a grant on refresh leaves the destination', (
      tester,
    ) async {
      await pump(tester, _access(_facts()), '/credit-memos');
      expect(find.text('New credit memo'), findsOneWidget); // RON-415

      // CRD-1: Credit Memos follows the invoice grants.
      current = _access(_facts(routes: {'/dashboard'}));
      container.invalidate(accessProvider);
      await tester.pumpAndSettle();

      expect(router.routeInformationProvider.value.uri.path, '/dashboard');
      expect(
        find.text('You no longer have access to Credit Memos.'),
        findsOneWidget,
      );
      expect(tab('Credit Memos'), findsNothing);
    });
  });

  testWidgets('every P11 state renders as an announced message', (
    tester,
  ) async {
    for (final state in ViewState.values) {
      await tester.pumpWidget(
        MaterialApp(home: Scaffold(body: StateView(state))),
      );
      if (state == ViewState.loading) {
        final spinner = tester.widget<CircularProgressIndicator>(
          find.byType(CircularProgressIndicator),
        );
        expect(spinner.semanticsLabel, 'Loading');
      } else {
        expect(
          find.text(StateView.defaults(state).title),
          findsOneWidget,
          reason: state.name,
        );
      }
    }
  });
}
