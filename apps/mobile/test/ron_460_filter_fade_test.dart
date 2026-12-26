// RON-460: quick filters that don't fit fade at the edge with more beyond it.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';

void main() {
  testWidgets('every chip is reachable by scrolling, under an edge fade', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SizedBox(
            width: 240,
            child: QuickFilterRow<int>(
              options: const [
                (0, 'All'),
                (1, 'Posted'),
                (2, 'Draft'),
                (3, 'Incomplete drafts'),
              ],
              selected: 0,
              onSelected: (_) {},
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byType(ShaderMask), findsOneWidget);
    await tester.ensureVisible(find.text('Incomplete drafts'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('Incomplete drafts').hitTestable(), findsOneWidget);
  });
}
