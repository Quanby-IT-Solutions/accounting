/// Official invoice numbers kept on the phone (RON-343). While online the
/// phone asks the server for a block of numbers bound to this install, this
/// user and one concrete branch, and keeps them in the encrypted local
/// database. RON-344 takes them one at a time, in order, for invoices issued
/// with no connection. This file reserves, stores and hands out numbers; it
/// issues nothing.
///
/// - The server is off by default (`OFFLINE_NUMBER_RESERVATION_ENABLED`): it
///   then answers 409 with no reason, and this stays silent, with no number
///   on the phone and nothing on screen.
/// - A number is never shown as free again once taken. Taking is one database
///   transaction, and the highest serial taken per block is also written to a
///   ledger file beside the databases first, so a database that is lost (a
///   discarded sign-out, a purge) can't hand the same number out again when
///   the server lists the block.
/// - A new install, or a restore to another phone, has no device ID and no
///   ledger (the cache directory is not backed up), so it asks for numbers of
///   its own; blocks of the old device are never listed for the new one.
library;

import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// The document type reserved by default: the one the offline form issues.
const offlineNumberDefaultType = 'sales_invoice';

/// Where a number is: `available` until [OfflineNumberStore.take] gives it to
/// one offline invoice (`taken`), then `used` once the server shows it used.
enum OfflineNumberStatus { available, taken, used }

/// Every reserved number of the context was taken, or none was ever reserved.
class OfflineNumbersExhausted implements Exception {
  const OfflineNumbersExhausted();
}

/// The operation already holds a number of another context.
class OfflineNumberConflict implements Exception {
  const OfflineNumberConflict();
}

/// The server answered something that is not a list of blocks.
class MalformedReservation implements Exception {
  const MalformedReservation();
}

/// One number of a server block.
class ReservedNumber {
  const ReservedNumber({
    required this.seriesNumber,
    required this.invoiceNo,
    required this.unused,
  });

  final int seriesNumber;

  /// Exactly as it prints (prefix and leading zeros kept).
  final String invoiceNo;
  final bool unused;
}

/// One block of reserved numbers, as `einvoiceFunctional
/// .offlineNumberReservations` and `reserveOfflineNumbers` answer.
class ReservedBlock {
  const ReservedBlock({
    required this.id,
    required this.branchId,
    required this.deviceId,
    required this.branchCode,
    required this.seriesCode,
    required this.documentType,
    required this.numbers,
  });

  final int id;
  final int branchId;
  final String deviceId;
  final String branchCode;
  final String seriesCode;
  final String documentType;
  final List<ReservedNumber> numbers;

  /// The server holds a number of this block that no invoice has taken. It
  /// then refuses another block for the same device, branch and type.
  bool get open => numbers.any((n) => n.unused);

  /// How many numbers in this block are still unused on the server.
  int get unusedCount => numbers.where((n) => n.unused).length;

  /// First and last official invoice numbers in this block, formatted as a range.
  String get rangeLabel => numbers.isEmpty
      ? '—'
      : '${numbers.first.invoiceNo}–${numbers.last.invoiceNo}';

  static ReservedBlock parse(Object? json) {
    if (json is! Map) throw const MalformedReservation();
    final id = json['id'];
    final branchId = json['branchId'];
    final deviceId = json['deviceId'];
    final branchCode = json['branchCode'];
    final seriesCode = json['seriesCode'];
    final type = json['documentType'];
    final numbers = json['numbers'];
    if (id is! int ||
        id <= 0 ||
        branchId is! int ||
        branchId <= 0 ||
        deviceId is! String ||
        branchCode is! String ||
        seriesCode is! String ||
        type is! String ||
        numbers is! List) {
      throw const MalformedReservation();
    }
    return ReservedBlock(
      id: id,
      branchId: branchId,
      deviceId: deviceId,
      branchCode: branchCode,
      seriesCode: seriesCode,
      documentType: type,
      numbers: [
        for (final row in numbers)
          if (row is Map &&
              row['seriesNumber'] is int &&
              (row['seriesNumber'] as int) > 0 &&
              row['invoiceNo'] is String &&
              (row['invoiceNo'] as String).isNotEmpty &&
              row['status'] is String)
            ReservedNumber(
              seriesNumber: row['seriesNumber'] as int,
              invoiceNo: row['invoiceNo'] as String,
              unused: row['status'] == 'unused',
            )
          else
            throw const MalformedReservation(),
      ],
    );
  }
}

/// What is left on the phone for one context and document type.
class OfflineNumberStock {
  const OfflineNumberStock({
    required this.available,
    required this.taken,
    required this.used,
  });

  /// Reserved and not yet taken.
  final int available;

  /// Taken for an offline invoice the server doesn't show used yet.
  final int taken;
  final int used;

  /// Nothing was ever reserved here (the feature is off, or not yet asked).
  bool get isEmpty => available + taken + used == 0;
}

final _deviceIdPattern = RegExp(r'^[A-Za-z0-9_-]{4,64}$');

/// Files beside the databases that must outlive them: this install's device
/// ID, and per user the highest serial taken in each block. Both live in the
/// not-backed-up cache directory and are never touched by sign-out.
class OfflineNumberLedger {
  OfflineNumberLedger({
    required Future<Directory> Function() directory,
    String Function()? newDeviceId,
  }) : _directory = directory,
       _newDeviceId = newDeviceId ?? _randomDeviceId;

  final Future<Directory> Function() _directory;
  final String Function() _newDeviceId;
  Future<String>? _device;

  static String _randomDeviceId() {
    final random = Random.secure();
    final hex = List<int>.generate(
      16,
      (_) => random.nextInt(256),
    ).map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    return 'dev-$hex';
  }

  Future<File> _file(String name) async =>
      File('${(await _directory()).path}/$name');

  /// Writes through a temporary file, so a crash leaves the old or the new
  /// content, never half of it.
  Future<void> _write(File file, String text) async {
    final temporary = File('${file.path}.tmp');
    await temporary.writeAsString(text, flush: true);
    await temporary.rename(file.path);
  }

  /// This install's device ID, created once. The server binds each block to
  /// it, so it stays the same for the life of the install.
  Future<String> deviceId() => _device ??=
      () async {
        final file = await _file('device-id');
        if (await file.exists()) {
          final text = (await file.readAsString()).trim();
          if (_deviceIdPattern.hasMatch(text)) return text;
        }
        final id = _newDeviceId();
        await _write(file, id);
        return id;
      }().catchError((Object error) {
        _device = null;
        throw error;
      });

  Future<File> _marksFile(String env, String userId) async => _file(
    'taken-${sha256.convert(utf8.encode('$env|$userId')).toString().substring(0, 32)}.json',
  );

  /// Block ID → the highest serial taken in it.
  Future<Map<int, int>> marks(String env, String userId) async {
    final file = await _marksFile(env, userId);
    if (!await file.exists()) return {};
    final json = jsonDecode(await file.readAsString());
    if (json is! Map) throw const FormatException('ledger');
    return {
      for (final entry in json.entries)
        if (int.tryParse('${entry.key}') case final block?)
          if (entry.value is int) block: entry.value as int,
    };
  }

  /// Records that [serial] of [blockId] was taken. Never lowers a mark.
  Future<void> raise(String env, String userId, int blockId, int serial) async {
    final marks = await this.marks(env, userId);
    if ((marks[blockId] ?? 0) >= serial) return;
    marks[blockId] = serial;
    await _write(
      await _marksFile(env, userId),
      jsonEncode({for (final e in marks.entries) '${e.key}': e.value}),
    );
  }
}

/// The reserved numbers in the user's encrypted local database (the same
/// `LocalDatabase(env,user)` as the WSP-2 cache). RON-344 calls [take]
/// inside its own `db.transaction`, with the invoice it stores, so the number
/// and the invoice are written together or not at all.
class OfflineNumberStore {
  OfflineNumberStore({
    required Future<LocalDatabase> Function(CacheContext context) database,
    required this.ledger,
    DateTime Function()? clock,
  }) : _database = database,
       _clock = clock ?? DateTime.now;

  final Future<LocalDatabase> Function(CacheContext context) _database;
  final OfflineNumberLedger ledger;
  final DateTime Function() _clock;

  Expression<bool> _of(
    OfflineNumbers t,
    CacheContext context,
    String deviceId,
  ) =>
      t.env.equals(context.env) &
      t.userId.equals(context.userId) &
      t.companyId.equals(context.companyId) &
      t.branchId.equals(context.branch) &
      t.deviceId.equals(deviceId);

  /// This install's device ID.
  Future<String> deviceId() => ledger.deviceId();

  /// What [context] holds for [documentType]. "All branches" holds nothing.
  Future<OfflineNumberStock> stock(
    CacheContext context, {
    String documentType = offlineNumberDefaultType,
  }) async {
    final db = await _database(context);
    final device = await ledger.deviceId();
    final rows =
        await (db.select(db.offlineNumbers)..where(
              (t) =>
                  _of(t, context, device) & t.documentType.equals(documentType),
            ))
            .get();
    int count(OfflineNumberStatus s) =>
        rows.where((r) => r.status == s.name).length;
    return OfflineNumberStock(
      available: count(OfflineNumberStatus.available),
      taken: count(OfflineNumberStatus.taken),
      used: count(OfflineNumberStatus.used),
    );
  }

  /// The number [take] would give next, or null. Reads only.
  Future<OfflineNumber?> peek(
    CacheContext context, {
    String documentType = offlineNumberDefaultType,
  }) async {
    final db = await _database(context);
    return _next(db, context, await ledger.deviceId(), documentType);
  }

  Future<OfflineNumber?> _next(
    LocalDatabase db,
    CacheContext context,
    String device,
    String documentType,
  ) =>
      (db.select(db.offlineNumbers)
            ..where(
              (t) =>
                  _of(t, context, device) &
                  t.documentType.equals(documentType) &
                  t.status.equals(OfflineNumberStatus.available.name),
            )
            ..orderBy([
              (t) => OrderingTerm.asc(t.seriesNumber),
              (t) => OrderingTerm.asc(t.blockId),
            ])
            ..limit(1))
          .getSingleOrNull();

  /// The number [operationUuid] holds in [context], if it took one.
  Future<OfflineNumber?> takenBy(
    CacheContext context,
    String operationUuid,
  ) async {
    final db = await _database(context);
    final device = await ledger.deviceId();
    return (db.select(db.offlineNumbers)..where(
          (t) =>
              _of(t, context, device) & t.operationUuid.equals(operationUuid),
        ))
        .getSingleOrNull();
  }

  /// Takes the lowest available number for [operationUuid], the offline
  /// invoice about to be issued. One transaction: the number turns `taken`
  /// with that UUID, after the ledger file has the new high mark. The same
  /// UUID again returns the same number (a retry after a crash), so one
  /// operation never holds two. Throws [OfflineNumbersExhausted] when none is
  /// left, and takes nothing. Call it inside the caller's own
  /// `db.transaction` to commit the number together with the invoice.
  Future<OfflineNumber> take(
    CacheContext context, {
    required String operationUuid,
    String documentType = offlineNumberDefaultType,
  }) async {
    final db = await _database(context);
    final device = await ledger.deviceId();
    return db.transaction(() async {
      final held = await (db.select(
        db.offlineNumbers,
      )..where((t) => t.operationUuid.equals(operationUuid))).getSingleOrNull();
      if (held != null) {
        final same =
            held.env == context.env &&
            held.userId == context.userId &&
            held.companyId == context.companyId &&
            held.branchId == context.branch &&
            held.deviceId == device &&
            held.documentType == documentType;
        if (!same) throw const OfflineNumberConflict();
        return held;
      }
      final next = await _next(db, context, device, documentType);
      if (next == null) throw const OfflineNumbersExhausted();
      // The ledger first: if this transaction then fails, a number is wasted
      // (the next block starts later), never reused.
      await ledger.raise(
        context.env,
        context.userId,
        next.blockId,
        next.seriesNumber,
      );
      final changed =
          await (db.update(db.offlineNumbers)..where(
                (t) =>
                    t.id.equals(next.id) &
                    t.status.equals(OfflineNumberStatus.available.name),
              ))
              .write(
                OfflineNumbersCompanion(
                  status: Value(OfflineNumberStatus.taken.name),
                  operationUuid: Value(operationUuid),
                  takenAt: Value(_clock().toUtc().millisecondsSinceEpoch),
                ),
              );
      if (changed != 1) throw StateError('The number was taken meanwhile.');
      return (db.select(
        db.offlineNumbers,
      )..where((t) => t.id.equals(next.id))).getSingle();
    });
  }

  /// The server shows [operationUuid]'s invoice synced: its number is used.
  /// False when it holds none.
  Future<bool> markUsed(CacheContext context, String operationUuid) async {
    final db = await _database(context);
    final changed =
        await (db.update(db.offlineNumbers)..where(
              (t) =>
                  t.env.equals(context.env) &
                  t.userId.equals(context.userId) &
                  t.operationUuid.equals(operationUuid) &
                  t.status.equals(OfflineNumberStatus.taken.name),
            ))
            .write(
              OfflineNumbersCompanion(
                status: Value(OfflineNumberStatus.used.name),
              ),
            );
    return changed > 0;
  }

  /// RON-471: the blocks this phone keeps in offline_number for [context]
  /// (this device only), as reservation summaries, so the pool screen can
  /// show the cached reserved block while the server can't be reached. A
  /// number still available is unused; taken and used are not.
  Future<List<ReservedBlock>> localBlocks(CacheContext context) async {
    final branch = int.tryParse(context.branch);
    if (branch == null) return const [];
    final db = await _database(context);
    final device = await ledger.deviceId();
    final rows =
        await (db.select(db.offlineNumbers)
              ..where((t) => _of(t, context, device))
              ..orderBy([
                (t) => OrderingTerm.desc(t.blockId),
                (t) => OrderingTerm.asc(t.seriesNumber),
              ]))
            .get();
    final grouped = <int, List<OfflineNumber>>{};
    for (final row in rows) {
      grouped.putIfAbsent(row.blockId, () => []).add(row);
    }
    return [
      for (final entry in grouped.entries)
        ReservedBlock(
          id: entry.key,
          branchId: branch,
          deviceId: device,
          branchCode: entry.value.first.branchCode,
          seriesCode: entry.value.first.seriesCode,
          documentType: entry.value.first.documentType,
          numbers: [
            for (final row in entry.value)
              ReservedNumber(
                seriesNumber: row.seriesNumber,
                invoiceNo: row.invoiceNo,
                unused: row.status == OfflineNumberStatus.available.name,
              ),
          ],
        ),
    ];
  }

  /// Takes the server's [blocks] into [context]. A number the server shows
  /// used is used here, and one this phone's ledger says it took is used
  /// too. An existing row is never made available again.
  Future<int> merge(CacheContext context, List<ReservedBlock> blocks) async {
    final branch = int.tryParse(context.branch);
    if (branch == null) return 0;
    final db = await _database(context);
    final device = await ledger.deviceId();
    final marks = await ledger.marks(context.env, context.userId);
    var added = 0;
    await db.transaction(() async {
      for (final block in blocks) {
        if (block.branchId != branch || block.deviceId != device) continue;
        for (final number in block.numbers) {
          final existing =
              await (db.select(db.offlineNumbers)..where(
                    (t) =>
                        t.env.equals(context.env) &
                        t.userId.equals(context.userId) &
                        t.companyId.equals(context.companyId) &
                        t.blockId.equals(block.id) &
                        t.seriesNumber.equals(number.seriesNumber),
                  ))
                  .getSingleOrNull();
          if (existing != null) {
            if (!number.unused &&
                existing.status == OfflineNumberStatus.available.name) {
              await (db.update(
                db.offlineNumbers,
              )..where((t) => t.id.equals(existing.id))).write(
                OfflineNumbersCompanion(
                  status: Value(OfflineNumberStatus.used.name),
                ),
              );
            }
            continue;
          }
          final spent =
              !number.unused || number.seriesNumber <= (marks[block.id] ?? 0);
          await db
              .into(db.offlineNumbers)
              .insert(
                OfflineNumbersCompanion.insert(
                  env: context.env,
                  userId: context.userId,
                  companyId: context.companyId,
                  branchId: context.branch,
                  deviceId: device,
                  documentType: block.documentType,
                  blockId: block.id,
                  branchCode: block.branchCode,
                  seriesCode: block.seriesCode,
                  seriesNumber: number.seriesNumber,
                  invoiceNo: number.invoiceNo,
                  status:
                      (spent
                              ? OfflineNumberStatus.used
                              : OfflineNumberStatus.available)
                          .name,
                ),
              );
          added++;
        }
      }
    });
    return added;
  }
}

/// `GET` and `POST /einvoice/offline-number-reservations`.
class OfflineNumberRepository {
  OfflineNumberRepository(this._dio);

  final Dio _dio;

  /// This user's blocks for [deviceId] in the workspace branch.
  Future<List<ReservedBlock>> list(String deviceId) async {
    final response = await _dio.get<Object?>(
      ApiConstants.offlineNumberReservations,
      queryParameters: {'deviceId': deviceId},
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    final data = response.data;
    if (data is! List) throw const MalformedReservation();
    return [for (final row in data) ReservedBlock.parse(row)];
  }

  /// Asks for one block. [requestId] is also the `Idempotency-Key`; a lost
  /// answer is sent once more with it, and the server answers with the block
  /// it already made.
  Future<ReservedBlock> reserve({
    required String requestId,
    required String deviceId,
    required String documentType,
  }) async {
    final response = await sendWrite(
      WriteOperation.offlineNumberReserve,
      (options) => _dio.post<Object?>(
        ApiConstants.offlineNumberReservations,
        data: {
          'requestId': requestId,
          'deviceId': deviceId,
          'documentType': documentType,
        },
        options: options,
      ),
      key: requestId,
    );
    return ReservedBlock.parse(response.data);
  }
}

/// How a refill ended. None of them is shown to the user.
enum OfflineNumberRefill {
  /// Not asked: "All branches", or no invoice write grant.
  skipped,

  /// The server's flag is off (409 with no reason): nothing is kept.
  off,

  /// The server still holds unused numbers of this phone's block, so it gives
  /// no second one; what the phone has is what it keeps.
  current,

  /// A new block was reserved and stored.
  reserved,

  /// The server refused (no series, a reused request, no grant).
  refused,

  /// No answer; what is stored is unchanged.
  unreachable,
}

/// The reason the server gave a 409 (`details.reason`), or null.
String? reservationReasonOf(DioException error) {
  final body = error.response?.data;
  if (body is! Map) return null;
  final nested = body['error'];
  final details = nested is Map ? nested['details'] : body['details'];
  final reason = details is Map ? details['reason'] : body['reason'];
  return reason is String && reason.isNotEmpty ? reason : null;
}

/// Reserves and tops up the phone's numbers while online (RON-343). Reads
/// the server's blocks first, so a block made whose answer was lost is found
/// rather than asked for again; asks for a new block only when the server
/// holds no unused number of this phone's. The server decides every limit.
class OfflineNumberService {
  OfflineNumberService({
    required this.repository,
    required this.store,
    String Function()? newRequestId,
  }) : _newRequestId = newRequestId ?? newIdempotencyKey;

  final OfflineNumberRepository repository;
  final OfflineNumberStore store;
  final String Function() _newRequestId;
  final _running = <String, Future<OfflineNumberRefill>>{};

  /// Refills [context]'s [documentType]. Only a concrete branch; the caller
  /// checks the invoice write grant. Never throws.
  Future<OfflineNumberRefill> refill(
    CacheContext context, {
    String documentType = offlineNumberDefaultType,
  }) {
    final branch = int.tryParse(context.branch);
    if (branch == null) return Future.value(OfflineNumberRefill.skipped);
    final key =
        '${context.env}|${context.userId}|${context.companyId}|'
        '${context.branch}|$documentType';
    return _running[key] ??= _refill(context, branch, documentType)
        .whenComplete(() {
          // A block body: returning the removed future would wait on itself.
          _running.remove(key);
        });
  }

  Future<OfflineNumberRefill> _refill(
    CacheContext context,
    int branch,
    String documentType,
  ) async {
    try {
      final device = await store.deviceId();
      final blocks = await repository.list(device);
      await store.merge(context, blocks);
      final open = blocks.any(
        (b) =>
            b.open &&
            b.branchId == branch &&
            b.deviceId == device &&
            b.documentType == documentType,
      );
      if (open) return OfflineNumberRefill.current;
      final block = await repository.reserve(
        requestId: _newRequestId(),
        deviceId: device,
        documentType: documentType,
      );
      await store.merge(context, [block]);
      return OfflineNumberRefill.reserved;
    } on DioException catch (error) {
      return switch (error.response?.statusCode) {
        409 =>
          reservationReasonOf(error) == null
              ? OfflineNumberRefill.off
              : OfflineNumberRefill.refused,
        400 || 403 || 404 => OfflineNumberRefill.refused,
        _ => OfflineNumberRefill.unreachable,
      };
    } catch (_) {
      return OfflineNumberRefill.unreachable;
    }
  }

  /// [refill] for [workspace], when [access] may write invoices and the
  /// workspace is a concrete branch.
  Future<OfflineNumberRefill> refillWorkspace(
    Workspace workspace,
    Access access,
  ) {
    if (workspace.branchId == null ||
        !access.can(Capability.invoiceDraftWrite)) {
      return Future.value(OfflineNumberRefill.skipped);
    }
    return refill(CacheContext.of(workspace));
  }
}

/// The phone's reserved numbers. RON-344 reads this to take a number.
final offlineNumberStoreProvider = Provider<OfflineNumberStore>((ref) {
  final cache = ref.watch(workspaceCacheStoreProvider);
  return OfflineNumberStore(
    database: (context) => cache.databaseFor(context.env, context.userId),
    ledger: OfflineNumberLedger(directory: cache.offlineNumbersDirectory),
  );
});

final offlineNumberRepositoryProvider = Provider<OfflineNumberRepository>(
  (ref) => OfflineNumberRepository(ref.watch(dioProvider)),
);

final offlineNumberServiceProvider = Provider<OfflineNumberService>(
  (ref) => OfflineNumberService(
    repository: ref.watch(offlineNumberRepositoryProvider),
    store: ref.watch(offlineNumberStoreProvider),
  ),
);

/// What is left on the phone for the current workspace, for the Offline
/// Queue. Null when nothing was ever reserved here (the server's flag is off,
/// or not asked yet) or the numbers can't be read: the screen then says
/// nothing.
final offlineNumberStockProvider =
    FutureProvider.autoDispose<OfflineNumberStock?>((ref) async {
      final workspace = ref.watch(currentWorkspaceProvider);
      if (workspace == null || workspace.branchId == null) return null;
      try {
        final stock = await ref
            .watch(offlineNumberStoreProvider)
            .stock(CacheContext.of(workspace));
        return stock.isEmpty ? null : stock;
      } catch (_) {
        return null;
      }
    });

/// The Offline Queue's one line about the phone's numbers.
String offlineNumberLine(OfflineNumberStock stock) {
  final left = stock.available;
  if (left == 0) {
    return 'No reserved invoice numbers left on this phone. More come once '
        'the ones used have synced.';
  }
  return left == 1
      ? '1 reserved invoice number left on this phone.'
      : '$left reserved invoice numbers left on this phone.';
}
