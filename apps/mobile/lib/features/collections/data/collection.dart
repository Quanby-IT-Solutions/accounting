import 'dart:io' show HttpDate;

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'collection.g.dart';

/// How the buyer paid (`tenderType`, `docs/collections-scope.md`). On
/// account and mixed tender are not a collection (the server refuses them):
/// a mixed payment is recorded as one collection per tender.
enum CollectionTender {
  cash('cash', 'Cash'),
  card('card', 'Card'),
  bankTransfer('bank_transfer', 'Bank transfer'),
  ewallet('ewallet', 'E-wallet'),
  check('check', 'Check');

  const CollectionTender(this.wire, this.label);
  final String wire;
  final String label;

  /// Only cash may be over-tendered (change); every other tender needs its
  /// reference (the server's rules).
  bool get isCash => this == CollectionTender.cash;
}

/// A collection already recorded on the invoice (`salesInvoices.get`
/// `payments`): the applied cash, as the server says it.
class CollectionHistoryEntry {
  const CollectionHistoryEntry({
    required this.id,
    required this.method,
    required this.amount,
    required this.referenceNo,
    required this.receivedAt,
  });

  final int id;
  final String method;
  final String amount;
  final String? referenceNo;
  final DateTime? receivedAt;
}

/// The invoice a collection is for, read fresh from `salesInvoices.get`
/// (AC2): its facts and the collections already recorded on it.
class CollectionSource {
  const CollectionSource({required this.invoice, required this.history});

  final InvoiceDetail invoice;
  final List<CollectionHistoryEntry> history;

  BigInt get balanceCents => scaledDecimal(invoice.balance, moneyPlaces)!;
}

class MalformedCollection implements Exception {
  const MalformedCollection();
}

CollectionSource parseCollectionSource(Object? json) {
  final invoice = parseInvoiceDetail(json);
  if (scaledDecimal(invoice.balance, moneyPlaces) == null) {
    throw const MalformedCollection();
  }
  final raw = (json as Map)['payments'];
  if (raw is! List) throw const MalformedCollection();
  final history = <CollectionHistoryEntry>[
    for (final entry in raw)
      if (entry is Map &&
          entry['id'] is int &&
          entry['amount'] is String &&
          isDecimalString(entry['amount'] as String))
        CollectionHistoryEntry(
          id: entry['id'] as int,
          method: entry['paymentMethod'] is String
              ? entry['paymentMethod'] as String
              : '',
          amount: entry['amount'] as String,
          referenceNo: entry['referenceNo'] is String
              ? entry['referenceNo'] as String
              : null,
          receivedAt: entry['receivedAt'] is String
              ? DateTime.tryParse(entry['receivedAt'] as String)
              : null,
        )
      else
        throw const MalformedCollection(),
  ];
  return CollectionSource(invoice: invoice, history: history);
}

/// Whether [invoice] can take a collection (the server's rules): an issued
/// charge invoice that still has a balance. A draft, a voided or cancelled
/// invoice, or a settled one has none.
bool canCollect(InvoiceDetail invoice) {
  final balance = scaledDecimal(invoice.balance, moneyPlaces);
  return invoice.isCharge &&
      !invoice.isDraft &&
      !const {'voided', 'refunded', 'cancelled'}.contains(invoice.status) &&
      balance != null &&
      balance > BigInt.zero;
}

enum CollectionProblem {
  received('Enter the amount received (up to 2 decimal places).'),
  applied(
    'Enter the amount to apply: above zero, no more than the amount '
    'received, and with the withholding no more than the balance.',
  ),
  withholding('Enter the withholding as an amount (up to 2 decimal places).'),
  exact(
    'Only cash can be more than the amount applied. For this tender, the '
    'amount received must equal the amount applied.',
  ),
  reference('Enter the reference number for this tender.'),
  settled('This invoice has no balance left to collect.');

  const CollectionProblem(this.message);
  final String message;
}

/// One collection being entered (AC2): cash received, the amount applied,
/// the change and the withholding are separate figures, in exact cents
/// (P05). The server checks every rule again and allocates the receipt.
class CollectionDraft {
  const CollectionDraft({
    required this.source,
    required this.tender,
    required this.received,
    required this.applied,
    required this.withholding,
    required this.reference,
  });

  final CollectionSource source;
  final CollectionTender tender;
  final String received;
  final String applied;
  final String withholding;
  final String reference;

  BigInt? get receivedCents => scaledDecimal(received, moneyPlaces);
  BigInt? get appliedCents => scaledDecimal(applied, moneyPlaces);

  /// Empty withholding is none.
  BigInt? get withholdingCents => withholding.trim().isEmpty
      ? BigInt.zero
      : scaledDecimal(withholding, moneyPlaces);

  /// Change to hand back: what was received above what is applied (cash
  /// only). `null` until both amounts are valid.
  BigInt? get changeCents {
    final r = receivedCents, a = appliedCents;
    if (r == null || a == null || r < a) return null;
    return r - a;
  }

  /// The balance left after this collection, as a preview; the server's
  /// `balanceDueAfter` is what is shown once it is recorded.
  BigInt? get balanceAfterCents {
    final a = appliedCents, w = withholdingCents;
    if (a == null || w == null) return null;
    final left = source.balanceCents - a - w;
    return left < BigInt.zero ? null : left;
  }

  List<CollectionProblem> get problems {
    if (source.balanceCents <= BigInt.zero) {
      return const [CollectionProblem.settled];
    }
    final r = receivedCents, a = appliedCents, w = withholdingCents;
    return [
      if (r == null) CollectionProblem.received,
      if (w == null) CollectionProblem.withholding,
      if (a == null ||
          (a <= BigInt.zero && (w ?? BigInt.zero) <= BigInt.zero) ||
          (r != null && a > r) ||
          (w != null && a + w > source.balanceCents))
        CollectionProblem.applied,
      if (!tender.isCash && r != null && a != null && r != a)
        CollectionProblem.exact,
      if (!tender.isCash && reference.trim().isEmpty)
        CollectionProblem.reference,
    ];
  }

  /// The exact body of `payments.create`. No receipt number, no received
  /// date and no receiver: the server allocates and stamps them (P02, P06,
  /// P07). Call only when [problems] is empty.
  Map<String, Object?> payload() {
    final w = withholdingCents!;
    return {
      'salesInvoiceId': source.invoice.id,
      'tenderType': tender.wire,
      'amountTendered': unscaled(receivedCents!, moneyPlaces),
      'amountApplied': unscaled(appliedCents!, moneyPlaces),
      if (w > BigInt.zero) 'withholdingApplied': unscaled(w, moneyPlaces),
      if (reference.trim().isNotEmpty) 'referenceNo': reference.trim(),
    };
  }
}

/// The server's answer to a recorded collection (`payments.create`).
class CollectionReceipt {
  const CollectionReceipt({
    required this.id,
    required this.receiptNo,
    required this.amountTendered,
    required this.amountApplied,
    required this.withholdingApplied,
    required this.changeAmount,
    required this.balanceDueAfter,
  });

  final int id;
  final String receiptNo;
  final String amountTendered;
  final String amountApplied;
  final String withholdingApplied;
  final String changeAmount;
  final String balanceDueAfter;
}

CollectionReceipt parseCollectionReceipt(Object? json) {
  if (json is! Map || json['id'] is! int) throw const MalformedCollection();
  String money(String key) {
    final value = json[key];
    if (value is String && isDecimalString(value)) return value;
    throw const MalformedCollection();
  }

  final receipt = json['receiptNo'] ?? json['paymentCode'];
  return CollectionReceipt(
    id: json['id'] as int,
    receiptNo: receipt is String ? receipt : '',
    amountTendered: money('amountTendered'),
    amountApplied: money('amountApplied'),
    withholdingApplied: money('withholdingApplied'),
    changeAmount: money('changeAmount'),
    balanceDueAfter: money('balanceDueAfter'),
  );
}

/// One collection as `payments.list` / `payments.get` return it (COL-2):
/// its own date, amounts and the balance left after it, as the server says.
class CollectionEntry {
  const CollectionEntry({
    required this.id,
    required this.receiptNo,
    required this.receiptType,
    required this.tender,
    required this.amountTendered,
    required this.amountApplied,
    required this.withholdingApplied,
    required this.changeAmount,
    required this.balanceDueAfter,
    required this.referenceNo,
    required this.status,
    required this.receivedAt,
  });

  final int id;
  final String receiptNo;
  final String receiptType;
  final String tender;
  final String amountTendered;
  final String amountApplied;
  final String withholdingApplied;
  final String changeAmount;
  final String balanceDueAfter;
  final String? referenceNo;

  /// `posted`, or `refund` for a reversal.
  final String status;
  final DateTime receivedAt;

  String get tenderLabel =>
      CollectionTender.values
          .where((t) => t.wire == tender)
          .firstOrNull
          ?.label ??
      tender.replaceAll('_', ' ');

  String get receiptLabel => switch (receiptType) {
    'official_receipt' => 'Official receipt',
    'collection_receipt' => 'Collection receipt',
    _ => 'Receipt',
  };
}

CollectionEntry parseCollectionEntry(Object? json) {
  if (json is! Map || json['id'] is! int) throw const MalformedCollection();
  String money(String key) {
    final value = json[key];
    if (value is String && isDecimalString(value)) return value;
    throw const MalformedCollection();
  }

  String text(String key) => json[key] is String ? json[key] as String : '';
  final received = DateTime.tryParse(
    text('receivedAt').isNotEmpty ? text('receivedAt') : text('createdAt'),
  );
  if (received == null) throw const MalformedCollection();
  return CollectionEntry(
    id: json['id'] as int,
    receiptNo: text('receiptNo'),
    receiptType: text('receiptType'),
    tender: text('tenderType'),
    amountTendered: money('amountTendered'),
    amountApplied: money('amountApplied'),
    withholdingApplied: money('withholdingApplied'),
    changeAmount: money('changeAmount'),
    balanceDueAfter: money('balanceDueAfter'),
    referenceNo: json['referenceNo'] is String
        ? json['referenceNo'] as String
        : null,
    status: text('status'),
    receivedAt: received,
  );
}

/// An invoice's collections in the order they were received (AC2), oldest
/// first, so each one's balance after reads down the list. Ties keep the
/// server's record order.
List<CollectionEntry> parseCollectionHistory(Object? body) {
  if (body is! List) throw const MalformedCollection();
  final entries = [for (final item in body) parseCollectionEntry(item)];
  entries.sort((a, b) {
    final byDate = a.receivedAt.compareTo(b.receivedAt);
    return byDate != 0 ? byDate : a.id.compareTo(b.id);
  });
  return entries;
}

/// The collection in [entries] that is the one [payload] sent without a
/// reference number, or `null`. Only for an API that drops the request key,
/// where nothing else tells the server it is the same collection. It must be
/// posted, without a reference, with the same tender and amounts, and either
/// not among [known] (those recorded before it was sent) or, when that is no
/// longer known, received at or after [since].
CollectionEntry? matchingCollection(
  List<CollectionEntry> entries,
  Map<String, Object?> payload, {
  Set<int>? known,
  required DateTime since,
}) {
  BigInt? cents(Object? value) =>
      scaledDecimal(value is String ? value : '0', moneyPlaces);
  return entries.where((entry) {
    return entry.status == 'posted' &&
        (entry.referenceNo ?? '').trim().isEmpty &&
        entry.tender == payload['tenderType'] &&
        cents(entry.amountTendered) == cents(payload['amountTendered']) &&
        cents(entry.amountApplied) == cents(payload['amountApplied']) &&
        cents(entry.withholdingApplied) ==
            cents(payload['withholdingApplied']) &&
        (known != null
            ? !known.contains(entry.id)
            : !entry.receivedAt.isBefore(since));
  }).firstOrNull;
}

class CollectionRepository {
  CollectionRepository(this._dio);

  final Dio _dio;

  /// The invoice and its recorded collections, never from a cache (AC2).
  Future<CollectionSource> source(int invoiceId) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.salesInvoices}/$invoiceId',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseCollectionSource(response.data);
  }

  /// `payments.list` for one invoice (COL-2), never from a cache.
  Future<List<CollectionEntry>> history(int invoiceId) async {
    final response = await _dio.get<Object?>(
      ApiConstants.collections,
      queryParameters: {'salesInvoiceId': '$invoiceId'},
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseCollectionHistory(response.data);
  }

  /// [history] with the server's clock at that answer (`Date`), or `null`
  /// when it names none.
  Future<({List<CollectionEntry> entries, DateTime? serverTime})> historyNow(
    int invoiceId,
  ) async {
    final response = await _dio.get<Object?>(
      ApiConstants.collections,
      queryParameters: {'salesInvoiceId': '$invoiceId'},
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    DateTime? serverTime;
    try {
      serverTime = HttpDate.parse(response.headers.value('date') ?? '');
    } on Exception {
      serverTime = null;
    }
    return (
      entries: parseCollectionHistory(response.data),
      serverTime: serverTime,
    );
  }

  /// `payments.get` (COL-2): one collection's receipt facts, fresh.
  Future<CollectionEntry> entry(int paymentId) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.collections}/$paymentId',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseCollectionEntry(response.data);
  }

  /// [resend] `false` sends it once: a lost answer is not sent again here.
  Future<CollectionReceipt> record(
    Map<String, Object?> payload,
    String key, {
    bool resend = true,
  }) async {
    Future<Response<Object?>> post(Options options) => _dio.post<Object?>(
      ApiConstants.collections,
      data: payload,
      options: options,
    );
    final response = resend
        ? await sendWrite(WriteOperation.collectionRecord, post, key: key)
        : await post(writeOptions(WriteOperation.collectionRecord, key));
    return parseCollectionReceipt(response.data);
  }
}

@riverpod
CollectionRepository collectionRepository(Ref ref) =>
    CollectionRepository(ref.watch(dioProvider));
