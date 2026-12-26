// RON-412: the dashboard opens on the last 12 months, as the web does: 365
// Philippine days ending today, inside the report's 366-day limit.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/data/payment_summary.dart';

import 'support/dashboard_harness.dart';

void main() {
  test('365 days ending today in Manila, across a year end and a leap day', () {
    for (final (now, from, to) in [
      (DateTime.utc(2026, 12, 10, 2), '2025-12-11', '2026-12-10'),
      // 16:30 UTC is already the next day in Manila.
      (DateTime.utc(2026, 12, 31, 16, 30), '2026-01-02', '2027-01-01'),
      (DateTime.utc(2028, 3, 1, 2), '2027-03-03', '2028-03-01'),
    ]) {
      final filters = ReportFilters.lastTwelveMonths(now);
      expect(filters.from.toIso(), from);
      expect(filters.to.toIso(), to);
      expect(filters.from.daysInclusiveTo(filters.to), 365);
      expect(filters.periodError, isNull);
      // The chip is the same period, so it is marked when the screen opens.
      final preset = reportPresets(BusinessDate.todayInManila(now)).last;
      expect(preset.label, 'Last 12 months');
      expect(preset.matches(filters), isTrue);
    }
  });

  testWidgets('it opens on the last 12 months, says so, and the chip brings '
      'it back', (tester) async {
    final dir = Directory.systemTemp.createTempSync('ron-412');
    addTearDown(() => dir.deleteSync(recursive: true));
    final server = ReportServer();
    await pumpDashboard(tester, server, exportDir: dir);
    bool selected(String label) => tester
        .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, label))
        .selected;
    expect(server.overviews.single.queryParameters, {
      'from': '2025-12-11',
      'to': '2026-12-10',
    });
    expect(selected('Last 12 months'), isTrue);
    expect(find.text('Dec 11, 2025 – Dec 10, 2026'), findsOneWidget);
    expect(
      find.textContaining(RegExp('this month', caseSensitive: false)),
      findsNothing,
    );

    await tester.tap(find.text('Month to date'));
    await tester.pumpAndSettle();
    expect(
      filteredReports(server.overviews).last.queryParameters['from'],
      '2026-12-01',
    );
    expect(selected('Last 12 months'), isFalse);

    await tester.tap(find.widgetWithText(ChoiceChip, 'Last 12 months'));
    await tester.pumpAndSettle();
    expect(server.overviews.last.queryParameters['from'], '2025-12-11');
    expect(selected('Last 12 months'), isTrue);
  });
}
