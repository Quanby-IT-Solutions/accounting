// RON-456: the Offline invoice number pool screen
// (/more/offline-number-pool): load an issuing device's reservations, reserve
// 20 official numbers, keep this phone's own block locally, and review the
// historical reserved blocks.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/offline/presentation/offline_number_pool_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

const _ownDevice = 'dev-test-0001';

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access() {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', '/accounting/sales-invoice'},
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

Map<String, Object?> _block({
  int id = 7,
  int start = 41,
  int count = 20,
  String device = _ownDevice,
  int branchId = 1,
  Set<int> used = const {},
  String type = 'sales_invoice',
}) => {
  'id': id,
  'requestId': 'a1b2c3d4-0000-4000-8000-000000000001',
  'deviceId': device,
  'branchId': branchId,
  'branchCode': '001',
  'seriesCode': '001',
  'documentType': type,
  'startNo': start,
  'endNo': start + count - 1,
  'size': count,
  'unused': count - used.length,
  'numbers': [
    for (var n = start; n < start + count; n++)
      {
        'seriesNumber': n,
        'invoiceNo': '0010${n.toString().padLeft(6, '0')}',
        'status': used.contains(n) ? 'used' : 'unused',
        'salesInvoiceId': used.contains(n) ? 900 + n : null,
      },
  ],
  'reservedAt': '2026-12-15T01:00:00.000Z',
  'replayed': false,
};

const _historyBlock = {
  'id': 3,
  'deviceId': 'device-a',
  'branchCode': '00001',
  'documentType': 'sales_invoice',
  'startNo': 100,
  'endNo': 119,
  'nextNo': 110,
  'unused': 10,
};

/// Stands in for the three routes the screen reads and writes.
class _Server implements HttpClientAdapter {
  /// `GET /einvoice/offline-number-reservations`: per device, the list.
  final reservations = <String, List<Object?>>{};
  int? listStatus;

  /// `POST /einvoice/offline-number-reservations`.
  int? postStatus;
  Map<String, Object?>? postError;

  /// `GET /einvoice/offline-blocks`.
  List<Object?> history = [_historyBlock];
  int? historyStatus;

  final requests = <RequestOptions>[];

  List<RequestOptions> where(String method, String path) => requests
      .where((r) => r.method == method && r.uri.path.endsWith(path))
      .toList();

  ResponseBody _json(Object? body, int status) => ResponseBody.fromString(
    jsonEncode(body),
    status,
    headers: {
      Headers.contentTypeHeader: ['application/json'],
    },
  );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/einvoice/offline-number-reservations')) {
      if (options.method == 'GET') {
        if (listStatus != null) return _json({'message': 'nope'}, listStatus!);
        final device = options.queryParameters['deviceId'] as String?;
        return _json(reservations[device] ?? <Object?>[], 200);
      }
      if (postStatus != null) return _json(postError ?? {}, postStatus!);
      final body = options.data as Map;
      final device = body['deviceId'] as String;
      final made = _block(
        id: 8,
        start: 61,
        device: device,
        type: body['documentType'] as String,
      );
      reservations[device] = [...?reservations[device], made];
      return _json({...made, 'requestId': body['requestId']}, 201);
    }
    if (path.endsWith('/einvoice/offline-blocks')) {
      if (historyStatus != null) {
        return _json({'message': 'nope'}, historyStatus!);
      }
      return _json(history, 200);
    }
    return _json(<Object?>[], 200);
  }

  @override
  void close({bool force = false}) {}
}

Finder deviceField() => find.byKey(const ValueKey('pool-device-id'));

/// Whether an indeterminate progress indicator is animating. Reservation
/// cards draw a determinate LinearProgressIndicator (value != null) for the
/// unused share, which does not animate and must not count as loading.
bool busyIndicators() => find
    .byWidgetPredicate(
      (w) =>
          w is CircularProgressIndicator ||
          (w is LinearProgressIndicator && w.value == null),
    )
    .evaluate()
    .isNotEmpty;

/// Alternates real delays (so real file I/O can finish) with pumps until
/// the device ID is filled (when asked), no indeterminate progress
/// indicator is showing, and no button reads Loading or Reserving, then
/// settles the frame animations.
Future<void> settleWithRealIo(
  WidgetTester tester, {
  bool waitForDeviceId = false,
}) async {
  for (var i = 0; i < 40; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    await tester.pump();
    final field = deviceField();
    final deviceReady =
        !waitForDeviceId ||
        (field.evaluate().isNotEmpty &&
            tester.widget<TextField>(field).controller!.text.isNotEmpty);
    final busyButtons =
        find.text('Loading…').evaluate().isNotEmpty ||
        find.text('Reserving…').evaluate().isNotEmpty;
    if (deviceReady && !busyIndicators() && !busyButtons) break;
  }
  await tester.pumpAndSettle();
}

/// In-memory ledger: the real [OfflineNumberLedger] reads and writes files,
/// and dart:io file futures started inside testWidgets' FakeAsync do not
/// complete on Windows, which left the screen loading forever. The
/// file-backed ledger itself is covered by ron_343_offline_numbers_test.dart.
class _MemoryLedger extends OfflineNumberLedger {
  _MemoryLedger()
    : super(
        directory: () async =>
            throw UnsupportedError('The in-memory ledger uses no directory.'),
        newDeviceId: () => _ownDevice,
      );

  final _marks = <String, Map<int, int>>{};

  @override
  Future<String> deviceId() async => _ownDevice;

  @override
  Future<Map<int, int>> marks(String env, String userId) async => {
    ...?_marks['$env|$userId'],
  };

  @override
  Future<void> raise(String env, String userId, int blockId, int serial) async {
    final marks = _marks.putIfAbsent('$env|$userId', () => <int, int>{});
    if ((marks[blockId] ?? 0) >= serial) return;
    marks[blockId] = serial;
  }
}

void main() {
  late Directory root;
  late LocalDatabase db;
  late OfflineNumberStore store;
  late _Server server;

  setUp(() async {
    root = await Directory.systemTemp.createTemp('ron456-');
    db = LocalDatabase(NativeDatabase.memory());
    store = OfflineNumberStore(
      database: (_) async => db,
      ledger: _MemoryLedger(),
    );
    server = _Server();
  });

  tearDown(() async {
    await db.close();
    if (await root.exists()) await root.delete(recursive: true);
  });

  Future<void> pump(WidgetTester tester) async {
    tester.view.physicalSize = const Size(420, 2600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final dio = Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
      ..httpClientAdapter = server
      ..interceptors.add(IdempotencyInterceptor());
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(dio),
        accessProvider.overrideWith((ref) async => _access()),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        offlineNumberStoreProvider.overrideWithValue(store),
      ],
    );
    addTearDown(c.dispose);
    final router = GoRouter(
      initialLocation: offlineNumberPoolPath,
      routes: [
        GoRoute(
          path: offlineNumberPoolPath,
          builder: (context, state) =>
              const Scaffold(body: OfflineNumberPoolScreen()),
        ),
      ],
    );
    addTearDown(router.dispose);
    // The device ID is read from a file: real I/O needs runAsync in tests.
    await tester.runAsync(() async {
      await store.deviceId();
    });
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    // Do not pumpAndSettle here: until the device ID is read, the screen may
    // still be animating a loading indicator.
    await tester.pump();
    // The screen reads the device ID from a local file after its first frame,
    // and keeping this phone's blocks calls store.merge, which writes a file.
    // Real file I/O only completes inside runAsync, so let real time pass.
    await settleWithRealIo(tester, waitForDeviceId: true);
  }

  final reserveButton = find.byKey(const ValueKey('pool-reserve-20'));
  final unusedNotice = find.byKey(const ValueKey('pool-unused-notice'));

  bool enabled(WidgetTester tester) =>
      tester.widget<FilledButton>(reserveButton).onPressed != null;

  Future<OfflineNumberStock> stock() =>
      store.stock(CacheContext.of(_workspace));

  group('RON-456: loading device reservations', () {
    testWidgets("on open, loads this phone's device ID and its reservations", (
      tester,
    ) async {
      server.reservations[_ownDevice] = [
        _block(used: {41, 42}),
      ];
      await pump(tester);

      final gets = server.where('GET', '/einvoice/offline-number-reservations');
      expect(gets, hasLength(1));
      expect(gets.single.queryParameters['deviceId'], _ownDevice);
      expect(gets.single.headers['Cache-Control'], 'no-store');
      expect(
        tester
            .widget<TextField>(find.byKey(const ValueKey('pool-device-id')))
            .controller!
            .text,
        _ownDevice,
      );
      expect(find.text('Device reservations'), findsOneWidget);
      expect(find.text('0010000041–0010000060'), findsOneWidget);
      expect(find.text('18 of 20 unused'), findsOneWidget);
      expect(find.text('North Branch'), findsWidgets);
      // Loaded for this phone, so its block is kept locally.
      expect((await stock()).available, 18);
    });

    testWidgets('Load reservations reads another device ID as typed', (
      tester,
    ) async {
      server.reservations['counter-02'] = [
        _block(id: 9, start: 81, device: 'counter-02'),
      ];
      await pump(tester);
      await tester.enterText(
        find.byKey(const ValueKey('pool-device-id')),
        'counter-02',
      );
      await tester.tap(find.byKey(const ValueKey('pool-load-reservations')));
      await settleWithRealIo(tester);

      final gets = server.where('GET', '/einvoice/offline-number-reservations');
      expect(gets.last.queryParameters['deviceId'], 'counter-02');
      expect(find.text('0010000081–0010000100'), findsOneWidget);
      expect(find.text('counter-02'), findsWidgets);
    });

    testWidgets('a failed load shows the error and no stale rows', (
      tester,
    ) async {
      server.listStatus = 500;
      await pump(tester);
      expect(
        find.text(
          'Could not reach the server. Connect to the internet to load or '
          'reserve numbers.',
        ),
        findsOneWidget,
      );
      expect(
        find.text('No reservations loaded for this device yet.'),
        findsOneWidget,
      );
    });
  });

  group('RON-456: reserving 20 numbers', () {
    testWidgets(
      'reserves a block, shows it in the summary and keeps it locally',
      (tester) async {
        await pump(tester);
        expect(
          find.text('No reservations loaded for this device yet.'),
          findsOneWidget,
        );
        expect(enabled(tester), isTrue);
        expect(unusedNotice, findsNothing);

        await tester.tap(reserveButton);
        await settleWithRealIo(tester);

        final posts = server.where(
          'POST',
          '/einvoice/offline-number-reservations',
        );
        expect(posts, hasLength(1));
        final body = posts.single.data as Map;
        expect(body['deviceId'], _ownDevice);
        expect(body['documentType'], 'sales_invoice');
        expect(body['requestId'], isA<String>());
        expect(posts.single.headers['Idempotency-Key'], body['requestId']);

        expect(
          find.text(
            'Reserved 20 numbers (0010000061–0010000080) for $_ownDevice.',
          ),
          findsOneWidget,
        );
        expect(find.text('0010000061–0010000080'), findsOneWidget);
        expect(find.text('20 of 20 unused'), findsOneWidget);
        expect((await stock()).available, 20);
        // The history is refreshed after a reservation.
        expect(
          server.where('GET', '/einvoice/offline-blocks').length,
          greaterThanOrEqualTo(2),
        );
      },
    );

    testWidgets('reserves the selected document type', (tester) async {
      await pump(tester);
      await tester.tap(find.byKey(const ValueKey('pool-document-type')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Service invoice').last);
      await tester.pumpAndSettle();
      await tester.tap(reserveButton);
      await settleWithRealIo(tester);

      final posts = server.where(
        'POST',
        '/einvoice/offline-number-reservations',
      );
      expect((posts.single.data as Map)['documentType'], 'service_invoice');
      expect(find.text('Service invoice'), findsWidgets);
    });

    testWidgets('a refused reservation shows why and stores nothing', (
      tester,
    ) async {
      server.postStatus = 409;
      server.postError = {
        'error': {
          'details': {'reason': 'NO_BRANCH_SERIES'},
        },
      };
      await pump(tester);
      await tester.tap(reserveButton);
      await settleWithRealIo(tester);

      expect(
        find.text(
          'No available invoice number series is configured for this branch '
          'and document type.',
        ),
        findsOneWidget,
      );
      expect((await stock()).available, 0);
    });
  });

  group('RON-456: unused numbers still remain', () {
    testWidgets('disables Reserve 20 numbers and shows the notice', (
      tester,
    ) async {
      server.reservations[_ownDevice] = [_block()];
      await pump(tester);

      expect(enabled(tester), isFalse);
      expect(unusedNotice, findsOneWidget);
      expect(
        find.text(
          'This device still has unused numbers for this document type.',
        ),
        findsOneWidget,
      );
      await tester.tap(reserveButton, warnIfMissed: false);
      await settleWithRealIo(tester);
      expect(
        server.where('POST', '/einvoice/offline-number-reservations'),
        isEmpty,
      );
    });

    testWidgets('a fully used block lets the device reserve again', (
      tester,
    ) async {
      server.reservations[_ownDevice] = [
        _block(used: {for (var n = 41; n < 61; n++) n}),
      ];
      await pump(tester);
      expect(find.text('0 of 20 unused'), findsOneWidget);
      expect(enabled(tester), isTrue);
      expect(unusedNotice, findsNothing);
    });

    testWidgets('unused numbers of another document type do not block', (
      tester,
    ) async {
      server.reservations[_ownDevice] = [_block(type: 'service_invoice')];
      await pump(tester);
      expect(enabled(tester), isTrue);
      expect(unusedNotice, findsNothing);
    });
  });

  group('RON-456: historical reserved invoice numbers', () {
    testWidgets('shows the blocks from GET /einvoice/offline-blocks', (
      tester,
    ) async {
      await pump(tester);
      expect(server.where('GET', '/einvoice/offline-blocks'), hasLength(1));
      expect(find.text('Historical reserved invoice numbers'), findsOneWidget);
      expect(find.byType(DataTable), findsOneWidget);
      for (final heading in [
        'Block',
        'Device',
        'Branch',
        'Document type',
        'Reserved range',
        'Recorded cursor',
        'Recorded unused',
      ]) {
        // 'Document type' is both the dropdown label and a table header.
        expect(
          find.text(heading),
          heading == 'Document type' ? findsWidgets : findsOneWidget,
        );
      }
      expect(find.text('3'), findsOneWidget);
      expect(find.text('device-a'), findsOneWidget);
      expect(find.text('00001'), findsOneWidget);
      expect(find.text('sales invoice'), findsOneWidget);
      expect(find.text('100–119'), findsOneWidget);
      expect(find.text('110'), findsOneWidget);
      expect(find.text('10'), findsOneWidget);
    });

    testWidgets('with no blocks, says so', (tester) async {
      server.history = [];
      await pump(tester);
      expect(find.byType(DataTable), findsNothing);
      expect(
        find.text(
          'No historical reserved blocks are recorded for this company.',
        ),
        findsOneWidget,
      );
    });

    testWidgets(
      'a failed history read shows the error, and Refresh history loads it '
      'again',
      (tester) async {
        server.historyStatus = 500;
        await pump(tester);
        expect(
          find.text(
            'Reserved block history could not be loaded. Stored blocks remain '
            'preserved.',
          ),
          findsOneWidget,
        );
        expect(find.byType(DataTable), findsNothing);

        server.historyStatus = null;
        await tester.tap(find.text('Refresh history'));
        await settleWithRealIo(tester);
        expect(server.where('GET', '/einvoice/offline-blocks'), hasLength(2));
        expect(find.byType(DataTable), findsOneWidget);
        expect(find.text('100–119'), findsOneWidget);
      },
    );
  });
}
