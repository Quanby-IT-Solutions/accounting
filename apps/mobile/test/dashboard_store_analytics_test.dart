import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/widgets/sales_movement_section.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';

import 'support/dashboard_harness.dart';

const _legacy = <String, Object?>{
  'appliedPayments': '0.00',
  'fullySettledCount': 0,
  'openBalanceCount': 0,
  'daily': <Object?>[],
};

const _storeAnalytics = <String, Object?>{
  ..._legacy,
  'salesChannels': [
    {'salesChannel': 'online', 'issuedCount': 3, 'netInvoiced': '450.00'},
    {'salesChannel': 'physical', 'issuedCount': 7, 'netInvoiced': '1200.00'},
    {'salesChannel': 'unclassified', 'issuedCount': 1, 'netInvoiced': '50.00'},
  ],
  'delivery': {
    'emailSent': 11,
    'emailPending': 12,
    'emailFailed': 13,
    'received': 14,
    'qrViewed': 15,
  },
};

void main() {
  test('older analytics responses leave both additions absent', () {
    final report = parseReportAnalytics(_legacy);
    expect(report.salesChannels, isNull);
    expect(report.delivery, isNull);
  });

  test(
    'keeps channel amounts as decimal strings and reads delivery counts',
    () {
      final report = parseReportAnalytics(_storeAnalytics);
      expect(
        report.salesChannels?[InvoiceSalesChannel.online]?.netInvoiced,
        '450.00',
      );
      expect(
        report.salesChannels?[InvoiceSalesChannel.physical]?.issuedCount,
        7,
      );
      expect(report.delivery?.received, 14);
      expect(report.delivery?.qrViewed, 15);
      expect(
        () => parseReportAnalytics({
          ..._storeAnalytics,
          'salesChannels': [
            {'salesChannel': 'web', 'issuedCount': 1, 'netInvoiced': '10.00'},
          ],
        }),
        throwsA(isA<MalformedReport>()),
      );
    },
  );

  testWidgets('shows the store and delivery breakdowns in Sales movement', (
    tester,
  ) async {
    final date = BusinessDate.tryParse('2026-12-20')!;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: SalesMovementSection(
              from: date,
              to: date,
              scope: 'All branches',
              search: const SizedBox.shrink(),
              report: parseDashboardReport({
                'generatedAt': '2026-12-20T01:00:00.000Z',
                'totals': reportTotals,
                'analytics': _storeAnalytics,
                'rows': <Object?>[],
                'rowLimit': 100,
                'truncated': false,
              }),
            ),
          ),
        ),
      ),
    );
    expect(find.text('Sales channels'), findsOneWidget);
    expect(find.text('Online store'), findsOneWidget);
    expect(find.text('Physical store'), findsOneWidget);
    expect(find.text('Unclassified'), findsOneWidget);
    expect(find.text('Invoice delivery'), findsOneWidget);
    expect(find.text('Received via email link'), findsOneWidget);
    expect(find.text('Invoice viewed through QR'), findsOneWidget);
    expect(find.text('15'), findsOneWidget);
  });
}
