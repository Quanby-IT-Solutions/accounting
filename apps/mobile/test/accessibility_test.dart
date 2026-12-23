// REL-2 (guide §9 stage F, §10 "Native safety"): labels, focus order, small
// screens at 200 % text with the keyboard up, and the official PDF kept as
// the server made it. The on-device sweep of every screen is
// `integration_test/accessibility_sweep_test.dart`.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/delivery/presentation/invoice_scan_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/theme_mode_toggle.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The app's Dart sources (generated files excluded), path → text.
Map<String, String> _sources() => {
  for (final file in Directory('lib').listSync(recursive: true))
    if (file is File &&
        file.path.endsWith('.dart') &&
        !file.path.endsWith('.g.dart'))
      // Forward slashes on every platform, so lookups by path work on
      // Windows too.
      file.path.replaceAll(r'\', '/'): file.readAsStringSync(),
};

/// The 360x640 phone at 200 % text.
void _smallScreen(WidgetTester tester) {
  tester.view.devicePixelRatio = 2;
  tester.view.physicalSize = const Size(720, 1280);
  tester.platformDispatcher.textScaleFactorTestValue = 2;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
}

/// The software keyboard: 300 of the 640 points.
const _keyboard = FakeViewPadding(bottom: 600);

Access _admin() {
  const facts = AccessFacts(
    allowedRoutes: {'/dashboard'},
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

void main() {
  group('AC1: every control is labelled; focus follows the page on view', () {
    test('every IconButton in the app carries a label (tooltip)', () {
      final call = RegExp(r'(?<![A-Za-z_])IconButton(\.\w+)?\(');
      final missing = <String>[];
      for (final MapEntry(key: path, value: text) in _sources().entries) {
        for (final match in call.allMatches(text)) {
          // The argument list, to its closing parenthesis.
          var depth = 1, at = match.end;
          while (depth > 0 && at < text.length) {
            final c = text[at++];
            if (c == '(') depth++;
            if (c == ')') depth--;
          }
          final args = text.substring(match.end, at);
          if (!args.contains('tooltip:')) {
            missing.add(
              '$path:${'\n'.allMatches(text.substring(0, match.start)).length + 1}',
            );
          }
        }
      }
      expect(missing, isEmpty);
    });

    test('nothing reorders focus or semantics away from the visual order', () {
      final reorder = RegExp(
        r'OrdinalSortKey|FocusTraversalOrder|OrderedTraversalPolicy|'
        r'NumericFocusOrder|sortKey:',
      );
      expect(
        _sources().entries
            .where((e) => reorder.hasMatch(e.value))
            .map((e) => e.key),
        isEmpty,
      );
    });

    testWidgets('the theme button reads its label', (tester) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final handle = tester.ensureSemantics();
      await tester.pumpWidget(
        ProviderScope(
          overrides: [sharedPreferencesProvider.overrideWithValue(prefs)],
          child: const MaterialApp(
            home: Scaffold(body: Center(child: ThemeModeIconButton())),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      expect(find.byTooltip(RegExp('^Theme: ')), findsOneWidget);
      handle.dispose();
    });

    testWidgets('Tab never reaches a page covered by the one on view', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final container = ProviderContainer(
        overrides: [
          accessProvider.overrideWith((ref) async => _admin()),
          sharedPreferencesProvider.overrideWithValue(prefs),
          currentWorkspaceProvider.overrideWithValue(
            const Workspace(
              userId: 'u1',
              companyId: 'c1',
              companyName: 'North Trading Demo',
              branchId: 3,
              branchName: 'North Branch',
              canSwitchCompany: false,
              canSwitchBranch: false,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);
      final router = GoRouter(
        initialLocation: '/dashboard/detail',
        routes: [
          ShellRoute(
            builder: (context, state, child) => AppShell(child: child),
            routes: [
              GoRoute(
                path: '/dashboard',
                builder: (context, state) => const TextField(
                  decoration: InputDecoration(labelText: 'Covered list field'),
                ),
                routes: [
                  GoRoute(
                    path: 'detail',
                    builder: (context, state) => const TextField(
                      decoration: InputDecoration(labelText: 'Detail field'),
                    ),
                  ),
                ],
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
      final labels = <String>{};
      for (var i = 0; i < 20; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        expect(tester.takeException(), isNull);
        final focused = FocusManager.instance.primaryFocus?.context;
        final field = focused?.findAncestorWidgetOfExactType<TextField>();
        final label = field?.decoration?.labelText;
        if (label != null) labels.add(label);
      }
      expect(labels, contains('Detail field'));
      expect(labels, isNot(contains('Covered list field')));
    });
  });

  group('AC2: 360x640 at 200 % text: nothing clipped, all reachable', () {
    testWidgets('a filter bar over a list, with the keyboard up: capped and '
        'scrollable, and the focused search keeps the keyboard', (
      tester,
    ) async {
      _smallScreen(tester);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            appBar: AppBar(title: const Text('Customers')),
            body: Column(
              children: [
                ListFilterBar(
                  search: const TextField(
                    decoration: InputDecoration(labelText: 'Search'),
                  ),
                  below: [
                    SwitchListTile(
                      title: const Text('Show archived and inactive'),
                      value: false,
                      onChanged: (_) {},
                    ),
                  ],
                  filters: [
                    ListFilterChip(label: 'Status', value: null, onTap: () {}),
                  ],
                  onClearFilters: () {},
                  countText: 'Showing 20 of 120 customers',
                ),
                Expanded(
                  child: ListView(
                    children: [for (var i = 0; i < 30; i++) Text('Row $i')],
                  ),
                ),
              ],
            ),
          ),
        ),
      );
      await tester.tap(find.byType(TextField));
      await tester.pump();
      tester.view.viewInsets = _keyboard;
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(tester.testTextInput.isVisible, isTrue);
      expect(tester.getSize(find.byType(ListFilterBar)).height, 136);
      expect(find.text('Row 0'), findsOneWidget);
      // Every part of the bar is still reachable.
      await tester.ensureVisible(find.text('Clear filters'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Clear filters').hitTestable(), findsOneWidget);
    });

    testWidgets('facts and actions over a PDF: the header scrolls, its last '
        'action is reachable, and the PDF keeps the rest', (tester) async {
      _smallScreen(tester);
      var printed = false;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            appBar: AppBar(title: const Text('Notice')),
            body: CappedHeader(
              header: Column(
                children: [
                  for (var i = 0; i < 8; i++) Text('Fact $i: a long value'),
                  TextButton(
                    onPressed: () => printed = true,
                    child: const Text('Print'),
                  ),
                ],
              ),
              body: const ColoredBox(
                color: Colors.grey,
                child: Center(child: Text('PDF pages')),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('PDF pages'), findsOneWidget);
      await tester.ensureVisible(find.text('Print'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Print'));
      expect(printed, isTrue);
    });
  });

  group('AC3: a denied camera leaves the manual path', () {
    testWidgets('QR scan at 360x640, 200 % text, keyboard up: the invoice '
        'number search is reachable and opens the register', (tester) async {
      _smallScreen(tester);
      final router = GoRouter(
        initialLocation: '/invoices/scan',
        routes: [
          GoRoute(
            path: '/invoices',
            builder: (context, state) => const Text('register'),
          ),
          GoRoute(
            path: '/invoices/scan',
            builder: (context, state) =>
                const Scaffold(body: InvoiceScanScreen()),
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            qrCameraProvider.overrideWithValue((context, onCode, onDenied) {
              WidgetsBinding.instance.addPostFrameCallback((_) => onDenied());
              return const ColoredBox(color: Colors.black);
            }),
          ],
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text(cameraDeniedMessage), findsOneWidget);
      final number = find.widgetWithText(TextField, 'Invoice number');
      await tester.ensureVisible(number);
      await tester.tap(number);
      await tester.pump();
      tester.view.viewInsets = _keyboard;
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.ensureVisible(number);
      await tester.enterText(number, 'SI-0001');
      await tester.ensureVisible(find.byTooltip('Search invoices'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Search invoices'));
      await tester.pumpAndSettle();
      expect(find.text('register'), findsOneWidget);
    });
  });

  group('AC4: the official PDF is the server\'s, never a phone receipt', () {
    test('no invoice PDF is built on the phone: the only local PDF is the '
        'printed list of manual records (OFF-5)', () {
      final builds = _sources().entries
          .where((e) => e.value.contains('package:pdf/'))
          .map((e) => e.key.replaceAll(r'\', '/'))
          .toList();
      expect(builds, [
        // RON-364 (approved append): the printed audit trail list, as on the
        // web. Not an invoice.
        'lib/features/accounting_audit/presentation/accounting_audit_output.dart',
        'lib/features/offline/presentation/manual_invoice_history_screen.dart',
        // Owner, 2026-12-17: the provisional slip PDF is gone; an offline
        // draft is only shown on screen.
        // RON-457 (approved append): the invoice issued on the phone with a
        // reserved official number. A draft still gets no PDF.
        'lib/features/offline/presentation/offline_invoice_pdf.dart',
      ]);
    });

    test('document screens show the server\'s bytes as page images '
        '(PdfPages), whatever the text size', () {
      final sources = _sources();
      final detail =
          sources['lib/features/invoices/presentation/screens/'
              'invoice_detail_screen.dart']!;
      // Pages are rasterised from the bytes; nothing reflows them.
      expect(detail, contains('class PdfPages'));
      // The invoice document, the buyer view and the credit memo PDF.
      expect(detail, contains('PdfPages(bytes: bytes.bytes)'));
      for (final screen in [
        'lib/features/delivery/presentation/public_buyer_invoice_screen.dart',
        'lib/features/credits/presentation/screens/invoice_credits_screen.dart',
      ]) {
        expect(sources[screen], contains('PdfPages(bytes: file.bytes)'));
      }
      expect(
        sources.values.any(
          (t) => RegExp(
            r'receipt\s*layout|ReceiptView',
            caseSensitive: false,
          ).hasMatch(t),
        ),
        isFalse,
      );
    });
  });
}
