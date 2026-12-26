// RON-458: the web dashboard's greeting, "Drafts to post", "Recent invoices"
// and "Need help?", with the web's words and order.
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/legal_links.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/screens/dashboard_screen.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_header.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_tools.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

import 'support/dashboard_harness.dart';

class _Opener implements LinkOpener {
  final opened = <Uri>[];

  @override
  Future<bool> open(Uri uri) async {
    opened.add(uri);
    return true;
  }
}

void main() {
  late ReportServer server;
  late _Opener opener;

  setUp(() {
    opener = _Opener();
    server = ReportServer()
      ..totals = {...reportTotals, 'draftCount': 4}
      ..rows = [
        for (var id = 1; id <= 4; id++)
          reportRow(
            id,
            extra: {
              'status': 'draft',
              'invoiceNo': '',
              'includedInTotals': false,
              'originalAmount': '7$id.00',
            },
          ),
        for (var id = 5; id <= 8; id++) reportRow(id),
      ];
  });

  Future<void> pump(
    WidgetTester tester, {
    Size size = const Size(390, 4000),
    double scale = 1,
    Access? access,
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
        accessProvider.overrideWith((ref) async => access ?? testAccess()),
        testWorkspaceProvider.overrideWith(() => TestWs(testWorkspace())),
        currentWorkspaceProvider.overrideWith(
          (ref) => ref.watch(testWorkspaceProvider),
        ),
        dashboardClockProvider.overrideWithValue(
          () => DateTime.utc(2026, 12, 10, 2),
        ),
        linkOpenerProvider.overrideWithValue(opener),
      ],
    );
    addTearDown(container.dispose);
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => const Scaffold(
            body: DashboardScreen(
              header: DashboardHeader(),
              tools: DashboardTools(),
            ),
          ),
        ),
        GoRoute(
          path: '/invoices',
          builder: (_, state) => Text('opened ${state.uri}'),
        ),
        GoRoute(
          path: '/invoices/:id',
          builder: (_, state) => Text('opened ${state.uri}'),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(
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
    await tester.pumpAndSettle();
  }

  test('the words are the web’s', () {
    final web = File(
      '../web/features/dashboard/components/invoice-dashboard.tsx',
    ).readAsStringSync().replaceAll(RegExp(r'\s+'), ' ');
    final mobile = ['dashboard_header', 'dashboard_lists', 'dashboard_metrics']
        .map(
          (name) => File(
            'lib/features/dashboard/presentation/widgets/$name.dart',
          ).readAsStringSync().replaceAll(RegExp(r"'\s*\n\s*'"), ''),
        )
        .join();
    for (final words in [
      'Invoice dashboard',
      'Welcome back',
      'Manage your invoices, payments and balances in one place.',
      'View invoices',
      'Create invoice',
      'Drafts to post',
      'View all',
      'No invoice number until posted',
      'No drafts to post.',
      'Your drafts are older. View all to see them.',
      'Recent invoices',
      'No posted invoices in the last 12 months yet.',
      'Customer not recorded',
      'no balance due',
      'with a balance',
      'Need help?',
      'Questions about an invoice, your numbering or your account? Send us '
          'an email.',
      'Contact support',
      'Connect to the internet to see this.',
    ]) {
      expect(web, contains(words), reason: words);
      expect(mobile, contains(words), reason: words);
    }
  });

  testWidgets('three drafts and three recent, in the web’s order, from one '
      'request', (tester) async {
    await pump(tester);
    expect(server.overviews, hasLength(1));
    expect(find.text('Welcome back!'), findsOneWidget);
    expect(find.text('Drafts to post (4)'), findsOneWidget);
    expect(find.text('No invoice number until posted'), findsNWidgets(3));
    for (final shown in ['Customer 5', 'Customer 7']) {
      expect(find.text(shown), findsOneWidget);
    }
    expect(find.text('Customer 4'), findsNothing);
    expect(find.text('Customer 8'), findsNothing);
    double top(String text) => tester.getTopLeft(find.text(text)).dy;
    final order = [
      top('Invoice dashboard'),
      top('Drafts to post (4)'),
      top('Recent invoices'),
      top('Quick actions'),
      top('Need help?'),
    ];
    expect(order, [...order]..sort());
  });

  testWidgets('a filtered report keeps the lists on the last 12 months', (
    tester,
  ) async {
    await pump(tester);
    await tester.tap(find.text('Today'));
    await tester.pumpAndSettle();
    expect(server.overviews.last.queryParameters['from'], isNotNull);
    expect(
      server.overviews.map((u) => u.queryParameters['from']),
      contains('2025-12-11'),
    );
    expect(find.text('Drafts to post (4)'), findsOneWidget);
  });

  for (final (tap, opened) in const [
    ('View invoices', '/invoices'),
    ('Open drafts', '/invoices?status=draft'),
    ('Customer 1', '/invoices?status=draft'),
    ('Customer 5', '/invoices/5'),
  ]) {
    testWidgets('$tap opens $opened', (tester) async {
      await pump(tester);
      await tester.tap(
        tap == 'Open drafts' ? find.text('View all').first : find.text(tap),
      );
      await tester.pumpAndSettle();
      expect(find.text('opened $opened'), findsOneWidget);
    });
  }

  testWidgets('Contact support writes to the support address', (tester) async {
    await pump(tester);
    await tester.tap(find.text('Contact support'));
    await tester.pumpAndSettle();
    expect(opener.opened.single.toString(), 'mailto:support@invoices.ph');
  });

  testWidgets('without the invoice grant nothing opens invoices', (
    tester,
  ) async {
    await pump(tester, access: testAccess(invoices: false));
    expect(find.text('View invoices'), findsNothing);
    expect(find.text('View all'), findsNothing);
    expect(find.text('Create invoice'), findsNothing);
  });

  testWidgets('empty lists say so', (tester) async {
    server
      ..totals = reportTotals
      ..rows = [];
    await pump(tester);
    expect(find.text('No drafts to post.'), findsOneWidget);
    expect(
      find.text('No posted invoices in the last 12 months yet.'),
      findsOneWidget,
    );
  });

  testWidgets('360x640 at 200 %: nothing overflows', (tester) async {
    final semantics = tester.ensureSemantics();
    await pump(tester, size: const Size(360, 640), scale: 2);
    expect(tester.takeException(), isNull);
    await tester.ensureVisible(find.text('Contact support'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    semantics.dispose();
  });
}
