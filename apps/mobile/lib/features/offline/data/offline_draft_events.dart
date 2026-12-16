import 'package:dio/dio.dart';
import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// RON-339: the offline draft audit trail kept on the phone
/// (`offline_draft_event`) and delivered to the server's audit log.
///
/// An event names its draft only by operation UUID and OFF reference, with
/// the branch, what happened, the user and the device time: never a buyer,
/// TIN, ID or amount. It outlives its draft, so a draft removed offline still
/// has its events delivered later.
enum OfflineDraftEventKind { created, edited, printed, removed }

/// The most events one request carries (`OFFLINE_DRAFT_AUDIT_BATCH_MAX`).
const offlineAuditBatchMax = 100;

/// Writes one event of [draft] into [db], under the draft's own context. Call
/// it inside the transaction that changes the draft, so the two never part.
Future<void> recordOfflineDraftEvent(
  LocalDatabase db,
  OfflineDraft draft,
  OfflineDraftEventKind kind, {
  required String userId,
  required DateTime at,
  String? eventUuid,
}) => db
    .into(db.offlineDraftEvents)
    .insert(
      OfflineDraftEventsCompanion.insert(
        env: draft.env,
        // The user signed in when it happened; drafts are only ever handled
        // by their own user, so this is the draft's user too.
        userId: userId,
        companyId: draft.companyId,
        branchId: draft.branchId,
        eventUuid: eventUuid ?? newIdempotencyKey(),
        operationUuid: draft.operationUuid,
        offReference: draft.offReference,
        event: kind.name,
        occurredAtDevice: at.toUtc().millisecondsSinceEpoch,
      ),
    );

/// The device instant as the server takes it: UTC with milliseconds.
String offlineEventInstant(int epochMs) =>
    DateTime.fromMillisecondsSinceEpoch(epochMs, isUtc: true).toIso8601String();

/// The body of `POST /offline/audit-events` for [events] of one company.
/// Only the reference, branch, event, user and device time.
Map<String, Object?> offlineAuditBody(
  String companyId,
  List<OfflineDraftEvent> events,
) => {
  'companyId': companyId,
  'events': [
    for (final e in events)
      {
        'eventId': e.eventUuid,
        'operationUuid': e.operationUuid,
        'offlineReference': e.offReference,
        'branchId': int.parse(e.branchId),
        'event': e.event,
        'userId': e.userId,
        'occurredAt': offlineEventInstant(e.occurredAtDevice),
      },
  ],
};

class MalformedOfflineAuditAck implements Exception {
  const MalformedOfflineAuditAck();
}

/// The event IDs the server confirmed (written now or already written).
Set<String> parseOfflineAuditAck(Object? body, List<OfflineDraftEvent> sent) {
  if (body is! Map || body['events'] is! List) {
    throw const MalformedOfflineAuditAck();
  }
  final ids = sent.map((e) => e.eventUuid).toSet();
  final confirmed = <String>{};
  for (final row in body['events'] as List) {
    if (row is! Map) throw const MalformedOfflineAuditAck();
    final id = row['eventId'];
    final status = row['status'];
    if (id is! String ||
        !ids.contains(id) ||
        (status != 'recorded' && status != 'duplicate')) {
      throw const MalformedOfflineAuditAck();
    }
    confirmed.add(id);
  }
  return confirmed;
}

/// `offline_draft_event` rows in the user's encrypted local database.
class OfflineDraftEventStore {
  OfflineDraftEventStore({
    required Future<LocalDatabase> Function(CacheContext context) database,
    DateTime Function()? clock,
  }) : _database = database,
       _clock = clock ?? DateTime.now;

  final Future<LocalDatabase> Function(CacheContext context) _database;
  final DateTime Function() _clock;

  /// [context]'s rows: "All branches" covers every branch of its company,
  /// never another user or company (P03).
  Expression<bool> _of($OfflineDraftEventsTable t, CacheContext context) {
    final company =
        t.env.equals(context.env) &
        t.userId.equals(context.userId) &
        t.companyId.equals(context.companyId);
    return context.branch == 'all'
        ? company
        : company & t.branchId.equals(context.branch);
  }

  /// Records [kind] for [draft] on its own (a print or share).
  Future<void> record(
    CacheContext context,
    OfflineDraft draft,
    OfflineDraftEventKind kind,
  ) async {
    final db = await _database(context);
    await recordOfflineDraftEvent(
      db,
      draft,
      kind,
      userId: context.userId,
      at: _clock(),
    );
  }

  /// [context]'s events still to deliver, oldest first.
  Future<List<OfflineDraftEvent>> undelivered(CacheContext context) async {
    final db = await _database(context);
    return (db.select(db.offlineDraftEvents)
          ..where((t) => _of(t, context) & t.deliveredAt.isNull())
          ..orderBy([
            (t) => OrderingTerm.asc(t.occurredAtDevice),
            (t) => OrderingTerm.asc(t.id),
          ]))
        .get();
  }

  /// Every event of [context], oldest first (the draft's history).
  Future<List<OfflineDraftEvent>> list(CacheContext context) async {
    final db = await _database(context);
    return (db.select(db.offlineDraftEvents)
          ..where((t) => _of(t, context))
          ..orderBy([(t) => OrderingTerm.asc(t.id)]))
        .get();
  }

  /// Marks [eventUuids] delivered: the server confirmed them.
  Future<void> markDelivered(
    CacheContext context,
    Iterable<String> eventUuids,
  ) async {
    final ids = eventUuids.toList();
    if (ids.isEmpty) return;
    final db = await _database(context);
    await (db.update(
      db.offlineDraftEvents,
    )..where((t) => _of(t, context) & t.eventUuid.isIn(ids))).write(
      OfflineDraftEventsCompanion(
        deliveredAt: Value(_clock().toUtc().millisecondsSinceEpoch),
      ),
    );
  }
}

class OfflineDraftEventRepository {
  OfflineDraftEventRepository(this._dio);

  final Dio _dio;

  /// One batch of one company's events. Replay-safe
  /// (`offline-draft-audit.e2e-spec.ts`): the server writes each event ID
  /// once, so a lost answer is resent with the same key and body.
  Future<Set<String>> send(
    String companyId,
    List<OfflineDraftEvent> events,
  ) async {
    final response = await sendWrite(
      WriteOperation.offlineAuditEvents,
      (options) => _dio.post<Object?>(
        ApiConstants.offlineAuditEvents,
        data: offlineAuditBody(companyId, events),
        options: options,
      ),
    );
    return parseOfflineAuditAck(response.data, events);
  }
}

/// The event store over the user's encrypted database. Hand-written, so no
/// generated file changes.
final offlineDraftEventStoreProvider = Provider<OfflineDraftEventStore>((ref) {
  final cache = ref.watch(workspaceCacheStoreProvider);
  return OfflineDraftEventStore(
    database: (context) => cache.databaseFor(context.env, context.userId),
  );
});

final offlineDraftEventRepositoryProvider =
    Provider<OfflineDraftEventRepository>(
      (ref) => OfflineDraftEventRepository(ref.watch(dioProvider)),
    );

/// Delivers [context]'s undelivered events in batches. A refused batch waits
/// and the next is tried; no answer (or a malformed one) stops the run. What
/// is not confirmed waits for the next sync, and the server records a resent
/// event once. Returns how many were confirmed.
Future<int> deliverOfflineDraftEvents({
  required CacheContext context,
  required OfflineDraftEventStore store,
  required OfflineDraftEventRepository repository,
}) async {
  final waiting = await store.undelivered(context);
  var confirmed = 0;
  for (var start = 0; start < waiting.length; start += offlineAuditBatchMax) {
    final end = start + offlineAuditBatchMax < waiting.length
        ? start + offlineAuditBatchMax
        : waiting.length;
    final batch = waiting.sublist(start, end);
    try {
      final ids = await repository.send(context.companyId, batch);
      await store.markDelivered(context, ids);
      confirmed += ids.length;
    } on DioException catch (error) {
      // Nothing is marked; the events stay on the phone and go with the next
      // sync. A refused batch (4xx, such as a branch no longer in scope) does
      // not hold back the next one; no answer stops the run.
      final status = error.response?.statusCode;
      if (status != null && status >= 400 && status < 500) continue;
      break;
    } catch (_) {
      // A malformed answer: unconfirmed, sent again next time.
      break;
    }
  }
  return confirmed;
}
