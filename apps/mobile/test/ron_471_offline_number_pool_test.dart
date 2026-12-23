// RON-471: the Offline invoice numbers screen asks to select a branch on
// "All branches" (Step 19), and while offline shows this phone's saved
// reserved block instead of "No reservations loaded for this device yet."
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
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

const _ownDevice = 'dev-test-0001';

const _branch = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: true,
);

const _allBranches = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: null,
  branchName: '',
  canSwitchCompany: false,
  canSwitchBranch: true,
);

Access _access({required bool concreteBranch}) {
  final facts = AccessFacts(
    allowedRoutes: {
      '/dashboard',
      '/accounting/sales-invoice',
      '/accounting/downtime-numbers',
    },
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: concreteBranch,
  );
  return Access(facts, computeCapabilities(facts));
}

Map<String, Object?> _block({int start = 61, Set<int> used = const {}}) => {
  'id': 4,
  'branchId': 1,
  'deviceId': _ownDevice,
  'branchCode': '001',
  'seriesCode': '001',
  'documentType': 'sales_invoice',
  'numbers': [
    for (var n = start; n < start + 20; n++)
      {
        'seriesNumber': n,
        'invoiceNo': '0010${n.toString().padLeft(6, '0')}',
        'status': used.contains(n) ? 'used' : 'unused',
      },
  ],
};

class _Server implements HttpClientAdapter {
  bool offline = false;
  final requests = <RequestOptions>[];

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
    return ResponseBody.fromString(
      jsonEncode(<Object?>[]),
      200,
      headers: {
        Headers.contentTypeHeader: ['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _MemoryLedger extends OfflineNumberLedger {
  _MemoryLedger()
    : super(
        directory: () async =>
            throw UnsupportedError('The in-memory ledger uses no directory.'),
        newDeviceId: () => _ownDevice,
      );

  @override
  Future<String> deviceId() async => _ownDevice;

  @override
  Future<Map<int, int>> marks(String env, String userId) async => {};

  @override
  Future<void> raise(
    String env,
    String userId,
    int blockId,
    int serial,
  ) async {}
}

Future<void> settleWithRealIo(WidgetTester tester) async {
  for (var i = 0; i < 40; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    await tester.pump();
  }
  await tester.pumpAndSettle();
}

void main() {
  late Directory root;
  late LocalDatabase db;
  late OfflineNumberStore store;
  late _Server server;

  setUp(() async {
    root = await Directory.systemTemp.createTemp('ron471-');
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

  Future<void> pump(WidgetTester tester, {required Workspace workspace}) async {
    tester.view.physicalSize = const Size(420, 2600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith(
          (ref) async => _access(concreteBranch: workspace.branchId != null),
        ),
        currentWorkspaceProvider.overrideWithValue(workspace),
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
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pump();
    await settleWithRealIo(tester);
  }

  const prompt =
      'Select a specific branch workspace to load or reserve official numbers.';

  testWidgets('RON-471 Step 19: on All branches, the screen asks to select a '
      'specific branch before reserving', (tester) async {
    await pump(tester, workspace: _allBranches);
    expect(find.text(prompt), findsOneWidget);
    expect(find.byKey(const ValueKey('pool-reserve-20')), findsNothing);
  });

  testWidgets('RON-471: on a specific branch, no branch prompt is shown', (
    tester,
  ) async {
    await pump(tester, workspace: _branch);
    expect(find.text(prompt), findsNothing);
    expect(find.byKey(const ValueKey('pool-reserve-20')), findsOneWidget);
  });

  testWidgets('RON-471: offline, the screen shows the reserved block saved on '
      'this phone and its unused count', (tester) async {
    await store.merge(CacheContext.of(_branch), [
      ReservedBlock.parse(_block(used: {61, 62, 63})),
    ]);
    server.offline = true;
    await pump(tester, workspace: _branch);

    expect(
      find.text(
        'Could not reach the server. Connect to the internet to load or '
        'reserve numbers.',
      ),
      findsOneWidget,
    );
    expect(
      find.text('No reservations loaded for this device yet.'),
      findsNothing,
    );
    expect(find.text('0010000061–0010000080'), findsOneWidget);
    expect(find.text('17 of 20 unused'), findsOneWidget);
    expect(find.textContaining('Saved on this phone.'), findsOneWidget);
  });

  testWidgets('RON-471: offline with nothing saved on this phone, the empty '
      'state stays', (tester) async {
    server.offline = true;
    await pump(tester, workspace: _branch);
    expect(
      find.text('No reservations loaded for this device yet.'),
      findsOneWidget,
    );
    expect(find.textContaining('Saved on this phone.'), findsNothing);
  });
}
