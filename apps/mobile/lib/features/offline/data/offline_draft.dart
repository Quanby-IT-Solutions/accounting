import 'dart:convert';
import 'dart:math';

import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_group_discount.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/data/invoice_withholding.dart';
import 'package:mobile/features/offline/data/offline_draft_events.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'offline_draft.g.dart';

/// The most unsynced offline drafts one user may hold on the device (M24).
const maxUnsyncedDrafts = 200;

/// The largest payload the server syncs: its canonical JSON (M24).
const maxPayloadBytes = 128 * 1024;

/// Statuses that no longer count as unsynced.
const _settled = {'synced', 'discarded'};

/// A new random UUID v4 (the offline operation's `mutationId`).
String newOperationUuid() {
  final random = Random.secure();
  final bytes = List<int>.generate(16, (_) => random.nextInt(256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-'
      '${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
}

/// [instant] as the server's canonical device timestamp
/// (`YYYY-MM-DDTHH:mm:ss.sssZ`, UTC, milliseconds).
String canonicalInstant(DateTime instant) {
  final utc = instant.toUtc();
  final ms = DateTime.utc(
    utc.year,
    utc.month,
    utc.day,
    utc.hour,
    utc.minute,
    utc.second,
    utc.millisecond,
  );
  return ms.toIso8601String();
}

final _uuid = RegExp(
  r'^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
  caseSensitive: false,
);

/// The draft reference: `OFF-YYYYMMDD-HHmmssSSS-<UUID hex, upper case>` in
/// Philippine time (UTC+08). A port of `formatOfflineInvoiceReference`
/// (`packages/contracts/src/offline-invoice.ts`), which the server checks at
/// sync. A draft reference, never an official number.
String formatOfflineReference(String createdAt, String operationUuid) {
  final parsed = DateTime.tryParse(createdAt);
  if (parsed == null ||
      !parsed.isUtc ||
      canonicalInstant(parsed) != createdAt) {
    throw ArgumentError('A canonical UTC device timestamp is required.');
  }
  if (!_uuid.hasMatch(operationUuid)) {
    throw ArgumentError('A valid offline operation UUID is required.');
  }
  final local = parsed.add(const Duration(hours: 8));
  String two(int v) => v.toString().padLeft(2, '0');
  final date =
      '${local.year.toString().padLeft(4, '0')}'
      '${two(local.month)}${two(local.day)}';
  final time =
      '${two(local.hour)}${two(local.minute)}${two(local.second)}'
      '${local.millisecond.toString().padLeft(3, '0')}';
  return 'OFF-$date-$time-${operationUuid.replaceAll('-', '').toUpperCase()}';
}

/// [value] as JSON with object keys sorted, the way the server measures and
/// hashes an offline payload.
String canonicalJson(Object? value) {
  Object? sorted(Object? v) => switch (v) {
    Map() => {
      for (final key in (v.keys.map((k) => '$k').toList()..sort()))
        key: sorted(v[key]),
    },
    List() => [for (final item in v) sorted(item)],
    _ => v,
  };
  return jsonEncode(sorted(value));
}

/// A customer the offline editor may pick: cached while online (walk-in
/// first, then active customers), with what the online form shows of a
/// picked buyer. Kept only in the encrypted cache.
class OfflineCustomer {
  const OfflineCustomer({
    required this.id,
    required this.name,
    required this.walkIn,
    this.customerNo = '',
    this.type = '',
    this.tin = '',
    this.address = '',
    this.email = '',
  });

  final int id;
  final String name;
  final bool walkIn;
  final String customerNo;
  final String type;
  final String tin;
  final String address;
  final String email;

  /// The record the online editor's buyer rules read.
  Customer get record => Customer({
    'id': '$id',
    'name': name,
    'customerNo': customerNo,
    'type': walkIn ? 'Walk-in' : type,
    'isProtected': walkIn ? 'Yes' : 'No',
    'tin': tin,
    'address': address,
    'email': email,
  });

  Map<String, Object?> toJson() => {
    'id': id,
    'name': name,
    'walkIn': walkIn,
    'customerNo': customerNo,
    'type': type,
    'tin': tin,
    'address': address,
    'email': email,
  };

  static OfflineCustomer? fromJson(Object? json) {
    if (json is! Map) return null;
    final id = json['id'];
    final name = json['name'];
    if (id is! int || id <= 0 || name is! String) return null;
    String text(String key) => json[key] is String ? json[key] as String : '';
    return OfflineCustomer(
      id: id,
      name: name,
      walkIn: json['walkIn'] == true,
      customerNo: text('customerNo'),
      type: text('type'),
      tin: text('tin'),
      address: text('address'),
      email: text('email'),
    );
  }
}

/// A catalog item the offline editor may pick (RON-313), saved while online
/// with the tax treatment its tax code names, as the web's offline form reads
/// it.
class OfflineItem {
  const OfflineItem({
    required this.id,
    required this.name,
    this.sku = '',
    this.unit = '',
    this.unitPrice = '',
    this.taxConfigId,
    this.statutoryClassification,
    this.isFood = false,
    this.type = '',
  });

  final int id;
  final String name;
  final String sku;
  final String unit;

  /// The server's decimal string (P05).
  final String unitPrice;
  final int? taxConfigId;

  /// The reviewed statutory classification, as the server sent it.
  final Object? statutoryClassification;

  /// A food or restaurant-meal item (the shared-bill discount).
  final bool isFood;

  /// `Product`, `Service` or `Fee`; empty when it was saved before the type
  /// was kept. The goods-only statutory programmes need it (RON-341).
  final String type;

  String get label => sku.isEmpty ? name : '$sku \u00b7 $name';

  /// The record the online editor's benefit rules read.
  CatalogItem get catalogItem => CatalogItem({
    'id': '$id',
    'name': name,
    'sku': sku,
    'unit': unit,
    'unitPrice': unitPrice,
    'isFood': isFood ? 'Yes' : 'No',
    if (type.isNotEmpty) 'type': type,
    'statutoryDiscountClassification': ?statutoryClassification,
  });

  Map<String, Object?> toJson() => {
    'id': id,
    'name': name,
    'sku': sku,
    'unit': unit,
    'unitPrice': unitPrice,
    'taxConfigId': taxConfigId,
    'statutoryDiscountClassification': statutoryClassification,
    'isFood': isFood,
    'type': type,
  };

  static OfflineItem? fromJson(Object? json) {
    if (json is! Map) return null;
    final id = json['id'];
    final name = json['name'];
    if (id is! int || id <= 0 || name is! String) return null;
    String text(String key) => json[key] is String ? json[key] as String : '';
    final tax = json['taxConfigId'];
    return OfflineItem(
      id: id,
      name: name,
      sku: text('sku'),
      unit: text('unit'),
      unitPrice: text('unitPrice'),
      taxConfigId: tax is int ? tax : null,
      statutoryClassification: json['statutoryDiscountClassification'],
      isFood: json['isFood'] == true,
      type: text('type'),
    );
  }
}

/// One offline line: a saved catalog item ([itemId]) or a typed
/// description, with quantity and unit price as decimal strings (P05). The
/// server prices and taxes it when the draft is reviewed online (F3).
class OfflineLine {
  const OfflineLine({
    required this.description,
    required this.quantity,
    required this.unitPrice,
    this.itemId,
    this.unit = '',
    this.taxConfigId,
    this.discountAmount = '',
    this.vatInclusive = true,
    this.excludedFromBenefit = false,
  });

  final String description;
  final String quantity;
  final String unitPrice;
  final int? itemId;
  final String unit;
  final int? taxConfigId;

  /// The ordinary line discount as typed; empty for none.
  final String discountAmount;
  final bool vatInclusive;
  final bool excludedFromBenefit;

  bool get valid {
    final qty = scaledDecimal(quantity, quantityPlaces);
    final price = scaledDecimal(unitPrice, moneyPlaces);
    return description.trim().isNotEmpty &&
        qty != null &&
        qty > BigInt.zero &&
        price != null &&
        (discountAmount.trim().isEmpty ||
            invoiceMoneyCents(discountAmount) != null);
  }
}

/// Why "All branches" can't capture yet, and what to do about it.
const offlineGoOnlineOnce =
    'Offline capture is off. Go online once, then try again.';

enum OfflineDraftProblem {
  notReady(
    'Offline capture is off: prepare this phone for this workspace while '
    'online first.',
  ),
  noCustomers(
    'No customers are saved on this phone. Open the Offline Queue once while '
    'online to save them.',
  ),
  customer('Choose the customer.'),
  branch('Choose the branch this draft is for.'),
  notReadyAllBranches(offlineGoOnlineOnce),
  lines(
    'Add at least one line with a description, a quantity above zero and a '
    'unit price (up to 2 decimal places).',
  ),
  buyerName('Enter the new buyer\u2019s name.'),
  amounts(
    'Enter the withholding tax as an amount with up to 2 decimal places.',
  ),
  beneficiary(
    'Enter the beneficiary\u2019s ID number, name and address, or choose '
    'no statutory benefit.',
  ),
  tooLarge(
    'This draft is larger than 128 KiB, the most the server accepts. Remove '
    'lines or shorten the text.',
  ),
  tooMany(
    'This phone already holds 200 unsynced offline drafts. Sync them before '
    'capturing more.',
  );

  const OfflineDraftProblem(this.message);
  final String message;
}

/// The longest notes the web's offline form takes.
const offlineNotesMaxLength = 8000;

/// Payload keys kept on the phone only and never sent: the server parses the
/// payload strictly.
const offlineBuyerKey = 'offlineBuyer';
const offlineNotesKey = 'offlineNotes';

/// Lines that become new catalog items when the draft syncs:
/// `{line (0-based), type, sku, key}`. The name, unit, price and tax are the
/// line's own.
const offlineItemsKey = 'offlineItems';

/// The new catalog items [payload] still has to save.
List<Map<String, Object?>> offlineNewItems(Object? payload) => [
  if (payload is Map && payload[offlineItemsKey] is List)
    for (final entry in payload[offlineItemsKey] as List)
      if (entry is Map && entry['line'] is int) entry.cast<String, Object?>(),
];

/// A buyer typed offline: saved with the draft, and saved as (or matched
/// with) a customer when it syncs, as the online save does first. The
/// customer number and idempotency key are fixed at capture, so a resend
/// never makes a second record.
Map<String, Object?> offlineBuyer({
  required String name,
  required String tin,
  required String address,
  required DateTime capturedAt,
  required String key,
}) => {
  'name': name.trim(),
  'tin': tin.trim(),
  'address': address.trim(),
  'customerNo': 'MAN-${capturedAt.millisecondsSinceEpoch}',
  'key': key,
};

/// [payload] as `POST /offline/sync` takes it: without the phone-only keys.
Object? offlineServerPayload(Object? payload) => payload is! Map
    ? payload
    : {
        for (final entry in payload.entries)
          if (entry.key != offlineBuyerKey &&
              entry.key != offlineNotesKey &&
              entry.key != offlineItemsKey)
            '${entry.key}': entry.value,
      };

/// The `offline/sync` payload of one draft (`CreateSalesInvoiceSchema`):
/// the prepared company and branch, the picked customer (none yet for a
/// typed buyer), the capture's Philippine date as the preview date (the
/// server sets the issuance day, P06), the sale type, the lines and, when
/// entered, the document type, due date and notes. [extras] is the rest of
/// the online save's body for what was entered (buyer email, terms, CWT,
/// statutory and group discount, reference invoice), built by the online
/// editor's own builder.
Map<String, Object?> offlinePayload({
  required String companyId,
  required int branchId,
  required int? customerId,
  required DateTime capturedAt,
  required List<OfflineLine> lines,
  SaleType saleType = SaleType.cash,
  InvoiceDocumentType documentType = InvoiceDocumentType.salesInvoice,
  String dueDate = '',
  String notes = '',
  Map<String, Object?> extras = const {},
}) => {
  'companyId': companyId,
  'branchId': branchId,
  'customerId': ?customerId,
  'transactionDate': BusinessDate.todayInManila(capturedAt).toIso(),
  'salesType': saleType.wire,
  if (documentType != InvoiceDocumentType.salesInvoice)
    'documentType': documentType.wire,
  if (dueDate.isNotEmpty) 'dueDate': dueDate,
  if (notes.trim().isNotEmpty) 'notes': notes.trim(),
  'lineItems': [
    for (final line in lines)
      {
        if (line.itemId != null) ...{
          'productServiceId': line.itemId,
          'unit': line.unit,
          'discountAmount': '0',
        } else if (line.unit.isNotEmpty)
          'unit': line.unit,
        if (line.discountAmount.trim().isNotEmpty)
          'discountAmount': line.discountAmount.trim(),
        if (line.taxConfigId != null) 'taxConfigId': line.taxConfigId,
        if (line.excludedFromBenefit) 'excludeFromStatutoryBenefit': true,
        'description': line.description.trim(),
        'quantity': unscaled(
          scaledDecimal(line.quantity, quantityPlaces)!,
          quantityPlaces,
          trim: true,
        ),
        'unitPrice': unscaled(
          scaledDecimal(line.unitPrice, moneyPlaces)!,
          moneyPlaces,
        ),
        'vatInclusive': line.vatInclusive,
      },
  ],
  ...extras,
};

/// RON-359: what a synced draft row says about its official number.
extension OfflineDraftNumber on OfflineDraft {
  /// The server's number, as sent (leading zeros kept), only once synced.
  String? get officialNumber {
    final serial = serverSerial;
    return status == 'synced' && serial != null && serial.isNotEmpty
        ? serial
        : null;
  }

  /// The fixed-words line when a later sync returned a different number.
  String? get numberChangedLine {
    final previous = previousServerSerial;
    final now = officialNumber;
    if (now == null || previous == null || previous == now) return null;
    return 'Number changed from $previous to $now';
  }
}

/// The device capture instant of [draft], in UTC with its milliseconds.
extension OfflineDraftCapture on OfflineDraft {
  DateTime get capturedAt =>
      DateTime.fromMillisecondsSinceEpoch(capturedAtDevice, isUtc: true);

  /// The sync's `createdAt`, which the OFF reference was made from.
  String get createdAt => canonicalInstant(capturedAt);
}

/// `offline_draft` rows in the user's encrypted local database (the same
/// `LocalDatabase(env,user)` as the WSP-2 cache).
class OfflineDraftStore {
  OfflineDraftStore({
    required Future<LocalDatabase> Function(CacheContext context) database,
  }) : _database = database;

  final Future<LocalDatabase> Function(CacheContext context) _database;

  /// Unsynced drafts of [context]'s user on this device (every context).
  Future<int> unsynced(CacheContext context) async {
    final db = await _database(context);
    final count = db.offlineDrafts.id.count();
    final query = db.selectOnly(db.offlineDrafts)
      ..addColumns([count])
      ..where(
        db.offlineDrafts.env.equals(context.env) &
            db.offlineDrafts.userId.equals(context.userId) &
            db.offlineDrafts.status.isNotIn(_settled),
      );
    return (await query.getSingle()).read(count) ?? 0;
  }

  /// Writes one captured draft and returns it as stored. Called before the
  /// screen confirms anything (AC1). RON-339: its `created` event is written
  /// in the same transaction and, when it was [editedFrom] another draft
  /// ("Edit as new draft"), that draft's `edited` event too.
  Future<OfflineDraft> capture(
    CacheContext context, {
    required String operationUuid,
    required String offReference,
    required DateTime capturedAt,
    required String payloadJson,
    OfflineDraft? editedFrom,
  }) async {
    final db = await _database(context);
    return db.transaction(() async {
      final id = await db
          .into(db.offlineDrafts)
          .insert(
            OfflineDraftsCompanion.insert(
              env: context.env,
              userId: context.userId,
              companyId: context.companyId,
              branchId: context.branch,
              offReference: offReference,
              operationUuid: operationUuid,
              capturedAtDevice: capturedAt.toUtc().millisecondsSinceEpoch,
              payloadJson: payloadJson,
              payloadHash: OperationRecordStore.hashOf(payloadJson),
              status: 'captured',
            ),
          );
      final saved = await (db.select(
        db.offlineDrafts,
      )..where((t) => t.id.equals(id))).getSingle();
      await recordOfflineDraftEvent(
        db,
        saved,
        OfflineDraftEventKind.created,
        userId: context.userId,
        at: capturedAt,
      );
      if (editedFrom != null &&
          editedFrom.env == context.env &&
          editedFrom.userId == context.userId &&
          editedFrom.companyId == context.companyId) {
        await recordOfflineDraftEvent(
          db,
          editedFrom,
          OfflineDraftEventKind.edited,
          userId: context.userId,
          at: capturedAt,
        );
      }
      return saved;
    });
  }

  /// [context]'s own rows. "All branches" covers every branch of its company
  /// (each row keeps the branch it was captured for); it never covers another
  /// user or company (P03).
  Expression<bool> _of($OfflineDraftsTable t, CacheContext context) {
    final company =
        t.env.equals(context.env) &
        t.userId.equals(context.userId) &
        t.companyId.equals(context.companyId);
    return context.branch == 'all'
        ? company
        : company & t.branchId.equals(context.branch);
  }

  /// [context]'s drafts still to send (captured, pending, unconfirmed, or
  /// left syncing by an interrupted run), in capture order. Never another context's (AC3, P03).
  Future<List<OfflineDraft>> toSync(CacheContext context) async {
    final db = await _database(context);
    return (db.select(db.offlineDrafts)
          ..where(
            (t) =>
                _of(t, context) &
                // `syncing` only survives an interrupted run: no answer.
                t.status.isIn(const [
                  'captured',
                  'pending',
                  'unconfirmed',
                  'syncing',
                ]),
          )
          ..orderBy([
            (t) => OrderingTerm.asc(t.capturedAtDevice),
            (t) => OrderingTerm.asc(t.id),
          ]))
        .get();
  }

  /// Adds what was saved for [id] before its first send to its payload: the
  /// customer a typed buyer became, or the catalog items its new lines
  /// became.
  Future<void> attachCustomer(
    CacheContext context,
    int id,
    String payloadJson,
  ) async {
    final db = await _database(context);
    await (db.update(db.offlineDrafts)..where((t) => t.id.equals(id))).write(
      OfflineDraftsCompanion(
        payloadJson: Value(payloadJson),
        payloadHash: Value(OperationRecordStore.hashOf(payloadJson)),
      ),
    );
  }

  /// Sets [id]'s outcome. The UUID, reference and payload never change.
  Future<void> settle(
    CacheContext context,
    int id,
    String status, {
    String? serverRecordId,
    String? serverSerial,
    String? lastError,
  }) async {
    final db = await _database(context);
    // RON-359: a different number from the server than the one stored keeps
    // the stored one as the previous number (phone-side detection only).
    String? previous;
    if (serverSerial != null) {
      final stored = await (db.select(
        db.offlineDrafts,
      )..where((t) => t.id.equals(id))).getSingleOrNull();
      final before = stored?.serverSerial;
      if (before != null && before.isNotEmpty && before != serverSerial) {
        previous = before;
      }
    }
    await (db.update(db.offlineDrafts)..where((t) => t.id.equals(id))).write(
      OfflineDraftsCompanion(
        previousServerSerial: previous == null
            ? const Value.absent()
            : Value(previous),
        status: Value(status),
        serverRecordId: serverRecordId == null
            ? const Value.absent()
            : Value(serverRecordId),
        serverSerial: serverSerial == null
            ? const Value.absent()
            : Value(serverSerial),
        lastError: Value(lastError),
      ),
    );
  }

  /// OFF-9 (the web's "Remove local draft"): deletes [id] from this phone,
  /// only when it is [context]'s and not synced or being synced. Never
  /// touches the server. Returns whether a row was removed. RON-339: its
  /// `removed` event is written in the same transaction and outlives the
  /// draft, so it is delivered with the next sync.
  Future<bool> remove(CacheContext context, int id, {DateTime? at}) async {
    final db = await _database(context);
    return db.transaction(() async {
      final draft =
          await (db.select(db.offlineDrafts)..where(
                (t) =>
                    t.id.equals(id) &
                    _of(t, context) &
                    // RON-344: an invoice issued on the phone is locked.
                    t.status.isNotIn(const ['synced', 'syncing', 'issued']),
              ))
              .getSingleOrNull();
      if (draft == null) return false;
      final removed = await (db.delete(
        db.offlineDrafts,
      )..where((t) => t.id.equals(draft.id))).go();
      if (removed == 0) return false;
      await recordOfflineDraftEvent(
        db,
        draft,
        OfflineDraftEventKind.removed,
        userId: context.userId,
        at: at ?? DateTime.now(),
      );
      return true;
    });
  }

  /// [context]'s draft with [operationUuid], or `null` (RON-339).
  Future<OfflineDraft?> find(CacheContext context, String operationUuid) async {
    final db = await _database(context);
    return (db.select(db.offlineDrafts)..where(
          (t) => _of(t, context) & t.operationUuid.equals(operationUuid),
        ))
        .getSingleOrNull();
  }

  /// [context]'s drafts, newest first. Never another context's (P03).
  Future<List<OfflineDraft>> list(CacheContext context) async {
    final db = await _database(context);
    return (db.select(db.offlineDrafts)
          ..where((t) => _of(t, context))
          ..orderBy([(t) => OrderingTerm.desc(t.id)]))
        .get();
  }
}

@Riverpod(keepAlive: true)
OfflineDraftStore offlineDraftStore(Ref ref) {
  final cache = ref.watch(workspaceCacheStoreProvider);
  return OfflineDraftStore(
    database: (context) => cache.databaseFor(context.env, context.userId),
  );
}

/// The cache resource holding the customers the offline editor offers.
const offlineCustomersResource = 'offline.customers';

/// The customers the offline editor offers, from [all] (walk-in first, then
/// active customers; INV-4's rule).
List<OfflineCustomer> offlineCustomersOf(List<Customer> all) => [
  for (final customer in pickableCustomers(all))
    // As the web's offline form: never a blocked customer.
    if (int.tryParse(customer.id) case final id?
        when id > 0 && customer.arStatus.toLowerCase() != 'blocked')
      OfflineCustomer(
        id: id,
        name: customer.name,
        walkIn: isWalkIn(customer),
        customerNo: customer.customerNo,
        type: customer.type,
        tin: customer.text('tin'),
        address: customer.text('address'),
        email: customer.text('email'),
      ),
];

/// The cached customers of the current workspace, or an empty list.
@riverpod
Future<List<OfflineCustomer>> offlineCustomers(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return const [];
  try {
    final cached = await ref
        .read(workspaceCacheStoreProvider)
        .read(CacheContext.of(workspace), offlineCustomersResource);
    if (cached is! List) return const [];
    return [
      for (final row in cached)
        if (OfflineCustomer.fromJson(row) case final customer?) customer,
    ];
  } catch (_) {
    return const [];
  }
}

/// The cache resource holding the catalog items the offline editor offers.
const offlineItemsResource = 'offline.items';

/// The items the offline editor offers: every active one, each with the tax
/// treatment its tax code names (the web's offline form).
List<OfflineItem> offlineItemsOf(Catalog catalog, List<TaxOption> taxes) => [
  for (final item in catalog.items)
    if (item.active)
      if (int.tryParse(item.id) case final id? when id > 0)
        OfflineItem(
          id: id,
          name: item.name,
          sku: item.sku,
          unit: item.unit,
          unitPrice: item.unitPrice,
          taxConfigId: int.tryParse(defaultTaxFor(item, taxes) ?? ''),
          statutoryClassification:
              item.record['statutoryDiscountClassification'],
          isFood: isFoodItem(item),
          type: item.type,
        ),
];

/// The cached items of the current workspace, or an empty list.
@riverpod
Future<List<OfflineItem>> offlineItems(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return const [];
  try {
    final cached = await ref
        .read(workspaceCacheStoreProvider)
        .read(CacheContext.of(workspace), offlineItemsResource);
    if (cached is! List) return const [];
    return [for (final row in cached) ?OfflineItem.fromJson(row)];
  } catch (_) {
    return const [];
  }
}

/// The cache resource holding the tax treatments an offline line may pick.
const offlineTaxesResource = 'offline.taxes';

/// The treatments saved while online, and the seller's VAT registration.
class OfflineTaxes {
  const OfflineTaxes({this.sellerType = '', this.options = const []});

  final String sellerType;
  final List<TaxOption> options;

  Map<String, Object?> toJson() => {
    'sellerType': sellerType,
    'taxOptions': [
      for (final tax in options)
        {
          'id': tax.id,
          'code': tax.code,
          'name': tax.name,
          'taxType': tax.taxType,
          'rate': tax.rate,
          'isDefault': tax.isDefault,
        },
    ],
  };

  static OfflineTaxes fromJson(Object? json) {
    if (json is! Map || json['taxOptions'] is! List) {
      return const OfflineTaxes();
    }
    return OfflineTaxes(
      sellerType: json['sellerType'] is String
          ? json['sellerType'] as String
          : '',
      options: parseTaxOptions(json),
    );
  }
}

/// The saved treatments of the current workspace. Hand-written, so no
/// generated file changes.
final offlineTaxesProvider = FutureProvider.autoDispose<OfflineTaxes>((
  ref,
) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return const OfflineTaxes();
  try {
    return OfflineTaxes.fromJson(
      await ref
          .read(workspaceCacheStoreProvider)
          .read(CacheContext.of(workspace), offlineTaxesResource),
    );
  } catch (_) {
    return const OfflineTaxes();
  }
});

/// The cache resource holding the branches an "All branches" capture offers.
const offlineBranchesResource = 'offline.branches';

/// A branch saved while online, for the offline draft's Branch choice.
class OfflineBranch {
  const OfflineBranch({required this.id, required this.name});

  final int id;
  final String name;

  Map<String, Object?> toJson() => {'id': id, 'name': name};

  static OfflineBranch? fromJson(Object? json) {
    if (json is! Map) return null;
    final id = json['id'];
    final name = json['name'];
    if (id is! int || id <= 0 || name is! String) return null;
    return OfflineBranch(id: id, name: name);
  }
}

/// The saved branches of the current "All branches" workspace, or an empty
/// list. Hand-written, so no generated file changes.
final offlineBranchesProvider = FutureProvider.autoDispose<List<OfflineBranch>>(
  (ref) async {
    final workspace = ref.watch(currentWorkspaceProvider);
    if (workspace == null) return const [];
    try {
      final cached = await ref
          .read(workspaceCacheStoreProvider)
          .read(CacheContext.of(workspace), offlineBranchesResource);
      if (cached is! List) return const [];
      return [for (final row in cached) ?OfflineBranch.fromJson(row)];
    } catch (_) {
      return const [];
    }
  },
);
