// RON-332: the web's Ctrl/Cmd+K on the phone. Pages follow the page grants,
// records are the current workspace's, ranked as the web ranks them.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/search/data/global_search.dart';
import 'package:mobile/features/search/presentation/global_search_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

class _Server implements HttpClientAdapter {
  final paths = <String>[];
  bool failProducts = false;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path.replaceFirst('/api/v1', '');
    paths.add('${options.method} $path');
    Object? body;
    var status = 200;
    switch (path) {
      case '/workspace-data/customers':
        body = {
          'records': [
            {'id': '1', 'customerNo': 'CUST-7', 'name': 'North Buyer'},
          ],
        };
      case '/workspace-data/products-services':
        status = failProducts ? 500 : 200;
        body = {
          'records': [
            {'id': '2', 'sku': 'SKU-1', 'name': 'North Widget'},
          ],
        };
      case '/einvoice/branches':
        body = {
          'ready': true,
          'canWrite': false,
          'actorBranchId': null,
          'branches': [
            {
              'id': 3,
              'code': '001',
              'name': 'North Branch',
              'address': 'Cebu',
              'tinBranchSuffix': '00001',
              'isHeadOffice': false,
            },
          ],
        };
      default:
        status = 404;
        body = {'message': 'unexpected'};
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Access _access(Set<String> routes) {
  final facts = AccessFacts(
    allowedRoutes: routes,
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

const _everything = {
  '/dashboard',
  '/accounting/sales-invoice',
  '/accounting/customers',
  '/accounting/products-services',
  '/accounting/company-profile',
};

Future<GoRouter> _pump(
  WidgetTester tester,
  _Server server, {
  Set<String> routes = _everything,
  Size size = const Size(390, 2000),
  double scale = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = GoRouter(
    initialLocation: searchRoute,
    routes: [
      GoRoute(path: searchRoute, builder: (_, _) => const GlobalSearchScreen()),
      GoRoute(path: '/more/customers', builder: (_, _) => const Text('List')),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith((ref) async => _access(routes)),
        currentWorkspaceProvider.overrideWithValue(
          const Workspace(
            userId: 'u1',
            companyId: 'c1',
            companyName: 'Example',
            branchId: 1,
            branchName: 'Head Office',
            canSwitchCompany: false,
            canSwitchBranch: false,
          ),
        ),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

Future<void> _type(WidgetTester tester, String text) async {
  await tester.enterText(find.byType(TextField), text);
  await tester.pumpAndSettle();
}

void main() {
  test('page words are the web’s page directory', () {
    final web = File(
      '../web/core/components/sidebar/invoice-navigation.ts',
    ).readAsStringSync();
    for (final words in searchPageWords.values) {
      for (final (title, description) in words) {
        expect(web, contains('title: "$title"'), reason: title);
        expect(web, contains('description: "$description"'), reason: title);
      }
    }
  });

  test('pages follow the page grants', () {
    final paths = pageEntries(
      _access({'/accounting/customers'}),
    ).map((e) => e.path);
    expect(paths, contains('/more/customers'));
    expect(paths, isNot(contains('/invoices')));
    expect(paths, isNot(contains('/more/products-services')));
  });

  test('ranking: title first, then text; no records until typed', () {
    final entries = [
      ...pageEntries(_access(_everything)),
      recordEntry('Customers', '/more/customers', {
        'customerNo': 'CUST-7',
        'name': 'Invoice Buyer',
        'status': 'Active',
      }),
    ];
    expect(searchEntries(entries, '  ').any((e) => e.isRecord), isFalse);
    final found = searchEntries(entries, 'INVOICE');
    // The app's own names first, then the web page names they cover.
    expect(found.take(2).map((e) => e.title), ['Invoice Setup', 'Invoices']);
    expect(found.any((e) => e.title == 'Customers: CUST-7'), isTrue);
    // A web page the app covers on another screen finds that screen.
    expect(
      searchEntries(entries, 'branches').first.path,
      '/more/branch-numbering',
    );
    final record = searchEntries(entries, 'cust-7').single;
    expect(record.description, 'Invoice Buyer · Active');
    expect(searchEntries(entries, 'no such thing'), isEmpty);
  });

  test('at most 32 results', () {
    final many = [
      for (var i = 0; i < 40; i++)
        recordEntry('Customers', '/more/customers', {'customerNo': 'C-$i'}),
    ];
    expect(searchEntries(many, 'customers'), hasLength(searchResultLimit));
  });

  testWidgets('finds customers, products and branches and opens the list', (
    tester,
  ) async {
    final server = _Server();
    final router = await _pump(tester, server);
    expect(find.text('Dashboard'), findsOneWidget);
    await _type(tester, 'north');
    expect(find.text('Customers: CUST-7'), findsOneWidget);
    expect(find.text('Products and Services: SKU-1'), findsOneWidget);
    expect(find.text('Branches: 001'), findsOneWidget);
    expect(server.paths.every((p) => p.startsWith('GET ')), isTrue);
    await tester.tap(find.text('Customers: CUST-7'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, '/more/customers');
  });

  testWidgets('asks only for the lists the grants allow', (tester) async {
    final server = _Server();
    await _pump(tester, server, routes: {'/accounting/customers'});
    await _type(tester, 'north');
    expect(server.paths, ['GET /workspace-data/customers']);
    expect(find.text('Branches: 001'), findsNothing);
  });

  testWidgets('a list that fails says so and keeps the others', (tester) async {
    final server = _Server()..failProducts = true;
    await _pump(tester, server);
    await _type(tester, 'north');
    expect(find.text('Customers: CUST-7'), findsOneWidget);
    expect(find.text('Some records couldn’t be loaded.'), findsOneWidget);
  });

  testWidgets('360 x 640 at 200 %: no overflow, labelled 48 dp targets', (
    tester,
  ) async {
    await _pump(tester, _Server(), size: const Size(360, 640), scale: 2);
    await _type(tester, 'north');
    expect(tester.takeException(), isNull);
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  });
}
