import 'dart:async';

import 'package:dio/dio.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'credit_request_provider.g.dart';

/// No automatic retry: a refused or failed load shows its state and Retry.
Duration? _noRetry(int retryCount, Object error) => null;

/// The invoice a credit is created from: its saved lines, fresh from
/// `salesInvoices.get` for the current workspace (AC1). Never cached.
/// Throws [CreditsNotGranted] without `credit.memo.request`.
@Riverpod(retry: _noRetry)
Future<InvoiceDetail> creditRequestSource(Ref ref, int invoiceId) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null ||
      access == null ||
      !access.can(Capability.creditMemoRequest)) {
    throw const CreditsNotGranted();
  }
  return ref.read(invoiceDocumentsRepositoryProvider).invoice(invoiceId);
}

/// Where a new credit memo is (RF-3, RON-406).
enum CreditRequestPhase {
  /// Looking for an earlier one on this invoice that never got an answer.
  restoring,

  /// Editing; nothing sent for this intent yet.
  editing,

  /// Saved on the phone and on its way; taps are ignored (P08).
  sending,

  /// The server answered with the posted memo.
  posted,

  /// No answer: it may or may not be posted. Only Try again sends it again,
  /// with the same UUID and payload.
  unknown,

  /// Refused; nothing was written. The histories are read again.
  refused,
}

/// Why a credit memo did not go through, when the server gave no reason of
/// its own ([creditRefusalReason]).
enum CreditRequestFailure {
  denied(
    'Your account can’t create credit memos for this invoice in this '
    'workspace.',
  ),
  refused(
    'The server refused this credit memo. Check the remaining quantity and '
    'credit, then try again.',
  ),
  paused('Checking your session and workspace. Try again when it finishes.'),
  notSaved(
    'The credit memo could not be saved on this phone, so it was not sent. '
    'Try again.',
  );

  const CreditRequestFailure(this.message);
  final String message;
}

/// The web's words for a lost answer.
const creditUnknownMessage =
    'We could not confirm whether the credit memo was posted. Try again: the '
    'same credit memo is sent, so it is never posted twice.';

class CreditRequestState {
  const CreditRequestState({
    this.phase = CreditRequestPhase.editing,
    this.memo,
    this.error,
    this.pending,
  });

  final CreditRequestPhase phase;
  final CreditMemo? memo;

  /// What to tell the user about a refused or unconfirmed memo.
  final String? error;

  /// What was sent and is not settled yet; the form shows it, locked.
  final Map<String, Object?>? pending;

  bool get sending => phase == CreditRequestPhase.sending;

  /// The form is fixed while the memo is on its way or its outcome is
  /// unknown: a changed form would be a new intent (P09).
  bool get locked => const {
    CreditRequestPhase.restoring,
    CreditRequestPhase.sending,
    CreditRequestPhase.unknown,
  }.contains(phase);
}

/// Creates and posts one credit memo on [invoiceId] (RON-406): the
/// `operation_record` (UUID and the exact payload) is saved first, then
/// `invoiceCredits.issueCreditMemo` is sent with that UUID as `requestId`
/// and `Idempotency-Key`. One left without an answer is picked up again when
/// the form reopens. Starts over for every workspace (P03).
@riverpod
class CreditRequest extends _$CreditRequest {
  OperationRecord? _operation;
  CacheContext? _context;

  @override
  CreditRequestState build(int invoiceId) {
    final workspace = ref.watch(currentWorkspaceProvider);
    final context = workspace == null ? null : CacheContext.of(workspace);
    _operation = null;
    _context = context;
    if (context == null) return const CreditRequestState();
    unawaited(Future.microtask(() => _restore(context)));
    return const CreditRequestState(phase: CreditRequestPhase.restoring);
  }

  Future<void> _restore(CacheContext context) async {
    if (!ref.mounted) return;
    OperationRecord? open;
    try {
      final records = await ref
          .read(operationRecordStoreProvider)
          .unresolved(context, WriteOperation.creditMemoIssue);
      open = records
          .where(
            (record) =>
                OperationRecordStore.payloadOf(record)['salesInvoiceId'] ==
                invoiceId,
          )
          .firstOrNull;
    } catch (_) {
      // Unreadable storage also refuses the save that comes before sending.
    }
    if (!ref.mounted ||
        !identical(context, _context) ||
        state.phase != CreditRequestPhase.restoring) {
      return;
    }
    _operation = open;
    state = open == null ? const CreditRequestState() : _unknown(open);
  }

  CreditRequestState _unknown(
    OperationRecord operation, [
    String error = creditUnknownMessage,
  ]) => CreditRequestState(
    phase: CreditRequestPhase.unknown,
    error: error,
    pending: OperationRecordStore.payloadOf(operation),
  );

  /// Saves and sends [draft]. A tap while one is on its way, or while the
  /// last outcome is unknown, does nothing.
  Future<void> submit(CreditDraft draft) async {
    final context = _context;
    if (state.locked || draft.problems.isNotEmpty || context == null) return;
    state = const CreditRequestState(phase: CreditRequestPhase.sending);
    final uuid = newIdempotencyKey();
    final OperationRecord operation;
    try {
      operation = await ref
          .read(operationRecordStoreProvider)
          .begin(
            context,
            operation: WriteOperation.creditMemoIssue,
            payload: draft.payload(uuid),
            operationUuid: uuid,
          );
    } catch (_) {
      if (!ref.mounted) return;
      state = CreditRequestState(
        phase: CreditRequestPhase.refused,
        error: CreditRequestFailure.notSaved.message,
      );
      return;
    }
    if (!ref.mounted) return;
    _operation = operation;
    await _dispatch(operation, context, again: false);
  }

  /// After an unknown outcome: the same operation again, with the same UUID
  /// and the stored payload. Only the user's tap does this.
  Future<void> retry() async {
    final operation = _operation, context = _context;
    if (state.phase != CreditRequestPhase.unknown ||
        operation == null ||
        context == null) {
      return;
    }
    state = CreditRequestState(
      phase: CreditRequestPhase.sending,
      pending: state.pending,
    );
    await _dispatch(operation, context, again: true);
  }

  /// [again]: an earlier send of this operation got no answer. Then only the
  /// server's verdict on the request itself (400 or 422) proves that nothing
  /// was posted; a refusal at the door says nothing about the first send.
  Future<void> _dispatch(
    OperationRecord operation,
    CacheContext context, {
    required bool again,
  }) async {
    final records = ref.read(operationRecordStoreProvider);
    final repository = ref.read(creditRequestRepositoryProvider);
    final uuid = operation.operationUuid;
    void refreshHistories() => ref
      ..invalidate(creditMemoRegisterProvider)
      ..invalidate(creditMemoSourceProvider(invoiceId))
      ..invalidate(invoiceCreditMemosProvider(invoiceId))
      ..invalidate(invoiceRefundsProvider(invoiceId));

    Future<void> refused(String error) async {
      await records.settle(context, uuid, OperationState.refused);
      if (!ref.mounted) return;
      _operation = null;
      refreshHistories();
      state = CreditRequestState(
        phase: CreditRequestPhase.refused,
        error: error,
      );
    }

    Future<void> unknown([String error = creditUnknownMessage]) async {
      await records.settle(context, uuid, OperationState.unknown);
      if (!ref.mounted) return;
      refreshHistories();
      state = _unknown(operation, error);
    }

    Future<void> turnedAway(CreditRequestFailure failure) =>
        again ? unknown(failure.message) : refused(failure.message);

    try {
      await records.markAttempt(context, uuid);
      final memo = await repository.issue(
        OperationRecordStore.payloadOf(operation),
        uuid,
      );
      if (!memo.posted) throw const MalformedCreditHistory();
      await records.settle(
        context,
        uuid,
        OperationState.confirmed,
        serverRecordId: '${memo.id}',
      );
      if (!ref.mounted) return;
      _operation = null;
      refreshHistories();
      state = CreditRequestState(phase: CreditRequestPhase.posted, memo: memo);
    } on DioException catch (error) {
      // Stopped on the phone (WSP-4): this send reached nobody.
      if (error.error is WritesPaused) {
        return turnedAway(CreditRequestFailure.paused);
      }
      switch (error.response?.statusCode) {
        case 400 || 422:
          return refused(
            creditRefusalReason(error.response?.data) ??
                CreditRequestFailure.refused.message,
          );
        case 403:
          return turnedAway(CreditRequestFailure.denied);
        case 401 || 404:
          return again
              ? unknown()
              : refused(CreditRequestFailure.refused.message);
        default:
          return unknown();
      }
    } on MalformedCreditHistory {
      // Answered, but not with a posted memo: its outcome is not confirmed.
      return unknown();
    }
  }
}
