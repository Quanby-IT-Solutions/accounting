// BRAND-3: More has an "Open-source licences" row for every signed-in user.
// It opens Flutter's licence page, which lists Inter and Parkinsans with the
// full SIL OFL 1.1 text (BRAND-2 put the text in assets/fonts/OFL.txt).
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/theme/brand_typography.dart';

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

Future<void> _pumpMore(WidgetTester tester, {double textScale = 1}) async {
  tester.view.physicalSize = const Size(360, 640);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final access = _access(const {});
  await tester.pumpWidget(
    ProviderScope(
      overrides: [accessProvider.overrideWith((ref) async => access)],
      child: MaterialApp(
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
        home: const Scaffold(body: MoreScreen()),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

/// Lets the licence page read the registry (real async work), then draws.
Future<void> _load(WidgetTester tester) async {
  for (var i = 0; i < 10; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    await tester.pump(const Duration(milliseconds: 300));
  }
}

void main() {
  setUpAll(BrandFonts.registerLicence);

  testWidgets('More shows the row to a user with no page grant', (
    tester,
  ) async {
    await _pumpMore(tester);
    expect(find.text('Open-source licences'), findsOneWidget);
    // Above Sign out, which stays the last row.
    expect(
      tester.getTopLeft(find.text('Open-source licences')).dy,
      lessThan(tester.getTopLeft(find.text('Sign out')).dy),
    );
  });

  testWidgets('the row fits a small phone at 200 % text and is 48 high', (
    tester,
  ) async {
    await _pumpMore(tester, textScale: 2);
    expect(tester.takeException(), isNull);
    final row = find.ancestor(
      of: find.text('Open-source licences'),
      matching: find.byType(InkWell),
    );
    expect(tester.getSize(row.first).height, greaterThanOrEqualTo(48));
  });

  testWidgets('it opens the licence page with Inter, Parkinsans and the OFL', (
    tester,
  ) async {
    await _pumpMore(tester);
    await tester.tap(find.text('Open-source licences'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await _load(tester);

    final page = tester.widget<LicensePage>(find.byType(LicensePage));
    expect(page.applicationName, 'invoices.ph');
    // The server's software name is data, never the app's name (BRAND-1).
    expect(find.textContaining('Quanby'), findsNothing);

    for (final font in ['Inter', 'Parkinsans']) {
      await tester.scrollUntilVisible(
        find.text(font),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text(font), findsOneWidget);
    }

    await tester.tap(find.text('Inter'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await _load(tester);
    expect(
      find.textContaining('The Inter Project Authors', skipOffstage: false),
      findsWidgets,
    );
    // The text is a lazy list: scroll to each later section.
    for (final section in ['PERMISSION & CONDITIONS', 'TERMINATION']) {
      await tester.scrollUntilVisible(
        find.textContaining(section),
        300,
        scrollable: find.byType(Scrollable).last,
      );
      expect(find.textContaining(section), findsWidgets);
    }
  });
}
