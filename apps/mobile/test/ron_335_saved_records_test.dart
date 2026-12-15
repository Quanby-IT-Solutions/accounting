// RON-335: the web's saved workspace on the phone: saved copies to browse with
// no connection, refresh, clear this device and the offline tour.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/offline/data/saved_records.dart';
import 'package:mobile/features/offline/presentation/offline_tour.dart';
import 'package:mobile/features/offline/presentation/saved_records_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/connection_monitor.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access(Set<String> routes) {
  final facts = AccessFacts(
    allowedRoutes: routes,
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  bool offline = false;
  int? refuse;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    if (offline) {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.connectionError,
      );
    }
    final path = options.uri.path;
    Object? body = <Object?>[];
    if (path.endsWith('/sales-invoice-official-receipt/invoices')) {
      body = [
        for (
          var i = 0;
          i <
              (options.uri.queryParameters['offset'] == '0'
                  ? savedInvoicePageSize
                  : 2);
          i++
        )
          {'referenceNo': 'INV-${options.uri.queryParameters['offset']}-$i'},
      ];
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      refuse ?? 200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _Purge implements WorkspacePurge {
  final calls = <String>[];

  @override
  bool get isActive => true;

  @override
  Future<void> purgeUser(String userId, {String? env}) async =>
      calls.add('all:$userId');

  @override
  Future<void> purgeUserKeepingDrafts(String userId, {String? env}) async =>
      calls.add('keep:$userId');

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Cache extends WorkspaceCacheStore {
  _Cache(this.drafts)
    : super(
        root: () async => Directory.systemTemp,
        keys: SecureStorageService(),
        currentGeneration: () => 0,
        requireCipher: false,
      );

  final int drafts;

  @override
  Future<int> unsyncedDrafts(String env, String userId) async => drafts;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    connectionMonitor.value = null;
  });

  group('saved copies', () {
    late Directory root;
    late WorkspaceCacheStore store;
    late _Server server;
    late SavedRecords records;
    final context = CacheContext.of(_workspace);
    final access = _access({'/accounting/customers'});
    final seller = _access({'/accounting/sales-invoice'});

    setUp(() async {
      root = await Directory.systemTemp.createTemp('ron335');
      store = WorkspaceCacheStore(
        root: () async => root,
        keys: SecureStorageService(),
        currentGeneration: () => 0,
        requireCipher: false,
      );
      server = _Server();
      final dio = Dio()..httpClientAdapter = server;
      dio.interceptors.add(OfflineReadInterceptor(store, generation: () => 0));
      records = SavedRecords(store, dio);
    });

    tearDown(() async {
      await store.close();
      await root.delete(recursive: true);
    });

    test(
      'save only what the grants allow, invoices in register pages',
      () async {
        expect(await records.refresh(_workspace, access), 0);
        final only = await records.list(context, access);
        expect(only.map((c) => c.dataset.id), ['customers']);

        server.requests.clear();
        expect(await records.refresh(_workspace, seller), 0);
        final copies = await records.list(context, seller);
        expect(copies.map((c) => c.dataset.id), [
          for (final d in savedDatasets) d.id,
        ]);
        expect(rowsOfCopy(copies.first), hasLength(savedInvoicePageSize + 2));
        final pages = server.requests
            .where((r) => r.uri.path.endsWith('/invoices'))
            .toList();
        expect(pages.map((r) => r.uri.queryParameters['offset']), ['0', '100']);
        // Another branch sees none of them.
        const other = CacheContext(
          env: 'x',
          userId: 'u1',
          companyId: 'north',
          branch: '2',
          generation: 0,
        );
        expect(await records.list(other, seller), isEmpty);
      },
    );

    test('a refusal deletes the copy; no answer keeps the old one', () async {
      await records.refresh(_workspace, access);
      final first = (await records.list(context, access)).single;

      server.offline = true;
      expect(await records.refresh(_workspace, access), 1);
      // A kept read answer is never saved again under a new time.
      expect(
        (await records.list(context, access)).single.savedAt,
        first.savedAt,
      );

      server
        ..offline = false
        ..refuse = 403;
      expect(await records.refresh(_workspace, access), 1);
      expect(await records.list(context, access), isEmpty);
    });

    test('rows are found as on the web, and the file keeps the data', () {
      expect(
        savedRows({
          'data': {
            'items': [
              {'name': 'A'},
            ],
          },
        }),
        [
          {'name': 'A'},
        ],
      );
      final copy = SavedCopy(
        dataset: savedDatasets[1],
        savedAt: DateTime.utc(2026, 12, 15),
        data: const [
          {
            'records': [
              {'name': 'Buyer'},
            ],
          },
        ],
      );
      expect(
        savedCopyFileName(copy.dataset),
        'invoices-ph-customers-saved.json',
      );
      expect(
        jsonDecode(savedCopyJson(copy)),
        containsPair('label', 'Customers'),
      );
      expect(rowsOfCopy(copy).single['name'], 'Buyer');
    });
  });

  test('saved values read as the web table, amounts and dates formatted', () {
    final rows = [
      {
        'id': 7,
        'referenceNo': 'INV-007',
        'status': 'posted',
        'transactionDate': '2026-12-01',
        'totalAmountDue': '12345.60',
        'lines': <Object?>[],
      },
    ];
    expect(savedColumns(rows), [
      'referenceNo',
      'status',
      'transactionDate',
      'totalAmountDue',
      'id',
    ]);
    expect(savedLabel('totalAmountDue'), 'Total Amount Due');
    expect(savedValue('totalAmountDue', '12345.60'), '₱12,345.60');
    expect(savedValue('zeroRated', '0'), '₱0.00');
    expect(savedValue('manualSerial', '000123'), '000123');
    expect(savedValue('paymentTermsDays', 30), '30');
    expect(savedValue('transactionDate', '2026-12-01'), 'Dec 1, 2026');
    expect(
      savedValue('syncedAt', '2026-12-01T16:30:00.000Z'),
      'Dec 2, 2026, 12:30 AM',
    );
  });

  test('the downtime views follow the server’s grants', () {
    Iterable<String> ids(String route) => [
      for (final d in savedDatasets)
        if (d.allowedFor(_access({route}))) d.id,
    ];
    expect(ids('/accounting/manual-invoices'), [
      'manual-invoices',
      'downtime-report',
    ]);
    expect(ids('/accounting/reports/invoices-issued-during-downtime'), [
      'downtime-report',
    ]);
    expect(
      ids('/accounting/sales-invoice'),
      containsAll(['manual-invoices', 'offline-blocks', 'downtime-report']),
    );
    expect(ids('/accounting/customers'), ['customers']);
  });

  testWidgets('a downtime report reads as rows and the server’s totals', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 3000);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          accessProvider.overrideWith(
            (ref) async => _access({'/accounting/sales-invoice'}),
          ),
          currentWorkspaceProvider.overrideWithValue(_workspace),
          savedCopiesProvider.overrideWith(
            (ref) async => [
              SavedCopy(
                dataset: savedDatasets.last,
                savedAt: DateTime.utc(2026, 12, 15, 1),
                data: const [
                  {
                    'rows': [
                      {
                        'id': 'paper:1',
                        'provisionalNumber': 'BOOK-001',
                        'status': 'recorded',
                        'total': '1120.00',
                      },
                    ],
                    'totals': {'count': 1, 'total': '1120.00'},
                  },
                ],
              ),
            ],
          ),
        ],
        child: const MaterialApp(home: Scaffold(body: SavedRecordsScreen())),
      ),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('BOOK-001'), findsOneWidget);
    expect(find.text('Totals'), findsOneWidget);
    expect(find.text('₱1,120.00'), findsNWidgets(2));
    expect(find.text('Period: Dec 1, 2026 to Dec 15, 2026'), findsOneWidget);
    expect(find.textContaining('{'), findsNothing);
  });

  group('screen', () {
    Future<_Purge> pump(WidgetTester tester, {int drafts = 0}) async {
      tester.view.physicalSize = const Size(400, 3000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final purge = _Purge();
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            accessProvider.overrideWith(
              (ref) async => _access({'/accounting/sales-invoice'}),
            ),
            currentWorkspaceProvider.overrideWithValue(_workspace),
            workspaceCacheStoreProvider.overrideWithValue(_Cache(drafts)),
            workspacePurgeProvider.overrideWithValue(purge),
            savedCopiesProvider.overrideWith(
              (ref) async => [
                SavedCopy(
                  dataset: savedDatasets[1],
                  savedAt: DateTime.utc(2026, 12, 15, 1),
                  data: const [
                    [
                      {'name': 'Ana Buyer', 'status': 'Active'},
                      {'name': 'Ben Store', 'status': 'Active'},
                    ],
                  ],
                ),
              ],
            ),
          ],
          child: const MaterialApp(home: Scaffold(body: SavedRecordsScreen())),
        ),
      );
      await tester.pumpAndSettle();
      return purge;
    }

    testWidgets('browses and searches the saved rows', (tester) async {
      await pump(tester);
      expect(find.text('Ana Buyer'), findsOneWidget);
      expect(find.textContaining('Read-only copy'), findsOneWidget);
      await tester.enterText(
        find.widgetWithText(TextField, 'Search saved records'),
        'ben',
      );
      await tester.pumpAndSettle();
      expect(find.text('Ana Buyer'), findsNothing);
      expect(find.text('Ben Store'), findsOneWidget);
      expect(find.text('1 record'), findsOneWidget);
    });

    testWidgets('clearing with unsynced drafts keeps them unless discarding '
        'is confirmed', (tester) async {
      final purge = await pump(tester, drafts: 2);
      final clear = find.text('Clear this device');

      await tester.tap(clear);
      await tester.pumpAndSettle();
      expect(find.text('2 changes not synced'), findsOneWidget);
      expect(find.text('Download unsynced drafts'), findsOneWidget);
      await tester.tap(find.text('Remove everything…'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Go back'));
      await tester.pumpAndSettle();
      expect(purge.calls, isEmpty);

      await tester.tap(clear);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Clear, keep unsynced'));
      await tester.pumpAndSettle();
      expect(purge.calls, ['keep:u1']);
      expect(find.textContaining('still on'), findsOneWidget);

      await tester.tap(clear);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Remove everything…'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Discard and clear'));
      await tester.pumpAndSettle();
      expect(purge.calls, ['keep:u1', 'all:u1']);
    });

    testWidgets('clearing with nothing unsynced asks once', (tester) async {
      final purge = await pump(tester);
      await tester.tap(find.text('Clear this device'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Clear'));
      await tester.pumpAndSettle();
      expect(purge.calls, ['keep:u1']);
    });

    testWidgets('the tour steps through, restarts and finishes', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(find.text('Take offline tour'));
      await tester.pumpAndSettle();
      for (var i = 0; i < offlineTourSteps.length - 1; i++) {
        expect(find.text(offlineTourSteps[i].$1), findsOneWidget);
        await tester.tap(find.text('Next'));
        await tester.pumpAndSettle();
      }
      await tester.tap(find.text('Restart'));
      await tester.pumpAndSettle();
      expect(find.text(offlineTourSteps.first.$1), findsOneWidget);
      await tester.tap(find.text('Close'));
      await tester.pumpAndSettle();
      expect(find.byType(OfflineTour), findsNothing);
    });
  });
}
