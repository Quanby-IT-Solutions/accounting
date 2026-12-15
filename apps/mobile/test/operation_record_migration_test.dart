// INV-6: operation_record, drift migration 2 of LocalDatabase(env,user).
import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// cache_entry exactly as migration 1 (WSP-2) created it.
const _v1CacheEntry = '''
CREATE TABLE IF NOT EXISTS "cache_entry" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "env" TEXT NOT NULL, "user_id" TEXT NOT NULL, "company_id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL, "context_generation" INTEGER NOT NULL,
  "resource" TEXT NOT NULL, "payload_json" TEXT NOT NULL,
  "fetched_at" INTEGER NOT NULL, "expires_at" INTEGER NULL,
  UNIQUE("env", "user_id", "company_id", "branch_id", "resource"))''';

const _ctx = CacheContext(
  env: 'http://10.0.2.2:3000/api',
  userId: 'u1',
  companyId: 'c1',
  branch: '1',
  generation: 0,
);

Future<List<String>> _columns(LocalDatabase db, String table) async =>
    (await db.customSelect('PRAGMA table_info($table)').get())
        .map((r) => r.read<String>('name'))
        .toList();

void main() {
  test('a new database has operation_record with exactly the DOMAIN-MODEL '
      'columns, at schema version 2', () async {
    final db = LocalDatabase(NativeDatabase.memory());
    addTearDown(db.close);
    final model = File('../../docs/DOMAIN-MODEL.md').readAsStringSync();
    final row = model
        .split('\n')
        .firstWhere((line) => line.startsWith('| `operation_record` |'));
    final documented = RegExp(
      r'`([a-z_]+)\??`',
    ).allMatches(row.split('|')[2]).map((m) => m.group(1)!).toList();
    expect(await _columns(db, 'operation_record'), documented);
    // OFF-1 and OFF-2: migrations 3 and 4 (approved by the user, Dec 11).
    // RON-339: migration 5 (offline_draft_event), a pin update mobile-rules.md approves.
    // RON-343: migration 6 (offline_number), a pin update mobile-rules.md approves.
    expect(db.schemaVersion, 7); // RON-344 (migration 7)
  });

  test('migration 2 adds operation_record to a version 1 database and keeps '
      'its cache rows', () async {
    final file = File(
      '${(await Directory.systemTemp.createTemp('inv6-')).path}/cache.db',
    );
    addTearDown(() => file.parent.delete(recursive: true));
    final v1 = NativeDatabase(
      file,
      setup: (raw) {
        raw.execute(_v1CacheEntry);
        raw.execute(
          "INSERT INTO cache_entry (env, user_id, company_id, branch_id, "
          "context_generation, resource, payload_json, fetched_at) VALUES "
          "('e', 'u1', 'c1', '1', 0, 'invoices', '{}', 0)",
        );
        raw.execute('PRAGMA user_version = 1');
      },
    );
    final db = LocalDatabase(v1);
    addTearDown(db.close);
    expect(await _columns(db, 'operation_record'), contains('operation_uuid'));
    expect(await db.select(db.cacheEntries).get(), hasLength(1));
    final version = await db.customSelect('PRAGMA user_version').getSingle();
    // OFF-1 and OFF-2: migrations 3 and 4 (approved by the user, Dec 11).
    // RON-339: migration 5 (offline_draft_event), a pin update mobile-rules.md approves.
    // RON-343: migration 6 (offline_number), a pin update mobile-rules.md approves.
    expect(version.read<int>('user_version'), 7); // RON-344 (migration 7)
  });

  test('a record is saved pending, with its payload and hash, before it is '
      'sent; then settled', () async {
    final db = LocalDatabase(NativeDatabase.memory());
    addTearDown(db.close);
    var now = DateTime(2026, 12, 10, 9);
    final store = OperationRecordStore(
      database: (_) async => db,
      clock: () => now,
    );
    final record = await store.begin(
      _ctx,
      operation: WriteOperation.invoiceCreate,
      payload: {'companyId': 'c1', 'salesType': 'cash'},
    );
    final saved = (await store.find(_ctx, record.operationUuid))!;
    expect(saved.state, OperationState.pending.name);
    expect(saved.kind, 'invoice.create');
    expect(saved.replaySafe, isFalse);
    expect(saved.payloadJson, '{"companyId":"c1","salesType":"cash"}');
    expect(saved.payloadHash, OperationRecordStore.hashOf(saved.payloadJson));
    expect(saved.contextJson, contains('"companyId":"c1"'));
    expect(saved.lastAttemptAt, isNull);
    expect(RegExp(r'^[0-9a-f-]{36}$').hasMatch(saved.operationUuid), isTrue);
    now = DateTime(2026, 12, 10, 9, 1);
    await store.markAttempt(_ctx, record.operationUuid);
    await store.settle(
      _ctx,
      record.operationUuid,
      OperationState.confirmed,
      serverRecordId: '41',
    );
    final done = (await store.find(_ctx, record.operationUuid))!;
    expect(done.state, 'confirmed');
    expect(done.serverRecordId, '41');
    expect(done.lastAttemptAt, now);
    expect(OperationRecordStore.payloadOf(done), {
      'companyId': 'c1',
      'salesType': 'cash',
    });
  });
}
