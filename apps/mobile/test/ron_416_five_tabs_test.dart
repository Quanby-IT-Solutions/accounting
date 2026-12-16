// RON-416: the five tabs (Dashboard, Invoices, Credit Memos, Audit Trail,
// Setup) and the Setup tab that replaces More. Runs on the app's own router.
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
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_navigation_rail.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/navigation/shell/floating_pill_nav.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/accounting_audit/presentation/accounting_audit_screen.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/page_tour/presentation/workspace_tour.dart';
import 'package:mobile/features/search/data/global_search.dart';
import 'package:mobile/features/support/presentation/service_notices_screen.dart';
import 'package:mobile/features/support/presentation/support_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _tabs = ['Dashboard', 'Invoices', 'Credit Memos', 'Audit Trail', 'Setup'];

const _setupItems = [
  'Company Profile',
  'Invoice Setup',
  'Tax Settings',
  'Branch & Numbering',
  'Customers',
  'Products and Services',
  'User Management',
  'Taxpayer Data Export',
];

const _auditGrant = '/accounting/audit-trail';

const _ownerRoutes = {
  '/dashboard',
  '/account',
  '/accounting/sales-invoice',
  '/accounting/credit-memo',
  _auditGrant,
  GrantRoutes.companyProfile,
  GrantRoutes.invoiceSetup,
  GrantRoutes.taxConfiguration,
  GrantRoutes.posTerminals,
  GrantRoutes.customers,
  GrantRoutes.productsServices,
  GrantRoutes.userManagement,
  '/accounting/offline-reconciliation',
};

Access _access({Set<String> routes = _ownerRoutes, bool admin = true}) {
  final facts = AccessFacts(
    allowedRoutes: routes,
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

class _Server implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    Object? body = const <Object?>[];
    if (path.endsWith('/accounting-audit-entries')) {
      body = {
        'rows': [
          {
            'id': 1,
            'userName': 'Ana Cruz',
            'action': 'post',
            'module': 'sales-invoice',
            'entityName': 'sales_invoice',
            'entityId': '41',
            'activity': 'Invoice posted',
            'reference': '0000041',
            'createdAt': '2026-12-10T17:30:00.000Z',
            'origin': 'audit_log',
            'sourceInvoiceId': 41,
          },
        ],
        'total': 1,
        'truncated': false,
      };
    } else if (path.endsWith('/support-tickets')) {
      body = {
        'tickets': <Object?>[],
        'nextCursor': null,
        'contacts': <String, Object?>{},
        'canSubmit': true,
        'canResolve': false,
        'canEditContacts': false,
      };
    } else if (path.endsWith('/service-notices')) {
      body = {'entries': <Object?>[], 'nextCursor': null, 'canPublish': false};
    } else if (path.endsWith('/setup/state')) {
      body = {
        'companyId': 'c1',
        'isComplete': true,
        'onboardingFinished': true,
        'requirements': const <String, Object?>{},
        'setupSteps': const {'company': true, 'tax': true, 'template': true},
        'skippedSteps': const <Object?>[],
      };
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Nothing saved on this phone.
class _Cache implements WorkspaceCacheStore {
  @override
  Future<Object?> read(CacheContext context, String resource) async => null;

  @override
  Future<bool> write(
    CacheContext context,
    String resource,
    Object? payload, {
    DateTime? expiresAt,
  }) async => false;

  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnimplementedError();
}

class _NoSync extends OfflineSync {
  @override
  Future<void> run() async {}
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

class _Auth extends AuthState {
  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {'id': 'u1', 'name': 'Sam Staff', 'email': 's@x.test'},
  });
}

class _Workspaces extends WorkspaceController {
  @override
  Future<WorkspaceStep> build() async => const WorkspaceReady(
    Workspace(
      userId: 'u1',
      companyId: 'c1',
      companyName: 'Example Trading',
      branchId: 1,
      branchName: 'Head Office',
      canSwitchCompany: false,
      canSwitchBranch: false,
    ),
  );
}

const _phone = Size(360, 640);
const _tall = Size(390, 2400);

Future<GoRouter> _pump(
  WidgetTester tester,
  String path, {
  Access? access,
  Size size = _phone,
  double textScale = 1,
  Brightness brightness = Brightness.light,
  List<QueuedWrite> queued = const [],
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  SharedPreferences.setMockInitialValues({});
  final prefs = await SharedPreferences.getInstance();
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = _Server(),
      ),
      authStateProvider.overrideWith(_Auth.new),
      workspaceControllerProvider.overrideWith(_Workspaces.new),
      accessProvider.overrideWith((ref) async => access ?? _access()),
      resumeRevalidationProvider.overrideWith(_Idle.new),
      sharedPreferencesProvider.overrideWithValue(prefs),
      workspaceCacheStoreProvider.overrideWithValue(_Cache()),
      offlineSyncProvider.overrideWith(_NoSync.new),
      queuedWritesProvider.overrideWith((ref) async => queued),
      offlineLeaseProvider.overrideWith((ref) async => const LeaseCheck(null)),
      offlineCustomersProvider.overrideWith((ref) async => const []),
      offlineCustomersRefreshProvider.overrideWith((ref) async {}),
      offlineDraftsProvider.overrideWith((ref) async => const []),
    ],
  );
  addTearDown(container.dispose);
  addTearDown(() => tester.pumpWidget(const SizedBox()));
  final router = container.read(appRouterProvider);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp.router(
        routerConfig: router,
        theme: brightness == Brightness.dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pump(const Duration(seconds: 1));
  router.go(path);
  await _settle(tester);
  return router;
}

/// Some pages show a spinner that never ends, so this is not
/// `pumpAndSettle`.
Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

String _location(GoRouter router) =>
    router.routerDelegate.currentConfiguration.uri.path;

List<String> _barLabels(WidgetTester tester) => [
  for (final tab in tester.widgetList<NavigationDestination>(
    find.byType(NavigationDestination),
  ))
    tab.label,
];

Finder _tab(String label) =>
    find.descendant(of: find.byType(NavigationBar), matching: find.text(label));

void main() {
  setUpAll(() async {
    for (final (family, files) in [
      ('Inter', ['Regular', 'Medium', 'SemiBold', 'Bold']),
      ('Parkinsans', ['Bold']),
    ]) {
      final loader = FontLoader(family);
      for (final weight in files) {
        loader.addFont(
          File(
            'assets/fonts/$family-$weight.ttf',
          ).readAsBytes().then(ByteData.sublistView),
        );
      }
      await loader.load();
    }
  });

  group('tabs', () {
    testWidgets('a business owner sees the five tabs', (tester) async {
      await _pump(tester, '/dashboard');
      expect(_barLabels(tester), _tabs);
    });

    testWidgets('no audit grant: no Audit Trail tab; Setup always shows', (
      tester,
    ) async {
      await _pump(
        tester,
        '/dashboard',
        access: _access(routes: {'/dashboard'}, admin: false),
      );
      expect(_barLabels(tester), ['Dashboard', 'Setup']);
    });

    testWidgets('the offline grant alone never shows the Audit Trail tab', (
      tester,
    ) async {
      await _pump(
        tester,
        '/dashboard',
        access: _access(
          routes: {'/dashboard', '/accounting/offline-reconciliation'},
        ),
      );
      expect(_barLabels(tester), isNot(contains('Audit Trail')));
    });

    testWidgets('the side rail has the same five', (tester) async {
      await _pump(tester, '/dashboard', size: const Size(800, 1280));
      for (final label in _tabs) {
        expect(
          find.descendant(
            of: find.byType(AppNavigationRail),
            matching: find.text(label),
          ),
          findsOneWidget,
          reason: label,
        );
      }
    });

    for (final brightness in Brightness.values) {
      for (final (size, scale) in const [
        (_phone, 1.0),
        (_phone, 2.0),
        (Size(320, 640), 2.0),
        (Size(393, 852), 1.0),
        (Size(412, 915), 1.0),
        (Size(430, 932), 1.0),
        (Size(430, 932), 1.3),
      ]) {
        testWidgets('every label is whole at ${size.width.toInt()} px, '
            '${scale}x text, ${brightness.name}', (tester) async {
          await _pump(
            tester,
            '/more/accounting-audit',
            size: size,
            textScale: scale,
            brightness: brightness,
          );
          expect(tester.takeException(), isNull);
          final bar = tester.getRect(find.byType(NavigationBar));
          final icons = <double>{};
          for (final label in _tabs) {
            final text = tester.renderObject<RenderParagraph>(_tab(label));
            // The longest word fits its line: no word is broken in two.
            expect(
              text.getMinIntrinsicWidth(double.infinity),
              lessThanOrEqualTo(text.size.width + 0.01),
              reason: label,
            );
            expect(text.didExceedMaxLines, isFalse, reason: label);
            final cell = tester.getRect(
              find.ancestor(
                of: _tab(label),
                matching: find.byType(NavigationDestination),
              ),
            );
            final rect = tester.getRect(_tab(label));
            expect(rect.left, greaterThanOrEqualTo(cell.left), reason: label);
            expect(rect.right, lessThanOrEqualTo(cell.right), reason: label);
            expect(rect.bottom, lessThanOrEqualTo(bar.bottom), reason: label);
            expect(cell.width, greaterThanOrEqualTo(48));
            expect(cell.height, greaterThanOrEqualTo(48));
            icons.add(
              tester
                  .getCenter(
                    find.descendant(
                      of: find.ancestor(
                        of: _tab(label),
                        matching: find.byType(NavigationDestination),
                      ),
                      matching: find.byType(Icon),
                    ),
                  )
                  .dy
                  .roundToDouble(),
            );
          }
          // One- and two-line labels keep their icons in one line.
          expect(icons, hasLength(1));
        });
      }
    }

    testWidgets('screen readers hear the tab, its place and that it is '
        'selected', (tester) async {
      final semantics = tester.ensureSemantics();
      await _pump(tester, '/more/accounting-audit');
      expect(
        tester.getSemantics(_tab('Audit Trail')),
        isSemantics(
          label: 'Audit Trail\nTab 4 of 5',
          isSelected: true,
          isButton: true,
          hasTapAction: true,
        ),
      );
      semantics.dispose();
    });
  });

  group('Audit Trail', () {
    testWidgets('one tap opens it as a tab root, with the reference of each '
        'entry and the outputs', (tester) async {
      final router = await _pump(tester, '/dashboard');
      await tester.tap(_tab('Audit Trail'));
      await _settle(tester);
      expect(_location(router), accountingAuditPath);
      expect(find.byType(AccountingAuditScreen), findsOneWidget);
      expect(find.byType(BackButton), findsNothing);
      expect(
        tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
        3,
      );
      for (final output in ['Export CSV', 'Print', 'Save as PDF']) {
        expect(find.text(output), findsOneWidget, reason: output);
      }
      await tester.scrollUntilVisible(
        find.text('Invoice posted'),
        100,
        scrollable: find
            .descendant(
              of: find.byType(AccountingAuditScreen),
              matching: find.byType(Scrollable),
            )
            .first,
      );
      expect(find.textContaining('0000041'), findsOneWidget);
    });

    testWidgets('an entry keeps the tab lit; Back returns to the list, then '
        'to the first tab', (tester) async {
      final router = await _pump(
        tester,
        '/more/accounting-audit',
        size: const Size(390, 1200),
      );
      await tester.tap(find.text('Invoice posted'));
      await _settle(tester);
      expect(_location(router), startsWith('$accountingAuditPath/'));
      expect(find.byType(AccountingAuditEntryScreen), findsOneWidget);
      expect(
        tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
        3,
      );
      await tester.tap(find.byType(BackButton));
      await _settle(tester);
      expect(_location(router), accountingAuditPath);
      await tester.binding.handlePopRoute();
      await _settle(tester);
      expect(_location(router), '/dashboard');
    });

    testWidgets('a link without the grant shows denied', (tester) async {
      await _pump(
        tester,
        '/more/accounting-audit',
        access: _access(routes: {'/dashboard'}, admin: false),
      );
      expect(
        tester.widget<StateView>(find.byType(StateView)).state,
        ViewState.denied,
      );
    });
  });

  group('Setup', () {
    testWidgets('a business owner sees the eight items, in order, then '
        'Account, Support, About and Sign out', (tester) async {
      await _pump(tester, '/more', size: _tall);
      double top(String text) =>
          tester.getTopLeft(find.widgetWithText(EntityRowTile, text)).dy;
      final order = [
        for (final item in _setupItems) top(item),
        tester.getTopLeft(find.text('Sam Staff')).dy,
        top('Support'),
        top('About this app'),
        top('Sign out'),
      ];
      expect(order, [...order]..sort());
      // The offline pages stay until RON-417 moves them, below the items.
      expect(top('Offline Queue'), greaterThan(top(_setupItems.last)));
      for (final gone in [
        'More',
        'Terminals',
        'Accounting Audit Trail',
        'Service Notices',
        'Products',
        'Offline',
      ]) {
        expect(find.text(gone), findsNothing, reason: gone);
      }
    });

    testWidgets('shows only what the user may open', (tester) async {
      await _pump(
        tester,
        '/more',
        size: _tall,
        access: _access(
          routes: {'/dashboard', GrantRoutes.customers},
          admin: false,
        ),
        queued: const [
          QueuedWrite(
            key: '5f0c1d1e-0000-4000-8000-000000000001',
            operation: 'customer.save',
            label: 'Customer',
            title: 'Waiting Buyer',
            method: 'POST',
            path: '/workspace-data/customers',
            body: {'name': 'Waiting Buyer'},
            companyId: 'c1',
            branch: '1',
            status: QueuedStatus.waiting,
          ),
        ],
      );
      expect(find.widgetWithText(EntityRowTile, 'Customers'), findsOneWidget);
      expect(find.text('Company Profile'), findsNothing);
      expect(find.text('User Management'), findsNothing);
      expect(find.text('Sign out'), findsOneWidget);
      // Saves waiting on this phone stay in sight of every user.
      expect(find.text('Waiting Buyer'), findsOneWidget);
    });

    for (final brightness in Brightness.values) {
      testWidgets('fits 360x640 at 200 % text, ${brightness.name}', (
        tester,
      ) async {
        await _pump(tester, '/more', textScale: 2, brightness: brightness);
        expect(tester.takeException(), isNull);
        await tester.scrollUntilVisible(
          find.text('Sign out'),
          200,
          scrollable: find
              .descendant(
                of: find.byType(MoreScreen),
                matching: find.byType(Scrollable),
              )
              .first,
        );
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('pages taken off the menu', () {
    testWidgets('Support opens Service Notices, and Back returns with what '
        'was typed', (tester) async {
      await _pump(tester, supportPath, size: const Size(390, 1600));
      await tester.enterText(
        find.widgetWithText(TextField, 'Subject'),
        'Need help',
      );
      await tester.tap(find.widgetWithText(EntityRowTile, 'Service Notices'));
      await _settle(tester);
      expect(find.byType(ServiceNoticesScreen), findsOneWidget);
      await tester.tap(find.byType(BackButton).last);
      await _settle(tester);
      expect(find.byType(SupportScreen), findsOneWidget);
      expect(find.text('Need help'), findsOneWidget);
    });

    test('search still finds every page the menu no longer lists', () {
      final pages = {for (final e in pageEntries(_access())) e.title: e};
      for (final (title, path) in [
        ('Terminals', '/more/terminals'),
        ('Service Notices', '/more/service-notices'),
        ('Downtime Records', '/more/downtime-records'),
        ('Reconciliation', '/more/reconciliation'),
        ('Offline Audit Trail', '/more/audit-trail'),
        ('Downtime Report', '/more/downtime-report'),
        ('Audit Trail', accountingAuditPath),
      ]) {
        expect(pages[title]?.path, path, reason: title);
      }
    });

    for (final (path, title) in const [
      ('/more/terminals', 'Terminals'),
      ('/more/service-notices', 'Service Notices'),
      ('/more/offline-queue', 'Offline Queue'),
      ('/more/downtime-records', 'Downtime Records'),
      ('/more/reconciliation', 'Reconciliation'),
      ('/more/audit-trail', 'Offline Audit Trail'),
      ('/more/downtime-report', 'Downtime Report'),
      ('/more/customers', 'Customers'),
      ('/more/account', 'Account'),
      ('/more/about', 'About this app'),
    ]) {
      testWidgets('the old path $path still opens, under Setup', (
        tester,
      ) async {
        final router = await _pump(tester, path);
        expect(_location(router), path);
        expect(
          find.descendant(of: find.byType(AppBar), matching: find.text(title)),
          findsOneWidget,
        );
        expect(
          tester
              .widget<FloatingPillBottomNav>(find.byType(FloatingPillBottomNav))
              .selectedIndex,
          4,
        );
        await tester.tap(find.byType(BackButton).first);
        await _settle(tester);
        expect(_location(router), '/more');
      });
    }
  });

  group('page tour', () {
    test('the audit step follows the Audit Trail tab, not the offline one', () {
      final steps = tourSteps(_access());
      final audit = steps.firstWhere((s) => s.title == 'Audit trail');
      expect(audit.target, accountingAuditPath);
      expect(
        tourSteps(
          _access(routes: {'/dashboard', '/accounting/offline-reconciliation'}),
        ).where((s) => s.title == 'Audit trail'),
        isEmpty,
      );
      for (final step in steps) {
        expect('${step.title} ${step.body}', isNot(contains('More')));
      }
    });
  });

  test('the Setup group holds the eight items, then the admin extras', () {
    expect(
      shellDestinations
          .where((d) => d.group == DestinationGroup.setup)
          .take(8)
          .map((d) => d.label),
      _setupItems,
    );
  });
}
