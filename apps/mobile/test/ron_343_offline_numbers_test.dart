// RON-343: official invoice numbers reserved for this phone and kept in the
// encrypted local database. Taking one is RON-344.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:sqlite3/sqlite3.dart';

const _env = 'http://10.0.2.2:3000/api';

CacheContext _ctx({
  String user = 'u1',
  String company = 'north',
  String branch = '1',
}) => CacheContext(
  env: _env,
  userId: user,
  companyId: company,
  branch: branch,
  generation: 0,
);

Map<String, Object?> _block({
  int id = 7,
  int start = 41,
  int count = 20,
  String device = 'dev-test-0001',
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

/// A stand-in for the server's two routes.
class _Server implements HttpClientAdapter {
  /// What `GET` answers (a JSON list), or a status to refuse with.
  Object? blocks = <Object?>[];
  int? getStatus;
  Map<String, Object?>? getError;

  /// What `POST` answers; null answers with a fresh block.
  int? postStatus;
  Map<String, Object?>? postError;
  final postAnswers = <int?>[];
  Map<String, Object?> Function(Map<String, Object?> body)? onPost;

  final requests = <RequestOptions>[];

  List<RequestOptions> get posts =>
      requests.where((r) => r.method == 'POST').toList();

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
    if (options.method == 'GET') {
      final status = getStatus;
      if (status != null) return _json(getError ?? {}, status);
      return _json(blocks, 200);
    }
    if (postAnswers.isNotEmpty) {
      final next = postAnswers.removeAt(0);
      if (next == null) {
        throw DioException.connectionError(
          requestOptions: options,
          reason: 'lost',
        );
      }
    }
    final status = postStatus;
    if (status != null) return _json(postError ?? {}, status);
    final body = options.data as Map<String, Object?>;
    final make =
        onPost ??
        (b) => {
          ..._block(device: b['deviceId'] as String),
          'requestId': b['requestId'],
        };
    return _json(make(body), 201);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  late Directory root;
  late LocalDatabase db;
  late _Server server;
  late OfflineNumberLedger ledger;
  late OfflineNumberStore store;
  late OfflineNumberService service;
  var ids = 0;

  OfflineNumberLedger newLedger() => OfflineNumberLedger(
    directory: () async =>
        Directory('${root.path}/offline-numbers')..createSync(),
    newDeviceId: () => 'dev-test-0001',
  );

  setUp(() async {
    root = await Directory.systemTemp.createTemp('ron343-');
    db = LocalDatabase(NativeDatabase.memory());
    server = _Server();
    ledger = newLedger();
    store = OfflineNumberStore(
      database: (_) async => db,
      ledger: ledger,
      clock: () => DateTime.utc(2026, 12, 15, 2),
    );
    ids = 0;
    service = OfflineNumberService(
      repository: OfflineNumberRepository(Dio()..httpClientAdapter = server),
      store: store,
      newRequestId: () =>
          'b1b2c3d4-0000-4000-8000-${(++ids).toString().padLeft(12, '0')}',
    );
  });

  tearDown(() async {
    await db.close();
    if (await root.exists()) await root.delete(recursive: true);
  });

  Future<List<String>> columns(LocalDatabase db, String table) async =>
      (await db.customSelect('PRAGMA table_info($table)').get())
          .map((r) => r.read<String>('name'))
          .toList();

  group('offline_number (drift migration 6)', () {
    test('a new database has exactly the DOMAIN-MODEL columns and the v6 '
        'fixture says what the table is', () async {
      final model = File('../../docs/DOMAIN-MODEL.md').readAsStringSync();
      final row = model
          .split('\n')
          .firstWhere((line) => line.startsWith('| `offline_number` |'));
      final documented = RegExp(
        r'`([a-z_]+)\??`',
      ).allMatches(row.split('|')[2]).map((m) => m.group(1)!).toList();
      expect(await columns(db, 'offline_number'), documented);
      expect(db.schemaVersion, 8); // RON-359 (migration 8)
      final created = await db
          .customSelect(
            "SELECT sql FROM sqlite_master WHERE name = 'offline_number'",
          )
          .getSingle();
      final fixture = File('test/fixtures/local_db/v6.sql').readAsStringSync();
      expect(fixture, contains('${created.read<String>('sql')};'));
    });

    test('a released version 5 database upgrades: the table is added and '
        'the draft and its audit event are untouched', () async {
      final file = File('${root.path}/cache.db');
      final raw = sqlite3.open(file.path);
      final sql = File('test/fixtures/local_db/v5.sql').readAsStringSync();
      for (final statement in sql.split(';\n')) {
        final body = statement
            .split('\n')
            .where((line) => !line.startsWith('--'))
            .join('\n')
            .trim();
        if (body.isNotEmpty) raw.execute(body);
      }
      raw.dispose();
      final upgraded = LocalDatabase(NativeDatabase(file));
      addTearDown(upgraded.close);
      expect(await columns(upgraded, 'offline_number'), contains('invoice_no'));
      expect(await upgraded.select(upgraded.offlineNumbers).get(), isEmpty);
      expect(await upgraded.select(upgraded.offlineDrafts).get(), hasLength(1));
      expect(
        await upgraded.select(upgraded.offlineDraftEvents).get(),
        hasLength(1),
      );
      final version = await upgraded
          .customSelect('PRAGMA user_version')
          .getSingle();
      expect(version.read<int>('user_version'), 8); // RON-359 (migration 8)
    });
  });

  group('the device ID', () {
    test('is made once, valid for the server, and stays the same', () async {
      final fresh = OfflineNumberLedger(
        directory: () async => Directory('${root.path}/ids')..createSync(),
      );
      final id = await fresh.deviceId();
      expect(RegExp(r'^[A-Za-z0-9_-]{4,64}$').hasMatch(id), isTrue);
      expect(await fresh.deviceId(), id);
      final again = OfflineNumberLedger(
        directory: () async => Directory('${root.path}/ids'),
      );
      expect(await again.deviceId(), id);
      final other = OfflineNumberLedger(
        directory: () async => Directory('${root.path}/other')..createSync(),
      );
      expect(await other.deviceId(), isNot(id));
    });
  });

  group('storing a block', () {
    test(
      'keeps every number as the server wrote it, available, in context',
      () async {
        await store.merge(_ctx(), [ReservedBlock.parse(_block())]);
        final stock = await store.stock(_ctx());
        expect(stock.available, 20);
        expect(stock.taken, 0);
        final first = (await store.peek(_ctx()))!;
        expect(first.invoiceNo, '0010000041');
        expect(first.seriesNumber, 41);
        expect(first.status, 'available');
        // Another branch, company or user sees nothing of it (P03).
        expect((await store.stock(_ctx(branch: '2'))).isEmpty, isTrue);
        expect((await store.stock(_ctx(company: 'south'))).isEmpty, isTrue);
        expect((await store.stock(_ctx(user: 'u2'))).isEmpty, isTrue);
      },
    );

    test('a number the server shows used is not available, and storing the '
        'block again changes nothing else', () async {
      await store.merge(_ctx(), [
        ReservedBlock.parse(_block(used: {41, 42})),
      ]);
      expect((await store.stock(_ctx())).available, 18);
      expect((await store.peek(_ctx()))!.seriesNumber, 43);
      expect(await store.merge(_ctx(), [ReservedBlock.parse(_block())]), 0);
      expect((await store.stock(_ctx())).available, 18);
    });

    test('a block of another device or branch is not stored', () async {
      await store.merge(_ctx(), [
        ReservedBlock.parse(_block(device: 'someone-else')),
        ReservedBlock.parse(_block(id: 8, branchId: 2)),
      ]);
      expect((await store.stock(_ctx())).isEmpty, isTrue);
    });

    test('an answer that is not a block is refused whole', () {
      expect(
        () => ReservedBlock.parse({'id': 1}),
        throwsA(isA<MalformedReservation>()),
      );
      expect(
        () => ReservedBlock.parse(
          _block()
            ..['numbers'] = [
              {'seriesNumber': 'x'},
            ],
        ),
        throwsA(isA<MalformedReservation>()),
      );
    });
  });

  group('taking numbers', () {
    setUp(() => store.merge(_ctx(), [ReservedBlock.parse(_block())]));

    test('strictly in order, one per operation', () async {
      final a = await store.take(_ctx(), operationUuid: newOperationUuid());
      final b = await store.take(_ctx(), operationUuid: newOperationUuid());
      final c = await store.take(_ctx(), operationUuid: newOperationUuid());
      expect([a.seriesNumber, b.seriesNumber, c.seriesNumber], [41, 42, 43]);
      expect(a.invoiceNo, '0010000041');
      expect(a.status, 'taken');
      expect(a.takenAt, DateTime.utc(2026, 12, 15, 2).millisecondsSinceEpoch);
      final stock = await store.stock(_ctx());
      expect([stock.available, stock.taken], [17, 3]);
    });

    test('the same operation always gets the same number back', () async {
      final uuid = newOperationUuid();
      final first = await store.take(_ctx(), operationUuid: uuid);
      final again = await store.take(_ctx(), operationUuid: uuid);
      expect(again.seriesNumber, first.seriesNumber);
      expect((await store.stock(_ctx())).taken, 1);
      expect((await store.takenBy(_ctx(), uuid))!.seriesNumber, 41);
      // An operation of one context can't be given a number of another.
      await store.merge(_ctx(branch: '2'), [
        ReservedBlock.parse(_block(id: 9, branchId: 2, start: 100)),
      ]);
      await expectLater(
        store.take(_ctx(branch: '2'), operationUuid: uuid),
        throwsA(isA<OfflineNumberConflict>()),
      );
    });

    test('a failed issue rolls the number back, and the ledger errs towards '
        'wasting it, never reusing it', () async {
      await expectLater(
        db.transaction(() async {
          await store.take(_ctx(), operationUuid: newOperationUuid());
          throw StateError('the invoice could not be stored');
        }),
        throwsStateError,
      );
      // The row is available again: the transaction never committed.
      expect((await store.stock(_ctx())).taken, 0);
      // But the ledger remembers 41: a lost database never gives it again.
      expect((await ledger.marks(_env, 'u1'))[7], 41);
      final next = await store.take(_ctx(), operationUuid: newOperationUuid());
      expect(next.seriesNumber, 41);
    });

    test(
      'a taken number never comes back, even if the database is lost',
      () async {
        for (var i = 0; i < 3; i++) {
          await store.take(_ctx(), operationUuid: newOperationUuid());
        }
        // The database is gone (a discarded sign-out), the files are not.
        final fresh = LocalDatabase(NativeDatabase.memory());
        addTearDown(fresh.close);
        final reopened = OfflineNumberStore(
          database: (_) async => fresh,
          ledger: newLedger(),
        );
        // The server still lists all 20 as unused: it never saw the invoices.
        await reopened.merge(_ctx(), [ReservedBlock.parse(_block())]);
        final stock = await reopened.stock(_ctx());
        expect([stock.available, stock.used], [17, 3]);
        expect((await reopened.peek(_ctx()))!.seriesNumber, 44);
      },
    );

    test('runs out cleanly and takes nothing', () async {
      for (var i = 0; i < 20; i++) {
        await store.take(_ctx(), operationUuid: newOperationUuid());
      }
      await expectLater(
        store.take(_ctx(), operationUuid: newOperationUuid()),
        throwsA(isA<OfflineNumbersExhausted>()),
      );
      expect((await store.stock(_ctx())).taken, 20);
    });

    test(
      'markUsed settles a taken number once its invoice has synced',
      () async {
        final uuid = newOperationUuid();
        await store.take(_ctx(), operationUuid: uuid);
        expect(await store.markUsed(_ctx(), uuid), isTrue);
        expect(await store.markUsed(_ctx(), uuid), isFalse);
        final stock = await store.stock(_ctx());
        expect([stock.taken, stock.used], [0, 1]);
      },
    );

    test(
      'the server showing a taken number unused never makes it available',
      () async {
        final uuid = newOperationUuid();
        await store.take(_ctx(), operationUuid: uuid);
        await store.merge(_ctx(), [ReservedBlock.parse(_block())]);
        expect((await store.takenBy(_ctx(), uuid))!.status, 'taken');
      },
    );
  });

  group('refilling while online', () {
    test('reads the server first and asks for a block only when it holds '
        'none open, once, with the request ID as the key', () async {
      final answer = await service.refill(_ctx());
      expect(answer, OfflineNumberRefill.reserved);
      expect(server.requests.map((r) => r.method), ['GET', 'POST']);
      expect(server.requests.first.queryParameters, {
        'deviceId': 'dev-test-0001',
      });
      final post = server.posts.single;
      expect(post.data, {
        'requestId': 'b1b2c3d4-0000-4000-8000-000000000001',
        'deviceId': 'dev-test-0001',
        'documentType': 'sales_invoice',
      });
      expect(post.headers['Idempotency-Key'], null);
      expect(post.extra[idempotencyKeyExtra], post.data['requestId']);
      expect((await store.stock(_ctx())).available, 20);
    });

    test('the server still holds unused numbers: nothing is asked for, the '
        'block is kept up to date', () async {
      server.blocks = [
        _block(used: {41, 42, 43}),
      ];
      expect(await service.refill(_ctx()), OfflineNumberRefill.current);
      expect(server.posts, isEmpty);
      expect((await store.stock(_ctx())).available, 17);
    });

    test('a spent block is followed by a new one, and the numbers used '
        'before stay used', () async {
      server.blocks = [
        _block(used: {for (var n = 41; n < 61; n++) n}),
      ];
      server.onPost = (b) => {
        ..._block(id: 8, start: 61, device: b['deviceId'] as String),
        'requestId': b['requestId'],
      };
      expect(await service.refill(_ctx()), OfflineNumberRefill.reserved);
      final stock = await store.stock(_ctx());
      expect([stock.available, stock.used], [20, 20]);
      expect((await store.peek(_ctx()))!.seriesNumber, 61);
    });

    test('the server being off (409 with no reason) is silent: nothing is '
        'stored and nothing is asked twice', () async {
      server.getStatus = 409;
      server.getError = {
        'success': false,
        'error': {'code': 'CONFLICT', 'message': 'Offline numbers are off.'},
      };
      expect(await service.refill(_ctx()), OfflineNumberRefill.off);
      expect(server.posts, isEmpty);
      expect((await store.stock(_ctx())).isEmpty, isTrue);
    });

    test('a refusal with a reason is a refusal, not "off"', () async {
      server.postStatus = 409;
      server.postError = {
        'success': false,
        'error': {
          'code': 'CONFLICT',
          'message': 'No.',
          'details': {'reason': 'BLOCK_STILL_OPEN'},
        },
      };
      expect(await service.refill(_ctx()), OfflineNumberRefill.refused);
      server.postStatus = 400;
      expect(await service.refill(_ctx()), OfflineNumberRefill.refused);
    });

    test('a lost answer is sent once more with the same key; a second loss '
        'leaves the next refill to find the block', () async {
      server.postAnswers.addAll([null]);
      expect(await service.refill(_ctx()), OfflineNumberRefill.reserved);
      expect(server.posts, hasLength(2));
      expect(
        server.posts[0].data['requestId'],
        server.posts[1].data['requestId'],
      );

      // A second loss: nothing is stored, and the user sees nothing.
      server.requests.clear();
      await db.delete(db.offlineNumbers).go();
      server.postAnswers.addAll([null, null]);
      expect(await service.refill(_ctx()), OfflineNumberRefill.unreachable);
      expect((await store.stock(_ctx())).isEmpty, isTrue);
      // The server did make it. The next refill reads it, and asks for no more.
      server.blocks = [_block()];
      server.requests.clear();
      expect(await service.refill(_ctx()), OfflineNumberRefill.current);
      expect(server.posts, isEmpty);
      expect((await store.stock(_ctx())).available, 20);
    });

    test('no connection changes nothing', () async {
      server.getStatus = 503;
      expect(await service.refill(_ctx()), OfflineNumberRefill.unreachable);
      expect((await store.stock(_ctx())).isEmpty, isTrue);
    });

    test('"All branches" is never asked for numbers', () async {
      expect(
        await service.refill(_ctx(branch: 'all')),
        OfflineNumberRefill.skipped,
      );
      expect(server.requests, isEmpty);
    });

    test('two refills at once make one request each', () async {
      final both = await Future.wait([
        service.refill(_ctx()),
        service.refill(_ctx()),
      ]);
      expect(both, everyElement(OfflineNumberRefill.reserved));
      expect(server.posts, hasLength(1));
    });
  });

  group('sign-out keeps taken numbers (OFF-4)', () {
    late SecureStorageService keys;
    late WorkspaceCacheStore cache;
    late OfflineNumberStore kept;

    setUp(() {
      FlutterSecureStorage.setMockInitialValues({});
      keys = SecureStorageService();
      cache = WorkspaceCacheStore(
        root: () async => root,
        keys: keys,
        currentGeneration: () => 0,
        requireCipher: false,
      );
      kept = OfflineNumberStore(
        database: (c) => cache.databaseFor(c.env, c.userId),
        ledger: OfflineNumberLedger(
          directory: cache.offlineNumbersDirectory,
          newDeviceId: () => 'dev-test-0001',
        ),
      );
    });

    tearDown(() => cache.close());

    test('with a number taken and no draft, "Keep for me" keeps the database '
        'and the number, and it is counted', () async {
      await kept.merge(_ctx(), [ReservedBlock.parse(_block())]);
      final uuid = newOperationUuid();
      await kept.take(_ctx(), operationUuid: uuid);
      expect(await cache.unsyncedDrafts(_env, 'u1'), 1);
      await cache.purgeUserKeepingDrafts(_env, 'u1');
      expect(await (await cache.databaseFile(_env, 'u1')).exists(), isTrue);
      expect((await kept.takenBy(_ctx(), uuid))!.status, 'taken');
      expect((await kept.stock(_ctx())).available, 19);
    });

    test('with nothing taken the database goes as before, and the server '
        'lists the block again', () async {
      await kept.merge(_ctx(), [ReservedBlock.parse(_block())]);
      await cache.purgeUserKeepingDrafts(_env, 'u1');
      expect(await (await cache.databaseFile(_env, 'u1')).exists(), isFalse);
      await kept.merge(_ctx(), [ReservedBlock.parse(_block())]);
      expect((await kept.stock(_ctx())).available, 20);
    });

    test(
      'a discarded sign-out still can not hand a taken number out again',
      () async {
        await kept.merge(_ctx(), [ReservedBlock.parse(_block())]);
        await kept.take(_ctx(), operationUuid: newOperationUuid());
        await cache.purgeUser(_env, 'u1');
        await kept.merge(_ctx(), [ReservedBlock.parse(_block())]);
        expect((await kept.peek(_ctx()))!.seriesNumber, 42);
      },
    );

    test(
      'a number taken for a draft that is still unsynced is counted once',
      () async {
        await kept.merge(_ctx(), [ReservedBlock.parse(_block())]);
        final uuid = newOperationUuid();
        await kept.take(_ctx(), operationUuid: uuid);
        final drafts = OfflineDraftStore(
          database: (c) => cache.databaseFor(c.env, c.userId),
        );
        final createdAt = canonicalInstant(DateTime.utc(2026, 12, 15, 2));
        await drafts.capture(
          _ctx(),
          operationUuid: uuid,
          offReference: formatOfflineReference(createdAt, uuid),
          capturedAt: DateTime.parse(createdAt),
          payloadJson: '{}',
        );
        expect(await cache.unsyncedDrafts(_env, 'u1'), 1);
      },
    );
  });
}
