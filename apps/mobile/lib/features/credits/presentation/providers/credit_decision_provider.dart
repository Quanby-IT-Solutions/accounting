import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'credit_decision_provider.g.dart';

/// Approve or reject a pending credit memo (CRD-3).
enum CreditDecisionAction {
  approve(WriteOperation.creditMemoApprove, 'approve', 'Credit memo approved.'),
  reject(
    WriteOperation.creditMemoReject,
    'reject',
    'Credit memo rejected. Its reserved value is released.',
  );

  const CreditDecisionAction(this.operation, this.path, this.doneMessage);
  final WriteOperation operation;
  final String path;
  final String doneMessage;
}

/// `invoiceCredits.approveCreditMemo` (`{id, notes}`: the server keeps the
/// approval reason in its audit entry) and `rejectCreditMemo` (`{id,
/// reason}`: stored on the memo). Each is a registered write with its key.
class CreditDecisionRepository {
  CreditDecisionRepository(this._dio);

  final Dio _dio;

  Future<CreditMemo> decide(
    CreditDecisionAction action,
    int memoId,
    String reason,
    String key,
  ) async {
    final response = await sendWrite(
      action.operation,
      (options) => _dio.post<Object?>(
        '${ApiConstants.invoiceCredits}/$memoId/${action.path}',
        data: {
          'id': memoId,
          if (action == CreditDecisionAction.approve) 'notes': reason,
          if (action == CreditDecisionAction.reject) 'reason': reason,
        },
        options: options,
      ),
      key: key,
    );
    return parseCreditMemo(response.data);
  }
}

@riverpod
CreditDecisionRepository creditDecisionRepository(Ref ref) =>
    CreditDecisionRepository(ref.watch(dioProvider));

enum CreditDecisionPhase { idle, sending, done, unknown, refused }

/// Why a decision did not go through, by status and type only.
enum CreditDecisionFailure {
  denied(
    'Your account can’t approve or reject credit memos for this invoice in '
    'this workspace.',
  ),
  refused(
    'The server refused this: the memo is already decided or posted, or its '
    'credit no longer fits what remains. The history has been refreshed.',
  ),
  paused('Checking your session and workspace. Try again when it finishes.'),
  unknown(
    'No answer from the server, so this may or may not have been recorded. '
    'Try again sends the same decision, which the server records once.',
  );

  const CreditDecisionFailure(this.message);
  final String message;
}

class CreditDecisionState {
  const CreditDecisionState({
    this.phase = CreditDecisionPhase.idle,
    this.action,
    this.reason,
    this.failure,
  });

  final CreditDecisionPhase phase;
  final CreditDecisionAction? action;

  /// The reason of the last decision, kept while its outcome is unknown so
  /// Try again sends exactly the same request.
  final String? reason;
  final CreditDecisionFailure? failure;

  bool get sending => phase == CreditDecisionPhase.sending;
}

/// One memo's approve or reject (CRD-3 AC1, AC2). One key per intent: kept
/// until the server answers, so Try again after an unknown outcome is the
/// same intent (P08, P09). Starts over for every workspace (P03).
@riverpod
class CreditDecision extends _$CreditDecision {
  String? _key;

  @override
  CreditDecisionState build(int invoiceId, int memoId) {
    ref.watch(currentWorkspaceProvider);
    _key = null;
    return const CreditDecisionState();
  }

  Future<void> decide(CreditDecisionAction action, String reason) async {
    final trimmed = reason.trim();
    if (state.sending || trimmed.isEmpty) return;
    final sameIntent =
        state.phase == CreditDecisionPhase.unknown &&
        state.action == action &&
        state.reason == trimmed;
    final key = sameIntent && _key != null ? _key! : newIdempotencyKey();
    _key = key;
    state = CreditDecisionState(
      phase: CreditDecisionPhase.sending,
      action: action,
      reason: trimmed,
    );
    void refresh() => ref
      ..invalidate(creditMemoRegisterProvider)
      ..invalidate(invoiceCreditMemosProvider(invoiceId))
      ..invalidate(invoiceRefundsProvider(invoiceId));
    void end(CreditDecisionPhase phase, [CreditDecisionFailure? failure]) {
      if (phase != CreditDecisionPhase.unknown) _key = null;
      state = CreditDecisionState(
        phase: phase,
        action: action,
        reason: trimmed,
        failure: failure,
      );
      refresh();
    }

    try {
      await ref
          .read(creditDecisionRepositoryProvider)
          .decide(action, memoId, trimmed, key);
      if (!ref.mounted) return;
      end(CreditDecisionPhase.done);
    } on DioException catch (error) {
      if (!ref.mounted) return;
      if (error.error is WritesPaused) {
        return end(CreditDecisionPhase.refused, CreditDecisionFailure.paused);
      }
      final status = error.response?.statusCode;
      if (status == 403) {
        return end(CreditDecisionPhase.refused, CreditDecisionFailure.denied);
      }
      if (status != null &&
          status >= 400 &&
          status < 500 &&
          !const {408, 409, 429}.contains(status)) {
        return end(CreditDecisionPhase.refused, CreditDecisionFailure.refused);
      }
      end(CreditDecisionPhase.unknown, CreditDecisionFailure.unknown);
    } on MalformedCreditHistory {
      if (!ref.mounted) return;
      end(CreditDecisionPhase.unknown, CreditDecisionFailure.unknown);
    }
  }
}
