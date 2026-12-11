import 'package:dio/dio.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/refund_request.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'refund_request_provider.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

Future<void> _requireRefunds(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null ||
      access == null ||
      !access.can(Capability.creditRefundManage)) {
    throw const CreditsNotGranted();
  }
}

/// The server's refund caps for one posted memo (AC1), always fresh.
@Riverpod(retry: _noRetry)
Future<RefundCap> refundCap(Ref ref, int invoiceId, String returnNo) async {
  await _requireRefunds(ref);
  return ref.read(refundRequestRepositoryProvider).cap(invoiceId, returnNo);
}

/// The source invoice, for its outstanding balance (AC4), always fresh.
@Riverpod(retry: _noRetry)
Future<InvoiceDetail> refundSourceInvoice(Ref ref, int invoiceId) async {
  await _requireRefunds(ref);
  return ref.read(invoiceDocumentsRepositoryProvider).invoice(invoiceId);
}

enum RefundRequestPhase { editing, sending, requested, unknown, refused }

enum RefundRequestFailure {
  denied(
    'Your account can’t request refunds for this invoice in this workspace.',
  ),
  refused(
    'The server refused this refund: it is more than can be refunded, or the '
    'memo already has a refund. The maximum has been refreshed.',
  ),
  paused('Checking your session and workspace. Try again when it finishes.'),
  notSaved(
    'The request could not be saved on this phone, so it was not sent. Try '
    'again.',
  );

  const RefundRequestFailure(this.message);
  final String message;
}

const refundUnknownMessage =
    'No answer from the server, so this refund may or may not exist. Try '
    'again sends the same request, which the server records once.';

class RefundRequestState {
  const RefundRequestState({
    this.phase = RefundRequestPhase.editing,
    this.refund,
    this.failure,
  });

  final RefundRequestPhase phase;
  final CreditRefund? refund;
  final RefundRequestFailure? failure;

  bool get sending => phase == RefundRequestPhase.sending;
  bool get locked =>
      phase == RefundRequestPhase.sending ||
      phase == RefundRequestPhase.unknown;
}

/// Sends one refund request for [invoiceId] (AC3, RF-3): the
/// `operation_record` (UUID and exact payload) is saved first; its UUID is
/// the `requestId` and the `Idempotency-Key`. Starts over per workspace.
@riverpod
class RefundRequest extends _$RefundRequest {
  OperationRecord? _operation;
  CacheContext? _context;
  String? _returnNo;

  @override
  RefundRequestState build(int invoiceId) {
    ref.watch(currentWorkspaceProvider);
    _operation = null;
    _context = null;
    _returnNo = null;
    return const RefundRequestState();
  }

  Future<void> submit(RefundDraft draft) async {
    if (state.locked || draft.problems.isNotEmpty) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    state = const RefundRequestState(phase: RefundRequestPhase.sending);
    final context = CacheContext.of(workspace);
    final uuid = newIdempotencyKey();
    try {
      _operation = await ref
          .read(operationRecordStoreProvider)
          .begin(
            context,
            operation: WriteOperation.creditRefundRequest,
            payload: draft.payload(uuid),
            operationUuid: uuid,
          );
      _context = context;
      _returnNo = draft.memo.returnNo;
    } catch (_) {
      if (!ref.mounted) return;
      state = const RefundRequestState(
        phase: RefundRequestPhase.refused,
        failure: RefundRequestFailure.notSaved,
      );
      return;
    }
    if (!ref.mounted) return;
    await _dispatch();
  }

  Future<void> retry() async {
    if (state.phase != RefundRequestPhase.unknown || _operation == null) {
      return;
    }
    state = const RefundRequestState(phase: RefundRequestPhase.sending);
    await _dispatch();
  }

  Future<void> _dispatch() async {
    final records = ref.read(operationRecordStoreProvider);
    final operation = _operation!, context = _context!;
    final uuid = operation.operationUuid;
    final returnNo = _returnNo!;
    void refresh() => ref
      ..invalidate(invoiceCreditMemosProvider(invoiceId))
      ..invalidate(invoiceRefundsProvider(invoiceId))
      ..invalidate(refundCapProvider(invoiceId, returnNo))
      ..invalidate(refundSourceInvoiceProvider(invoiceId));

    Future<void> refused(RefundRequestFailure failure) async {
      await records.settle(context, uuid, OperationState.refused);
      if (!ref.mounted) return;
      _operation = null;
      refresh();
      state = RefundRequestState(
        phase: RefundRequestPhase.refused,
        failure: failure,
      );
    }

    Future<void> unknown() async {
      await records.settle(context, uuid, OperationState.unknown);
      if (!ref.mounted) return;
      ref
        ..invalidate(invoiceCreditMemosProvider(invoiceId))
        ..invalidate(invoiceRefundsProvider(invoiceId));
      state = const RefundRequestState(phase: RefundRequestPhase.unknown);
    }

    try {
      await records.markAttempt(context, uuid);
      final refund = await ref
          .read(refundRequestRepositoryProvider)
          .request(OperationRecordStore.payloadOf(operation), uuid);
      await records.settle(
        context,
        uuid,
        OperationState.confirmed,
        serverRecordId: '${refund.id}',
      );
      if (!ref.mounted) return;
      _operation = null;
      // Not the cap: this memo now has its refund, so the server would
      // refuse to read one for it again; the form closes.
      ref
        ..invalidate(invoiceCreditMemosProvider(invoiceId))
        ..invalidate(invoiceRefundsProvider(invoiceId))
        ..invalidate(refundSourceInvoiceProvider(invoiceId));
      state = RefundRequestState(
        phase: RefundRequestPhase.requested,
        refund: refund,
      );
    } on DioException catch (error) {
      if (!ref.mounted) return;
      if (error.error is WritesPaused) {
        return refused(RefundRequestFailure.paused);
      }
      final status = error.response?.statusCode;
      if (status == 403) return refused(RefundRequestFailure.denied);
      if (status != null &&
          status >= 400 &&
          status < 500 &&
          !const {408, 409, 429}.contains(status)) {
        return refused(RefundRequestFailure.refused);
      }
      return unknown();
    } on MalformedCreditHistory {
      if (!ref.mounted) return;
      return unknown();
    }
  }
}
