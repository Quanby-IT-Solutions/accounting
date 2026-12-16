import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/presentation/providers/credit_decision_provider.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'credit_post_provider.g.dart';

/// `invoiceCredits.postCreditMemo` (`POST /invoice-credits/{id}/post`), sent
/// as the registered write `credit.post` (never resent automatically).
class CreditPostRepository {
  CreditPostRepository(this._dio);

  final Dio _dio;

  Future<CreditMemo> post(Map<String, Object?> payload, String key) async {
    final response = await sendWrite(
      WriteOperation.creditMemoPost,
      (options) => _dio.post<Object?>(
        '${ApiConstants.invoiceCredits}/${payload['id']}/post',
        data: payload,
        options: options,
      ),
      key: key,
    );
    return parseCreditMemo(response.data);
  }
}

@riverpod
CreditPostRepository creditPostRepository(Ref ref) =>
    CreditPostRepository(ref.watch(dioProvider));

enum CreditPostPhase {
  idle,

  /// Saved on the phone and on its way, or checking the history first.
  sending,

  /// The server answered `posted` (or the refreshed history shows it).
  posted,

  /// No answer and the history does not show it posted yet: Try again
  /// re-reads the history first, then resends the same UUID and payload.
  unknown,

  /// Refused; nothing was posted.
  refused,
}

enum CreditPostFailure {
  denied(
    'Your account can’t post credit memos for this invoice in this '
    'workspace.',
  ),
  refused(
    'The server refused to post this memo: it was rejected, or its credit no '
    'longer fits the invoice. The history has been refreshed.',
  ),
  paused('Checking your session and workspace. Try again when it finishes.'),
  notSaved(
    'The post could not be saved on this phone, so it was not sent. Try '
    'again.',
  ),
  unknown(
    'No answer from the server, and the history does not show this memo '
    'posted yet. Try again checks the history first, then sends the same '
    'post, which the server records once.',
  );

  const CreditPostFailure(this.message);
  final String message;
}

class CreditPostState {
  const CreditPostState({
    this.phase = CreditPostPhase.idle,
    this.memo,
    this.failure,
  });

  final CreditPostPhase phase;
  final CreditMemo? memo;
  final CreditPostFailure? failure;

  bool get sending => phase == CreditPostPhase.sending;
}

/// Posts one unposted memo exactly once (CRD-4, RF-3). A pending one is
/// approved first, in the same step, as on the web (RON-406). The
/// `operation_record` (UUID and payload `{id}`) is saved first, and the
/// UUID is the `Idempotency-Key`. A lost answer is never resent on its own:
/// the histories are re-read first (AC2). Starts over for every workspace.
@riverpod
class CreditPost extends _$CreditPost {
  OperationRecord? _operation;
  CacheContext? _context;

  /// The approval's key while a pending memo is being posted; null once the
  /// server has answered it. A resend with it approves once.
  String? _approvalKey;

  @override
  CreditPostState build(int invoiceId, int memoId) {
    ref.watch(currentWorkspaceProvider);
    _operation = null;
    _context = null;
    _approvalKey = null;
    return const CreditPostState();
  }

  Future<void> post() async {
    if (state.sending || state.phase == CreditPostPhase.unknown) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    state = const CreditPostState(phase: CreditPostPhase.sending);
    final context = CacheContext.of(workspace);
    try {
      _operation = await ref
          .read(operationRecordStoreProvider)
          .begin(
            context,
            operation: WriteOperation.creditMemoPost,
            payload: {'id': memoId},
          );
      _context = context;
    } catch (_) {
      if (!ref.mounted) return;
      state = const CreditPostState(
        phase: CreditPostPhase.refused,
        failure: CreditPostFailure.notSaved,
      );
      return;
    }
    if (!ref.mounted) return;
    final memo = ref
        .read(invoiceCreditMemosProvider(invoiceId))
        .value
        ?.where((m) => m.id == memoId)
        .firstOrNull;
    _approvalKey = memo?.status == CreditStatus.pending
        ? newIdempotencyKey()
        : null;
    await _dispatch();
  }

  /// After an unknown outcome: re-read the histories first; send the same
  /// UUID and payload again only if the memo is still not posted.
  Future<void> retry() async {
    if (state.phase != CreditPostPhase.unknown || _operation == null) return;
    state = const CreditPostState(phase: CreditPostPhase.sending);
    if (await _postedOnServer()) return;
    if (!ref.mounted) return;
    await _dispatch();
  }

  /// Re-reads the memo history; settles the operation as confirmed when the
  /// memo is posted there. `false` when not posted or the read failed.
  Future<bool> _postedOnServer() async {
    ref
      ..invalidate(invoiceCreditMemosProvider(invoiceId))
      ..invalidate(invoiceRefundsProvider(invoiceId));
    try {
      final memos = await ref.read(
        invoiceCreditMemosProvider(invoiceId).future,
      );
      final memo = memos.where((m) => m.id == memoId).firstOrNull;
      if (memo == null || !memo.posted) return false;
      await ref
          .read(operationRecordStoreProvider)
          .settle(
            _context!,
            _operation!.operationUuid,
            OperationState.confirmed,
            serverRecordId: '${memo.id}',
          );
      if (!ref.mounted) return true;
      _operation = null;
      state = CreditPostState(phase: CreditPostPhase.posted, memo: memo);
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> _dispatch() async {
    final records = ref.read(operationRecordStoreProvider);
    final operation = _operation!, context = _context!;
    final uuid = operation.operationUuid;

    Future<void> refused(CreditPostFailure failure) async {
      await records.settle(context, uuid, OperationState.refused);
      if (!ref.mounted) return;
      _operation = null;
      ref
        ..invalidate(invoiceCreditMemosProvider(invoiceId))
        ..invalidate(invoiceRefundsProvider(invoiceId));
      state = CreditPostState(phase: CreditPostPhase.refused, failure: failure);
    }

    Future<void> unknown() async {
      await records.settle(context, uuid, OperationState.unknown);
      if (!ref.mounted) return;
      // AC2: refresh first; the post may have gone through.
      if (await _postedOnServer()) return;
      if (!ref.mounted) return;
      state = const CreditPostState(
        phase: CreditPostPhase.unknown,
        failure: CreditPostFailure.unknown,
      );
    }

    try {
      await records.markAttempt(context, uuid);
      if (_approvalKey case final approvalKey?) {
        await ref
            .read(creditDecisionRepositoryProvider)
            .decide(CreditDecisionAction.approve, memoId, null, approvalKey);
        if (!ref.mounted) {
          // Nothing was posted: the memo stays approved, ready to post.
          await records.settle(context, uuid, OperationState.refused);
          return;
        }
        _approvalKey = null;
      }
      final memo = await ref
          .read(creditPostRepositoryProvider)
          .post(OperationRecordStore.payloadOf(operation), uuid);
      if (!memo.posted) throw const MalformedCreditHistory();
      await records.settle(
        context,
        uuid,
        OperationState.confirmed,
        serverRecordId: '${memo.id}',
      );
      if (!ref.mounted) return;
      _operation = null;
      ref
        ..invalidate(creditMemoRegisterProvider)
        ..invalidate(invoiceCreditMemosProvider(invoiceId))
        ..invalidate(invoiceRefundsProvider(invoiceId));
      state = CreditPostState(phase: CreditPostPhase.posted, memo: memo);
    } on DioException catch (error) {
      if (!ref.mounted) return;
      if (error.error is WritesPaused) return refused(CreditPostFailure.paused);
      final status = error.response?.statusCode;
      if (status == 403) return refused(CreditPostFailure.denied);
      if (status != null &&
          status >= 400 &&
          status < 500 &&
          !const {408, 409, 429}.contains(status)) {
        return refused(CreditPostFailure.refused);
      }
      return unknown();
    } on MalformedCreditHistory {
      if (!ref.mounted) return;
      return unknown();
    }
  }
}
