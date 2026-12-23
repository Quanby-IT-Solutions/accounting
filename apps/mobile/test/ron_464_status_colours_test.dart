// RON-464: status pills mean what the web's badges mean: posted green,
// rejected red, everything that is not live grey.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

void main() {
  for (final colors in [BrandColors.light, BrandColors.dark]) {
    testWidgets('web colour meaning, ${colors.brightness.name}', (
      tester,
    ) async {
      for (final (label, hue) in [
        ('Posted', StatusHue.positive),
        ('Partially paid', StatusHue.positive),
        ('Draft', StatusHue.neutral),
        ('Voided', StatusHue.neutral),
        ('Refunded', StatusHue.neutral),
        ('Rejected', StatusHue.danger),
      ]) {
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData(colorScheme: colors),
            home: Center(child: StatusPill(label)),
          ),
        );
        await tester.pumpAndSettle();
        final box = tester.widget<Container>(
          find.descendant(
            of: find.byType(StatusPill),
            matching: find.byType(Container),
          ),
        );
        expect(
          (box.decoration! as BoxDecoration).color,
          BrandColors.status(colors, hue).$1,
          reason: label,
        );
      }
    });
  }
}
