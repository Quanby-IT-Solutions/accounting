// RON-459: the floating pill is opaque, and a tab's last row scrolls clear of
// it with either Android navigation and at large text.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/shell/floating_pill_nav.dart';
import 'package:mobile/core/theme/app_styles.dart';

const _items = <PillNavItem>[
  (path: '/dashboard', label: 'Dashboard', icon: Icons.dashboard),
  (path: '/invoices', label: 'Invoices', icon: Icons.receipt),
  (path: '/credit-memos', label: 'Credit Memos', icon: Icons.note),
  (path: '/audit', label: 'Audit Trail', icon: Icons.history),
  (path: '/more', label: 'Setup', icon: Icons.settings),
];

void main() {
  // Gesture navigation, then three buttons.
  for (final inset in [24.0, 48.0]) {
    for (final scale in [1.0, 2.0]) {
      testWidgets('last row clears the pill: inset $inset, text $scale', (
        tester,
      ) async {
        tester.view.physicalSize = const Size(360, 640);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        await tester.pumpWidget(
          MaterialApp(
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(
                padding: EdgeInsets.only(bottom: inset),
                textScaler: TextScaler.linear(scale),
              ),
              child: child!,
            ),
            home: Scaffold(
              extendBody: true,
              body: Builder(
                builder: (context) => ListView(
                  padding: AppLayout.scrollPadding(context, EdgeInsets.zero),
                  children: [
                    for (var i = 0; i < 30; i++)
                      SizedBox(height: 48, child: Text('Row $i')),
                  ],
                ),
              ),
              bottomNavigationBar: FloatingPillBottomNav(
                items: _items,
                selectedIndex: 0,
                onSelected: (_) {},
              ),
            ),
          ),
        );
        await tester.drag(find.byType(ListView), const Offset(0, -3000));
        await tester.pumpAndSettle();

        expect(find.byType(BackdropFilter), findsNothing);
        final fill = tester
            .widgetList<DecoratedBox>(
              find.descendant(
                of: find.byType(FloatingPillBottomNav),
                matching: find.byType(DecoratedBox),
              ),
            )
            .map((box) => box.decoration)
            .whereType<BoxDecoration>()
            .firstWhere((d) => d.border != null)
            .color!;
        expect(fill.a, 1);
        expect(
          tester.getBottomLeft(find.text('Row 29')).dy,
          lessThanOrEqualTo(tester.getTopLeft(find.byType(NavigationBar)).dy),
        );
      });
    }
  }
}
