/// RON-344: an official invoice issued and printed on the phone with no
/// connection. The owner authorised it on 2026-12-15: a phone holds at most 20
/// reserved numbers (RON-343), the invoice date is the date printed on the
/// phone (Asia/Manila, never in the future), and the server's
/// `OFFLINE_NUMBER_RESERVATION_ENABLED` flag is off unless switched on. With it
/// off there are no numbers on the phone and nothing here ever offers to issue.
///
/// Issuing is one database transaction: the number is taken, the draft turns
/// `issued` and one `offline_issued_invoice` row keeps the number, date, exact
/// printed figures and the printed face. After that the invoice is locked: it
/// is never edited, removed or discarded here, and it can only sync
/// (`POST /einvoice/offline-issued-invoices`, RON-342). The server records it
/// even when its figures differ or posting failed, and says so; the number
/// stays what was printed.
library;

import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/offline/data/offline_draft.dart';
import 'package:mobile/features/offline/data/offline_invoice_face.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/offline/data/totals/offline_totals.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// The draft status of an invoice issued on this phone.
const offlineIssuedStatus = 'issued';

/// Why this phone can't issue an invoice now, in fixed words. Never an error
/// text from the server.
enum OfflineIssueBlock {
  noGrant(
    'Your account can’t issue invoices in this workspace, so this stays a '
    'draft.',
  ),
  allBranches('Choose one branch to issue an invoice. All branches can’t.'),
  noNumber(
    'No reserved invoice number is left on this phone. It stays a draft; '
    'more numbers come once the ones used have synced.',
  ),
  noFace(
    'The seller details and invoice layout are not saved on this phone yet. '
    'Open the Offline Queue once while online.',
  ),
  notDraft('Only a saved draft can be issued.');

  const OfflineIssueBlock(this.message);
  final String message;
}

/// The totals could not be worked out exactly, or a rule refuses the draft.
class OfflineIssueRefused implements Exception {
  const OfflineIssueRefused(this.message);
  final String message;
}

/// The totals the sync sends as `printedTotals`: exactly the server's fields.
Map<String, Object?> printedTotalsOf(OfflineTotals totals) => {
  'grossAmount': totals.grossAmount,
  'discountAmount': totals.discountAmount,
  'vatableAmount': totals.vatableAmount,
  'vatExemptAmount': totals.vatExemptAmount,
  'zeroRatedAmount': totals.zeroRatedAmount,
  'outputVatAmount': totals.outputVatAmount,
  'netAmount': totals.netAmount,
  'statutoryDiscountAmount': totals.statutoryDiscountAmount,
  'withholdingTax': totals.withholdingTax,
  'amountDue': totals.amountDue,
  'lines': [
    for (final line in totals.lines)
      {
        'lineNo': line.lineNo,
        'grossAmount': line.grossAmount,
        'discountAmount': line.discountAmount,
        'vatAmount': line.vatAmount,
        'netAmount': line.netAmount,
      },
  ],
};

const _documentTitles = {
  'sales_invoice': 'Sales Invoice',
  'service_invoice': 'Service Invoice',
  'commercial_invoice': 'Commercial Invoice',
};

/// The document type of [payload]: what the numbers are reserved for.
String offlineDocumentTypeOf(Map<Object?, Object?> payload) {
  final type = payload['documentType'];
  return type is String && _documentTitles.containsKey(type)
      ? type
      : offlineNumberDefaultType;
}

/// What an invoice issued on the phone prints, kept with it: the seller
/// facts as they were saved, the buyer, the lines and the exact figures. No
/// token, URL or session value.
Map<String, Object?> issuedPrintOf({
  required OfflineDraft draft,
  required Map<Object?, Object?> payload,
  required OfflineTotals totals,
  required OfflineInvoiceFace face,
  required Map<String, String> buyer,
  required String invoiceNo,
  required String issuedDate,
  required DateTime issuedAt,
}) {
  final lines = payload['lineItems'] as List? ?? const [];
  return {
    'v': 1,
    'documentNo': invoiceNo,
    'documentType': offlineDocumentTypeOf(payload),
    'documentTitle':
        _documentTitles[offlineDocumentTypeOf(payload)] ?? 'Sales Invoice',
    'issuedDate': issuedDate,
    'issuedAt': canonicalInstant(issuedAt),
    'offReference': draft.offReference,
    'capturedAt': draft.createdAt,
    'seller': face.toJson(),
    'buyer': buyer,
    'salesType': '${payload['salesType'] ?? 'cash'}',
    'dueDate': '${payload['dueDate'] ?? ''}',
    'terms': '${payload['terms'] ?? ''}',
    'beneficiaryIdNo': '${payload['beneficiaryIdNo'] ?? ''}',
    'beneficiaryIdType': '${payload['beneficiaryIdType'] ?? ''}',
    'lines': [
      for (final (index, line) in totals.lines.indexed)
        {
          'description': line.description,
          'unit': index < lines.length && lines[index] is Map
              ? '${(lines[index] as Map)['unit'] ?? ''}'
              : '',
          'quantity': line.quantity,
          'unitPrice': line.unitPrice,
          'amount': line.netAmount,
          'taxType': line.taxType ?? '',
        },
    ],
    'totals': totals.toJson(),
  };
}

/// One refused or flagged sync answer, in fixed words (never server text).
enum OfflineIssueFailure {
  notYours(
    'The server says this number was reserved for another phone or account. '
    'The invoice stays here, unchanged, for an administrator to review.',
  ),
  notInReservation(
    'The server doesn’t list this number in a block reserved for this phone. '
    'The invoice stays here, unchanged, for an administrator to review.',
  ),
  alreadyUsed(
    'The server shows this invoice number already used by another invoice. '
    'It stays here, unchanged, for an administrator to review.',
  ),
  boundElsewhere(
    'The server shows this number bound to another operation. It stays here, '
    'unchanged, for an administrator to review.',
  ),
  wrongType(
    'The invoice type differs from the type this number was reserved for. '
    'It stays here, unchanged, for an administrator to review.',
  ),
  reused(
    'The server shows this operation already used with different facts. It '
    'stays here, unchanged, for an administrator to review.',
  ),
  otherBranch(
    'This invoice belongs to another branch than the one you are working in. '
    'Switch to its branch to send it.',
  ),
  denied(
    'The server refused this invoice: your account can’t record invoices in '
    'this workspace. It stays here, unchanged.',
  ),
  invalid(
    'The server refused this invoice as it is (for example, a date it can’t '
    'accept). It stays here, unchanged, for an administrator to review.',
  ),
  off(
    'The server isn’t accepting offline invoices right now. It stays here and '
    'is sent again on a later sync.',
  ),
  unconfirmed(
    'No confirmed answer from the server. The same invoice is sent again on '
    'the next sync, and the server records it once.',
  ),
  paused('Checking your session and workspace. Sync again when it finishes.');

  const OfflineIssueFailure(this.message);
  final String message;
}

/// The failure for a refusing [status] and the server's `details.reason`.
OfflineIssueFailure offlineIssueFailureOf(int? status, String? reason) {
  if (status == 403) {
    return reason == 'NOT_YOUR_RESERVATION'
        ? OfflineIssueFailure.notYours
        : OfflineIssueFailure.denied;
  }
  if (status == 409) {
    return switch (reason) {
      null => OfflineIssueFailure.off,
      'NUMBER_NOT_IN_RESERVATION' => OfflineIssueFailure.notInReservation,
      'NUMBER_ALREADY_USED' => OfflineIssueFailure.alreadyUsed,
      'NUMBER_BOUND_TO_OTHER_OPERATION' => OfflineIssueFailure.boundElsewhere,
      'WRONG_DOCUMENT_TYPE' => OfflineIssueFailure.wrongType,
      'OPERATION_REUSED' => OfflineIssueFailure.reused,
      'OTHER_BRANCH' => OfflineIssueFailure.otherBranch,
      _ => OfflineIssueFailure.invalid,
    };
  }
  return OfflineIssueFailure.invalid;
}

/// One printed figure the server's answer differs on.
class OfflineIssueMismatch {
  const OfflineIssueMismatch({
    required this.field,
    required this.lineNo,
    required this.printed,
    required this.server,
  });

  final String field;
  final int? lineNo;
  final String? printed;
  final String? server;
}

const _reviewReasons = {
  'totals_mismatch',
  'device_date_mismatch',
  'posting_failed',
};

/// The server's recording of one issued invoice
/// (`OfflineIssuedInvoiceResultSchema`). The printed number and figures are
/// never rewritten by it.
class OfflineIssueResult {
  const OfflineIssueResult({
    required this.invoiceId,
    required this.invoiceNo,
    required this.status,
    required this.issued,
    required this.totalsMatch,
    required this.mismatches,
    required this.reviewRequired,
    required this.reviewReasons,
    required this.hasPostingError,
    required this.replayed,
  });

  final int invoiceId;
  final String invoiceNo;
  final String status;
  final bool issued;
  final bool totalsMatch;
  final List<OfflineIssueMismatch> mismatches;
  final bool reviewRequired;
  final List<String> reviewReasons;

  /// The server's own error text is never kept or shown; only that there was
  /// one.
  final bool hasPostingError;
  final bool replayed;

  /// Whether the server wants a person to look at the invoice.
  bool get needsReview => reviewRequired || !totalsMatch || hasPostingError;

  Map<String, Object?> toJson() => {
    'invoiceId': invoiceId,
    'invoiceNo': invoiceNo,
    'status': status,
    'issued': issued,
    'totalsMatch': totalsMatch,
    'mismatches': [
      for (final m in mismatches)
        {
          'field': m.field,
          'lineNo': m.lineNo,
          'printed': m.printed,
          'server': m.server,
        },
    ],
    'reviewRequired': reviewRequired,
    'reviewReasons': reviewReasons,
    'hasPostingError': hasPostingError,
    'replayed': replayed,
  };

  static OfflineIssueResult? fromJson(Object? json) {
    if (json is! Map) return null;
    final id = json['invoiceId'];
    final no = json['invoiceNo'];
    final mismatches = json['mismatches'];
    final reasons = json['reviewReasons'];
    if (id is! int ||
        id <= 0 ||
        no is! String ||
        json['totalsMatch'] is! bool ||
        json['reviewRequired'] is! bool ||
        mismatches is! List ||
        reasons is! List) {
      return null;
    }
    final parsed = <OfflineIssueMismatch>[];
    for (final row in mismatches) {
      if (row is! Map || row['field'] is! String) return null;
      parsed.add(
        OfflineIssueMismatch(
          field: row['field'] as String,
          lineNo: row['lineNo'] is int ? row['lineNo'] as int : null,
          printed: row['printed'] is String ? row['printed'] as String : null,
          server: row['server'] is String ? row['server'] as String : null,
        ),
      );
    }
    return OfflineIssueResult(
      invoiceId: id,
      invoiceNo: no,
      status: '${json['status'] ?? ''}',
      issued: json['issued'] == true,
      totalsMatch: json['totalsMatch'] as bool,
      mismatches: parsed,
      reviewRequired: json['reviewRequired'] as bool,
      reviewReasons: [
        for (final r in reasons)
          if (r is String && _reviewReasons.contains(r)) r,
      ],
      hasPostingError:
          json['hasPostingError'] == true ||
          (json['postingError'] is String &&
              (json['postingError'] as String).isNotEmpty),
      replayed: json['replayed'] == true,
    );
  }
}

class MalformedOfflineIssueAck implements Exception {
  const MalformedOfflineIssueAck();
}

/// The words of one review reason.
String offlineReviewReasonText(String reason) => switch (reason) {
  'totals_mismatch' =>
    'The server’s totals differ from the figures printed on the phone.',
  'device_date_mismatch' =>
    'The printed date and the time recorded on the phone don’t agree.',
  'posting_failed' =>
    'The server could not finish posting the invoice. It kept it as a '
        'numbered draft for review.',
  _ => 'The server asks for a review of this invoice.',
};

const _mismatchLabels = {
  'grossAmount': 'Gross amount',
  'discountAmount': 'Discounts',
  'vatableAmount': 'VATable sales',
  'vatExemptAmount': 'VAT-exempt sales',
  'zeroRatedAmount': 'Zero-rated sales',
  'outputVatAmount': 'VAT',
  'netAmount': 'Total',
  'statutoryDiscountAmount': 'Statutory discount',
  'withholdingTax': 'Withholding tax',
  'amountDue': 'Amount due',
  'lines.grossAmount': 'Gross amount',
  'lines.discountAmount': 'Discount',
  'lines.vatAmount': 'VAT',
  'lines.netAmount': 'Amount',
};

/// `Total: printed 1,120.00, server 1,100.00` for one mismatch; amounts are
/// the strings both sides sent.
String offlineMismatchText(OfflineIssueMismatch m) {
  final label = _mismatchLabels[m.field] ?? 'Figure';
  final line = m.lineNo == null ? '' : ' (line ${m.lineNo})';
  return '$label$line: printed ${m.printed ?? 'none'}, '
      'server ${m.server ?? 'none'}';
}

/// The issued-invoice row as a screen reads it.
extension OfflineIssuedInvoiceView on OfflineIssuedInvoice {
  OfflineIssueResult? get result {
    final json = resultJson;
    if (json == null) return null;
    try {
      return OfflineIssueResult.fromJson(jsonDecode(json));
    } catch (_) {
      return null;
    }
  }

  Map<String, Object?> get printed =>
      (jsonDecode(printJson) as Map).cast<String, Object?>();

  /// Synced, and the server asks for a review.
  bool get needsReview => state == 'synced' && (result?.needsReview ?? false);

  /// Still to send (also a refused one waits until it is handled).
  bool get unsynced => state != 'synced';

  DateTime get issuedAt =>
      DateTime.fromMillisecondsSinceEpoch(issuedAtDevice, isUtc: true);
}

/// `offline_issued_invoice` rows in the user's encrypted local database.
class OfflineIssuedInvoiceStore {
  OfflineIssuedInvoiceStore({
    required Future<LocalDatabase> Function(CacheContext context) database,
    required this.numbers,
    DateTime Function()? clock,
  }) : _database = database,
       _clock = clock ?? DateTime.now;

  final Future<LocalDatabase> Function(CacheContext context) _database;
  final OfflineNumberStore numbers;
  final DateTime Function() _clock;

  /// [context]'s own rows. "All branches" covers every branch of its company;
  /// never another user or company (P03).
  Expression<bool> _of($OfflineIssuedInvoicesTable t, CacheContext context) {
    final company =
        t.env.equals(context.env) &
        t.userId.equals(context.userId) &
        t.companyId.equals(context.companyId);
    return context.branch == 'all'
        ? company
        : company & t.branchId.equals(context.branch);
  }

  /// [context]'s issued invoices, newest first.
  Future<List<OfflineIssuedInvoice>> list(CacheContext context) async {
    final db = await _database(context);
    return (db.select(db.offlineIssuedInvoices)
          ..where((t) => _of(t, context))
          ..orderBy([(t) => OrderingTerm.desc(t.id)]))
        .get();
  }

  Future<OfflineIssuedInvoice?> find(
    CacheContext context,
    String operationUuid,
  ) async {
    final db = await _database(context);
    return (db.select(db.offlineIssuedInvoices)..where(
          (t) => _of(t, context) & t.operationUuid.equals(operationUuid),
        ))
        .getSingleOrNull();
  }

  /// The invoices still to send: issued, left syncing by an interrupted run,
  /// or unconfirmed, in the order they were issued.
  Future<List<OfflineIssuedInvoice>> toSync(CacheContext context) async {
    final db = await _database(context);
    return (db.select(db.offlineIssuedInvoices)
          ..where(
            (t) =>
                _of(t, context) &
                t.state.isIn(const ['issued', 'syncing', 'unconfirmed']),
          )
          ..orderBy([
            (t) => OrderingTerm.asc(t.issuedAtDevice),
            (t) => OrderingTerm.asc(t.id),
          ]))
        .get();
  }

  /// Issues [draft] in one transaction. [compute] prices the invoice for the
  /// printed [issuedDate]; anything but exact totals is refused before a
  /// number is taken ([OfflineIssueRefused]). Throws
  /// [OfflineNumbersExhausted] with no number left; nothing is written then.
  /// The number, the draft's `issued` status and the invoice row commit
  /// together or not at all.
  Future<OfflineIssuedInvoice> issue(
    CacheContext context, {
    required OfflineDraft draft,
    required OfflineTotalsResult Function(String issuedDate) compute,
    required Map<String, Object?> Function(
      OfflineTotals totals,
      OfflineNumber number,
      String issuedDate,
      DateTime issuedAt,
    )
    buildPrint,
  }) async {
    final db = await _database(context);
    final issuedAt = _clock().toUtc();
    // The printed date: the Manila date of the device clock, never later.
    final issuedDate = BusinessDate.todayInManila(issuedAt).toIso();
    final result = compute(issuedDate);
    if (result is OfflineTotalsRefused) {
      throw OfflineIssueRefused(result.message);
    }
    final totals = result as OfflineTotals;
    final payload = jsonDecode(draft.payloadJson);
    final documentType = payload is Map
        ? offlineDocumentTypeOf(payload)
        : offlineNumberDefaultType;
    return db.transaction(() async {
      final current = await (db.select(
        db.offlineDrafts,
      )..where((t) => t.id.equals(draft.id))).getSingleOrNull();
      if (current == null ||
          current.operationUuid != draft.operationUuid ||
          !const {'captured', 'pending'}.contains(current.status) ||
          current.branchId != context.branch) {
        throw const OfflineIssueRefused('Only a saved draft can be issued.');
      }
      final number = await numbers.take(
        context,
        operationUuid: draft.operationUuid,
        documentType: documentType,
      );
      final printJson = jsonEncode(
        buildPrint(totals, number, issuedDate, issuedAt),
      );
      final id = await db
          .into(db.offlineIssuedInvoices)
          .insert(
            OfflineIssuedInvoicesCompanion.insert(
              env: context.env,
              userId: context.userId,
              companyId: context.companyId,
              branchId: context.branch,
              operationUuid: draft.operationUuid,
              deviceId: number.deviceId,
              blockId: number.blockId,
              seriesNumber: number.seriesNumber,
              invoiceNo: number.invoiceNo,
              issuedDate: issuedDate,
              issuedAtDevice: issuedAt.millisecondsSinceEpoch,
              printedTotalsJson: jsonEncode(printedTotalsOf(totals)),
              printJson: printJson,
              state: 'issued',
            ),
          );
      await (db.update(
        db.offlineDrafts,
      )..where((t) => t.id.equals(draft.id))).write(
        const OfflineDraftsCompanion(
          status: Value(offlineIssuedStatus),
          lastError: Value(null),
        ),
      );
      return (db.select(
        db.offlineIssuedInvoices,
      )..where((t) => t.id.equals(id))).getSingle();
    });
  }

  /// Sets the sync state of [operationUuid]'s invoice. The number, date and
  /// printed figures never change.
  Future<void> settle(
    CacheContext context,
    String operationUuid,
    String state, {
    String? serverInvoiceId,
    OfflineIssueResult? result,
    String? lastError,
  }) async {
    final db = await _database(context);
    await (db.update(db.offlineIssuedInvoices)..where(
          (t) => _of(t, context) & t.operationUuid.equals(operationUuid),
        ))
        .write(
          OfflineIssuedInvoicesCompanion(
            state: Value(state),
            serverInvoiceId: serverInvoiceId == null
                ? const Value.absent()
                : Value(serverInvoiceId),
            resultJson: result == null
                ? const Value.absent()
                : Value(jsonEncode(result.toJson())),
            lastError: Value(lastError),
          ),
        );
  }
}

/// The body of the sync for [row]: its own operation, number, printed date and
/// exact figures, and the stored invoice [payload] (without the phone-only
/// keys).
Map<String, Object?> offlineIssueBody(
  OfflineIssuedInvoice row,
  Object? payload,
) => {
  'operationId': row.operationUuid,
  'deviceId': row.deviceId,
  'reservationId': row.blockId,
  'seriesNumber': row.seriesNumber,
  'invoiceNo': row.invoiceNo,
  'issuedDate': row.issuedDate,
  'deviceIssuedAt': canonicalInstant(row.issuedAt),
  'printedTotals': jsonDecode(row.printedTotalsJson),
  'payload': offlineServerPayload(payload),
};

/// `POST /einvoice/offline-issued-invoices`.
class OfflineIssueRepository {
  OfflineIssueRepository(this._dio);

  final Dio _dio;

  /// One issued invoice, keyed by its operation UUID; resent once if the
  /// answer is lost. Replay-safe: the server records an operation once and
  /// answers a repeat with `replayed: true`
  /// (`offline-issued-invoice.pglite.run.ts`).
  Future<OfflineIssueResult> sync(
    OfflineIssuedInvoice row,
    Object? payload,
  ) async {
    final response = await sendWrite(
      WriteOperation.offlineIssuedInvoice,
      (options) => _dio.post<Object?>(
        ApiConstants.offlineIssuedInvoices,
        data: offlineIssueBody(row, payload),
        options: options,
      ),
      key: row.operationUuid,
    );
    final body = response.data;
    final result = OfflineIssueResult.fromJson(body);
    if (result == null ||
        body is! Map ||
        body['operationId'] != row.operationUuid) {
      throw const MalformedOfflineIssueAck();
    }
    return result;
  }
}

/// Hand-written providers, so no generated file changes.
final offlineIssuedInvoiceStoreProvider = Provider<OfflineIssuedInvoiceStore>((
  ref,
) {
  final cache = ref.watch(workspaceCacheStoreProvider);
  return OfflineIssuedInvoiceStore(
    database: (context) => cache.databaseFor(context.env, context.userId),
    numbers: ref.watch(offlineNumberStoreProvider),
  );
});

final offlineIssueRepositoryProvider = Provider<OfflineIssueRepository>(
  (ref) => OfflineIssueRepository(ref.watch(dioProvider)),
);

/// The current workspace's issued invoices, newest first.
final offlineIssuedInvoicesProvider =
    FutureProvider.autoDispose<List<OfflineIssuedInvoice>>((ref) async {
      final workspace = ref.watch(currentWorkspaceProvider);
      if (workspace == null) return const [];
      try {
        return await ref
            .read(offlineIssuedInvoiceStoreProvider)
            .list(CacheContext.of(workspace));
      } catch (_) {
        // Unreadable: the screen shows no invoices rather than an error.
        return const [];
      }
    });

/// Whether [access] may issue an invoice: the grant that creates and the
/// grant that posts (the server's rule for the sync).
bool mayIssueOffline(Access access) =>
    access.can(Capability.invoiceDraftWrite) &&
    access.can(Capability.invoicePostWrite);

/// The first thing that stops this phone issuing [draft] now, or null. A
/// phone whose server never reserved a number ([stock] null) says nothing: the
/// feature is off and the draft stays a draft.
OfflineIssueBlock? offlineIssueBlock({
  required Access access,
  required bool concreteBranch,
  required OfflineNumberStock? stock,
  required OfflineInvoiceFace? face,
  required String draftStatus,
}) {
  if (!const {'captured', 'pending'}.contains(draftStatus)) {
    return OfflineIssueBlock.notDraft;
  }
  if (!concreteBranch) return OfflineIssueBlock.allBranches;
  if (!mayIssueOffline(access)) return OfflineIssueBlock.noGrant;
  if (face == null || !face.usable) return OfflineIssueBlock.noFace;
  if (stock == null || stock.available == 0) return OfflineIssueBlock.noNumber;
  return null;
}
