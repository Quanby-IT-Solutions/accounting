// REL-7: About this app, under More: what is installed, and the registered
// software name and version as the server gives them.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/core/app_info/app_version.dart';
import 'package:mobile/core/app_info/mobile_app_info.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/theme/brand_typography.dart';
import 'package:mobile/features/about/presentation/about_screen.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';

const _installed = InstalledApp(
  version: '1.0.0',
  build: '1',
  platform: 'android',
);

// A stand-in for the registered name: the real one arrives from the server.
const _server = MobileAppInfo(
  softwareName: 'Registered Software Name',
  softwareVersion: '1.0.0',
  softwareVersionLabel: 'Version 1',
);

class _SignedOut implements AuthRepository {
  @override
  Future<SessionModel?> getSession() async => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Access _access() {
  const facts = AccessFacts(
    allowedRoutes: {},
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

Future<void> _pumpAbout(
  WidgetTester tester, {
  InstalledApp? installed = _installed,
  Future<MobileAppInfo> Function()? server,
  Size size = const Size(390, 844),
  double scale = 1,
}) async {
  _view(tester, size);
  // A second pump in one test starts from nothing.
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(
    ProviderScope(
      // No automatic retry, as in the app.
      retry: (_, _) => null,
      overrides: [
        installedAppProvider.overrideWithValue(installed),
        mobileAppInfoProvider.overrideWith(
          (ref) => server == null ? Future.value(_server) : server(),
        ),
      ],
      child: MaterialApp(
        builder: (context, child) => _scaled(scale, child!),
        home: const Scaffold(body: AboutScreen()),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

/// The value shown beside [label].
Finder _fact(String label, String value) =>
    find.bySemanticsLabel('$label, $value');

void main() {
  setUpAll(BrandFonts.registerLicence);

  testWidgets('this app, then the registered software, then the licences', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await _pumpAbout(tester);
    double top(Finder f) => tester.getTopLeft(f).dy;
    final order = [
      top(find.text('This app')),
      top(find.text('App')),
      top(find.text('Version')),
      top(find.text('Build')),
      top(find.text('Platform')),
      top(find.text('Registered software')),
      top(find.text('Software name')),
      top(find.text('Software version')),
      top(find.text('Open-source licences')),
    ];
    expect(order, [...order]..sort());
    expect(order.toSet(), hasLength(order.length));

    expect(_fact('App', 'invoices.ph'), findsOneWidget);
    expect(_fact('Version', '1.0.0'), findsOneWidget);
    expect(_fact('Build', '1'), findsOneWidget);
    expect(_fact('Platform', 'Android'), findsOneWidget);
    // Both group names are headers for a screen reader.
    expect(find.byType(AppGroupLabel), findsNWidgets(2));
    for (final group in ['This app', 'Registered software']) {
      expect(
        tester.getSemantics(find.text(group)),
        isSemantics(isHeader: true),
      );
    }
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    semantics.dispose();
  });

  testWidgets('the registered name and version are the server\'s words', (
    tester,
  ) async {
    await _pumpAbout(tester);
    expect(_fact('Software name', 'Registered Software Name'), findsOneWidget);
    expect(_fact('Software version', 'Version 1 (1.0.0)'), findsOneWidget);
    // Nothing of it is written in the app: with another answer, other words.
    await _pumpAbout(
      tester,
      server: () async => const MobileAppInfo(
        softwareName: 'Another Name',
        softwareVersion: '2.3.4',
        softwareVersionLabel: 'Version 2',
      ),
    );
    expect(_fact('Software name', 'Another Name'), findsOneWidget);
    expect(_fact('Software version', 'Version 2 (2.3.4)'), findsOneWidget);
    expect(find.textContaining('Quanby'), findsNothing);
  });

  testWidgets('while the server is asked the rows say so', (tester) async {
    final answer = Completer<MobileAppInfo>();
    _view(tester, const Size(390, 844));
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          installedAppProvider.overrideWithValue(_installed),
          mobileAppInfoProvider.overrideWith((ref) => answer.future),
        ],
        child: const MaterialApp(home: Scaffold(body: AboutScreen())),
      ),
    );
    await tester.pump();
    expect(_fact('Software name', 'Loading…'), findsOneWidget);
    expect(_fact('Version', '1.0.0'), findsOneWidget);
    answer.complete(_server);
    await tester.pumpAndSettle();
    expect(_fact('Software name', 'Registered Software Name'), findsOneWidget);
  });

  testWidgets('a failed load says so and loads again on tap', (tester) async {
    var calls = 0;
    await _pumpAbout(
      tester,
      server: () async {
        calls++;
        if (calls == 1) throw const MalformedAppInfo();
        return _server;
      },
    );
    expect(find.text('Could not load'), findsOneWidget);
    expect(find.text('Software name'), findsNothing);
    // What is installed needs no server.
    expect(_fact('Version', '1.0.0'), findsOneWidget);
    final row = find.ancestor(
      of: find.text('Could not load'),
      matching: find.byType(InkWell),
    );
    expect(tester.getSize(row.first).height, greaterThanOrEqualTo(48));

    await tester.tap(find.text('Could not load'));
    await tester.pumpAndSettle();
    expect(calls, 2);
    expect(find.text('Could not load'), findsNothing);
    expect(_fact('Software name', 'Registered Software Name'), findsOneWidget);
  });

  testWidgets('an unknown build reads "Not available"', (tester) async {
    await _pumpAbout(tester, installed: null);
    expect(_fact('App', 'invoices.ph'), findsOneWidget);
    for (final label in ['Version', 'Build', 'Platform']) {
      expect(_fact(label, 'Not available'), findsOneWidget);
    }
    // A build with no number.
    await _pumpAbout(
      tester,
      installed: const InstalledApp(
        version: '1.2.0',
        build: '',
        platform: 'ios',
      ),
    );
    expect(_fact('Version', '1.2.0'), findsOneWidget);
    expect(_fact('Build', 'Not available'), findsOneWidget);
    expect(_fact('Platform', 'iOS'), findsOneWidget);
  });

  testWidgets('it fits 360 x 640 at 200 % text, loaded and failed', (
    tester,
  ) async {
    await _pumpAbout(
      tester,
      size: const Size(360, 640),
      scale: 2,
      server: () async => const MobileAppInfo(
        softwareName: 'A Registered Software Name That Runs Long',
        softwareVersion: '10.20.30',
        softwareVersionLabel: 'Version 10',
      ),
    );
    expect(tester.takeException(), isNull);
    await _pumpAbout(
      tester,
      size: const Size(360, 640),
      scale: 2,
      server: () async => throw const MalformedAppInfo(),
    );
    expect(tester.takeException(), isNull);
    await tester.scrollUntilVisible(find.text('Open-source licences'), 200);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the licence page is named invoices.ph, with the build', (
    tester,
  ) async {
    await _pumpAbout(tester);
    await tester.tap(find.text('Open-source licences'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    final page = tester.widget<LicensePage>(find.byType(LicensePage));
    expect(page.applicationName, 'invoices.ph');
    expect(page.applicationVersion, '1.0.0 (1)');
  });

  group('More', () {
    Future<GoRouter> pumpMore(
      WidgetTester tester, {
      InstalledApp? installed,
      double scale = 1,
      Size size = const Size(390, 844),
    }) async {
      _view(tester, size);
      final access = _access();
      final router = GoRouter(
        initialLocation: '/more',
        routes: [
          GoRoute(
            path: '/more',
            builder: (context, state) => const Scaffold(body: MoreScreen()),
            routes: [
              GoRoute(
                path: 'about',
                builder: (context, state) => const Text('the about page'),
              ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            accessProvider.overrideWith((ref) async => access),
            installedAppProvider.overrideWithValue(installed),
          ],
          child: MaterialApp.router(
            routerConfig: router,
            builder: (context, child) => _scaled(scale, child!),
          ),
        ),
      );
      await tester.pumpAndSettle();
      return router;
    }

    testWidgets('"About this app" sits above the licences, for a user with '
        'no page grant, and opens the screen', (tester) async {
      final router = await pumpMore(tester);
      double top(String text) => tester.getTopLeft(find.text(text)).dy;
      final order = [
        top('About'),
        top('About this app'),
        top('Open-source licences'),
        top('Sign out'),
      ];
      expect(order, [...order]..sort());
      await tester.tap(find.text('About this app'));
      await tester.pumpAndSettle();
      expect(router.state.matchedLocation, aboutRoute);
      expect(find.text('the about page'), findsOneWidget);
    });

    testWidgets('both rows are 48 high and fit 360 x 640 at 200 % text', (
      tester,
    ) async {
      await pumpMore(tester, scale: 2, size: const Size(360, 640));
      expect(tester.takeException(), isNull);
      for (final title in ['About this app', 'Open-source licences']) {
        final row = find.ancestor(
          of: find.text(title),
          matching: find.byType(InkWell),
        );
        expect(tester.getSize(row.first).height, greaterThanOrEqualTo(48));
      }
    });

    testWidgets('its licences row names the build when it is known', (
      tester,
    ) async {
      await pumpMore(tester, installed: _installed);
      await tester.tap(find.text('Open-source licences'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      final page = tester.widget<LicensePage>(find.byType(LicensePage));
      expect(page.applicationName, 'invoices.ph');
      expect(page.applicationVersion, '1.0.0 (1)');
    });
  });

  group('route', () {
    test('is /more/about, titled in the bar, with a way back', () {
      expect(aboutRoute, '/more/about');
      expect(routeTitle(aboutRoute), 'About this app');
      expect(showsShellBack(aboutRoute), isTrue);
    });

    test('is in the route table and a destination after sign-in', () {
      final container = ProviderContainer(
        overrides: [authRepositoryProvider.overrideWithValue(_SignedOut())],
      );
      addTearDown(container.dispose);
      List<String> paths(List<RouteBase> routes, [String parent = '']) => [
        for (final route in routes)
          if (route is GoRoute) ...[
            _join(parent, route.path),
            ...paths(route.routes, _join(parent, route.path)),
          ] else
            ...paths(route.routes, parent),
      ];
      final table = paths(
        container.read(appRouterProvider).configuration.routes,
      );
      expect(table.where((p) => p == aboutRoute), hasLength(1));
      expect(AppRoutes.destinations, contains(aboutRoute));
      expect(registeredReturnTo(aboutRoute), aboutRoute);
    });
  });

  // STR-3: the privacy policy and terms, after the licences, in the same
  // card; each row a 48 dp target with a label (opening: legal_links_test).
  testWidgets('privacy policy and terms of service follow the licences', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await _pumpAbout(tester);
    double top(Finder f) => tester.getTopLeft(f).dy;
    final order = [
      top(find.text('Open-source licences')),
      top(find.text('Privacy policy')),
      top(find.text('Terms of service')),
    ];
    expect(order, [...order]..sort());
    expect(order.toSet(), hasLength(order.length));
    expect(
      find.bySemanticsLabel('Privacy policy. Opens in the browser'),
      findsOneWidget,
    );
    expect(
      find.bySemanticsLabel('Terms of service. Opens in the browser'),
      findsOneWidget,
    );
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    semantics.dispose();

    await _pumpAbout(tester, size: const Size(360, 640), scale: 2);
    await tester.scrollUntilVisible(find.text('Terms of service'), 200);
    expect(tester.takeException(), isNull);
  });
}

String _join(String parent, String path) => path.startsWith('/')
    ? path
    : parent.endsWith('/')
    ? '$parent$path'
    : '$parent/$path';
