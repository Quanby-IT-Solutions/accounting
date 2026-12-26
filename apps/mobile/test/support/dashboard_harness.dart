// DSH-2: a fake invoice-reports server and a pumped dashboard, shared by the
// preview and export tests.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/screens/dashboard_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

const reportTotals = {
  'recordCount': 2,
  'issuedCount': 2,
  'draftCount': 0,
  'voidedCount': 0,
  'cancelledCount': 0,
  'originalInvoiced': '1500.00',
  'credits': '250.50',
  'netInvoiced': '1249.50',
  'outstanding': '300.25',
  'tenderRefunds': '10.00',
};

Map<String, Object?> reportRow(
  int id, {
  Map<String, Object?> extra = const {},
}) => {
  'id': id,
  'invoiceNo': id.toString().padLeft(6, '0'),
  'issueDate': '2026-12-0${(id % 9) + 1}',
  'branchId': 1,
  'branchName': 'North Branch',
  'customerName': 'Customer $id',
  'status': 'posted',
  'deliveryStatus': 'sent',
  'originalAmount': '100.00',
  'creditAmount': '0.00',
  'netAmount': '100.00',
  'outstanding': '40.00',
  'tenderRefunds': '0.00',
  'includedInTotals': true,
  ...extra,
};

/// Answers `/invoice-reports` and `/invoice-reports/csv` and records each.
class ReportServer implements HttpClientAdapter {
  final overviews = <Uri>[];
  final exports = <Uri>[];
  Map<String, Object?> totals = reportTotals;
  List<Map<String, Object?>> rows = [reportRow(1), reportRow(2)];
  bool truncated = false;

  /// The `analytics` block (DSH-3); left out of the answer when null, as an
  /// older server does.
  Map<String, Object?>? analytics;

  /// What the CSV route answers; [csvStatus] other than 200 is a refusal.
  int csvStatus = 200;
  bool csvOffline = false;
  String csv =
      '\uFEFFInvoice number,Customer,Net invoiced\r\n'
      '000001,Customer 1,100.00\r\n'
      "000002,'=cmd,100.00\r\n";
  int? csvRowCount;
  String? csvFileName;

  /// Completes the next CSV answer when set (to switch workspace meanwhile).
  Future<void>? csvGate;

  ResponseBody _json(Object? body, {int status = 200}) =>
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
    if (uri.path.endsWith('/invoice-reports/csv')) {
      exports.add(uri);
      if (csvGate != null) await csvGate;
      if (csvOffline) {
        throw DioException.connectionError(
          requestOptions: options,
          reason: 'offline',
        );
      }
      if (csvStatus != 200) {
        return _json({'message': 'refused'}, status: csvStatus);
      }
      final q = uri.queryParameters;
      return _json({
        'fileName':
            csvFileName ?? 'invoice-report-${q['from']}-to-${q['to']}.csv',
        'mimeType': 'text/csv',
        'bodyBase64': base64Encode(utf8.encode(csv)),
        'rowCount': csvRowCount ?? totals['recordCount'],
      });
    }
    if (uri.path.endsWith('/invoice-reports')) {
      overviews.add(uri);
      return _json({
        'generatedAt': '2026-12-09T23:47:00.000Z',
        'totals': totals,
        'analytics': ?analytics,
        'rows': rows,
        'rowLimit': 100,
        'truncated': truncated,
      });
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}

/// The report's own requests once it is filtered. The summary cards also ask
/// for the plain last 12 months of the harness clock, which is left out here.
List<Uri> filteredReports(List<Uri> asked) => [
  for (final uri in asked)
    if (!mapEquals(uri.queryParameters, const {
      'from': '2025-12-11',
      'to': '2026-12-10',
    }))
      uri,
];

/// Records what would be shared and how the sheet closed.
class FakeSharePlatform implements CsvSharePlatform {
  final shared = <({String path, String name, Uint8List bytes})>[];
  bool dismiss = false;
  bool fail = false;

  @override
  Future<bool> share(File file, String fileName, {Rect? origin}) async {
    shared.add((
      path: file.path,
      name: fileName,
      bytes: await file.readAsBytes(),
    ));
    if (fail) throw StateError('share failed');
    return !dismiss;
  }
}

Workspace testWorkspace({int? branchId = 1}) => Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: branchId,
  branchName: branchId == null ? 'All branches' : 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: branchId == null,
);

Access testAccess({bool dashboard = true, bool invoices = true}) {
  final facts = AccessFacts(
    allowedRoutes: {
      if (dashboard) '/dashboard',
      if (invoices) '/accounting/sales-invoice',
    },
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

final testWorkspaceProvider = NotifierProvider<TestWs, Workspace>(
  () => throw UnimplementedError('overridden per test'),
);

class TestWs extends Notifier<Workspace> {
  TestWs(this._initial);

  final Workspace _initial;

  @override
  Workspace build() => _initial;

  void set(Workspace next) => state = next;
}

/// Dec 1 to Dec 10, 2026: the month to date at the harness clock.
const decemberSoFar = ('2026-12-01', '2026-12-10');

/// Pumps the dashboard against [server], with exports written to [exportDir].
/// It opens on the last 12 months (RON-412), or on [period] when given.
Future<ProviderContainer> pumpDashboard(
  WidgetTester tester,
  ReportServer server, {
  required Directory exportDir,
  FakeSharePlatform? share,
  Workspace? workspace,
  Access? access,
  Size size = const Size(800, 2400),
  double textScale = 1,
  ThemeData? theme,
  bool disableAnimations = false,
  (String, String)? period,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
    ..httpClientAdapter = server;
  final c = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(dio),
      accessProvider.overrideWith((ref) async => access ?? testAccess()),
      testWorkspaceProvider.overrideWith(
        () => TestWs(workspace ?? testWorkspace()),
      ),
      currentWorkspaceProvider.overrideWith(
        (ref) => ref.watch(testWorkspaceProvider),
      ),
      dashboardClockProvider.overrideWithValue(
        () => DateTime.utc(2026, 12, 10, 2),
      ),
      csvSharePlatformProvider.overrideWithValue(share ?? FakeSharePlatform()),
      csvExportDirectoryProvider.overrideWithValue((_) async => exportDir),
    ],
  );
  addTearDown(c.dispose);
  if (period case (final from, final to)) {
    // Held, so the period is still there when the screen starts to watch it.
    c.listen(dashboardFiltersProvider, (_, _) {});
    c
        .read(dashboardFiltersProvider.notifier)
        .setPeriod(BusinessDate.tryParse(from)!, BusinessDate.tryParse(to)!);
  }
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: c,
      child: MaterialApp(
        theme: theme,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            textScaler: TextScaler.linear(textScale),
            disableAnimations: disableAnimations ? true : null,
          ),
          child: child!,
        ),
        home: const Scaffold(body: DashboardScreen()),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return c;
}
