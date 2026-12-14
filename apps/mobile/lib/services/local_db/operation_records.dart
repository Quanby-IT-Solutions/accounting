import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:drift/drift.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'operation_records.g.dart';

/// Where a financial write is (RF-3, DOMAIN-MODEL `operation_record.state`).
enum OperationState {
  /// Saved before dispatch; not answered yet.
  pending,

  /// The server answered with the record ([OperationRecord.serverRecordId]).
  confirmed,

  /// The answer was lost: the write may or may not have taken effect.
  unknown,

  /// The server refused it; nothing was written.
  refused,
}

/// The persisted operation of every financial write (INV-6 owns the table,
/// drift migration 2). A record is written with its UUID and payload
/// **before** the request is sent (P09), and the request's `Idempotency-Key`
/// is that UUID. A retry of the same operation sends the stored payload with
/// the same UUID, so the server sees the same intent.
class OperationRecordStore {
  OperationRecordStore({
    required Future<LocalDatabase> Function(CacheContext context) database,
    DateTime Function()? clock,
  }) : _database = database,
       _clock = clock ?? DateTime.now;

  final Future<LocalDatabase> Function(CacheContext context) _database;
  final DateTime Function() _clock;

  /// The context a record belongs to (env, user, company, branch).
  static String contextJson(CacheContext context) => jsonEncode({
    'env': context.env,
    'userId': context.userId,
    'companyId': context.companyId,
    'branch': context.branch,
  });

  /// SHA-256 of the payload exactly as it is stored and sent.
  static String hashOf(String payloadJson) =>
      sha256.convert(utf8.encode(payloadJson)).toString();

  /// Saves a new `pending` operation for [payload] and returns it. Its
  /// [OperationRecord.operationUuid] is the request's idempotency key: a new
  /// one, or [operationUuid] when the payload already carries it (CRD-2's
  /// `requestId`).
  Future<OperationRecord> begin(
    CacheContext context, {
    required WriteOperation operation,
    required Map<String, Object?> payload,
    String? operationUuid,
  }) async {
    final db = await _database(context);
    final payloadJson = jsonEncode(payload);
    final record = OperationRecord(
      operationUuid: operationUuid ?? newIdempotencyKey(),
      kind: operation.id,
      contextJson: contextJson(context),
      payloadJson: payloadJson,
      payloadHash: hashOf(payloadJson),
      state: OperationState.pending.name,
      replaySafe: operation.replaySafe,
      createdAt: _clock(),
    );
    await db.into(db.operationRecords).insert(record);
    return record;
  }

  /// Notes that the operation is being sent now.
  Future<void> markAttempt(CacheContext context, String uuid) async {
    final db = await _database(context);
    await (db.update(db.operationRecords)
          ..where((t) => t.operationUuid.equals(uuid)))
        .write(OperationRecordsCompanion(lastAttemptAt: Value(_clock())));
  }

  /// Records how the operation ended.
  Future<void> settle(
    CacheContext context,
    String uuid,
    OperationState state, {
    String? serverRecordId,
  }) async {
    final db = await _database(context);
    await (db.update(
      db.operationRecords,
    )..where((t) => t.operationUuid.equals(uuid))).write(
      OperationRecordsCompanion(
        state: Value(state.name),
        serverRecordId: serverRecordId == null
            ? const Value.absent()
            : Value(serverRecordId),
      ),
    );
  }

  Future<OperationRecord?> find(CacheContext context, String uuid) async {
    final db = await _database(context);
    return (db.select(
      db.operationRecords,
    )..where((t) => t.operationUuid.equals(uuid))).getSingleOrNull();
  }

  /// COL-1: this context's [operation] records that never got an answer
  /// (`pending` or `unknown`), oldest first. A write whose outcome is
  /// uncertain is reconciled before another of its kind is allowed.
  Future<List<OperationRecord>> unresolved(
    CacheContext context,
    WriteOperation operation,
  ) async {
    final db = await _database(context);
    final owner = contextJson(context);
    return (db.select(db.operationRecords)
          ..where(
            (t) =>
                t.kind.equals(operation.id) &
                t.contextJson.equals(owner) &
                t.state.isIn([
                  OperationState.pending.name,
                  OperationState.unknown.name,
                ]),
          )
          ..orderBy([(t) => OrderingTerm.asc(t.createdAt)]))
        .get();
  }

  /// The stored payload of [record], exactly as it was first sent.
  static Map<String, Object?> payloadOf(OperationRecord record) =>
      Map<String, Object?>.from(jsonDecode(record.payloadJson) as Map);
}

/// The operation store, in the user's encrypted local database (the same
/// `LocalDatabase(env,user)` as the WSP-2 cache, so a sign-out purge removes
/// it too).
@Riverpod(keepAlive: true)
OperationRecordStore operationRecordStore(Ref ref) {
  final cache = ref.watch(workspaceCacheStoreProvider);
  return OperationRecordStore(
    database: (context) => cache.databaseFor(context.env, context.userId),
  );
}
