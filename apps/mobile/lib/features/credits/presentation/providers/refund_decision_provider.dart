import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'refund_decision_provider.g.dart';

/// Approve or reject a linked refund (CRD-6).
enum RefundDecisionAction {
  approve(WriteOperation.creditRefundApprove, 'approve', 'Refund approved.'),
  reject(
    WriteOperation.creditRefundReject,
    'reject',
    'Refund rejected. Its credit memo can take a refund again.',
  );

  const RefundDecisionAction(this.operation, this.path, this.doneMessage);
  final WriteOperation operation;
  final String path;
  final String doneMessage;
}

/// Whether [refund] can be approved: pending, so waiting for a decision.
bool canApproveRefund(CreditRefund refund) =>
    !refund.posted && refund.status == CreditStatus.pending;

/// Whether [refund] can be rejected: not posted and not already rejected
/// (the server also rejects an approved refund).
bool canRejectRefund(CreditRefund refund) =>
    !refund.posted &&
    (refund.status == CreditStatus.pending ||
        refund.status == CreditStatus.approved);

/// Whether [refund] can be posted: approved and not posted yet.
bool canPostRefund(CreditRefund refund) =>
    !refund.posted && refund.status == CreditStatus.approved;

/// `invoiceCredits.approveRefund` (`{id, notes}`, the reason kept in the
/// server's audit entry), `rejectRefund` (`{id, reason}`, stored on the
/// refund) and `postRefund` (`{id}`), each a registered write with its key.
class RefundActionsRepository {
  RefundActionsRepository(this._dio);

  final Dio _dio;

  Future<CreditRefund> decide(
    RefundDecisionAction action,
    int refundId,
    String reason,
    String key,
  ) async {
    final response = await sendWrite(
      action.operation,
      (options) => _dio.post<Object?>(
        '${ApiConstants.invoiceCredits}/refunds/$refundId/${action.path}',
        data: {
          'id': refundId,
          if (action == RefundDecisionAction.approve) 'notes': reason,
          if (action == RefundDecisionAction.reject) 'reason': reason,
        },
        options: options,
      ),
      key: key,
    );
    return parseCreditRefund(response.data);
  }

  Future<CreditRefund> post(Map<String, Object?> payload, String key) async {
    final response = await sendWrite(
      WriteOperation.creditRefundPost,
      (options) => _dio.post<Object?>(
        '${ApiConstants.invoiceCredits}/refunds/${payload['id']}/post',
        data: payload,
        options: options,
      ),
      key: key,
    );
    return parseCreditRefund(response.data);
  }
}

@riverpod
RefundActionsRepository refundActionsRepository(Ref ref) =>
    RefundActionsRepository(ref.watch(dioProvider));

enum RefundDecisionPhase { idle, sending, done, unknown, refused }

/// Why a decision did not go through, by status and type only.
enum RefundDecisionFailure {
  denied(
    'Your account can’t approve or reject refunds for this invoice in this '
    'workspace.',
  ),
  refused(
    'The server refused this: the refund is already decided or posted. The '
    'history has been refreshed.',
  ),
  paused('Checking your session and workspace. Try again when it finishes.'),
  unknown(
    'No answer from the server, so this may or may not have been recorded. '
    'Try again sends the same decision, which the server records once.',
  );

  const RefundDecisionFailure(this.message);
  final String message;
}

class RefundDecisionState {
  const RefundDecisionState({
    this.phase = RefundDecisionPhase.idle,
    this.action,
    this.reason,
    this.failure,
  });

  final RefundDecisionPhase phase;
  final RefundDecisionAction? action;

  /// Kept while the outcome is unknown, so Try again is the same request.
  final String? reason;
  final RefundDecisionFailure? failure;

  bool get sending => phase == RefundDecisionPhase.sending;
}

/// One refund's approve or reject (CRD-6 AC1, AC2). One key per intent, kept
/// until the server answers, so Try again after an unknown outcome is the
/// same intent (P08, P09). Starts over for every workspace (P03).
@riverpod
class RefundDecision extends _$RefundDecision {
  String? _key;

  @override
  RefundDecisionState build(int invoiceId, int refundId) {
    ref.watch(currentWorkspaceProvider);
    _key = null;
    return const RefundDecisionState();
  }

  Future<void> decide(RefundDecisionAction action, String reason) async {
    final trimmed = reason.trim();
    if (state.sending || trimmed.isEmpty) return;
    final sameIntent =
        state.phase == RefundDecisionPhase.unknown &&
        state.action == action &&
        state.reason == trimmed;
    final key = sameIntent && _key != null ? _key! : newIdempotencyKey();
    _key = key;
    state = RefundDecisionState(
      phase: RefundDecisionPhase.sending,
      action: action,
      reason: trimmed,
    );
    void end(RefundDecisionPhase phase, [RefundDecisionFailure? failure]) {
      if (phase != RefundDecisionPhase.unknown) _key = null;
      state = RefundDecisionState(
        phase: phase,
        action: action,
        reason: trimmed,
        failure: failure,
      );
      ref
        ..invalidate(invoiceCreditMemosProvider(invoiceId))
        ..invalidate(invoiceRefundsProvider(invoiceId));
    }

    try {
      await ref
          .read(refundActionsRepositoryProvider)
          .decide(action, refundId, trimmed, key);
      if (!ref.mounted) return;
      end(RefundDecisionPhase.done);
    } on DioException catch (error) {
      if (!ref.mounted) return;
      if (error.error is WritesPaused) {
        return end(RefundDecisionPhase.refused, RefundDecisionFailure.paused);
      }
      final status = error.response?.statusCode;
      if (status == 403) {
        return end(RefundDecisionPhase.refused, RefundDecisionFailure.denied);
      }
      if (_refusal(status)) {
        return end(RefundDecisionPhase.refused, RefundDecisionFailure.refused);
      }
      end(RefundDecisionPhase.unknown, RefundDecisionFailure.unknown);
    } on MalformedCreditHistory {
      if (!ref.mounted) return;
      end(RefundDecisionPhase.unknown, RefundDecisionFailure.unknown);
    }
  }
}

bool _refusal(int? status) =>
    status != null &&
    status >= 400 &&
    status < 500 &&
    !const {408, 409, 429}.contains(status);

enum RefundPostPhase {
  idle,

  /// Saved on the phone and on its way, or checking the history first.
  sending,

  /// The server answered `posted` (or the refreshed history shows it).
  posted,

  /// No answer and the history does not show it posted: Try again re-reads
  /// the history first, then resends the same UUID and payload.
  unknown,

  /// Refused; nothing was posted.
  refused,
}

enum RefundPostFailure {
  denied('Your account can’t post refunds for this invoice in this workspace.'),
  refused(
    'The server refused to post this refund: it is no longer approved, or it '
    'is more than can be refunded now. The history has been refreshed.',
  ),
  paused('Checking your session and workspace. Try again when it finishes.'),
  notSaved(
    'The post could not be saved on this phone, so it was not sent. Try '
    'again.',
  ),
  unknown(
    'No answer from the server, and the history does not show this refund '
    'posted yet. Try again checks the history first, then sends the same '
    'post, which the server records once.',
  );

  const RefundPostFailure(this.message);
  final String message;
}

class RefundPostState {
  const RefundPostState({
    this.phase = RefundPostPhase.idle,
    this.refund,
    this.failure,
  });

  final RefundPostPhase phase;
  final CreditRefund? refund;
  final RefundPostFailure? failure;

  bool get sending => phase == RefundPostPhase.sending;
}

/// Posts one approved refund exactly once (CRD-6 AC1, AC3, RF-3): the
/// `operation_record` (UUID and payload `{id}`) is saved first and its UUID
/// is the `Idempotency-Key`. A lost answer is never resent on its own: the
/// refund history is re-read first. Starts over for every workspace (P03).
@riverpod
class RefundPost extends _$RefundPost {
  OperationRecord? _operation;
  CacheContext? _context;

  @override
  RefundPostState build(int invoiceId, int refundId) {
    ref.watch(currentWorkspaceProvider);
    _operation = null;
    _context = null;
    return const RefundPostState();
  }

  Future<void> post() async {
    if (state.sending || state.phase == RefundPostPhase.unknown) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    state = const RefundPostState(phase: RefundPostPhase.sending);
    final context = CacheContext.of(workspace);
    try {
      _operation = await ref
          .read(operationRecordStoreProvider)
          .begin(
            context,
            operation: WriteOperation.creditRefundPost,
            payload: {'id': refundId},
          );
      _context = context;
    } catch (_) {
      if (!ref.mounted) return;
      state = const RefundPostState(
        phase: RefundPostPhase.refused,
        failure: RefundPostFailure.notSaved,
      );
      return;
    }
    if (!ref.mounted) return;
    await _dispatch();
  }

  /// After an unknown outcome: re-read the history first; send the same UUID
  /// and payload again only if the refund is still not posted (AC3).
  Future<void> retry() async {
    if (state.phase != RefundPostPhase.unknown || _operation == null) return;
    state = const RefundPostState(phase: RefundPostPhase.sending);
    if (await _postedOnServer()) return;
    if (!ref.mounted) return;
    await _dispatch();
  }

  void _refresh() => ref
    ..invalidate(invoiceCreditMemosProvider(invoiceId))
    ..invalidate(invoiceRefundsProvider(invoiceId));

  /// Re-reads the refund history; settles the operation as confirmed when the
  /// refund is posted there. `false` when not posted or the read failed.
  Future<bool> _postedOnServer() async {
    _refresh();
    try {
      final refunds = await ref.read(invoiceRefundsProvider(invoiceId).future);
      final refund = refunds.where((r) => r.id == refundId).firstOrNull;
      if (refund == null || !refund.posted) return false;
      await ref
          .read(operationRecordStoreProvider)
          .settle(
            _context!,
            _operation!.operationUuid,
            OperationState.confirmed,
            serverRecordId: '${refund.id}',
          );
      if (!ref.mounted) return true;
      _operation = null;
      state = RefundPostState(phase: RefundPostPhase.posted, refund: refund);
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> _dispatch() async {
    final records = ref.read(operationRecordStoreProvider);
    final operation = _operation!, context = _context!;
    final uuid = operation.operationUuid;

    Future<void> refused(RefundPostFailure failure) async {
      await records.settle(context, uuid, OperationState.refused);
      if (!ref.mounted) return;
      _operation = null;
      _refresh();
      state = RefundPostState(phase: RefundPostPhase.refused, failure: failure);
    }

    Future<void> unknown() async {
      await records.settle(context, uuid, OperationState.unknown);
      if (!ref.mounted) return;
      // AC3: refresh first; the post may have gone through.
      if (await _postedOnServer()) return;
      if (!ref.mounted) return;
      state = const RefundPostState(
        phase: RefundPostPhase.unknown,
        failure: RefundPostFailure.unknown,
      );
    }

    try {
      await records.markAttempt(context, uuid);
      final refund = await ref
          .read(refundActionsRepositoryProvider)
          .post(OperationRecordStore.payloadOf(operation), uuid);
      if (!refund.posted) throw const MalformedCreditHistory();
      await records.settle(
        context,
        uuid,
        OperationState.confirmed,
        serverRecordId: '${refund.id}',
      );
      if (!ref.mounted) return;
      _operation = null;
      _refresh();
      state = RefundPostState(phase: RefundPostPhase.posted, refund: refund);
    } on DioException catch (error) {
      if (!ref.mounted) return;
      if (error.error is WritesPaused) return refused(RefundPostFailure.paused);
      final status = error.response?.statusCode;
      if (status == 403) return refused(RefundPostFailure.denied);
      if (_refusal(status)) return refused(RefundPostFailure.refused);
      return unknown();
    } on MalformedCreditHistory {
      if (!ref.mounted) return;
      return unknown();
    }
  }
}
