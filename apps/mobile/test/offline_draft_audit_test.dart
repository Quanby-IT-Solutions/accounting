// RON-339: the provisional slip of an offline draft and the offline audit
// trail (offline_draft_event, drift migration 5).
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_draft_events.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_draft_slip.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:sqlite3/sqlite3.dart';

const _env = 'http://10.0.2.2:3000/api';

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

CacheContext _ctx({String userId = 'u1', String branch = '1'}) => CacheContext(
  env: _env,
  userId: userId,
  companyId: 'north',
  branch: branch,
  generation: 0,
);

Future<OfflineDraft> _capture(
  OfflineDraftStore store,
  CacheContext ctx, {
  List<OfflineLine> lines = const [
    OfflineLine(description: 'Coffee', quantity: '2', unitPrice: '112.50'),
  ],
  Map<String, Object?> extras = const {},
  OfflineDraft? editedFrom,
}) {
  final at = DateTime.utc(2026, 12, 11, 2);
  final uuid = newOperationUuid();
  final createdAt = canonicalInstant(at);
  return store.capture(
    ctx,
    operationUuid: uuid,
    offReference: formatOfflineReference(createdAt, uuid),
    capturedAt: DateTime.parse(createdAt),
    payloadJson: canonicalJson(
      offlinePayload(
        companyId: ctx.companyId,
        branchId: int.parse(ctx.branch),
        customerId: extras.containsKey(offlineBuyerKey) ? null : 7,
        capturedAt: at,
        lines: lines,
        extras: extras,
      ),
    ),
    editedFrom: editedFrom,
  );
}

/// Answers `POST /offline/audit-events` (or [status]) and records bodies.
class _Server implements HttpClientAdapter {
  _Server({this.status = 200, this.drop = false});

  final int status;

  /// Lose every answer (no connection).
  final bool drop;
  final bodies = <Map<String, Object?>>[];
  final paths = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    paths.add(options.uri.path);
    if (drop) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    if (options.uri.path.endsWith('/offline/audit-events')) {
      final body = Map<String, Object?>.from(options.data as Map);
      bodies.add(body);
      return ResponseBody.fromString(
        jsonEncode({
          'events': [
            for (final e in body['events'] as List)
              {'eventId': (e as Map)['eventId'], 'status': 'recorded'},
          ],
        }),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );
    }
    return ResponseBody.fromString(
      jsonEncode({'records': <Object?>[]}),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Dio _dio(_Server server) => Dio(BaseOptions(baseUrl: _env))
  ..httpClientAdapter = server
  ..interceptors.add(IdempotencyInterceptor());

Future<List<String>> _columns(LocalDatabase db, String table) async =>
    (await db.customSelect('PRAGMA table_info($table)').get())
        .map((r) => r.read<String>('name'))
        .toList();

class _Pdf extends PdfPlatform {
  final printed = <String>[];
  final shared = <String>[];
  Uint8List? bytes;

  @override
  Future<void> print(Uint8List bytes, String name) async {
    this.bytes = bytes;
    printed.add(name);
  }

  @override
  Future<void> share(Uint8List bytes, String filename) async {
    this.bytes = bytes;
    shared.add(filename);
  }
}

class _Auth extends AuthState {
  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {'id': 'u1', 'name': 'Staff', 'email': 's@x.test'},
  });
}

Access _access() {
  final facts = AccessFacts(
    allowedRoutes: const {'/dashboard', '/accounting/sales-invoice'},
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

void main() {
  group('migration 5: offline_draft_event', () {
    test('a new database has exactly the DOMAIN-MODEL columns, created as '
        'the v5 fixture says', () async {
      final db = LocalDatabase(NativeDatabase.memory());
      addTearDown(db.close);
      final model = File('../../docs/DOMAIN-MODEL.md').readAsStringSync();
      final row = model
          .split('\n')
          .firstWhere((line) => line.startsWith('| `offline_draft_event` |'));
      final documented = RegExp(
        r'`([a-z_]+)\??`',
      ).allMatches(row.split('|')[2]).map((m) => m.group(1)!).toList();
      expect(await _columns(db, 'offline_draft_event'), documented);
      final created = await db
          .customSelect(
            "SELECT sql FROM sqlite_master WHERE name = 'offline_draft_event'",
          )
          .getSingle();
      final fixture = File('test/fixtures/local_db/v5.sql').readAsStringSync();
      expect(fixture, contains('${created.read<String>('sql')};'));
    });

    test('a released version 4 database upgrades: the table is added and '
        'the draft is untouched', () async {
      final dir = await Directory.systemTemp.createTemp('ron339-');
      addTearDown(() => dir.delete(recursive: true));
      final file = File('${dir.path}/cache.db');
      final raw = sqlite3.open(file.path);
      final sql = File('test/fixtures/local_db/v4.sql').readAsStringSync();
      for (final statement in sql.split(';\n')) {
        final body = statement
            .split('\n')
            .where((line) => !line.startsWith('--'))
            .join('\n')
            .trim();
        if (body.isNotEmpty) raw.execute(body);
      }
      raw.dispose();
      final db = LocalDatabase(NativeDatabase(file));
      addTearDown(db.close);
      expect(
        await _columns(db, 'offline_draft_event'),
        contains('occurred_at_device'),
      );
      expect(await db.select(db.offlineDrafts).get(), hasLength(1));
      expect(await db.select(db.offlineDraftEvents).get(), isEmpty);
      final version = await db.customSelect('PRAGMA user_version').getSingle();
      // RON-343: migration 6 (offline_number), a pin update mobile-rules.md approves.
      expect(version.read<int>('user_version'), 7); // RON-344 (migration 7)
    });
  });

  group('the audit trail on the phone', () {
    late LocalDatabase db;
    late OfflineDraftStore drafts;
    late OfflineDraftEventStore events;

    setUp(() {
      db = LocalDatabase(NativeDatabase.memory());
      drafts = OfflineDraftStore(database: (_) async => db);
      events = OfflineDraftEventStore(
        database: (_) async => db,
        clock: () => DateTime.utc(2026, 12, 11, 3),
      );
    });
    tearDown(() => db.close());

    test(
      'created with the capture, with the user and the device time',
      () async {
        final draft = await _capture(drafts, _ctx());
        final rows = await events.list(_ctx());
        expect(rows, hasLength(1));
        expect(rows.single.event, 'created');
        expect(rows.single.userId, 'u1');
        expect(rows.single.operationUuid, draft.operationUuid);
        expect(rows.single.offReference, draft.offReference);
        expect(rows.single.occurredAtDevice, draft.capturedAtDevice);
        expect(rows.single.deliveredAt, isNull);
      },
    );

    test(
      'removing the draft records removed, and its events outlive it',
      () async {
        final draft = await _capture(drafts, _ctx());
        expect(
          await drafts.remove(
            _ctx(),
            draft.id,
            at: DateTime.utc(2026, 12, 11, 4),
          ),
          isTrue,
        );
        expect(await drafts.list(_ctx()), isEmpty);
        final rows = await events.undelivered(_ctx());
        expect(rows.map((e) => e.event), ['created', 'removed']);
        expect(
          rows.last.occurredAtDevice,
          DateTime.utc(2026, 12, 11, 4).millisecondsSinceEpoch,
        );
        // A refused removal records nothing.
        expect(await drafts.remove(_ctx(), draft.id), isFalse);
        expect(await events.list(_ctx()), hasLength(2));
      },
    );

    test('"Edit as new draft" records edited on the source draft', () async {
      final source = await _capture(drafts, _ctx());
      await drafts.settle(_ctx(), source.id, 'failed');
      final found = await drafts.find(_ctx(), source.operationUuid);
      final copy = await _capture(drafts, _ctx(), editedFrom: found);
      final rows = await events.list(_ctx());
      expect(rows.map((e) => (e.operationUuid, e.event)), [
        (source.operationUuid, 'created'),
        (copy.operationUuid, 'created'),
        (source.operationUuid, 'edited'),
      ]);
      // Another user's draft is never named in this user's trail.
      expect(
        await drafts.find(_ctx(userId: 'u2'), source.operationUuid),
        isNull,
      );
    });

    test(
      'printed is recorded on its own; another context never sees it',
      () async {
        final draft = await _capture(drafts, _ctx());
        await events.record(_ctx(), draft, OfflineDraftEventKind.printed);
        expect((await events.list(_ctx())).map((e) => e.event), [
          'created',
          'printed',
        ]);
        expect(await events.list(_ctx(userId: 'u2')), isEmpty);
        expect(await events.list(_ctx(branch: '2')), isEmpty);
        // All branches covers every branch of the company.
        expect(await events.list(_ctx(branch: 'all')), hasLength(2));
      },
    );

    test('the body names the draft by reference only: no buyer, TIN, ID or '
        'amount', () async {
      final draft = await _capture(
        drafts,
        _ctx(),
        extras: {
          offlineBuyerKey: offlineBuyer(
            name: 'Juan Buyer',
            tin: '123-456-789-000',
            address: 'Somewhere',
            capturedAt: DateTime.utc(2026, 12, 11, 2),
            key: newIdempotencyKey(),
          ),
          'beneficiaryIdNo': 'SC-123',
        },
      );
      final body = offlineAuditBody('north', await events.undelivered(_ctx()));
      final event = (body['events'] as List).single as Map;
      expect(event.keys.toSet(), {
        'eventId',
        'operationUuid',
        'offlineReference',
        'branchId',
        'event',
        'userId',
        'occurredAt',
      });
      expect(event['occurredAt'], draft.createdAt);
      final text = jsonEncode(body);
      for (final secret in ['Juan', '123-456-789', 'SC-123', '112.50']) {
        expect(text, isNot(contains(secret)));
      }
    });

    test('delivery marks confirmed events; a lost answer leaves them '
        'waiting, sent again next time', () async {
      final draft = await _capture(drafts, _ctx());
      await drafts.remove(_ctx(), draft.id);

      final lost = _Server(drop: true);
      expect(
        await deliverOfflineDraftEvents(
          context: _ctx(),
          store: events,
          repository: OfflineDraftEventRepository(_dio(lost)),
        ),
        0,
      );
      // Replay-safe: resent once with the same key.
      expect(lost.paths, hasLength(2));
      expect(await events.undelivered(_ctx()), hasLength(2));

      final server = _Server();
      expect(
        await deliverOfflineDraftEvents(
          context: _ctx(),
          store: events,
          repository: OfflineDraftEventRepository(_dio(server)),
        ),
        2,
      );
      expect(server.paths.single, '/api/v1/offline/audit-events');
      expect(server.bodies.single['companyId'], 'north');
      expect(await events.undelivered(_ctx()), isEmpty);
      expect(
        (await events.list(_ctx())).every((e) => e.deliveredAt != null),
        isTrue,
      );
    });

    test('a refusal or a malformed answer marks nothing', () async {
      await _capture(drafts, _ctx());
      for (final server in [_Server(status: 403), _Server(status: 500)]) {
        await deliverOfflineDraftEvents(
          context: _ctx(),
          store: events,
          repository: OfflineDraftEventRepository(_dio(server)),
        );
      }
      expect(await events.undelivered(_ctx()), hasLength(1));
      expect(
        () => parseOfflineAuditAck({
          'events': [
            {'eventId': 'other', 'status': 'recorded'},
          ],
        }, const []),
        throwsA(isA<MalformedOfflineAuditAck>()),
      );
    });

    test('large trails go in batches of at most 100', () async {
      final draft = await _capture(drafts, _ctx());
      for (var i = 0; i < 150; i++) {
        await events.record(_ctx(), draft, OfflineDraftEventKind.printed);
      }
      final server = _Server();
      expect(
        await deliverOfflineDraftEvents(
          context: _ctx(),
          store: events,
          repository: OfflineDraftEventRepository(_dio(server)),
        ),
        151,
      );
      expect(server.bodies.map((b) => (b['events'] as List).length), [100, 51]);
    });
  });

  group('sign-out "Keep for me" keeps undelivered events', () {
    late Directory root;
    late WorkspaceCacheStore cache;

    setUp(() async {
      FlutterSecureStorage.setMockInitialValues({});
      root = await Directory.systemTemp.createTemp('ron339-cache-');
      cache = WorkspaceCacheStore(
        root: () async => root,
        keys: SecureStorageService(),
        currentGeneration: () => 0,
        requireCipher: false,
      );
    });
    tearDown(() async {
      await cache.close();
      await root.delete(recursive: true);
    });

    test('a draft removed offline keeps its database until its events are '
        'delivered', () async {
      final store = OfflineDraftStore(
        database: (c) => cache.databaseFor(c.env, c.userId),
      );
      final events = OfflineDraftEventStore(
        database: (c) => cache.databaseFor(c.env, c.userId),
      );
      final draft = await _capture(store, _ctx());
      await store.remove(_ctx(), draft.id);
      await cache.purgeUserKeepingDrafts(_env, 'u1');
      expect(await (await cache.databaseFile(_env, 'u1')).exists(), isTrue);
      expect(await events.undelivered(_ctx()), hasLength(2));

      await events.markDelivered(
        _ctx(),
        (await events.undelivered(_ctx())).map((e) => e.eventUuid),
      );
      await cache.purgeUserKeepingDrafts(_env, 'u1');
      expect(await (await cache.databaseFile(_env, 'u1')).exists(), isFalse);
    });
  });

  group('the provisional slip', () {
    test('estimate: quantity × unit price less discount, in exact cents', () {
      expect(slipLineCents('2', '112.50', ''), BigInt.from(22500));
      expect(slipLineCents('3', '0.10', ''), BigInt.from(30));
      // 0.3333 × 10.00 = 3.333 → 3.33; 0.0005 × 1.00 rounds half up to 0.00.
      expect(slipLineCents('0.3333', '10.00', ''), BigInt.from(333));
      expect(slipLineCents('1.5', '0.01', ''), BigInt.from(2));
      expect(slipLineCents('2', '100', '15.25'), BigInt.from(18475));
      expect(slipLineCents('x', '1', ''), isNull);
    });

    test('reads the draft back: reference, seller, buyer, lines, estimate', () {
      final payload = canonicalJson({
        'companyId': 'north',
        'customerId': null,
        offlineBuyerKey: {'name': 'Juan Buyer', 'tin': '123-456-789-000'},
        'lineItems': [
          {
            'description': 'Coffee',
            'quantity': '2',
            'unitPrice': '112.50',
            'discountAmount': '0',
          },
          {
            'description': 'Cake',
            'quantity': '1',
            'unitPrice': '80.00',
            'discountAmount': '5.00',
          },
        ],
      });
      final draft = OfflineDraft(
        id: 1,
        env: _env,
        userId: 'u1',
        companyId: 'north',
        branchId: '1',
        offReference: 'OFF-20261211-100000000-ABC',
        operationUuid: 'a',
        capturedAtDevice: DateTime.utc(2026, 12, 11, 2).millisecondsSinceEpoch,
        payloadJson: payload,
        payloadHash: 'h',
        status: 'captured',
      );
      final slip = offlineDraftSlip(draft, sellerName: 'North Trading Demo');
      expect(slip.offReference, 'OFF-20261211-100000000-ABC');
      expect(slip.sellerName, 'North Trading Demo');
      expect(slip.buyer, 'Juan Buyer');
      expect(slip.lines.map((l) => l.estimate), ['225.00', '75.00']);
      expect(slip.lines.first.discount, '');
      expect(slip.estimate, '300.00');
      final picked = offlineDraftSlip(
        draft.copyWith(
          payloadJson: canonicalJson({'customerId': 7, 'lineItems': []}),
        ),
        sellerName: 'North',
        customerName: 'Saved Customer',
      );
      expect(picked.buyer, 'Saved Customer');
      expect(picked.estimate, isNull);
    });

    test('the PDF is built on the phone', () async {
      final slip = OfflineDraftSlip(
        offReference: 'OFF-1',
        sellerName: 'North',
        capturedAt: DateTime.utc(2026, 12, 11, 2),
        buyer: 'Walk-in',
        lines: const [
          SlipLine(
            description: 'Coffee',
            quantity: '1',
            unitPrice: '1.00',
            discount: '',
            estimate: '1.00',
          ),
        ],
        estimate: '1.00',
      );
      final bytes = await offlineDraftSlipPdf(slip);
      expect(ascii.decode(bytes.sublist(0, 5)), '%PDF-');
    });

    testWidgets('"Provisional slip" prints through the PDF platform with no '
        'network, and records printed', (tester) async {
      tester.view.physicalSize = const Size(800, 3000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final db = LocalDatabase(NativeDatabase.memory());
      addTearDown(db.close);
      final store = OfflineDraftStore(database: (_) async => db);
      final events = OfflineDraftEventStore(database: (_) async => db);
      final draft = (await tester.runAsync(() => _capture(store, _ctx())))!;
      // The server refuses sync, so the draft stays and nothing reaches it.
      final server = _Server(drop: true);
      final pdf = _Pdf();
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(_dio(server)),
          accessProvider.overrideWith((ref) async => _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace),
          authStateProvider.overrideWith(_Auth.new),
          offlineDraftStoreProvider.overrideWithValue(store),
          offlineDraftEventStoreProvider.overrideWithValue(events),
          pdfPlatformProvider.overrideWithValue(pdf),
          preparedSnapshotStoreProvider.overrideWith(
            (ref) => PreparedSnapshotStore(database: (_) async => db),
          ),
          offlineCustomersRefreshProvider.overrideWith((ref) async {}),
          offlineCustomersProvider.overrideWith((ref) async => const []),
        ],
      );
      addTearDown(c.dispose);
      final queue = shellDestinations.firstWhere(
        (d) => d.id == 'offline-queue',
      );
      final router = GoRouter(
        initialLocation: '/more/offline-queue',
        routes: [
          GoRoute(
            path: '/more/offline-queue',
            builder: (_, _) => Scaffold(body: OfflineQueueScreen(queue)),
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
      for (var i = 0; i < 2; i++) {
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 300)),
        );
        await tester.pumpAndSettle();
      }
      final requests = server.paths.length;
      await tester.tap(find.widgetWithText(OutlinedButton, 'Provisional slip'));
      await tester.pumpAndSettle();
      expect(find.textContaining('not an official invoice'), findsOneWidget);
      await tester.runAsync(() async {
        await tester.tap(find.text('Print slip'));
        await Future<void>.delayed(const Duration(milliseconds: 500));
      });
      await tester.pumpAndSettle();
      expect(pdf.printed, ['provisional-slip-${draft.offReference}']);
      expect(ascii.decode(pdf.bytes!.sublist(0, 5)), '%PDF-');
      expect(server.paths.length, requests, reason: 'no network is used');
      final trail = await tester.runAsync(() => events.list(_ctx()));
      expect(trail!.map((e) => e.event), ['created', 'printed']);
    });
  });
}
