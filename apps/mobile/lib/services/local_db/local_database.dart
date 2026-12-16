import 'dart:io';
import 'dart:math';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:sqlcipher_flutter_libs/sqlcipher_flutter_libs.dart';
import 'package:sqlite3/open.dart';
import 'package:sqlite3/sqlite3.dart' as sqlite;

part 'local_database.g.dart';

/// Cached read-screen data (WSP-2, owner of `cache_entry`). Columns exactly as
/// DOMAIN-MODEL.md lists them. One row per context and resource.
@DataClassName('CacheEntry')
class CacheEntries extends Table {
  @override
  String get tableName => 'cache_entry';

  IntColumn get id => integer().autoIncrement()();
  TextColumn get env => text()();
  TextColumn get userId => text().named('user_id')();
  TextColumn get companyId => text().named('company_id')();

  /// A branch ID, or `all` for the reporting context (P04).
  TextColumn get branchId => text().named('branch_id')();
  IntColumn get contextGeneration => integer().named('context_generation')();
  TextColumn get resource => text()();
  TextColumn get payloadJson => text().named('payload_json')();
  DateTimeColumn get fetchedAt => dateTime().named('fetched_at')();
  DateTimeColumn get expiresAt => dateTime().named('expires_at').nullable()();

  @override
  List<Set<Column>> get uniqueKeys => [
    {env, userId, companyId, branchId, resource},
  ];
}

/// The persisted operation of every financial write (INV-6, owner of
/// `operation_record`, RF-3). Columns exactly as DOMAIN-MODEL.md lists them.
/// Saved with its UUID and payload before the request is sent (P09); the UUID
/// is the request's `Idempotency-Key`. `replay_safe` comes from the write
/// register (`WriteOperation.replaySafe`).
@DataClassName('OperationRecord')
class OperationRecords extends Table {
  @override
  String get tableName => 'operation_record';

  TextColumn get operationUuid => text().named('operation_uuid')();
  TextColumn get kind => text()();
  TextColumn get contextJson => text().named('context_json')();
  TextColumn get payloadJson => text().named('payload_json')();
  TextColumn get payloadHash => text().named('payload_hash')();

  /// `pending`, `confirmed`, `unknown` or `refused` (`OperationState`).
  TextColumn get state => text()();
  BoolColumn get replaySafe => boolean().named('replay_safe')();
  TextColumn get serverRecordId =>
      text().named('server_record_id').nullable()();
  DateTimeColumn get createdAt => dateTime().named('created_at')();
  DateTimeColumn get lastAttemptAt =>
      dateTime().named('last_attempt_at').nullable()();

  @override
  Set<Column> get primaryKey => {operationUuid};
}

/// The offline lease (OFF-1, owner of `prepared_snapshot`): the answer of
/// `GET /offline/prepare` for one context, with its revision and lease end.
/// Columns exactly as DOMAIN-MODEL.md lists them. One row per context; it is
/// deleted when it expires or the user signs out (the database goes).
@DataClassName('PreparedSnapshot')
class PreparedSnapshots extends Table {
  @override
  String get tableName => 'prepared_snapshot';

  IntColumn get id => integer().autoIncrement()();
  TextColumn get env => text()();
  TextColumn get userId => text().named('user_id')();
  TextColumn get companyId => text().named('company_id')();

  /// A concrete branch ID: "All branches" is never prepared (P04).
  TextColumn get branchId => text().named('branch_id')();

  /// 1 for the first preparation of this context, then one more each time.
  IntColumn get revision => integer()();
  DateTimeColumn get leaseExpiresAt => dateTime().named('lease_expires_at')();
  TextColumn get snapshotJson => text().named('snapshot_json')();

  @override
  List<Set<Column>> get uniqueKeys => [
    {env, userId, companyId, branchId},
  ];
}

/// An offline sales draft (OFF-2, owner of `offline_draft`): captured on the
/// device with its operation UUID and OFF reference, never issued here.
/// Columns exactly as DOMAIN-MODEL.md lists them; never relabelled to another
/// context (P03).
@DataClassName('OfflineDraft')
class OfflineDrafts extends Table {
  @override
  String get tableName => 'offline_draft';

  IntColumn get id => integer().autoIncrement()();
  TextColumn get env => text()();
  TextColumn get userId => text().named('user_id')();
  TextColumn get companyId => text().named('company_id')();
  TextColumn get branchId => text().named('branch_id')();
  TextColumn get offReference => text().named('off_reference')();
  TextColumn get operationUuid => text().named('operation_uuid').unique()();

  /// The device's canonical UTC instant, in epoch milliseconds (drift's
  /// date column keeps whole seconds; the OFF reference and the sync's
  /// `createdAt` need the milliseconds). Provenance only (P06).
  IntColumn get capturedAtDevice => integer().named('captured_at_device')();
  TextColumn get payloadJson => text().named('payload_json')();
  TextColumn get payloadHash => text().named('payload_hash')();

  /// `captured`, `pending`, `syncing`, `synced`, `failed`, `unconfirmed`,
  /// `discarded` or, since RON-344, `issued` (an official invoice issued and
  /// printed on this phone with a reserved number: locked, never edited,
  /// removed or sent as a draft; its `offline_issued_invoice` row holds the
  /// facts and the sync).
  TextColumn get status => text()();
  TextColumn get serverRecordId =>
      text().named('server_record_id').nullable()();
  TextColumn get serverSerial => text().named('server_serial').nullable()();

  /// RON-359 (migration 8): the number `server_serial` held before a later
  /// sync returned a different one, so the row can say "Number changed from
  /// X to Y". Null until the server's number changes. Phone-side only.
  TextColumn get previousServerSerial =>
      text().named('previous_server_serial').nullable()();
  TextColumn get lastError => text().named('last_error').nullable()();
}

/// The audit trail of offline drafts (RON-339, owner of
/// `offline_draft_event`): created, edited, printed and removed, each with
/// the user and the device time. It outlives its draft (a removed draft's
/// events are still delivered) and never holds a buyer, TIN, ID or amount.
/// Delivered by `POST /offline/audit-events`; `delivered_at` is set when the
/// server confirmed it.
@DataClassName('OfflineDraftEvent')
class OfflineDraftEvents extends Table {
  @override
  String get tableName => 'offline_draft_event';

  IntColumn get id => integer().autoIncrement()();
  TextColumn get env => text()();
  TextColumn get userId => text().named('user_id')();
  TextColumn get companyId => text().named('company_id')();

  /// The concrete branch the draft was captured for.
  TextColumn get branchId => text().named('branch_id')();
  TextColumn get eventUuid => text().named('event_uuid').unique()();
  TextColumn get operationUuid => text().named('operation_uuid')();
  TextColumn get offReference => text().named('off_reference')();

  /// `created`, `edited`, `printed` or `removed`.
  TextColumn get event => text()();

  /// The device's UTC instant in epoch milliseconds (provenance, P06).
  IntColumn get occurredAtDevice => integer().named('occurred_at_device')();

  /// Device UTC epoch milliseconds of the server's confirmation; null while
  /// it waits.
  IntColumn get deliveredAt => integer().named('delivered_at').nullable()();
}

/// An official invoice number the server reserved for this phone (RON-343,
/// owner of `offline_number`): one row per number of a reserved block. A
/// number is `available` until it is taken for one offline invoice (`taken`,
/// with that operation's UUID), and `used` once the server shows it used (or
/// the phone's own ledger says it was taken). Numbers are taken strictly in
/// order and never go back to `available`. Columns exactly as DOMAIN-MODEL.md
/// lists them; never relabelled to another context (P03).
// RON-358: unused. Kept so existing installs and the schema pins stay valid;
// nothing reads or writes this table any more.
@DataClassName('OfflineNumber')
class OfflineNumbers extends Table {
  @override
  String get tableName => 'offline_number';

  IntColumn get id => integer().autoIncrement()();
  TextColumn get env => text()();
  TextColumn get userId => text().named('user_id')();
  TextColumn get companyId => text().named('company_id')();

  /// The concrete branch the block was reserved for (never `all`).
  TextColumn get branchId => text().named('branch_id')();

  /// This install's device ID, which the server bound the block to.
  TextColumn get deviceId => text().named('device_id')();
  TextColumn get documentType => text().named('document_type')();

  /// The server's block ID.
  IntColumn get blockId => integer().named('block_id')();
  TextColumn get branchCode => text().named('branch_code')();
  TextColumn get seriesCode => text().named('series_code')();
  IntColumn get seriesNumber => integer().named('series_number')();

  /// The number exactly as it prints (prefix and leading zeros kept, P05).
  TextColumn get invoiceNo => text().named('invoice_no')();

  /// `available`, `taken` or `used`.
  TextColumn get status => text()();

  /// The offline operation that took the number; null until then.
  TextColumn get operationUuid =>
      text().named('operation_uuid').nullable().unique()();

  /// The device's UTC instant in epoch milliseconds; null until taken.
  IntColumn get takenAt => integer().named('taken_at').nullable()();

  @override
  List<Set<Column>> get uniqueKeys => [
    {env, userId, companyId, blockId, seriesNumber},
  ];
}

/// An official invoice issued on this phone with no connection (RON-344, owner
/// of `offline_issued_invoice`): one row per offline draft that took a reserved
/// number (`offline_number.operation_uuid` is the same UUID). It holds what was
/// printed (number, date, exact figures, the seller facts as printed) and how
/// the server answered when it synced. It is written in the transaction that
/// takes the number and marks the draft `issued`, and is never edited or
/// deleted afterwards, except to record the sync. Columns exactly as
/// DOMAIN-MODEL.md lists them; never relabelled to another context (P03).
// RON-358: unused. Kept so existing installs and the schema pins stay valid;
// nothing reads or writes this table any more.
@DataClassName('OfflineIssuedInvoice')
class OfflineIssuedInvoices extends Table {
  @override
  String get tableName => 'offline_issued_invoice';

  IntColumn get id => integer().autoIncrement()();
  TextColumn get env => text()();
  TextColumn get userId => text().named('user_id')();
  TextColumn get companyId => text().named('company_id')();
  TextColumn get branchId => text().named('branch_id')();

  /// The offline draft's operation UUID; also the sync's `operationId` and
  /// `Idempotency-Key`.
  TextColumn get operationUuid => text().named('operation_uuid').unique()();
  TextColumn get deviceId => text().named('device_id')();
  IntColumn get blockId => integer().named('block_id')();
  IntColumn get seriesNumber => integer().named('series_number')();

  /// The number exactly as printed (prefix and leading zeros kept, P05).
  TextColumn get invoiceNo => text().named('invoice_no')();

  /// The Asia/Manila date printed on the invoice (`YYYY-MM-DD`, P06).
  TextColumn get issuedDate => text().named('issued_date')();

  /// The device's UTC instant of issue in epoch milliseconds (provenance).
  IntColumn get issuedAtDevice => integer().named('issued_at_device')();

  /// The exact printed figures: the sync's `printedTotals`, decimal strings.
  TextColumn get printedTotalsJson => text().named('printed_totals_json')();

  /// The full printed invoice (seller, buyer, lines, totals) as JSON, so it
  /// prints the same again later. Never holds a token or a URL.
  TextColumn get printJson => text().named('print_json')();

  /// `issued` (on this phone, not sent), `syncing`, `unconfirmed`, `synced`
  /// or `refused` (the server refused it; it stays, with its reason).
  TextColumn get state => text()();
  TextColumn get serverInvoiceId =>
      text().named('server_invoice_id').nullable()();

  /// The server's answer to the sync (`totalsMatch`, `reviewReasons`, ...).
  TextColumn get resultJson => text().named('result_json').nullable()();
  TextColumn get lastError => text().named('last_error').nullable()();
}

/// The encrypted local database of one user in one environment
/// (`LocalDatabase(env,user)` in DOMAIN-MODEL.md).
///
/// Tables are added only through numbered migrations by their owning ticket
/// (DOMAIN-MODEL "Cross-epic ownership risks"): migration 1 is WSP-2's
/// `cache_entry`; migration 2 is INV-6's `operation_record`; migration 3 is
/// OFF-1's `prepared_snapshot`; migration 4 is OFF-2's `offline_draft`;
/// migration 5 is RON-339's `offline_draft_event`; migration 6 is RON-343's
/// `offline_number`; migration 7 is RON-344's `offline_issued_invoice`.
@DriftDatabase(
  tables: [
    CacheEntries,
    OperationRecords,
    PreparedSnapshots,
    OfflineDrafts,
    OfflineDraftEvents,
    OfflineNumbers,
    OfflineIssuedInvoices,
  ],
)
class LocalDatabase extends _$LocalDatabase {
  LocalDatabase(super.executor);

  @override
  int get schemaVersion => 8;

  @override
  MigrationStrategy get migration => MigrationStrategy(
    // A new database gets every table: cache_entry (1), operation_record
    // (2), prepared_snapshot (3), offline_draft (4), offline_draft_event (5)
    // offline_number (6), offline_issued_invoice (7) and offline_draft.previous_server_serial (8).
    onCreate: (m) => m.createAll(),
    onUpgrade: (m, from, to) async {
      // Migration 2 (INV-6): operation_record. cache_entry is untouched.
      if (from < 2) await m.createTable(operationRecords);
      // Migration 3 (OFF-1): prepared_snapshot. The others are untouched.
      if (from < 3) await m.createTable(preparedSnapshots);
      // Migration 4 (OFF-2): offline_draft. The others are untouched.
      if (from < 4) await m.createTable(offlineDrafts);
      // Migration 5 (RON-339): offline_draft_event. The others are
      // untouched.
      if (from < 5) await m.createTable(offlineDraftEvents);
      // Migration 6 (RON-343): offline_number. The others are untouched.
      if (from < 6) await m.createTable(offlineNumbers);
      // Migration 7 (RON-344): offline_issued_invoice. The others are
      // untouched.
      if (from < 7) await m.createTable(offlineIssuedInvoices);
      // Migration 8 (RON-359): offline_draft.previous_server_serial, a
      // nullable column. Existing rows are untouched.
      // (A database upgraded from before 4 got the column with the table.)
      if (from >= 4 && from < 8) {
        await m.addColumn(offlineDrafts, offlineDrafts.previousServerSerial);
      }
    },
  );
}

/// Points `package:sqlite3` at SQLCipher on Android. iOS links SQLCipher
/// through `sqlcipher_flutter_libs`. Runs in every isolate that opens a
/// database.
Future<void> useSqlCipher() async {
  if (Platform.isAndroid) {
    await applyWorkaroundToOpenSqlCipherOnOldAndroidVersions();
    open.overrideFor(OperatingSystem.android, openCipherOnAndroid);
  }
}

/// A new random 256-bit database key, hex encoded.
String newDatabaseKey() {
  final random = Random.secure();
  return List<int>.generate(
    32,
    (_) => random.nextInt(256),
  ).map((b) => b.toRadixString(16).padLeft(2, '0')).join();
}

/// SQLCipher is not available where the database is opened. The app never
/// falls back to an unencrypted cache.
class CipherUnavailable implements Exception {
  const CipherUnavailable();
}

/// Keys the connection and, when [requireCipher], proves it is SQLCipher.
void keyConnection(
  sqlite.Database db,
  String hexKey, {
  required bool requireCipher,
}) {
  if (!RegExp(r'^[0-9a-f]{64}$').hasMatch(hexKey)) {
    throw ArgumentError('database key must be 64 hex characters');
  }
  if (requireCipher && db.select('PRAGMA cipher_version').isEmpty) {
    throw const CipherUnavailable();
  }
  // A raw key: no passphrase derivation, the key is already random.
  db.execute("PRAGMA key = \"x'$hexKey'\";");
  // Fails here, not on first use, if the key does not open the file.
  db.select('SELECT count(*) FROM sqlite_master');
}

/// Opens the encrypted database at [file] with [hexKey].
LocalDatabase openLocalDatabase(
  File file,
  String hexKey, {
  bool requireCipher = true,
}) => LocalDatabase(
  NativeDatabase.createInBackground(
    file,
    isolateSetup: useSqlCipher,
    setup: (db) => keyConnection(db, hexKey, requireCipher: requireCipher),
  ),
);
