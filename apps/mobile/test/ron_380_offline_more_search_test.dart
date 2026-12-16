// RON-380: the Offline Queue (mockup 10), More (11) and Search (12), inside
// the app's shell, at phone and tablet sizes. What each offline row may do is
// proven by the OFF tests; this file covers the layout and what is new.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_register_screen.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/offline/presentation/offline_status.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/search/data/global_search.dart';
import 'package:mobile/features/search/presentation/global_search_screen.dart';
import 'package:mobile/features/setup/data/setup_readiness.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/display/quick_action.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _phone = Size(360, 640);
const _medium = Size(600, 960);
const _tablet = Size(800, 1280);
const _wide = Size(1280, 800);

/// Every size the ticket names, with its text scale.
const _layouts = [
  (_phone, 1.0),
  (_phone, 2.0),
  (_medium, 1.0),
  (_tablet, 1.0),
  (_wide, 1.0),
];

Workspace _workspace(String company, {int? branch = 1}) => Workspace(
  userId: 'u1',
  companyId: company,
  companyName: 'North Trading Demo',
  branchId: branch,
  branchName: branch == null ? 'All branches' : 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access([
  Set<String> routes = const {
    '/dashboard',
    '/accounting/sales-invoice',
    '/accounting/customers',
    '/accounting/products-services',
    '/accounting/company-profile',
    '/account',
  },
]) {
  final facts = AccessFacts(
    allowedRoutes: routes,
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

/// RON-417: no Invoices tab.
const _noInvoices = {
  '/dashboard',
  '/accounting/customers',
  '/accounting/products-services',
  '/account',
};

OfflineDraft _draft(int id, String status, {String? error}) => OfflineDraft(
  id: id,
  env: 'test',
  userId: 'u1',
  companyId: 'c1',
  branchId: '1',
  offReference: 'OFF-20261211-0000000$id',
  operationUuid: 'uuid-$id',
  capturedAtDevice: DateTime.utc(2026, 12, 11, 2, id).millisecondsSinceEpoch,
  payloadJson: jsonEncode({
    'customerId': 7,
    'lineItems': [
      {'description': 'Coffee', 'quantity': '2', 'unitPrice': '150.00'},
    ],
  }),
  payloadHash: 'hash-$id',
  status: status,
  serverRecordId: status == 'synced' ? '4$id' : null,
  serverSerial: status == 'synced' ? 'R-4$id' : null,
  lastError: error,
);

final _drafts = [
  _draft(1, 'captured'),
  _draft(2, 'failed', error: 'The server refused this draft.'),
  _draft(3, 'unconfirmed', error: 'No answer from the server yet.'),
  _draft(4, 'synced'),
];

class _Server implements HttpClientAdapter {
  final paths = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path.replaceFirst('/api/v1', '');
    paths.add(path);
    final body = switch (path) {
      '/workspace-data/customers' => {
        'records': [
          {'id': '1', 'customerNo': 'CUST-7', 'name': 'North Buyer'},
        ],
      },
      '/workspace-data/products-services' => {
        'records': [
          {'id': '2', 'sku': 'SKU-1', 'name': 'North Widget'},
        ],
      },
      _ => {
        'ready': true,
        'canWrite': false,
        'actorBranchId': null,
        'branches': const <Object?>[],
      },
    };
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

/// The cache's rows in memory, apart by company and branch as the real one
/// keeps them (`workspace_cache_test.dart` proves the real one's purge).
class _Cache implements WorkspaceCacheStore {
  final rows = <String, Object?>{};

  String _key(CacheContext c, String resource) =>
      '${c.userId}/${c.companyId}/${c.branch}/$resource';

  @override
  Future<Object?> read(CacheContext context, String resource) async =>
      rows[_key(context, resource)];

  @override
  Future<bool> write(
    CacheContext context,
    String resource,
    Object? payload, {
    DateTime? expiresAt,
  }) async {
    rows[_key(context, resource)] = payload;
    return true;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnimplementedError();
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

class _Harness {
  late GoRouter router;
  late ProviderContainer container;
  final server = _Server();
  final cache = _Cache();
}

Future<_Harness> _pump(
  WidgetTester tester,
  String start, {
  Size size = _phone,
  double textScale = 1,
  bool dark = false,
  bool ready = true,
  List<OfflineDraft>? drafts,
  Workspace? workspace,
  Access? access,
  _Cache? cache,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  SharedPreferences.setMockInitialValues({});
  final prefs = await SharedPreferences.getInstance();
  final h = _Harness();
  final ws = workspace ?? _workspace('c1');
  h.container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = h.server,
      ),
      accessProvider.overrideWith((ref) async => access ?? _access()),
      currentWorkspaceProvider.overrideWithValue(ws),
      currentUserProvider.overrideWithValue(
        const UserModel(
          id: 'u1',
          name: 'Sam Staff',
          email: 'sam.staff.with.a.long.address@example.com',
        ),
      ),
      resumeRevalidationProvider.overrideWith(_Idle.new),
      sharedPreferencesProvider.overrideWithValue(prefs),
      workspaceCacheStoreProvider.overrideWithValue(cache ?? h.cache),
      setupReadinessProvider.overrideWith(
        (ref) async => const SetupReadiness(
          ready: true,
          onboardingFinished: true,
          steps: {},
        ),
      ),
      offlineLeaseProvider.overrideWith(
        (ref) async => LeaseCheck(
          ready
              ? PreparedSnapshot(
                  id: 1,
                  env: 'test',
                  userId: 'u1',
                  companyId: 'c1',
                  branchId: '1',
                  revision: 3,
                  leaseExpiresAt: DateTime.utc(2026, 12, 12, 2),
                  snapshotJson: jsonEncode({'name': 'Staff'}),
                )
              : null,
        ),
      ),
      offlineCaptureReadyProvider.overrideWithValue(ready),
      offlineCustomersProvider.overrideWith(
        (ref) async => const [
          OfflineCustomer(id: 7, name: 'Walk-in Customer', walkIn: true),
        ],
      ),
      offlineCustomersRefreshProvider.overrideWith((ref) async {}),
      offlineDraftsProvider.overrideWith((ref) async => drafts ?? _drafts),
    ],
  );
  addTearDown(h.container.dispose);
  // Signed in already, as after the app's own session check.
  h.container.listen(currentUserProvider, (_, _) {});
  final queue = shellDestinations.firstWhere((d) => d.id == 'offline-queue');
  h.router = GoRouter(
    initialLocation: start,
    routes: [
      GoRoute(
        path: searchRoute,
        builder: (_, _) => const CentredPage(child: GlobalSearchScreen()),
      ),
      ShellRoute(
        builder: (_, _, child) => AppShell(sideRail: true, child: child),
        routes: [
          GoRoute(
            path: '/invoices',
            builder: (context, state) => Consumer(
              builder: (context, ref, _) => Text(
                'Register: ${ref.watch(invoiceRegisterFiltersProvider).search}',
              ),
            ),
          ),
          GoRoute(
            path: '/register',
            builder: (_, _) => const InvoiceRegisterScreen(),
          ),
          GoRoute(
            path: '/more',
            builder: (_, _) => const MoreScreen(),
            routes: [
              GoRoute(
                path: 'offline-queue',
                builder: (_, _) => OfflineQueueScreen(queue),
                routes: [
                  for (final child in ['prepare', 'new'])
                    GoRoute(path: child, builder: (_, _) => Text('At $child')),
                ],
              ),
              for (final other in ['customers', 'products-services', 'support'])
                GoRoute(path: other, builder: (_, _) => Text('At $other')),
            ],
          ),
        ],
      ),
    ],
  );
  addTearDown(h.router.dispose);
  addTearDown(() => tester.pumpWidget(const SizedBox()));
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: h.container,
      child: MaterialApp.router(
        debugShowCheckedModeBanner: false,
        routerConfig: h.router,
        theme: dark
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
  for (var i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 300));
  }
  return h;
}

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 300));
  }
}

/// Scrolls the page to its end, so every row is laid out once.
Future<void> _toEnd(WidgetTester tester) async {
  final list = find.byType(ListView).first;
  for (var i = 0; i < 12; i++) {
    await tester.drag(list, const Offset(0, -400), warnIfMissed: false);
    await tester.pump(const Duration(milliseconds: 100));
    expect(tester.takeException(), isNull);
  }
}

void main() {
  group('no overflow, targets labelled and 48 dp', () {
    for (final (size, scale) in _layouts) {
      for (final dark in [false, true]) {
        final name =
            '${size.width.toInt()}x${size.height.toInt()} at '
            '${(scale * 100).toInt()} %, ${dark ? 'dark' : 'light'}';
        for (final route in ['/more/offline-queue', '/more']) {
          testWidgets('$route, $name', (tester) async {
            final handle = tester.ensureSemantics();
            await _pump(
              tester,
              route,
              size: size,
              textScale: scale,
              dark: dark,
            );
            expect(tester.takeException(), isNull);
            await expectLater(
              tester,
              meetsGuideline(androidTapTargetGuideline),
            );
            await expectLater(
              tester,
              meetsGuideline(labeledTapTargetGuideline),
            );
            await _toEnd(tester);
            handle.dispose();
          });
        }
        testWidgets('search with the keyboard up, $name', (tester) async {
          final handle = tester.ensureSemantics();
          await _pump(
            tester,
            searchRoute,
            size: size,
            textScale: scale,
            dark: dark,
          );
          tester.view.viewInsets = FakeViewPadding(bottom: size.height * 0.42);
          await tester.enterText(find.byType(TextField), 'north');
          await _settle(tester);
          expect(tester.takeException(), isNull);
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          await _toEnd(tester);
          handle.dispose();
        });
      }
    }
  });

  group('Offline Queue', () {
    testWidgets('the counts, the main action and the list, in that order', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await _pump(tester, '/more/offline-queue', size: const Size(390, 1600));
      expect(find.bySemanticsLabel('Waiting, 2'), findsOneWidget);
      expect(find.bySemanticsLabel('Failed, 1'), findsOneWidget);
      expect(find.bySemanticsLabel('Synced, 1'), findsOneWidget);
      double top(Finder f) => tester.getTopLeft(f).dy;
      final sync = find.widgetWithText(QuickAction, 'Sync now (2)');
      expect(
        top(find.byType(OfflineStatusCard)),
        lessThan(top(find.byType(OfflineCountCards))),
      );
      expect(top(find.byType(OfflineCountCards)), lessThan(top(sync)));
      expect(top(sync), lessThan(top(find.text('Offline drafts'))));
      // At the page's right edge, opposite the label.
      expect(
        tester.getTopRight(find.text('Drafts only · not issued')).dx,
        closeTo(390 - 16 - 4, 1),
      );
      // As wide as the page, and the screen's control height.
      expect(tester.getSize(sync), const Size(390 - 32, 56));
      handle.dispose();
    });

    testWidgets('Details opens the preparation while the phone prepares '
        'itself', (tester) async {
      final h = await _pump(tester, '/more/offline-queue');
      // Until then the card's own button is the way there.
      expect(find.text('Details'), findsNothing);
      expect(find.text('Prepare for offline'), findsOneWidget);
      h.container
          .read(autoPreparationProvider.notifier)
          .set(AutoPreparation.on);
      await _settle(tester);
      expect(find.text('Prepare for offline'), findsNothing);
      await tester.tap(find.text('Details'));
      await _settle(tester);
      expect(h.router.state.uri.path, '/more/offline-queue/prepare');
    });

    testWidgets('no Details without a prepared phone', (tester) async {
      await _pump(tester, '/more/offline-queue', ready: false);
      expect(find.text('Details'), findsNothing);
    });

    testWidgets('a row shows its branch, and a refusal on the danger wash', (
      tester,
    ) async {
      await _pump(tester, '/more/offline-queue', size: const Size(390, 1800));
      expect(
        find.descendant(
          of: find.byType(OfflineDraftTile),
          matching: find.text('Head Office'),
        ),
        findsNWidgets(_drafts.length),
      );
      OfflineNote note(String text) => tester.widget<OfflineNote>(
        find.ancestor(of: find.text(text), matching: find.byType(OfflineNote)),
      );
      expect(note('The server refused this draft.').tone, OfflineTone.danger);
      // An unknown outcome is never red.
      expect(note('No answer from the server yet.').tone, OfflineTone.neutral);
    });

    testWidgets('a draft not yet synced shows no server number', (
      tester,
    ) async {
      await _pump(
        tester,
        '/more/offline-queue',
        size: const Size(390, 1600),
        drafts: [_draft(1, 'captured')],
      );
      expect(find.text('Draft – not issued'), findsOneWidget);
      expect(find.textContaining('R-4'), findsNothing);
      expect(find.textContaining('SI-'), findsNothing);
    });

    testWidgets('the capture action floats, and never hides the last row', (
      tester,
    ) async {
      final h = await _pump(tester, '/more/offline-queue');
      final add = find.widgetWithText(QuickAction, 'New offline draft');
      final before = tester.getRect(add);
      await _toEnd(tester);
      expect(tester.getRect(add), before);
      final last = find.textContaining('Drafts stay on this phone');
      if (last.evaluate().isNotEmpty) {
        expect(tester.getRect(last).bottom, lessThanOrEqualTo(before.top));
      }
      await tester.tap(add);
      await _settle(tester);
      expect(h.router.state.uri.path, '/more/offline-queue/new');
    });

    testWidgets('at large text the capture action is in the page', (
      tester,
    ) async {
      await _pump(tester, '/more/offline-queue', textScale: 2);
      await tester.scrollUntilVisible(
        find.text('New offline draft'),
        100,
        scrollable: find
            .descendant(
              of: find.byType(ListView).first,
              matching: find.byType(Scrollable),
            )
            .first,
      );
      expect(
        find.ancestor(
          of: find.text('New offline draft'),
          matching: find.byType(ListView),
        ),
        findsOneWidget,
      );
    });

    testWidgets('it is centred on a wide window', (tester) async {
      await _pump(tester, '/more/offline-queue', size: _wide);
      expect(
        tester.getSize(find.byType(OfflineStatusCard)).width,
        lessThanOrEqualTo(720),
      );
    });
  });

  group('More', () {
    testWidgets('the account card names the workspace', (tester) async {
      // RON-416: below the items, in the Account group.
      await _pump(tester, '/more', size: const Size(390, 1600));
      expect(find.text('North Trading Demo · Head Office'), findsOneWidget);
      expect(find.text('Sam Staff'), findsOneWidget);
    });

    // RON-416: the ticket removes the Products, Offline and Support shortcuts.
    testWidgets('no shortcuts: each destination is one row', (tester) async {
      final h = await _pump(tester, '/more', size: const Size(390, 1600));
      for (final label in ['Products', 'Offline']) {
        expect(find.text(label), findsNothing, reason: label);
      }
      await tester.tap(find.text('Products and Services'));
      await _settle(tester);
      expect(h.router.state.uri.path, '/more/products-services');
    });

    // RON-417: the row shows only to a user without the Invoices tab, and
    // counts every draft not synced, the failed one too.
    testWidgets('the Offline Queue row says how many drafts wait', (
      tester,
    ) async {
      await _pump(
        tester,
        '/more',
        size: const Size(390, 1600),
        access: _access(_noInvoices), // RON-417
      );
      final row = find.widgetWithText(EntityRowTile, 'Offline Queue');
      expect(
        find.descendant(of: row, matching: find.text('3 not synced')),
        findsOneWidget,
      );
      expect(tester.widget<EntityRowTile>(row).statusTone, StatusTone.outlined);
    });

    testWidgets('no pill with nothing waiting', (tester) async {
      await _pump(
        tester,
        '/more',
        size: const Size(390, 1600),
        access: _access(_noInvoices), // RON-417
        drafts: [_draft(4, 'synced')],
      );
      expect(find.textContaining('not synced'), findsNothing); // RON-417
    });

    for (final (size, columns) in [(_medium, 1), (_tablet, 1), (_wide, 2)]) {
      testWidgets('$columns column(s) at ${size.width.toInt()}', (
        tester,
      ) async {
        await _pump(tester, '/more', size: size);
        // RON-417: the offline group left Setup; Account comes next.
        // RON-416: the first item; on one column the title says Setup.
        final setup = tester.getTopLeft(
          find.widgetWithText(EntityRowTile, 'Products and Services'),
        );
        final next = tester.getTopLeft(find.text('Account')); // RON-417
        if (columns == 2) {
          expect(next.dy, lessThan(setup.dy)); // RON-416, RON-417: its label
          expect(next.dx, greaterThan(setup.dx)); // RON-417
        } else {
          expect(next.dy, greaterThan(setup.dy)); // RON-417
        }
      });
    }
  });

  group('Search', () {
    Finder chip(String label) => find.widgetWithText(ChoiceChip, label);

    testWidgets('groups by kind, each row with its type', (tester) async {
      await _pump(tester, searchRoute, size: const Size(390, 1600));
      await tester.enterText(find.byType(TextField), 'north');
      await _settle(tester);
      for (final (title, type) in [
        ('Customers: CUST-7', 'Customer'),
        ('Products and Services: SKU-1', 'Item'),
        ('Find “north”', 'Invoice'),
      ]) {
        expect(
          find.descendant(
            of: find.widgetWithText(EntityRowTile, title),
            matching: find.widgetWithText(StatusPill, type),
          ),
          findsOneWidget,
          reason: title,
        );
      }
    });

    testWidgets('back sits beside the field and returns', (tester) async {
      final h = await _pump(tester, '/more');
      h.router.push(searchRoute);
      await _settle(tester);
      final back = tester.getRect(find.byType(BackButton));
      final field = tester.getRect(find.byType(TextField));
      expect(back.right, lessThanOrEqualTo(field.left));
      expect(back.center.dy, closeTo(field.center.dy, 8));
      await tester.tap(find.byType(BackButton));
      await _settle(tester);
      expect(h.router.state.uri.path, '/more');
    });

    testWidgets('a chip narrows the results to its kind', (tester) async {
      await _pump(tester, searchRoute, size: const Size(390, 1600));
      await tester.enterText(find.byType(TextField), 'north');
      await _settle(tester);
      await tester.tap(chip('Customers'));
      await _settle(tester);
      expect(find.text('Customers: CUST-7'), findsOneWidget);
      expect(find.text('Products and Services: SKU-1'), findsNothing);
      expect(find.text('Find “north”'), findsNothing);
      await tester.tap(chip('Invoices'));
      await _settle(tester);
      expect(find.text('Customers: CUST-7'), findsNothing);
      expect(find.text('Find “north”'), findsOneWidget);
    });

    testWidgets('chips follow the page grants', (tester) async {
      await _pump(
        tester,
        searchRoute,
        access: _access({'/accounting/customers'}),
      );
      expect(chip('Customers'), findsOneWidget);
      expect(chip('Invoices'), findsNothing);
      expect(chip('Products'), findsNothing);
      await tester.enterText(find.byType(TextField), 'north');
      await _settle(tester);
      expect(find.text('Find “north”'), findsNothing);
    });

    testWidgets('invoices: the register opens searched, with no request '
        'from here', (tester) async {
      final h = await _pump(tester, searchRoute, size: const Size(390, 1600));
      final before = [...h.server.paths];
      await tester.enterText(find.byType(TextField), 'SI-0001');
      await _settle(tester);
      expect(h.server.paths, before);
      await tester.tap(find.text('Find “SI-0001”'));
      await _settle(tester);
      expect(h.router.state.uri.path, '/invoices');
      expect(find.text('Register: SI-0001'), findsOneWidget);
    });

    testWidgets('a register already open under the search shows the new '
        'words', (tester) async {
      final h = await _pump(tester, '/register');
      h.router.push(searchRoute);
      await _settle(tester);
      await tester.enterText(find.byType(TextField), 'SI-0001');
      await _settle(tester);
      h.container
          .read(invoiceRegisterFiltersProvider.notifier)
          .set(const RegisterFilters(search: 'SI-0001'));
      h.router.pop();
      await _settle(tester);
      expect(find.widgetWithText(TextField, 'SI-0001'), findsOneWidget);
    });

    testWidgets('recent searches: kept in this workspace’s cache, one tap '
        'searches again', (tester) async {
      final h = await _pump(tester, searchRoute, size: const Size(390, 1600));
      expect(find.text('Recent searches'), findsNothing);
      await tester.enterText(find.byType(TextField), 'north');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await _settle(tester);
      expect(h.cache.rows, {
        'u1/c1/1/$recentSearchesResource': ['north'],
      });
      await tester.enterText(find.byType(TextField), '');
      await _settle(tester);
      await tester.tap(find.widgetWithText(ActionChip, 'north'));
      await _settle(tester);
      expect(find.text('Customers: CUST-7'), findsOneWidget);
    });

    testWidgets('another workspace never sees them', (tester) async {
      final cache = _Cache()
        ..rows['u1/c1/1/$recentSearchesResource'] = ['north'];
      await _pump(tester, searchRoute, cache: cache);
      expect(find.text('north'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      await _pump(
        tester,
        searchRoute,
        cache: cache,
        workspace: _workspace('c2'),
      );
      expect(find.text('north'), findsNothing);
      expect(find.text('Recent searches'), findsNothing);
    });

    testWidgets('it is centred on a wide window', (tester) async {
      await _pump(tester, searchRoute, size: _wide);
      final field = tester.getRect(find.byType(TextField));
      expect(field.width, lessThanOrEqualTo(720));
      expect(field.center.dx, closeTo(_wide.width / 2, 40));
    });

    test('the list is short, newest first, with no repeats', () {
      expect(withRecentSearch(['a1', 'North'], ' north '), ['north', 'a1']);
      expect(withRecentSearch(['a1'], 'x'), ['a1']);
      expect(withRecentSearch(['a1'], 'x' * 61), ['a1']);
      expect(
        withRecentSearch([for (var i = 0; i < 9; i++) 'q$i'], 'new'),
        hasLength(recentSearchLimit),
      );
    });
  });
}
