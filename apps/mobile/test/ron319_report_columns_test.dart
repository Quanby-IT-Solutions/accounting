// RON-319: the web's TIN, VAT breakdown and paper copy on downtime rows, and
// the review reasons on reconciliation.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/features/offline/data/downtime_report.dart';
import 'package:mobile/features/offline/data/offline_reconciliation.dart';
import 'package:mobile/features/offline/presentation/downtime_report_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

Map<String, Object?> _row(String id, String source, {Object? paperRecordId}) =>
    {
      'id': id,
      'source': source,
      'paperRecordId': ?paperRecordId,
      'provisionalNumber': 'PB-$id',
      'offlineCreatedAt': '2026-12-04',
      'customerName': 'Buyer',
      'customerTin': '123-456-789-00000',
      'vatable': '100.00',
      'vat': '12.00',
      'exempt': '1.00',
      'zeroRated': '2.00',
      'total': '115.00',
      'status': 'recorded',
    };

Map<String, Object?> _report(List<Map<String, Object?>> rows) => {
  'rows': rows,
  'totals': {
    'count': rows.length,
    'vatable': '900.00',
    'vat': '90.00',
    'exempt': '9.00',
    'zeroRated': '8.00',
    'total': '999.00',
  },
};

class _Server implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async => ResponseBody.fromString(
    jsonEncode(
      _report([_row('paper:7', 'paper', paperRecordId: 7)]),
    ),
    200,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );

  @override
  void close({bool force = false}) {}
}

void main() {
  test('only a paper row with a positive record ID has a copy', () {
    final rows = parseDowntimeReport(
      _report([
        _row('paper:7', 'paper', paperRecordId: 7),
        _row('manual-paper:9', 'paper'),
        _row('offline:1', 'offline', paperRecordId: 3),
        _row('paper:0', 'paper', paperRecordId: 0),
      ]),
    ).rows;
    expect(rows.map((r) => r.paperRecordId), [7, null, null, null]);
    expect(rows.first.customerTin, '123-456-789-00000');
  });

  test('the server\'s review reasons are kept', () {
    final mapping = parseOfflineReconciliation({
      'invoices': [
        {
          'id': 1,
          'status': 'issued',
          'reviewReasons': ['The acknowledgment is incomplete.'],
        },
        {'id': 2, 'status': 'issued'},
      ],
      'notices': <Object>[],
    }).mappings;
    expect(mapping.first.reviewReasons, ['The acknowledgment is incomplete.']);
    expect(mapping.last.reviewReasons, isEmpty);
  });

  Future<void> pump(WidgetTester tester, {int? branchId}) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    const facts = AccessFacts(
      allowedRoutes: {'/accounting/sales-invoice'},
      isReadOnlyWorkspace: false,
      isFirmAdmin: false,
      isAdmin: true,
      workspaceRole: null,
      isClientWorkspace: false,
      hasWorkspace: true,
      concreteBranch: true,
    );
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = _Server(),
        ),
        accessProvider.overrideWith(
          (ref) async => Access(facts, computeCapabilities(facts)),
        ),
        appLinkHostsProvider.overrideWithValue({'invoices.example'}),
        currentWorkspaceProvider.overrideWithValue(
          Workspace(
            userId: 'u1',
            companyId: 'c1',
            companyName: 'Example',
            branchId: branchId,
            branchName: branchId == null ? 'All branches' : 'Branch 1',
            canSwitchCompany: false,
            canSwitchBranch: false,
          ),
        ),
      ],
    );
    addTearDown(container.dispose);
    final router = GoRouter(
      initialLocation: downtimeReportPath,
      routes: [
        GoRoute(
          path: downtimeReportPath,
          builder: (context, state) =>
              const Scaffold(body: DowntimeReportScreen()),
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
  }

  testWidgets('a row shows its TIN, VAT breakdown and copy actions', (
    tester,
  ) async {
    await pump(tester);
    expect(find.text('123-456-789-00000'), findsOneWidget);
    for (final amount in ['100.00', '12.00', '1.00', '2.00']) {
      expect(find.text(amount), findsOneWidget);
    }
    expect(find.text('View non-posting copy'), findsOneWidget);
    expect(find.text('Copy authenticated link'), findsOneWidget);
  });

  testWidgets('a concrete branch is told copies need All branches', (
    tester,
  ) async {
    await pump(tester, branchId: 1);
    expect(find.text('View non-posting copy'), findsNothing);
    expect(
      find.text('Source-record copies are available only from All branches.'),
      findsOneWidget,
    );
  });
}
