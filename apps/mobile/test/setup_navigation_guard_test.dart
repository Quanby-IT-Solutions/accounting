// Release 2 UI/UX U1 and U2: Back from a More sub-screen returns to More,
// and leaving a form with unsaved input asks first.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';

class _Form extends StatefulWidget {
  const _Form();

  @override
  State<_Form> createState() => _FormState();
}

class _FormState extends State<_Form> {
  final _code = TextEditingController();

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: UnsavedChangesGuard(
        dirty: _code.text.isNotEmpty,
        formName: 'tax code',
        child: const BackButton(),
      ),
      title: const Text('Add tax code'),
    ),
    body: TextField(
      controller: _code,
      onChanged: (_) => setState(() {}),
      decoration: const InputDecoration(labelText: 'Code'),
    ),
  );
}

void main() {
  Future<ProviderContainer> pumpForm(WidgetTester tester) async {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(
                  context,
                ).push<void>(MaterialPageRoute(builder: (_) => const _Form())),
                child: const Text('Tax Settings list'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Tax Settings list'));
    await tester.pumpAndSettle();
    return container;
  }

  group('U2 unsaved-changes guard', () {
    testWidgets('a clean form leaves with no prompt', (tester) async {
      await pumpForm(tester);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.text('Tax Settings list'), findsOneWidget);
    });

    testWidgets('← on a dirty form asks; Keep editing keeps the input', (
      tester,
    ) async {
      final container = await pumpForm(tester);
      await tester.enterText(find.byType(TextField), 'VAT12');
      await tester.pumpAndSettle();
      expect(container.read(unsavedChangesProvider), isNotEmpty);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsOneWidget);
      await tester.tap(find.text('Keep editing'));
      await tester.pumpAndSettle();
      expect(find.text('Add tax code'), findsOneWidget);
      expect(find.text('VAT12'), findsOneWidget);
    });

    testWidgets('system Back on a dirty form asks; Discard leaves', (
      tester,
    ) async {
      final container = await pumpForm(tester);
      await tester.enterText(find.byType(TextField), 'VAT12');
      await tester.pumpAndSettle();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsOneWidget);
      await tester.tap(find.text('Discard'));
      await tester.pumpAndSettle();
      expect(find.text('Tax Settings list'), findsOneWidget);
      expect(container.read(unsavedChangesProvider), isEmpty);
    });

    testWidgets('a form a workspace switch discarded leaves quietly', (
      tester,
    ) async {
      final container = await pumpForm(tester);
      await tester.enterText(find.byType(TextField), 'VAT12');
      await tester.pumpAndSettle();
      container.read(unsavedChangesProvider.notifier).discardAll();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.text('Tax Settings list'), findsOneWidget);
    });
  });

  group('U1 More sub-screens sit on a back stack', () {
    testWidgets('Back from a /more/* screen goes to More, not out', (
      tester,
    ) async {
      final more = shellDestinations
          .where((d) => d.path.startsWith('/more/'))
          .toList();
      expect(more.map((d) => d.path), contains('/more/invoice-setup'));
      // The same shape as app_router.dart: sub-screens are children of More.
      final router = GoRouter(
        initialLocation: '/more',
        routes: [
          ShellRoute(
            builder: (context, state, child) => Scaffold(body: child),
            routes: [
              GoRoute(
                path: '/more',
                builder: (context, state) => const Text('More list'),
                routes: [
                  for (final d in more)
                    GoRoute(
                      path: d.path.substring('/more/'.length),
                      builder: (context, state) => Text(d.label),
                    ),
                ],
              ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(MaterialApp.router(routerConfig: router));
      router.go('/more/invoice-setup');
      await tester.pumpAndSettle();
      expect(find.text('Invoice Setup'), findsOneWidget);
      final handled = await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(handled, isTrue);
      expect(find.text('More list'), findsOneWidget);
    });
  });
}
