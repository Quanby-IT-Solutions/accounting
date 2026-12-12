// REL-4: the accessibility row of the release matrix on the redesigned
// (UI/UX P1) shell. BUG-REL4-3: Tab must reach every row of a long, lazily
// built list. BUG-REL4-4: a tab root's large title must not crowd out its
// list when the keyboard is up at 360x640 and 200 % text.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:shared_preferences/shared_preferences.dart';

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
  testWidgets('BUG-REL4-3: Tab reaches every row of a long lazy list in '
      'order, scrolling each into view', (tester) async {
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
      initialLocation: '/dashboard/list',
      routes: [
        ShellRoute(
          builder: (context, state, child) => AppShell(child: child),
          routes: [
            GoRoute(
              path: '/dashboard',
              builder: (context, state) => const SizedBox.shrink(),
              routes: [
                GoRoute(
                  path: 'list',
                  builder: (context, state) => ListView.builder(
                    itemCount: 30,
                    itemBuilder: (context, i) => SizedBox(
                      height: 120,
                      child: TextButton(
                        onPressed: () {},
                        child: Text('Row $i'),
                      ),
                    ),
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
    final reached = <int>[];
    for (var i = 0; i < 80 && !reached.contains(29); i++) {
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      final text = FocusManager.instance.primaryFocus?.context
          ?.findAncestorWidgetOfExactType<TextButton>()
          ?.child;
      if (text is Text && text.data!.startsWith('Row ')) {
        final row = int.parse(text.data!.substring(4));
        if (!reached.contains(row)) reached.add(row);
      }
    }
    expect(reached, List<int>.generate(30, (i) => i));
  });

  group('BUG-REL4-4: a tab root title on a short screen', () {
    Future<void> pumpTitle(
      WidgetTester tester, {
      required bool keyboard,
    }) async {
      tester.view.devicePixelRatio = 2;
      tester.view.physicalSize = const Size(720, 1280);
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            appBar: AppBar(title: const Text('North Trading Demo')),
            body: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const AppScreenTitle(
                  lead: 'Credit ',
                  emphasis: 'memos',
                  dateline: 'Saturday, 12 December',
                ),
                Expanded(
                  child: Column(
                    children: [
                      ListFilterBar(
                        search: const TextField(
                          decoration: InputDecoration(
                            labelText: 'Search invoices',
                          ),
                        ),
                        countText: 'Showing 20 of 120 invoices',
                      ),
                      Expanded(
                        child: ListView(
                          children: [
                            for (var i = 0; i < 20; i++) Text('Row $i'),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      );
      if (keyboard) {
        await tester.tap(find.byType(TextField));
        await tester.pump();
        tester.view.viewInsets = const FakeViewPadding(bottom: 600);
      }
      await tester.pumpAndSettle();
    }

    testWidgets('with the keyboard up the title stays, compact (one line, '
        'no date line), and nothing overflows', (tester) async {
      await pumpTitle(tester, keyboard: true);
      expect(tester.takeException(), isNull);
      expect(find.text('Saturday, 12 December'), findsNothing);
      expect(find.bySemanticsLabel(RegExp('Credit memos')), findsOneWidget);
      expect(tester.testTextInput.isVisible, isTrue);
    });

    testWidgets('on a tall screen it stays the large title with its date '
        'line', (tester) async {
      await pumpTitle(tester, keyboard: false);
      expect(tester.takeException(), isNull);
      expect(find.text('Saturday, 12 December'), findsOneWidget);
    });
  });
}
