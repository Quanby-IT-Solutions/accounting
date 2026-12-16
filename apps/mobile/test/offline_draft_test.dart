// OFF-2: capture an offline draft.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

final _now = DateTime.utc(2026, 12, 11, 2);
final _lease = DateTime.utc(2026, 12, 12, 2);

const _ctx = CacheContext(
  env: 'http://10.0.2.2:3000/api',
  userId: 'u1',
  companyId: 'north',
  branch: '1',
  generation: 0,
);

Workspace _workspace({int? branchId = 1}) => Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: branchId,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access({bool invoices = true}) {
  final facts = AccessFacts(
    allowedRoutes: {'/dashboard', if (invoices) '/accounting/sales-invoice'},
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

class _Auth extends AuthState {
  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {'id': 'u1', 'name': 'Branch One Staff', 'email': 'b1@x.test'},
  });
}

const _customers = [
  OfflineCustomer(id: 7, name: 'Walk-in Customer', walkIn: true),
  OfflineCustomer(id: 9, name: 'ACME Trading', walkIn: false),
];

Future<List<String>> _columns(LocalDatabase db, String table) async =>
    (await db.customSelect('PRAGMA table_info($table)').get())
        .map((r) => r.read<String>('name'))
        .toList();

/// Saves a lease for [ctx] that lasts until [_lease].
Future<void> _prepare(LocalDatabase db, CacheContext ctx) async {
  final body = {
    'userId': ctx.userId,
    'companyId': ctx.companyId,
    'branchId': int.parse(ctx.branch),
    'name': 'Branch One Staff',
    'allowedRoutes': ['/accounting/sales-invoice'],
    'expiresAt': _lease.toIso8601String(),
    'lastInvoiceNumber': 41,
  };
  await PreparedSnapshotStore(
    database: (_) async => db,
    clock: () => _now,
  ).save(ctx, parseOfflineContext(body), jsonEncode(body));
}

void main() {
  group('OFF reference and payload', () {
    test('the OFF reference matches the shared formatter (Philippine time, '
        'UUID hex upper case), also across midnight', () {
      // Expected values from packages/contracts formatOfflineInvoiceReference.
      expect(
        formatOfflineReference(
          '2026-12-09T01:30:00.000Z',
          '123e4567-e89b-42d3-a456-426614174000',
        ),
        'OFF-20261209-093000000-123E4567E89B42D3A456426614174000',
      );
      expect(
        formatOfflineReference(
          '2026-12-09T17:05:01.234Z',
          '9f8e7d6c-5b4a-4321-8fed-cba987654321',
        ),
        'OFF-20261210-010501234-9F8E7D6C5B4A43218FEDCBA987654321',
      );
      expect(
        () =>
            formatOfflineReference('2026-12-09T01:30:00Z', newOperationUuid()),
        throwsArgumentError,
      );
      expect(
        () => formatOfflineReference('2026-12-09T01:30:00.000Z', 'nope'),
        throwsArgumentError,
      );
    });

    test('a new operation UUID is a v4 UUID, different every time', () {
      final a = newOperationUuid();
      final b = newOperationUuid();
      expect(a, isNot(b));
      expect(
        RegExp(
          r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
        ).hasMatch(a),
        isTrue,
      );
    });

    test('the payload is the sync body: prepared company and branch, the '
        'customer, the Philippine capture date, a cash sale and the lines as '
        'decimal strings', () {
      final payload = offlinePayload(
        companyId: 'north',
        branchId: 1,
        customerId: 7,
        capturedAt: DateTime.utc(2026, 12, 9, 17, 5),
        lines: const [
          OfflineLine(
            description: ' Coffee ',
            quantity: '2.50',
            unitPrice: '150',
          ),
        ],
      );
      expect(payload, {
        'companyId': 'north',
        'branchId': 1,
        'customerId': 7,
        'transactionDate': '2026-12-10',
        'salesType': 'cash',
        'lineItems': [
          {
            'description': 'Coffee',
            'quantity': '2.5',
            'unitPrice': '150.00',
            'vatInclusive': true,
          },
        ],
      });
      expect(
        canonicalJson({
          'b': 1,
          'a': {'d': 2, 'c': 3},
        }),
        '{"a":{"c":3,"d":2},"b":1}',
      );
      expect(
        const OfflineLine(
          description: 'x',
          quantity: '0',
          unitPrice: '1',
        ).valid,
        isFalse,
      );
      expect(
        const OfflineLine(
          description: 'x',
          quantity: '1',
          unitPrice: '1.005',
        ).valid,
        isFalse,
      );
      expect(
        const OfflineLine(description: '', quantity: '1', unitPrice: '1').valid,
        isFalse,
      );
    });
  });

  group('offline_draft (drift migration 4)', () {
    test('a new database has offline_draft with exactly the DOMAIN-MODEL '
        'columns', () async {
      final db = LocalDatabase(NativeDatabase.memory());
      addTearDown(db.close);
      final model = File('../../docs/DOMAIN-MODEL.md').readAsStringSync();
      final row = model
          .split('\n')
          .firstWhere((line) => line.startsWith('| `offline_draft` |'));
      final documented = RegExp(
        r'`([a-z_]+)\??`',
      ).allMatches(row.split('|')[2]).map((m) => m.group(1)!).toList();
      expect(await _columns(db, 'offline_draft'), documented);
    });

    test('migration 4 adds offline_draft to a version 3 database and keeps '
        'its rows', () async {
      final fresh = LocalDatabase(NativeDatabase.memory());
      final ddl = [
        for (final row
            in await fresh
                .customSelect(
                  "SELECT sql FROM sqlite_master WHERE type = 'table' AND name IN "
                  "('cache_entry', 'operation_record', 'prepared_snapshot')",
                )
                .get())
          row.read<String>('sql'),
      ];
      await fresh.close();
      final file = File(
        '${(await Directory.systemTemp.createTemp('off2-')).path}/cache.db',
      );
      addTearDown(() => file.parent.delete(recursive: true));
      final db = LocalDatabase(
        NativeDatabase(
          file,
          setup: (raw) {
            for (final sql in ddl) {
              raw.execute(sql);
            }
            raw.execute(
              "INSERT INTO prepared_snapshot (env, user_id, company_id, "
              "branch_id, revision, lease_expires_at, snapshot_json) VALUES "
              "('e', 'u1', 'north', '1', 1, 0, '{}')",
            );
            raw.execute('PRAGMA user_version = 3');
          },
        ),
      );
      addTearDown(db.close);
      expect(await db.select(db.preparedSnapshots).get(), hasLength(1));
      expect(await db.select(db.offlineDrafts).get(), isEmpty);
    });
  });

  group('capture screen', () {
    late Directory dir;
    late File file;
    late LocalDatabase db;
    late _Server server;

    setUp(() async {
      dir = await Directory.systemTemp.createTemp('off2-screen-');
      file = File('${dir.path}/cache.db');
      db = LocalDatabase(NativeDatabase(file));
      server = _Server();
      await _prepare(db, _ctx);
    });
    tearDown(() async {
      await db.close();
      await dir.delete(recursive: true);
    });

    Future<ProviderContainer> pump(
      WidgetTester tester, {
      Widget? home,
      Access? access,
      Workspace? workspace,
      List<OfflineCustomer> customers = _customers,
      LocalDatabase? database,
      Size size = const Size(800, 2400),
      double textScale = 1,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final local = database ?? db;
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server,
          ),
          accessProvider.overrideWith((ref) async => access ?? _access()),
          currentWorkspaceProvider.overrideWithValue(workspace ?? _workspace()),
          authStateProvider.overrideWith(_Auth.new),
          offlineClockProvider.overrideWithValue(() => _now),
          preparedSnapshotStoreProvider.overrideWith(
            (ref) => PreparedSnapshotStore(
              database: (_) async => local,
              clock: () => _now,
            ),
          ),
          offlineDraftStoreProvider.overrideWith(
            (ref) => OfflineDraftStore(database: (_) async => local),
          ),
          offlineCustomersProvider.overrideWith((ref) async => customers),
        ],
      );
      addTearDown(c.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp(
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: TextScaler.linear(textScale)),
              child: child!,
            ),
            home: Scaffold(body: home ?? const OfflineDraftScreen()),
          ),
        ),
      );
      await tester.pumpAndSettle();
      return c;
    }

    // RON-419: the entries are the online form's own fields.
    Future<void> fillLine(
      WidgetTester tester, {
      String description = 'Coffee',
    }) async {
      await tester.enterText(
        find.byKey(const ValueKey('line-0-description')),
        description,
      );
      await tester.enterText(
        find.byKey(const ValueKey('line-0-quantity')),
        '2',
      );
      await tester.enterText(
        find.byKey(const ValueKey('line-0-unit-price')),
        '150.00',
      );
    }

    Finder saveButton() =>
        find.widgetWithText(FilledButton, 'Save on this device');

    testWidgets('AC1: with a valid lease, saving writes the offline_draft '
        'row (UUID, OFF reference, payload hash, capture time) to the '
        'database, then confirms it; no network is used', (tester) async {
      await pump(tester);
      await fillLine(tester);
      await tester.ensureVisible(saveButton());
      await tester.tap(saveButton());
      await tester.pumpAndSettle();
      final row = (await db.select(db.offlineDrafts).get()).single;
      expect(row.status, 'captured');
      expect(row.userId, 'u1');
      expect(row.companyId, 'north');
      expect(row.branchId, '1');
      expect(
        row.offReference,
        formatOfflineReference(row.createdAt, row.operationUuid),
      );
      expect(row.payloadHash, OperationRecordStore.hashOf(row.payloadJson));
      // RON-405: nobody is picked for the user.
      expect(
        (jsonDecode(row.payloadJson) as Map).containsKey('customerId'),
        isFalse,
      );
      expect(find.text('Saved offline'), findsOneWidget);
      expect(find.textContaining(row.offReference), findsOneWidget);
      expect(server.requests, isEmpty);
    });

    testWidgets('AC2: after an app restart (the database closed and opened '
        'again), the draft is listed with the same OFF reference', (
      tester,
    ) async {
      await pump(tester);
      await fillLine(tester);
      await tester.ensureVisible(saveButton());
      await tester.tap(saveButton());
      await tester.pumpAndSettle();
      final reference =
          (await db.select(db.offlineDrafts).get()).single.offReference;
      await tester.pumpWidget(const SizedBox());
      await db.close();
      final reopened = LocalDatabase(NativeDatabase(file));
      db = reopened;
      final queue = shellDestinations.firstWhere(
        (d) => d.id == 'offline-queue',
      );
      await pump(tester, home: OfflineQueueScreen(queue), database: reopened);
      // UIUX-P5: the reference is the row's own title, no longer one line of
      // a text block.
      expect(find.text(reference), findsOneWidget); // UIUX-P5
      expect(find.textContaining(reference), findsOneWidget);
      expect(find.text(draftNotIssued), findsOneWidget);
    });

    testWidgets('AC3: at 200 unsynced drafts saving is refused with the '
        'reason, and nothing is written', (tester) async {
      final store = OfflineDraftStore(database: (_) async => db);
      for (var i = 0; i < maxUnsyncedDrafts; i++) {
        final uuid = newOperationUuid();
        await store.capture(
          _ctx,
          operationUuid: uuid,
          offReference: formatOfflineReference(
            '2026-12-11T02:00:00.000Z',
            uuid,
          ),
          capturedAt: _now,
          payloadJson: '{}',
        );
      }
      await pump(tester);
      await fillLine(tester);
      await tester.ensureVisible(saveButton());
      await tester.tap(saveButton());
      await tester.pumpAndSettle();
      expect(find.text(OfflineDraftProblem.tooMany.message), findsOneWidget);
      expect(await db.select(db.offlineDrafts).get(), hasLength(200));
    });

    testWidgets('AC3: a payload over 128 KiB is refused with the reason, and '
        'nothing is written', (tester) async {
      await pump(tester);
      await fillLine(tester, description: 'x' * (130 * 1024));
      await tester.ensureVisible(saveButton());
      await tester.tap(saveButton());
      await tester.pumpAndSettle();
      expect(find.text(OfflineDraftProblem.tooLarge.message), findsOneWidget);
      expect(await db.select(db.offlineDrafts).get(), isEmpty);
    });

    testWidgets('AC4: every offline draft reads "Draft – not issued" and '
        'never an official number', (tester) async {
      await pump(tester);
      await fillLine(tester);
      await tester.ensureVisible(saveButton());
      await tester.tap(saveButton());
      await tester.pumpAndSettle();
      expect(find.text(draftNotIssued), findsOneWidget);
      expect(
        find.bySemanticsLabel(RegExp('^$draftNotIssued\\. OFF-')),
        findsOneWidget,
      );
      expect(find.textContaining(RegExp(r'Invoice no|SI-|OR-')), findsNothing);
    });

    testWidgets('AC5: without invoice.draft.write, or with a lease of another '
        'branch, capture is refused locally and nothing is written', (
      tester,
    ) async {
      await pump(tester, access: _access(invoices: false));
      expect(find.textContaining('Offline capture is off'), findsOneWidget);
      expect(saveButton(), findsNothing);

      await tester.pumpWidget(const SizedBox());
      // The lease belongs to branch 1; the workspace is now branch 2.
      await pump(tester, workspace: _workspace(branchId: 2));
      expect(find.textContaining('Offline capture is off'), findsOneWidget);
      expect(saveButton(), findsNothing);
      expect(await db.select(db.offlineDrafts).get(), isEmpty);
      expect(server.requests, isEmpty);
    });

    // RON-405: no saved customers no longer stops a cash sale.
    testWidgets('an invalid line is refused with the reason; no buyer is '
        'needed', (tester) async {
      await pump(tester);
      await tester.ensureVisible(saveButton());
      await tester.tap(saveButton());
      await tester.pumpAndSettle();
      // RON-419: in the online form's words.
      expect(find.text(noLinesText), findsWidgets);
      await tester.pumpWidget(const SizedBox());
      await pump(tester, customers: const []);
      await fillLine(tester);
      await tester.ensureVisible(saveButton());
      await tester.tap(saveButton());
      await tester.pumpAndSettle();
      final saved = (await db.select(db.offlineDrafts).get()).single;
      final payload = jsonDecode(saved.payloadJson) as Map;
      expect(payload.containsKey('customerId'), isFalse);
      expect(payload.containsKey('offlineBuyer'), isFalse);
      expect(payload['salesType'], 'cash');
    });

    testWidgets('a2y: 320 px at 200 % text has no overflow, fields are '
        'labelled, Tab reaches Save, tap targets pass', (tester) async {
      await pump(tester, size: const Size(320, 4000), textScale: 2);
      expect(tester.takeException(), isNull);
      expect(find.byKey(const ValueKey('line-0-description')), findsOne);
      var reached = false;
      for (var i = 0; i < 80 && !reached; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focused = FocusManager.instance.primaryFocus?.context;
        reached =
            focused != null &&
            (find
                    .ancestor(
                      of: find.byElementPredicate((e) => e == focused),
                      matching: saveButton(),
                    )
                    .evaluate()
                    .isNotEmpty ||
                find
                    .descendant(
                      of: find.byElementPredicate((e) => e == focused),
                      matching: saveButton(),
                    )
                    .evaluate()
                    .isNotEmpty);
      }
      expect(reached, isTrue);
      final handle = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
    });
  });

  test('opening the Offline Queue online with a live lease saves the '
      'customers the editor offers until the lease ends', () async {
    final root = await Directory.systemTemp.createTemp('off2-queue-');
    addTearDown(() => root.delete(recursive: true));
    FlutterSecureStorage.setMockInitialValues({});
    final cache = WorkspaceCacheStore(
      root: () async => root,
      keys: SecureStorageService(),
      currentGeneration: () => 0,
      requireCipher: false,
      // The test's clock, not the wall clock: the lease ends at `_lease`
      // (2026-12-12), so with the real date the saved list read as expired.
      clock: () => _now,
    );
    addTearDown(cache.close);
    final context = CacheContext.of(_workspace());
    await _prepare(
      await cache.databaseFor(context.env, context.userId),
      context,
    );
    final server = _CustomersServer();
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith((ref) async => _access()),
        currentWorkspaceProvider.overrideWithValue(_workspace()),
        authStateProvider.overrideWith(_Auth.new),
        offlineClockProvider.overrideWithValue(() => _now),
        workspaceCacheStoreProvider.overrideWithValue(cache),
      ],
    );
    addTearDown(c.dispose);
    await c.read(accessProvider.future);
    await c.read(offlineCustomersRefreshProvider.future);
    expect(server.paths, contains('/api/v1/workspace-data/customers'));
    final saved = await c.read(offlineCustomersProvider.future);
    // RON-405: without the walk-in record.
    expect(saved.map((x) => x.name), ['ACME Trading']);
  });
}

/// Fails the test's expectations if the capture ever calls the server.
class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    throw DioException(
      requestOptions: options,
      type: DioExceptionType.connectionError,
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Answers the customers list (SET-7 shape): a protected walk-in, an
/// active customer and an archived one.
class _CustomersServer implements HttpClientAdapter {
  final paths = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    paths.add(options.uri.path);
    final body = {
      'records': [
        {
          'id': '9',
          'name': 'ACME Trading',
          'type': 'Regular',
          'status': 'Active',
          'isProtected': 'No',
        },
        {
          'id': '7',
          'name': 'Walk-in Customer',
          'type': 'Walk-in',
          'status': 'Active',
          'isProtected': 'Yes',
        },
        {
          'id': '11',
          'name': 'Old Buyer',
          'type': 'Regular',
          'status': 'Archived',
          'isProtected': 'No',
        },
      ],
    };
    return ResponseBody.fromString(
      jsonEncode(body),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}
