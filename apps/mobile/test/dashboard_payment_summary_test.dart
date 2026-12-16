// DSH-4: the payment summary, the ESP own-billing filter and the quick
// periods, as on the web's invoice report panel.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/data/payment_summary.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';

import 'support/dashboard_harness.dart';

/// The DSH-2 fake, with the report's `analytics` and `ownBillingAvailable`,
/// and a 403 for own billing where the workspace may not ask for it.
class _Server extends ReportServer {
  // `analytics` is the DSH-3 harness's field.
  _Server() {
    analytics = {
      'appliedPayments': '949.25',
      'fullySettledCount': 1,
      'openBalanceCount': 1,
      'daily': <Object?>[],
    };
  }
  bool ownBillingAvailable = true;
  bool refuseOwnBilling = false;

  ResponseBody _reply(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final uri = options.uri;
    if (!uri.path.endsWith('/invoice-reports')) {
      return super.fetch(options, requestStream, cancelFuture);
    }
    overviews.add(uri);
    if (uri.queryParameters['ownBillingOnly'] == 'true' && refuseOwnBilling) {
      return _reply({
        'success': false,
        'error': {'code': 'FORBIDDEN', 'message': 'anything'},
      }, status: 403);
    }
    return _reply({
      'ownBillingAvailable': ownBillingAvailable,
      'generatedAt': '2026-12-09T23:47:00.000Z',
      'totals': totals,
      'analytics': ?analytics,
      'rows': rows,
      'rowLimit': 100,
      'truncated': truncated,
    });
  }
}

Map<String, Object?> _body({Object? analytics, Object? own}) => {
  'generatedAt': '2026-12-09T23:47:00.000Z',
  'totals': reportTotals,
  'rows': <Object?>[],
  'rowLimit': 100,
  'truncated': false,
  'analytics': ?analytics,
  'ownBillingAvailable': ?own,
};

void main() {
  group('the report answer', () {
    test('analytics give the payment summary, as the server wrote it', () {
      final report = parseDashboardReport(
        _body(
          analytics: {
            'appliedPayments': '949.25',
            'fullySettledCount': 3,
            'openBalanceCount': 0,
            'daily': <Object?>[],
          },
          own: true,
        ),
      );
      expect(report.payment!.appliedPayments, '949.25');
      expect(report.payment!.fullySettledCount, 3);
      expect(report.payment!.openBalanceCount, 0);
      expect(report.ownBillingAvailable, isTrue);
    });

    test('an older server (no analytics, no flag): no summary, no own '
        'billing', () {
      final report = parseDashboardReport(_body());
      expect(report.payment, isNull);
      expect(report.ownBillingAvailable, isFalse);
    });

    test('anything else makes the whole report "failed"', () {
      for (final analytics in [
        'x',
        {
          'appliedPayments': 949.25,
          'fullySettledCount': 1,
          'openBalanceCount': 1,
        },
        {
          'appliedPayments': '9,49',
          'fullySettledCount': 1,
          'openBalanceCount': 1,
        },
        {
          'appliedPayments': '1.00',
          'fullySettledCount': -1,
          'openBalanceCount': 1,
        },
        {
          'appliedPayments': '1.00',
          'fullySettledCount': 1,
          'openBalanceCount': '1',
        },
      ]) {
        expect(
          () => parseDashboardReport(_body(analytics: analytics)),
          throwsA(isA<MalformedReport>()),
          reason: '$analytics',
        );
      }
      expect(
        () => parseDashboardReport(_body(own: 'true')),
        throwsA(isA<MalformedReport>()),
      );
    });

    test('the share applied is worked out in cents and written as the web '
        'writes it', () {
      expect(appliedShare('949.25', '1249.50'), '75.97');
      expect(appliedShare('624.75', '1249.50'), '50');
      expect(appliedShare('125.00', '1000.00'), '12.5');
      expect(appliedShare('0.01', '100.00'), '0.01');
      expect(appliedShare('1500.00', '1000.00'), '150');
      expect(appliedShare('1.00', '0.00'), isNull);
      expect(appliedShare('x', '1.00'), isNull);
    });
  });

  group('filters', () {
    test('quick periods are Philippine dates from today', () {
      final presets = reportPresets(BusinessDate.tryParse('2026-12-10')!);
      expect(
        [for (final p in presets) '${p.label} ${p.from} ${p.to}'],
        [
          'Month to date 2026-12-01 2026-12-10',
          'Last month 2026-11-01 2026-11-30',
          'Last 90 days 2026-09-12 2026-12-10',
          'Last 12 months 2025-12-11 2026-12-10', // RON-412
        ],
      );
      // Across a year and a leap February.
      final march = reportPresets(BusinessDate.tryParse('2028-03-01')!);
      expect(march[1].from.toIso(), '2028-02-01');
      expect(march[1].to.toIso(), '2028-02-29');
      final january = reportPresets(BusinessDate.tryParse('2027-01-05')!);
      expect(january[1].from.toIso(), '2026-12-01');
      expect(january[1].to.toIso(), '2026-12-31');
      for (final preset in [...presets, ...march, ...january]) {
        expect(reportPeriodError(preset.from, preset.to), isNull);
      }
    });

    test('own billing is sent only when chosen, and names the CSV as the '
        'server does', () {
      final filters = ReportFilters.monthToDate(DateTime.utc(2026, 12, 10, 2));
      expect(filters.toQuery().containsKey('ownBillingOnly'), isFalse);
      final own = filters.copyWith(ownBillingOnly: true);
      expect(own.toQuery()['ownBillingOnly'], 'true');
      expect(own == filters, isFalse);
      expect(
        csvExportFileName(own),
        'invoice-report-own-billing-2026-12-01-to-2026-12-10.csv',
      );
      expect(
        csvExportFileName(filters),
        'invoice-report-2026-12-01-to-2026-12-10.csv',
      );
    });
  });

  group('screen', () {
    late _Server server;
    late Directory dir;

    setUp(() {
      server = _Server();
      dir = Directory.systemTemp.createTempSync('dsh4');
    });
    tearDown(() {
      if (dir.existsSync()) dir.deleteSync(recursive: true);
    });

    testWidgets('AC1: the payment summary shows the server\'s figures', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpDashboard(tester, server, exportDir: dir);
      expect(find.text('Payment summary'), findsOneWidget);
      expect(find.text('For invoices dated in this period'), findsOneWidget);
      expect(find.text('₱949.25'), findsOneWidget);
      expect(find.text('75.97% of net invoiced applied'), findsOneWidget);
      expect(find.bySemanticsLabel('No balance due, 1'), findsOneWidget);
      expect(find.bySemanticsLabel('With an open balance, 1'), findsOneWidget);
      expect(
        find.text('Payments applied include recorded withholding.'),
        findsOneWidget,
      );
      handle.dispose();
    });

    testWidgets('AC1: no analytics, no payment summary (nothing is worked '
        'out on the phone)', (tester) async {
      server.analytics = null;
      await pumpDashboard(tester, server, exportDir: dir);
      expect(find.text('Payment summary'), findsNothing);
      expect(find.textContaining('of net invoiced applied'), findsNothing);
    });

    testWidgets('AC2: a quick period applies at once and is marked', (
      tester,
    ) async {
      await pumpDashboard(tester, server, exportDir: dir);
      ChoiceChip chip(String label) => tester.widget<ChoiceChip>(
        find.ancestor(of: find.text(label), matching: find.byType(ChoiceChip)),
      );
      expect(chip('Last 12 months').selected, isTrue); // RON-412
      expect(chip('Month to date').selected, isFalse); // RON-412
      expect(chip('Last month').selected, isFalse);
      await tester.tap(find.text('Last month'));
      await tester.pumpAndSettle();
      expect(server.overviews.last.queryParameters['from'], '2026-11-01');
      expect(server.overviews.last.queryParameters['to'], '2026-11-30');
      expect(chip('Last month').selected, isTrue);
      await tester.tap(find.text('Last 90 days'));
      await tester.pumpAndSettle();
      expect(server.overviews.last.queryParameters['from'], '2026-09-12');
      expect(server.overviews.last.queryParameters['to'], '2026-12-10');
    });

    testWidgets('AC3: ESP own billing is offered only where the server says '
        'so, and is sent when applied', (tester) async {
      await pumpDashboard(tester, server, exportDir: dir);
      await tester.tap(find.byTooltip('Filters'));
      await tester.pumpAndSettle();
      expect(find.text('ESP own billing'), findsOneWidget);
      await tester.ensureVisible(find.text('ESP own billing only'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('ESP own billing only'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();
      expect(server.overviews.last.queryParameters['ownBillingOnly'], 'true');
      // The applied filter shows as a chip that removes it.
      expect(find.text('ESP own billing only'), findsOneWidget);
    });

    testWidgets('AC3: without ownBillingAvailable the filter is not offered', (
      tester,
    ) async {
      server.ownBillingAvailable = false;
      await pumpDashboard(tester, server, exportDir: dir);
      await tester.tap(find.byTooltip('Filters'));
      await tester.pumpAndSettle();
      expect(find.text('ESP own billing'), findsNothing);
      expect(
        server.overviews.every(
          (u) => !u.queryParameters.containsKey('ownBillingOnly'),
        ),
        isTrue,
      );
    });

    testWidgets('AC3: own billing refused (403): the notice and Clear only, '
        'no numbers; clearing returns to the standard report', (tester) async {
      server.refuseOwnBilling = true;
      await pumpDashboard(tester, server, exportDir: dir);
      await tester.tap(find.byTooltip('Filters'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('ESP own billing only'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('ESP own billing only'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();
      expect(
        find.textContaining(
          'ESP own billing availability could not be '
          'verified',
        ),
        findsOneWidget,
      );
      expect(find.text('₱949.25'), findsNothing);
      expect(find.text('You don’t have access'), findsNothing);
      await tester.tap(find.text('Clear ESP own-billing filter'));
      await tester.pumpAndSettle();
      expect(
        server.overviews.last.queryParameters.containsKey('ownBillingOnly'),
        isFalse,
      );
      expect(find.text('Payment summary'), findsOneWidget);
    });

    testWidgets('320 px wide at 200 % text: no overflow', (tester) async {
      await pumpDashboard(
        tester,
        server,
        exportDir: dir,
        size: const Size(320, 6000),
        textScale: 2,
      );
      expect(tester.takeException(), isNull);
      expect(find.text('Payment summary'), findsOneWidget);
      expect(find.text('Last 90 days'), findsOneWidget);
    });
  });
}
