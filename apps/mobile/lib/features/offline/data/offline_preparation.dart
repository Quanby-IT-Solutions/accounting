import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/drift.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'offline_preparation.g.dart';

/// The server answered something that is not an offline context. Shown as
/// failed, never stored.
class MalformedOfflineContext implements Exception {
  const MalformedOfflineContext();
}

/// The answer of `GET /offline/prepare` (the same as `/offline/context`,
/// `offline-protocol.md` §1): who, which company and which concrete branch
/// the device is prepared for, and the lease end.
class OfflineContext {
  const OfflineContext({
    required this.userId,
    required this.companyId,
    required this.branchId,
    required this.name,
    required this.allowedRoutes,
    required this.expiresAt,
    required this.lastInvoiceNumber,
  });

  final String userId;
  final String companyId;

  /// Null means company-wide, which is never prepared (P04).
  final int? branchId;
  final String name;
  final List<String> allowedRoutes;

  /// The lease end: the earlier of the session expiry and now + 24 h.
  final DateTime expiresAt;

  /// Informational only; never incremented on the device (P07).
  final int lastInvoiceNumber;
}

OfflineContext parseOfflineContext(Object? body) {
  if (body is! Map) throw const MalformedOfflineContext();
  final userId = body['userId'];
  final companyId = body['companyId'];
  final branchId = body['branchId'];
  final name = body['name'];
  final routes = body['allowedRoutes'];
  final expires = body['expiresAt'];
  final last = body['lastInvoiceNumber'];
  final expiresAt = expires is String ? DateTime.tryParse(expires) : null;
  if (userId is! String ||
      userId.isEmpty ||
      companyId is! String ||
      companyId.isEmpty ||
      (branchId != null && branchId is! int) ||
      routes is! List ||
      !routes.every((r) => r is String) ||
      expiresAt == null ||
      last is! int) {
    throw const MalformedOfflineContext();
  }
  return OfflineContext(
    userId: userId,
    companyId: companyId,
    branchId: branchId as int?,
    name: name is String ? name : '',
    allowedRoutes: routes.cast<String>(),
    expiresAt: expiresAt.toUtc(),
    lastInvoiceNumber: last,
  );
}

/// `GET /offline/prepare`: always fresh, never cached (`no-store`).
class OfflinePreparationRepository {
  OfflinePreparationRepository(this._dio);

  final Dio _dio;

  Future<({OfflineContext context, String json})> prepare() =>
      _read(ApiConstants.offlinePrepare);

  /// `GET /offline/context`, for "All branches" (`/offline/prepare` needs a
  /// branch): the server's grants and lease end, with no branch.
  Future<({OfflineContext context, String json})> context() =>
      _read(ApiConstants.offlineContext);

  Future<({OfflineContext context, String json})> _read(String url) async {
    final response = await _dio.get<Object?>(
      url,
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return (
      context: parseOfflineContext(response.data),
      json: jsonEncode(response.data),
    );
  }
}

@riverpod
OfflinePreparationRepository offlinePreparationRepository(Ref ref) =>
    OfflinePreparationRepository(ref.watch(dioProvider));

/// `prepared_snapshot` rows in the user's encrypted local database (the same
/// `LocalDatabase(env,user)` as the WSP-2 cache, so a sign-out purge removes
/// them).
class PreparedSnapshotStore {
  PreparedSnapshotStore({
    required Future<LocalDatabase> Function(CacheContext context) database,
    DateTime Function()? clock,
  }) : _database = database,
       _clock = clock ?? DateTime.now;

  final Future<LocalDatabase> Function(CacheContext context) _database;
  final DateTime Function() _clock;

  Expression<bool> _of(PreparedSnapshots t, CacheContext context) =>
      t.env.equals(context.env) &
      t.userId.equals(context.userId) &
      t.companyId.equals(context.companyId) &
      t.branchId.equals(context.branch);

  /// Stores [json] as [context]'s lease, one revision after the last one.
  Future<PreparedSnapshot> save(
    CacheContext context,
    OfflineContext prepared,
    String json,
  ) async {
    final db = await _database(context);
    return db.transaction(() async {
      final previous = await (db.select(
        db.preparedSnapshots,
      )..where((t) => _of(t, context))).getSingleOrNull();
      final revision = (previous?.revision ?? 0) + 1;
      await (db.delete(
        db.preparedSnapshots,
      )..where((t) => _of(t, context))).go();
      await db
          .into(db.preparedSnapshots)
          .insert(
            PreparedSnapshotsCompanion.insert(
              env: context.env,
              userId: context.userId,
              companyId: context.companyId,
              branchId: context.branch,
              revision: revision,
              leaseExpiresAt: prepared.expiresAt,
              snapshotJson: json,
            ),
          );
      return (db.select(
        db.preparedSnapshots,
      )..where((t) => _of(t, context))).getSingle();
    });
  }

  /// Drops [context]'s lease (the server no longer grants it).
  Future<void> remove(CacheContext context) async {
    final db = await _database(context);
    await (db.delete(db.preparedSnapshots)..where((t) => _of(t, context))).go();
  }

  /// [context]'s lease while it lasts. An expired one is deleted and
  /// reported as expired, so capture stays off until prepared again (AC3).
  Future<LeaseCheck> check(CacheContext context) async {
    try {
      final db = await _database(context);
      final row = await (db.select(
        db.preparedSnapshots,
      )..where((t) => _of(t, context))).getSingleOrNull();
      if (row == null) return const LeaseCheck(null);
      if (!row.leaseExpiresAt.isAfter(_clock())) {
        await (db.delete(
          db.preparedSnapshots,
        )..where((t) => _of(t, context))).go();
        return const LeaseCheck(null, expired: true);
      }
      return LeaseCheck(row);
    } catch (_) {
      // The local database can't be opened or read (for example its key is
      // gone): no lease, so offline capture stays off (P12).
      return const LeaseCheck(null);
    }
  }
}

/// A lease check: the live snapshot, or none (never prepared, or it just
/// expired and was deleted).
class LeaseCheck {
  const LeaseCheck(this.snapshot, {this.expired = false});

  final PreparedSnapshot? snapshot;
  final bool expired;
}

/// The clock leases are checked against. Behind a provider for tests.
final offlineClockProvider = Provider<DateTime Function()>(
  (ref) => DateTime.now,
);

@Riverpod(keepAlive: true)
PreparedSnapshotStore preparedSnapshotStore(Ref ref) {
  final cache = ref.watch(workspaceCacheStoreProvider);
  return PreparedSnapshotStore(
    database: (context) => cache.databaseFor(context.env, context.userId),
    clock: ref.watch(offlineClockProvider),
  );
}
