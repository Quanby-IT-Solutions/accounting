import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:drift/drift.dart';
import 'package:flutter/foundation.dart' show visibleForTesting;
import 'package:flutter/services.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:path_provider/path_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'workspace_cache.g.dart';

/// The cache context a row or file belongs to (P03): environment, user,
/// company and branch (`all` for All branches), plus the context generation
/// it was written under (WSP-1).
class CacheContext {
  const CacheContext({
    required this.env,
    required this.userId,
    required this.companyId,
    required this.branch,
    required this.generation,
  });

  factory CacheContext.of(Workspace workspace, {String? env}) => CacheContext(
    env: env ?? cacheEnvironment,
    userId: workspace.userId,
    companyId: workspace.companyId,
    branch: workspace.branchHeader,
    generation: workspace.generation,
  );

  factory CacheContext.fromJson(Map<String, dynamic> json) => CacheContext(
    env: json['env'] as String,
    userId: json['userId'] as String,
    companyId: json['companyId'] as String,
    branch: json['branch'] as String,
    generation: json['generation'] as int? ?? 0,
  );

  final String env;
  final String userId;
  final String companyId;
  final String branch;
  final int generation;

  Map<String, dynamic> toJson() => {
    'env': env,
    'userId': userId,
    'companyId': companyId,
    'branch': branch,
    'generation': generation,
  };
}

/// The environment part of every cache key: the API the data came from.
String get cacheEnvironment => ApiConstants.baseUrl;

String _digest(String value) =>
    sha256.convert(utf8.encode(value)).toString().substring(0, 32);

/// Encrypted, namespaced cache of workspace data (WSP-2, P03).
///
/// - One SQLCipher database per environment and user, with its random key
///   in Keychain/Keystore. Rows in `cache_entry` carry env, user, company and
///   branch, and are only ever read for the exact current context.
/// - Cached PDF files sit in a directory per context.
/// - Everything lives in the app's Application Support directory (see
///   [appCacheRoot]), which neither iOS nor Android backs up (Android also
///   sets `allowBackup="false"`) and which Android never clears when storage
///   is low, unlike its cache directory (RON-466, RON-467).
/// - A write from an earlier context generation is refused, so a late answer
///   cannot repopulate a context that was just purged.
class WorkspaceCacheStore {
  WorkspaceCacheStore({
    required Future<Directory> Function() root,
    required SecureStorageService keys,
    required int Function() currentGeneration,
    this.requireCipher = true,
    DateTime Function()? clock,
  }) : _root = root,
       _keys = keys,
       _currentGeneration = currentGeneration,
       _clock = clock ?? DateTime.now;

  final Future<Directory> Function() _root;
  final SecureStorageService _keys;
  final int Function() _currentGeneration;
  final DateTime Function() _clock;

  /// False only in host unit tests, whose SQLite has no SQLCipher.
  final bool requireCipher;

  final _open = <String, Future<LocalDatabase>>{};

  /// The purge of a user's files that is running, by the same id. Nothing may
  /// open their database until it ends (RON-466).
  final _purging = <String, Future<void>>{};

  static String _userId(String env, String userId) => _digest('$env|$userId');
  static String _keyName(String id) => 'local_db_key.$id';

  Future<Directory> _userDir(String env, String userId) async => Directory(
    '${(await _root()).path}/workspace-cache/${_userId(env, userId)}',
  );

  Future<File> _dbFile(String env, String userId) async =>
      File('${(await _userDir(env, userId)).path}/cache.db');

  /// The PDF directory of [context] (created on demand).
  Future<Directory> pdfDirectory(CacheContext context) async {
    final dir = Directory(
      '${(await _userDir(context.env, context.userId)).path}/pdf/'
      '${_digest('${context.companyId}|${context.branch}')}',
    );
    await dir.create(recursive: true);
    return dir;
  }

  /// Where the phone keeps its device ID and the ledger of official numbers
  /// it took (RON-343): beside the per-user databases, in the same
  /// not-backed-up local data directory, so a restore to another phone starts with
  /// neither. A sign-out or a purge never touches it.
  Future<Directory> offlineNumbersDirectory() async {
    final dir = Directory('${(await _root()).path}/offline-numbers');
    await dir.create(recursive: true);
    return dir;
  }

  /// A database opened while [purgeUser] deletes its files would keep a
  /// handle to a deleted file: it still reads, and refuses every write
  /// (RON-466, RON-467). So opening waits for the purge.
  Future<LocalDatabase> _database(String env, String userId) async {
    final id = _userId(env, userId);
    while (_purging[id] != null) {
      await _purging[id];
    }
    return _open[id] ??= () async {
      var key = await _keys.readValue(_keyName(id));
      if (key == null) {
        key = newDatabaseKey();
        await _keys.writeValue(_keyName(id), key);
      }
      final file = await _dbFile(env, userId);
      await file.parent.create(recursive: true);
      return openLocalDatabase(file, key, requireCipher: requireCipher);
    }();
  }

  /// Stores [payload] (JSON-encodable) as [resource] for [context]. Ignored
  /// when [context] is no longer the current generation.
  Future<bool> write(
    CacheContext context,
    String resource,
    Object? payload, {
    DateTime? expiresAt,
  }) async {
    if (context.generation != _currentGeneration()) return false;
    final db = await _database(context.env, context.userId);
    await db
        .into(db.cacheEntries)
        .insert(
          CacheEntriesCompanion.insert(
            env: context.env,
            userId: context.userId,
            companyId: context.companyId,
            branchId: context.branch,
            contextGeneration: context.generation,
            resource: resource,
            payloadJson: jsonEncode(payload),
            fetchedAt: _clock(),
            expiresAt: Value(expiresAt),
          ),
          onConflict: DoUpdate.withExcluded(
            (old, excluded) => CacheEntriesCompanion.custom(
              contextGeneration: excluded.contextGeneration,
              payloadJson: excluded.payloadJson,
              fetchedAt: excluded.fetchedAt,
              expiresAt: excluded.expiresAt,
            ),
            target: [
              db.cacheEntries.env,
              db.cacheEntries.userId,
              db.cacheEntries.companyId,
              db.cacheEntries.branchId,
              db.cacheEntries.resource,
            ],
          ),
        );
    return true;
  }

  /// The cached [resource] of exactly [context], or `null` when there is
  /// none or it expired.
  Future<Object?> read(CacheContext context, String resource) async {
    final db = await _database(context.env, context.userId);
    final row =
        await (db.select(db.cacheEntries)..where(
              (t) =>
                  t.env.equals(context.env) &
                  t.userId.equals(context.userId) &
                  t.companyId.equals(context.companyId) &
                  t.branchId.equals(context.branch) &
                  t.resource.equals(resource),
            ))
            .getSingleOrNull();
    if (row == null) return null;
    final expires = row.expiresAt;
    if (expires != null && !expires.isAfter(_clock())) return null;
    return jsonDecode(row.payloadJson);
  }

  /// Deletes [resource] of exactly [context].
  Future<void> remove(CacheContext context, String resource) async {
    final db = await _database(context.env, context.userId);
    await (db.delete(db.cacheEntries)..where(
          (t) =>
              t.env.equals(context.env) &
              t.userId.equals(context.userId) &
              t.companyId.equals(context.companyId) &
              t.branchId.equals(context.branch) &
              t.resource.equals(resource),
        ))
        .go();
  }

  /// Deletes [context]'s rows and PDF files.
  Future<void> purgeContext(CacheContext context) async {
    final file = await _dbFile(context.env, context.userId);
    if (await file.exists()) {
      final db = await _database(context.env, context.userId);
      await (db.delete(db.cacheEntries)..where(
            (t) =>
                t.env.equals(context.env) &
                t.userId.equals(context.userId) &
                t.companyId.equals(context.companyId) &
                t.branchId.equals(context.branch),
          ))
          .go();
    }
    final pdf = Directory(
      '${(await _userDir(context.env, context.userId)).path}/pdf/'
      '${_digest('${context.companyId}|${context.branch}')}',
    );
    if (await pdf.exists()) await pdf.delete(recursive: true);
  }

  /// Deletes everything of [userId] in [env]: the database file, its key and
  /// every cached PDF.
  Future<void> purgeUser(String env, String userId) {
    final id = _userId(env, userId);
    final before = _purging[id];
    final purge = () async {
      if (before != null) await before;
      await _deleteUser(env, userId);
    }();
    // Never fails, so what waits on it goes on; [purge] carries the error.
    late final Future<void> done;
    done = purge.then((_) {}, onError: (_) {}).then((_) {
      if (identical(_purging[id], done)) _purging.remove(id);
    });
    _purging[id] = done;
    return purge;
  }

  Future<void> _deleteUser(String env, String userId) async {
    final id = _userId(env, userId);
    final open = _open.remove(id);
    if (open != null) {
      try {
        await (await open).close();
      } catch (_) {
        // Closing a database that failed to open: nothing to close.
      }
    }
    final dir = await _userDir(env, userId);
    if (await dir.exists()) await dir.delete(recursive: true);
    await _keys.deleteValue(_keyName(id));
  }

  /// Statuses of an `offline_draft` that never reached the server as a
  /// record (OFF-4): everything but synced and discarded.
  static const _unsyncedExcluded = ['synced', 'discarded'];

  /// Sign-out with "Keep for me" (OFF-4, PRD D3): deletes everything of
  /// [userId] in [env] except its unsynced offline drafts. Cached rows,
  /// pending write records, preparation leases and PDFs go; the encrypted
  /// database, its key and the `offline_draft` rows stay, bound to this user,
  /// for when they sign in again.
  ///
  /// - A draft left `syncing` by an interrupted run has no confirmed answer:
  ///   it becomes `unconfirmed` and is sent again (the server records it once).
  ///   Nothing here ever marks a draft synced (AC4).
  /// - With no unsynced draft and no undelivered audit event of a draft
  ///   removed offline (RON-339), or a database that can no longer be opened (its drafts are
  ///   unreadable to anyone), this is [purgeUser].
  ///
  /// RON-344: with [issuedOnly] (a discard), everything but the invoices
  /// issued on this phone and not yet synced goes: those carry an official
  /// number that was printed, so they are never discarded silently. Their
  /// number, draft row and audit events stay with them.
  Future<void> purgeUserKeepingDrafts(
    String env,
    String userId, {
    bool issuedOnly = false,
  }) async {
    final file = await _dbFile(env, userId);
    if (!await file.exists()) return purgeUser(env, userId);
    var kept = 0;
    try {
      final db = await _database(env, userId);
      await db.transaction(() async {
        await db.delete(db.cacheEntries).go();
        await db.delete(db.operationRecords).go();
        await db.delete(db.preparedSnapshots).go();
        await (db.update(db.offlineDrafts)
              ..where((t) => t.status.equals('syncing')))
            .write(const OfflineDraftsCompanion(status: Value('unconfirmed')));
        // RON-344: an invoice left syncing has no confirmed answer either.
        await (db.update(
          db.offlineIssuedInvoices,
        )..where((t) => t.state.equals('syncing'))).write(
          const OfflineIssuedInvoicesCompanion(state: Value('unconfirmed')),
        );
        await (db.delete(
          db.offlineDrafts,
        )..where((t) => t.status.isIn(_unsyncedExcluded))).go();
        // The synced ones are on the server; their drafts just went.
        await (db.delete(
          db.offlineIssuedInvoices,
        )..where((t) => t.state.equals('synced'))).go();
        if (issuedOnly) {
          final keep = (await (db.select(
            db.offlineIssuedInvoices,
          )).get()).map((r) => r.operationUuid).toList();
          await (db.delete(
            db.offlineDrafts,
          )..where((t) => t.operationUuid.isNotIn(keep))).go();
          await (db.delete(
            db.offlineDraftEvents,
          )..where((t) => t.operationUuid.isNotIn(keep))).go();
        }
        // RON-339: delivered audit events are on the server; undelivered
        // ones stay with the database (also of drafts removed offline).
        await (db.delete(
          db.offlineDraftEvents,
        )..where((t) => t.deliveredAt.isNotNull())).go();
      });
      // A draft removed offline has only its events left to deliver: they
      // keep the database as an unsynced draft does. (A synced draft's
      // events alone do not: the draft is on the server, as before.)
      final removed = db.offlineDraftEvents.event.equals('removed');
      final removedOps =
          await (db.selectOnly(db.offlineDraftEvents)
                ..addColumns([db.offlineDraftEvents.operationUuid])
                ..where(removed))
              .map((row) => row.read(db.offlineDraftEvents.operationUuid)!)
              .get();
      kept =
          (await db.select(db.offlineDrafts).get()).length +
          (removedOps.isEmpty
              ? 0
              : (await (db.select(
                      db.offlineDraftEvents,
                    )..where((t) => t.operationUuid.isIn(removedOps))).get())
                    .length);
      // RON-343: an official number taken offline and not yet shown used by
      // the server is the user's too: it belongs to an invoice the server
      // doesn't have. Numbers still available stay with it as well; the
      // server lists them again if the database goes.
      kept += await _takenNumbersWithoutDraft(db, env, userId);
    } catch (_) {
      kept = 0;
    }
    if (kept == 0) return purgeUser(env, userId);
    final pdf = Directory('${(await _userDir(env, userId)).path}/pdf');
    if (await pdf.exists()) await pdf.delete(recursive: true);
    // Closed, so nothing of this user stays open for the next one.
    final open = _open.remove(_userId(env, userId));
    if (open != null) {
      try {
        await (await open).close();
      } catch (_) {}
    }
  }

  /// Official numbers taken on this phone (RON-343, status `taken`) that no
  /// unsynced offline draft of [userId] accounts for. They count as unsynced
  /// work, so no sign-out or "Clear this device" drops them silently.
  Future<int> _takenNumbersWithoutDraft(
    LocalDatabase db,
    String env,
    String userId,
  ) async {
    final taken =
        await (db.select(db.offlineNumbers)..where(
              (t) =>
                  t.env.equals(env) &
                  t.userId.equals(userId) &
                  t.status.equals('taken'),
            ))
            .get();
    if (taken.isEmpty) return 0;
    final drafts =
        await (db.select(db.offlineDrafts)..where(
              (t) =>
                  t.env.equals(env) &
                  t.userId.equals(userId) &
                  t.status.isNotIn(_unsyncedExcluded),
            ))
            .map((d) => d.operationUuid)
            .get();
    // RON-344: an invoice the server already recorded accounts for its
    // number, even if marking the number used was interrupted.
    final recorded =
        await (db.select(db.offlineIssuedInvoices)..where(
              (t) =>
                  t.env.equals(env) &
                  t.userId.equals(userId) &
                  t.state.equals('synced'),
            ))
            .map((r) => r.operationUuid)
            .get();
    return taken
        .where(
          (n) =>
              !drafts.contains(n.operationUuid) &&
              !recorded.contains(n.operationUuid),
        )
        .length;
  }

  /// Unsynced offline drafts of [userId] in [env] on this device, every
  /// context (OFF-4), plus official numbers taken for an invoice that is not
  /// one of them (RON-343). No database means none; nothing is created to
  /// count.
  Future<int> unsyncedDrafts(String env, String userId) async {
    if (!await (await _dbFile(env, userId)).exists()) return 0;
    final db = await _database(env, userId);
    final count = db.offlineDrafts.id.count();
    final query = db.selectOnly(db.offlineDrafts)
      ..addColumns([count])
      ..where(
        db.offlineDrafts.env.equals(env) &
            db.offlineDrafts.userId.equals(userId) &
            db.offlineDrafts.status.isNotIn(_unsyncedExcluded),
      );
    return ((await query.getSingle()).read(count) ?? 0) +
        await _takenNumbersWithoutDraft(db, env, userId);
  }

  /// Invoices issued on this phone (RON-344) that the server has not recorded
  /// yet, every context, for what a screen says about them. Only a database
  /// already open in this run is asked (no file access): a screen that
  /// can't tell says none, and the purges below check for themselves.
  Future<int> unsyncedIssued(String env, String userId) async {
    final open = _open[_userId(env, userId)];
    if (open == null) return 0;
    return _countUnsyncedIssued(await open, env, userId);
  }

  Future<int> _countUnsyncedIssued(
    LocalDatabase db,
    String env,
    String userId,
  ) async {
    final count = db.offlineIssuedInvoices.id.count();
    final query = db.selectOnly(db.offlineIssuedInvoices)
      ..addColumns([count])
      ..where(
        db.offlineIssuedInvoices.env.equals(env) &
            db.offlineIssuedInvoices.userId.equals(userId) &
            db.offlineIssuedInvoices.state.isNotValue('synced'),
      );
    return (await query.getSingle()).read(count) ?? 0;
  }

  /// A discard (sign-out "Discard", "Clear this device" without keeping
  /// drafts): [purgeUser], except that unsynced issued invoices (RON-344)
  /// stay, with what they need.
  Future<void> purgeUserDiscardingDrafts(String env, String userId) async {
    int issued;
    try {
      final file = await _dbFile(env, userId);
      issued = await file.exists()
          ? await _countUnsyncedIssued(
              await _database(env, userId),
              env,
              userId,
            )
          : 0;
    } catch (_) {
      // Unknown is not "none": keep what can't be read.
      return purgeUserKeepingDrafts(env, userId, issuedOnly: true);
    }
    if (issued == 0) return purgeUser(env, userId);
    return purgeUserKeepingDrafts(env, userId, issuedOnly: true);
  }

  /// The database file of [userId] in [env] (tests and diagnostics).
  Future<File> databaseFile(String env, String userId) => _dbFile(env, userId);

  /// The open database of [userId] in [env] (tests).
  Future<LocalDatabase> databaseFor(String env, String userId) =>
      _database(env, userId);

  /// Number of cached rows for [userId] in [env] (tests and diagnostics).
  Future<int> rowCount(String env, String userId) async {
    final file = await _dbFile(env, userId);
    if (!await file.exists()) return 0;
    final db = await _database(env, userId);
    return (await db.select(db.cacheEntries).get()).length;
  }

  Future<void> close() async {
    for (final open in _open.values) {
      try {
        await (await open).close();
      } catch (_) {}
    }
    _open.clear();
  }
}

/// Runs purges so that an interrupted one is finished at the next start
/// (WSP-2 AC4): each job is recorded in Keychain/Keystore before it starts
/// and removed only when it has completed.
class WorkspacePurge {
  WorkspacePurge(
    WorkspaceCacheStore this._store,
    SecureStorageService this._keys,
  );

  /// No cache to purge: unit tests that build providers without the app's
  /// storage. main.dart always installs the real one.
  const WorkspacePurge.inactive() : _store = null, _keys = null;

  final WorkspaceCacheStore? _store;
  final SecureStorageService? _keys;

  bool get isActive => _store != null;

  static const _pendingKey = 'workspace_purge.pending';

  Future<List<Map<String, dynamic>>> _pending() async {
    final keys = _keys;
    if (keys == null) return [];
    final raw = await keys.readValue(_pendingKey);
    if (raw == null) return [];
    try {
      return (jsonDecode(raw) as List).cast<Map<String, dynamic>>();
    } catch (_) {
      return [];
    }
  }

  Future<void> _save(List<Map<String, dynamic>> jobs) async {
    final keys = _keys;
    if (keys == null) return;
    if (jobs.isEmpty) {
      await keys.deleteValue(_pendingKey);
    } else {
      await keys.writeValue(_pendingKey, jsonEncode(jobs));
    }
  }

  Future<void> _perform(Map<String, dynamic> job) async {
    final store = _store;
    if (store == null) return;
    if (job['scope'] == 'user') {
      // RON-344: a discard still keeps invoices issued on the phone.
      await store.purgeUserDiscardingDrafts(
        job['env'] as String,
        job['userId'] as String,
      );
    } else if (job['scope'] == 'user-keep-drafts') {
      await store.purgeUserKeepingDrafts(
        job['env'] as String,
        job['userId'] as String,
      );
    } else {
      await store.purgeContext(CacheContext.fromJson(job));
    }
  }

  Future<void> _run(Map<String, dynamic> job) async {
    if (!isActive) return;
    final jobs = await _pending()
      ..add(job);
    await _save(jobs);
    await _perform(job);
    final left = await _pending()
      ..removeWhere((j) => jsonEncode(j) == jsonEncode(job));
    await _save(left);
  }

  /// Removes [context]'s cached rows and PDFs (switch, access loss).
  Future<void> purgeContext(CacheContext context) =>
      _run({'scope': 'context', ...context.toJson()});

  /// Removes everything cached for [userId] (sign-out, revoked session).
  Future<void> purgeUser(String userId, {String? env}) =>
      _run({'scope': 'user', 'env': env ?? cacheEnvironment, 'userId': userId});

  /// Removes everything cached for [userId] except their unsynced offline
  /// drafts (OFF-4: sign-out with "Keep for me", revoked session; PRD D3).
  Future<void> purgeUserKeepingDrafts(String userId, {String? env}) => _run({
    'scope': 'user-keep-drafts',
    'env': env ?? cacheEnvironment,
    'userId': userId,
  });

  /// Records a purge without running it yet (the first step of [purgeUser],
  /// or of [purgeUserKeepingDrafts] with [keepDrafts]; exposed so an
  /// interruption can be reproduced in tests).
  Future<void> recordUserPurge(
    String userId, {
    String? env,
    bool keepDrafts = false,
  }) async {
    final jobs = await _pending()
      ..add({
        'scope': keepDrafts ? 'user-keep-drafts' : 'user',
        'env': env ?? cacheEnvironment,
        'userId': userId,
      });
    await _save(jobs);
  }

  /// Finishes every purge an earlier run left unfinished. Called before the
  /// first screen renders.
  Future<void> completePending() async {
    for (final job in await _pending()) {
      await _perform(job);
    }
    await _save([]);
  }

  Future<bool> get hasPending async => (await _pending()).isNotEmpty;
}

/// The folders under the local data root that earlier builds kept in the
/// app's cache directory.
const _localDataFolders = ['workspace-cache', 'offline-numbers'];

Future<Directory>? _localDataRoot;

/// The app's local data directory: the Application Support directory
/// (`files/` on Android, `Library/Application Support` on iOS), not backed
/// up on iOS or Android.
///
/// Earlier builds kept the encrypted databases and `offline-numbers/` in the
/// cache directory, which Android may clear when storage is low. That took
/// the phone's device ID and drafts with it, and a database opened afterwards
/// could no longer be written (RON-466, RON-467). What an earlier build left
/// in the cache directory is moved here once. On iOS the folder is excluded
/// from iCloud and computer backups.
Future<Directory> appCacheRoot() => _localDataRoot ??= _openLocalDataRoot();

Future<Directory> _openLocalDataRoot() async {
  final root = await getApplicationSupportDirectory();
  await root.create(recursive: true);
  try {
    await moveLocalDataFromCache(await getApplicationCacheDirectory(), root);
  } on Object {
    // Without the old cache directory there is nothing to move.
  }
  if (Platform.isIOS) {
    try {
      await const MethodChannel(
        'com.quanby.einvoicing/local_data',
      ).invokeMethod<void>('excludeFromBackup', root.path);
    } on Object {
      // The backup flag is best effort; the data itself is unaffected.
    }
  }
  return root;
}

/// Moves `workspace-cache/` and `offline-numbers/` from the old cache
/// directory [cache] into the local data root [root]. A folder already in
/// [root] is never overwritten, and a folder that cannot be moved stays in
/// [cache], where the next start tries again.
@visibleForTesting
Future<void> moveLocalDataFromCache(Directory cache, Directory root) async {
  if (cache.absolute.path == root.absolute.path) return;
  for (final name in _localDataFolders) {
    final from = Directory('${cache.path}/$name');
    final to = Directory('${root.path}/$name');
    try {
      if (!await from.exists() || await to.exists()) continue;
      try {
        await from.rename(to.path);
      } on FileSystemException {
        // Across file systems a rename fails: copy, then drop the old copy.
        await _copyDirectory(from, to);
        await from.delete(recursive: true);
      }
    } on FileSystemException {
      // Left in the cache directory; tried again at the next start.
    }
  }
}

Future<void> _copyDirectory(Directory from, Directory to) async {
  await to.create(recursive: true);
  await for (final entry in from.list(recursive: false)) {
    final name = entry.uri.pathSegments.where((s) => s.isNotEmpty).last;
    final target = '${to.path}/$name';
    if (entry is Directory) {
      await _copyDirectory(entry, Directory(target));
    } else if (entry is File) {
      await entry.copy(target);
    }
  }
}

/// Forgets the cached local data root, so a test can point [appCacheRoot]
/// at another directory.
@visibleForTesting
void resetLocalDataRoot() => _localDataRoot = null;

/// The cache store. Overridden in main.dart with the instance started there.
@Riverpod(keepAlive: true)
WorkspaceCacheStore workspaceCacheStore(Ref ref) =>
    throw UnimplementedError('workspaceCacheStoreProvider must be overridden');

/// The purge service. main.dart overrides it with the real one; unit tests
/// that do not touch the cache get the inactive one.
@Riverpod(keepAlive: true)
WorkspacePurge workspacePurge(Ref ref) => const WorkspacePurge.inactive();
