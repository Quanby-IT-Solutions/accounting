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

/// The invoice a credit is requested from: its saved lines, fresh from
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

/// Where a request is (RF-3).
enum CreditRequestPhase {
  /// Editing; nothing sent for this intent yet.
  editing,

  /// Saved on the phone and on its way; taps are ignored (P08).
  sending,

  /// The server answered with the memo.
  requested,

  /// No answer, even after the one automatic resend: it may or may not
  /// exist. Only Try again sends it again, with the same UUID and payload.
  unknown,

  /// Refused; nothing was written. The histories are read again.
  refused,
}

/// Why a request was refused, by status and type only (never server text).
enum CreditRequestFailure {
  denied(
    'Your account can’t request credit memos for this invoice in this '
    'workspace.',
  ),
  refused(
    'The server refused this credit: it is more than remains, does not '
    'fit the line, or the history changed. The remaining values have been '
    'refreshed; check them and try again.',
  ),
  paused('Checking your session and workspace. Try again when it finishes.'),
  notSaved(
    'The request could not be saved on this phone, so it was not sent. Try '
    'again.',
  );

  const CreditRequestFailure(this.message);
  final String message;
}

const creditUnknownMessage =
    'No answer from the server, so this request may or may not exist. Try '
    'again sends the same request, which the server records once.';

class CreditRequestState {
  const CreditRequestState({
    this.phase = CreditRequestPhase.editing,
    this.memo,
    this.failure,
  });

  final CreditRequestPhase phase;
  final CreditMemo? memo;
  final CreditRequestFailure? failure;

  bool get sending => phase == CreditRequestPhase.sending;

  /// The form is fixed while a request is on its way or its outcome is
  /// unknown: a changed form would be a new intent (P09).
  bool get locked =>
      phase == CreditRequestPhase.sending ||
      phase == CreditRequestPhase.unknown;
}

/// Sends one credit memo request for [invoiceId] (AC3): the
/// `operation_record` (UUID and the exact payload) is saved first, then
/// `invoiceCredits.requestCreditMemo` is sent with that UUID as `requestId`
/// and `Idempotency-Key`. Starts over for every workspace (P03).
@riverpod
class CreditRequest extends _$CreditRequest {
  OperationRecord? _operation;
  CacheContext? _context;

  @override
  CreditRequestState build(int invoiceId) {
    ref.watch(currentWorkspaceProvider);
    _operation = null;
    _context = null;
    return const CreditRequestState();
  }

  /// Saves and sends [draft]. A tap while one is on its way, or while the
  /// last outcome is unknown, does nothing.
  Future<void> submit(CreditDraft draft) async {
    if (state.locked || draft.problems.isNotEmpty) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    state = const CreditRequestState(phase: CreditRequestPhase.sending);
    final context = CacheContext.of(workspace);
    final uuid = newIdempotencyKey();
    final OperationRecord operation;
    try {
      operation = await ref
          .read(operationRecordStoreProvider)
          .begin(
            context,
            operation: WriteOperation.creditMemoRequest,
            payload: draft.payload(uuid),
            operationUuid: uuid,
          );
    } catch (_) {
      if (!ref.mounted) return;
      state = const CreditRequestState(
        phase: CreditRequestPhase.refused,
        failure: CreditRequestFailure.notSaved,
      );
      return;
    }
    if (!ref.mounted) return;
    _operation = operation;
    _context = context;
    await _dispatch();
  }

  /// After an unknown outcome: the same operation again, with the same UUID
  /// and the stored payload. Only the user's tap does this.
  Future<void> retry() async {
    if (state.phase != CreditRequestPhase.unknown || _operation == null) {
      return;
    }
    state = const CreditRequestState(phase: CreditRequestPhase.sending);
    await _dispatch();
  }

  Future<void> _dispatch() async {
    final operation = _operation!, context = _context!;
    final records = ref.read(operationRecordStoreProvider);
    final uuid = operation.operationUuid;
    void refreshHistories() => ref
      ..invalidate(creditMemoRegisterProvider)
      ..invalidate(invoiceCreditMemosProvider(invoiceId))
      ..invalidate(invoiceRefundsProvider(invoiceId));

    Future<void> refused(CreditRequestFailure failure) async {
      await records.settle(context, uuid, OperationState.refused);
      if (!ref.mounted) return;
      _operation = null;
      _context = null;
      refreshHistories();
      state = CreditRequestState(
        phase: CreditRequestPhase.refused,
        failure: failure,
      );
    }

    Future<void> unknown() async {
      await records.settle(context, uuid, OperationState.unknown);
      if (!ref.mounted) return;
      refreshHistories();
      state = const CreditRequestState(phase: CreditRequestPhase.unknown);
    }

    try {
      await records.markAttempt(context, uuid);
      final memo = await ref
          .read(creditRequestRepositoryProvider)
          .request(OperationRecordStore.payloadOf(operation), uuid);
      await records.settle(
        context,
        uuid,
        OperationState.confirmed,
        serverRecordId: '${memo.id}',
      );
      if (!ref.mounted) return;
      _operation = null;
      _context = null;
      refreshHistories();
      state = CreditRequestState(
        phase: CreditRequestPhase.requested,
        memo: memo,
      );
    } on DioException catch (error) {
      if (error.error is WritesPaused) {
        // Refused on the phone before sending (WSP-4): nothing reached the
        // server, so this intent ends here.
        return refused(CreditRequestFailure.paused);
      }
      final status = error.response?.statusCode;
      if (status == 403) return refused(CreditRequestFailure.denied);
      // 409 under this key means it is still being processed (the stored
      // payload never changes for a key), so its outcome is unknown.
      if (status != null &&
          status >= 400 &&
          status < 500 &&
          !const {408, 409, 429}.contains(status)) {
        return refused(CreditRequestFailure.refused);
      }
      return unknown();
    } on MalformedCreditHistory {
      // Answered, but not with a memo: its outcome is not confirmed.
      return unknown();
    }
  }
}
