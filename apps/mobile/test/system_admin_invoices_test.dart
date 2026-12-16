// RON-368: the system invoices page and an invoice's details.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/data/system_admin.dart';

import 'support/admin_harness.dart';
import 'support/system_admin_harness.dart';

Map<String, Object?> _detail({bool lines = true}) => {
  ...invoiceRow(),
  'customerTin': '000-000-001',
  'grossAmount': '1234667.89',
  'discountAmount': '100.00',
  'vatableAmount': '1102292.76',
  'vatExemptAmount': '0.00',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '132275.13',
  'withholdingTax': '0.00',
  'amountPaid': '1234467.79',
  'createdAt': '2026-12-10T00:30:00.000Z',
  'postedAt': '2026-12-10T00:31:00.000Z',
  'lines': [
    if (lines)
      {
        'lineNo': 1,
        'description': 'Sample service',
        'quantity': '2.5000',
        'unit': 'hour',
        'unitPrice': '493827.16',
        'netAmount': '1234567.89',
      },
  ],
};

void main() {
  SystemServer server({
    bool empty = false,
    int total = 1,
    bool lines = true,
    Object netAmount = '1234567.89',
  }) => SystemServer({
    'invoices': (query) => {
      'items': [
        if (!empty) {...invoiceRow(), 'netAmount': netAmount},
      ],
      'total': empty ? 0 : total,
      'page': query['page'],
    },
    'invoices/7': (_) => _detail(lines: lines),
  });

  testWidgets('lists invoices and opens one with its items and totals', (
    tester,
  ) async {
    final s = server();
    await pumpSystem(tester, s, location: '/invoices');
    expect(
      find.bySemanticsLabel(
        '0000000042, Alpha Sample Trading, ₱1,234,567.89, Partially paid',
      ),
      findsOneWidget,
    );
    await tapAdmin(tester, find.text('0000000042'));
    expect(find.text('Invoice 0000000042'), findsOneWidget);
    expect(find.text('Sample service'), findsOneWidget);
    expect(find.text('2.5 hour × ₱493,827.16'), findsOneWidget);
    for (final fact in [
      'Invoice date, Dec 10, 2026',
      'Customer, Sample Buyer',
      'Customer TIN, 000-000-001',
      'Branch, Main',
      'Type, Charge sale',
      'VATable sales, ₱1,102,292.76',
      'VAT-exempt sales, ₱0.00',
      'Zero-rated sales, ₱0.00',
      'VAT, ₱132,275.13',
      'Discount, ₱100.00',
      'Withholding tax, ₱0.00',
      'Invoice total, ₱1,234,567.89',
      'Paid, ₱1,234,467.79',
      'Balance due, ₱100.10',
    ]) {
      expect(find.bySemanticsLabel(fact), findsOneWidget, reason: fact);
    }
    expect(s.requests.every((r) => r.method == 'GET'), isTrue);
  });

  testWidgets('an invoice with no items', (tester) async {
    await pumpSystem(tester, server(lines: false), location: '/invoices');
    await tapAdmin(tester, find.text('0000000042'));
    expect(find.text('No items on this invoice.'), findsOneWidget);
  });

  testWidgets('filters by status and company, from page 1', (tester) async {
    final s = server(total: 60);
    await pumpSystem(tester, s, location: '/invoices?company=alpha');
    await tapAdmin(tester, find.text('Next'));
    await tapAdmin(tester, find.text('Status'));
    expect(find.text('All statuses'), findsOneWidget);
    await tapAdmin(tester, find.text('Voided'));
    expect(find.text('Status: Voided'), findsOneWidget);
    expect(s.to('invoices').last.queryParameters, {
      'page': 1,
      'companyId': 'alpha',
      'status': 'voided',
    });
    await tapAdmin(tester, find.text('Status: Voided'));
    await tapAdmin(tester, find.text('All statuses'));
    expect(s.to('invoices').last.queryParameters, {
      'page': 1,
      'companyId': 'alpha',
    });
  });

  testWidgets('items that fail to load keep the facts and offer Retry', (
    tester,
  ) async {
    final s = server();
    await pumpSystem(tester, s, location: '/invoices');
    s.status = 500;
    await tapAdmin(tester, find.text('0000000042'));
    expect(
      find.text('We couldn’t load the items on this invoice.'),
      findsOneWidget,
    );
    expect(find.bySemanticsLabel('Customer, Sample Buyer'), findsOneWidget);
    s.status = 200;
    await tapAdmin(tester, find.text('Retry'));
    expect(find.text('Sample service'), findsOneWidget);
  });

  testWidgets('a refused invoice drops the invoice and the list', (
    tester,
  ) async {
    final s = server();
    final app = await pumpSystem(tester, s, location: '/invoices');
    s.status = 403;
    await tapAdmin(tester, find.text('0000000042'));
    expect(find.text('You don’t have access'), findsOneWidget);
    expect(
      find.textContaining('0000000042', skipOffstage: false),
      findsNothing,
    );
    expect(app.container.exists(systemInvoiceProvider(7)), isFalse);
  });

  testWidgets('money as a number is refused, never shown (P05)', (
    tester,
  ) async {
    await pumpSystem(tester, server(netAmount: 12.5), location: '/invoices');
    expect(find.text('We couldn’t load these records.'), findsOneWidget);
  });

  testWidgets('empty and denied', (tester) async {
    final s = server(empty: true);
    await pumpSystem(tester, s, location: '/invoices');
    expect(find.text('No invoices here yet.'), findsOneWidget);
    s.status = 403;
    await tester.fling(find.byType(ListView), const Offset(0, 1500), 3000);
    await settleAdmin(tester);
    expect(find.text('You don’t have access'), findsOneWidget);
  });

  for (final brightness in Brightness.values) {
    testWidgets('fits 360x640 at 200 % text, ${brightness.name}', (
      tester,
    ) async {
      await pumpSystem(
        tester,
        server(total: 60),
        location: '/invoices?company=alpha',
        size: const Size(360, 640),
        textScale: 2,
        theme: ThemeData(brightness: brightness),
      );
      expect(tester.takeException(), isNull);
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await tapSystemRow(tester, '0000000042');
      expect(tester.takeException(), isNull);
      await tester.scrollUntilVisible(
        find.text('Balance due'),
        300,
        scrollable: find
            .descendant(
              of: find.byType(ListView),
              matching: find.byType(Scrollable),
            )
            .first,
      );
      expect(tester.takeException(), isNull);
    });
  }
}
