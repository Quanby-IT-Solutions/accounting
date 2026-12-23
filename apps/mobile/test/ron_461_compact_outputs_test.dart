// RON-461: the export actions are one low row, not tall circles.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/widgets/display/quick_action.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';

void main() {
  testWidgets('three tiles share one row, lower than the round actions', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Column(
            children: [
              QuickActionRow(
                actions: [
                  for (final label in ['Export CSV', 'Print', 'Save as PDF'])
                    QuickAction(
                      shape: QuickActionShape.tile,
                      icon: Icons.print,
                      label: label,
                      onPressed: () {},
                    ),
                ],
              ),
              const EntityRowTile(
                title:
                    'Posted a sales invoice for a customer with a long name '
                    'here',
                titleLines: 2,
              ),
            ],
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    Finder tile(String label) => find.widgetWithText(OutlinedButton, label);
    final first = tester.getRect(tile('Export CSV'));
    for (final label in ['Print', 'Save as PDF']) {
      expect(tester.getRect(tile(label)).top, first.top, reason: label);
      expect(tester.getRect(tile(label)).height, first.height, reason: label);
    }
    // The round actions are about 90 high.
    expect(first.height, lessThan(80));
    expect(
      tester.widget<Text>(find.textContaining('Posted a sales')).maxLines,
      2,
    );
  });
}
