import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/collections/data/collection.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'collection_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

class CollectionNotGranted implements Exception {
  const CollectionNotGranted();
}

/// The invoice and its recorded collections (AC2): loaded fresh from the
/// server every time, never from a cache. Without a connection it fails, so
/// nothing can be collected offline (AC4).
@Riverpod(retry: _noRetry)
Future<CollectionSource> collectionSource(Ref ref, int invoiceId) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null ||
      access == null ||
      !access.can(Capability.collectionPaymentRecord)) {
    throw const CollectionNotGranted();
  }
  return ref.read(collectionRepositoryProvider).source(invoiceId);
}

enum CollectionPhase { editing, sending, recorded, unknown, refused }

enum CollectionFailure {
  denied(
    'Your account can’t take collections on this invoice in this '
    'workspace.',
  ),
  refused(
    'The server refused this collection: the amounts or the tender don’t '
    'fit this invoice any more. Its balance has been refreshed.',
  ),
  paused('Checking your session and workspace. Try again when it finishes.'),
  notSaved(
    'The collection could not be saved on this phone, so it was not sent. '
    'Try again.',
  );

  const CollectionFailure(this.message);
  final String message;
}

const collectionUnknownMessage =
    'No answer from the server, so this collection may or may not be '
    'recorded. Try again sends the same collection, which the server '
    'records once. No other collection can be entered on this invoice until '
    'it is settled.';

/// [collectionUnknownMessage] where the server can't recognise a resend.
const collectionCheckedUnknownMessage =
    'No answer from the server, so this collection may or may not be '
    'recorded. Try again first checks the invoice\u2019s collections, and '
    'sends it again only when it is not there. No other collection can be '
    'entered on this invoice until it is settled.';

/// Whether the API passes the `Idempotency-Key` on.
final idempotencyKeyForwardedProvider = Provider<bool>(
  (ref) => forwardsIdempotencyKey(ApiConstants.baseUrl),
);

class CollectionState {
  const CollectionState({
    this.phase = CollectionPhase.editing,
    this.receipt,
    this.failure,
    this.pending,
    this.checksFirst = false,
  });

  final CollectionPhase phase;
  final CollectionReceipt? receipt;
  final CollectionFailure? failure;

  /// The stored body of an unanswered collection, shown while it is
  /// reconciled.
  final Map<String, Object?>? pending;

  /// Try again reads the invoice's collections before it sends anything.
  final bool checksFirst;

  bool get sending => phase == CollectionPhase.sending;
  bool get locked =>
      phase == CollectionPhase.sending || phase == CollectionPhase.unknown;
}

/// Records one collection on [invoiceId] (AC3, RF-3): the `operation_record`
/// (UUID and exact payload) is saved first, and its UUID is the
/// `Idempotency-Key`. An unanswered collection, also one left from an
/// earlier visit, locks the form until Try again settles it. Starts over per
/// workspace.
@riverpod
class Collection extends _$Collection {
  OperationRecord? _operation;
  CacheContext? _context;

  /// The collections already recorded when this one was entered, or `null`
  /// after the screen was left.
  Set<int>? _known;

  /// Without a reference number, and without the key, the server would
  /// record a resend as a second collection.
  bool _mayRepeat(Map<String, Object?> payload) =>
      !ref.read(idempotencyKeyForwardedProvider) &&
      ((payload['referenceNo'] as String?) ?? '').trim().isEmpty;

  @override
  CollectionState build(int invoiceId) {
    ref.watch(currentWorkspaceProvider);
    _operation = null;
    _context = null;
    _known = null;
    return const CollectionState();
  }

  /// Picks up a collection on this invoice that never got an answer, so it
  /// is reconciled before another is entered (AC3).
  Future<void> restore() async {
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null || state.phase != CollectionPhase.editing) return;
    final context = CacheContext.of(workspace);
    final List<OperationRecord> open;
    try {
      open = await ref
          .read(operationRecordStoreProvider)
          .unresolved(context, WriteOperation.collectionRecord);
    } catch (_) {
      return;
    }
    if (!ref.mounted || state.phase != CollectionPhase.editing) return;
    for (final record in open) {
      final payload = OperationRecordStore.payloadOf(record);
      if (payload['salesInvoiceId'] == invoiceId) {
        _operation = record;
        _context = context;
        _known = null;
        state = CollectionState(
          phase: CollectionPhase.unknown,
          pending: payload,
          checksFirst: _mayRepeat(payload),
        );
        return;
      }
    }
  }

  Future<void> submit(CollectionDraft draft) async {
    if (state.locked || draft.problems.isNotEmpty) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    state = const CollectionState(phase: CollectionPhase.sending);
    final context = CacheContext.of(workspace);
    try {
      _operation = await ref
          .read(operationRecordStoreProvider)
          .begin(
            context,
            operation: WriteOperation.collectionRecord,
            payload: draft.payload(),
          );
      _context = context;
      _known = {for (final entry in draft.source.history) entry.id};
    } catch (_) {
      if (!ref.mounted) return;
      state = const CollectionState(
        phase: CollectionPhase.refused,
        failure: CollectionFailure.notSaved,
      );
      return;
    }
    if (!ref.mounted) return;
    await _dispatch();
  }

  Future<void> retry() async {
    if (state.phase != CollectionPhase.unknown || _operation == null) return;
    final pending = state.pending;
    state = CollectionState(phase: CollectionPhase.sending, pending: pending);
    final payload = OperationRecordStore.payloadOf(_operation!);
    if (_mayRepeat(payload) && await _settledFromHistory(payload)) return;
    if (!ref.mounted) return;
    await _dispatch();
  }

  /// Looks for the unanswered collection among the invoice's recorded ones.
  /// `true` when there is nothing to send: it is there and now settled, or
  /// the check got no usable answer and it stays unknown.
  Future<bool> _settledFromHistory(Map<String, Object?> payload) async {
    final records = ref.read(operationRecordStoreProvider);
    final operation = _operation!, context = _context!;
    final CollectionEntry? found;
    try {
      final answer = await ref
          .read(collectionRepositoryProvider)
          .historyNow(invoiceId);
      // The record's time is the phone's; move it to the server's clock,
      // with room for its whole-second rounding.
      final skew =
          answer.serverTime?.difference(DateTime.now()) ?? Duration.zero;
      found = matchingCollection(
        answer.entries,
        payload,
        known: _known,
        since: operation.createdAt.add(skew - const Duration(minutes: 2)),
      );
    } catch (_) {
      if (ref.mounted) {
        state = CollectionState(
          phase: CollectionPhase.unknown,
          pending: payload,
          checksFirst: true,
        );
      }
      return true;
    }
    if (found == null) return false;
    await records.settle(
      context,
      operation.operationUuid,
      OperationState.confirmed,
      serverRecordId: '${found.id}',
    );
    if (!ref.mounted) return true;
    _operation = null;
    ref
      ..invalidate(collectionSourceProvider(invoiceId))
      ..invalidate(invoiceDetailProvider(invoiceId));
    state = CollectionState(
      phase: CollectionPhase.recorded,
      receipt: CollectionReceipt(
        id: found.id,
        receiptNo: found.receiptNo,
        amountTendered: found.amountTendered,
        amountApplied: found.amountApplied,
        withholdingApplied: found.withholdingApplied,
        changeAmount: found.changeAmount,
        balanceDueAfter: found.balanceDueAfter,
      ),
    );
    return true;
  }

  Future<void> _dispatch() async {
    final records = ref.read(operationRecordStoreProvider);
    final operation = _operation!, context = _context!;
    final uuid = operation.operationUuid;
    final payload = OperationRecordStore.payloadOf(operation);
    void refresh() => ref
      ..invalidate(collectionSourceProvider(invoiceId))
      ..invalidate(invoiceDetailProvider(invoiceId));

    Future<void> refused(CollectionFailure failure) async {
      await records.settle(context, uuid, OperationState.refused);
      if (!ref.mounted) return;
      _operation = null;
      refresh();
      state = CollectionState(phase: CollectionPhase.refused, failure: failure);
    }

    Future<void> unknown() async {
      await records.settle(context, uuid, OperationState.unknown);
      if (!ref.mounted) return;
      refresh();
      state = CollectionState(
        phase: CollectionPhase.unknown,
        pending: payload,
        checksFirst: _mayRepeat(payload),
      );
    }

    try {
      await records.markAttempt(context, uuid);
      final receipt = await ref
          .read(collectionRepositoryProvider)
          .record(payload, uuid, resend: !_mayRepeat(payload));
      await records.settle(
        context,
        uuid,
        OperationState.confirmed,
        serverRecordId: '${receipt.id}',
      );
      if (!ref.mounted) return;
      _operation = null;
      refresh();
      state = CollectionState(
        phase: CollectionPhase.recorded,
        receipt: receipt,
      );
    } on DioException catch (error) {
      if (!ref.mounted) return;
      if (error.error is WritesPaused) {
        return refused(CollectionFailure.paused);
      }
      // A lost answer, also a dropped connection, may have reached the
      // server: it stays unknown and only the same key is sent again (RF-3).
      final status = error.response?.statusCode;
      if (status == 403) return refused(CollectionFailure.denied);
      if (status != null &&
          status >= 400 &&
          status < 500 &&
          !const {408, 409, 429}.contains(status)) {
        return refused(CollectionFailure.refused);
      }
      return unknown();
    } on MalformedCollection {
      if (!ref.mounted) return;
      return unknown();
    }
  }
}
