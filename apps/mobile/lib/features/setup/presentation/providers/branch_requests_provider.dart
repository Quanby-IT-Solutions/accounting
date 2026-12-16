import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_onboarding_repository.dart'
    show ApplicantWriteFailure, applicantWriteFailureOf;
import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/features/setup/data/branch_requests.dart';
import 'package:mobile/features/setup/presentation/providers/branch_registry_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// The current company's open branch requests, fresh from the server and
/// never cached; a switch starts from loading (P03).
final branchRequestsProvider = FutureProvider.autoDispose<List<BranchRequest>>((
  ref,
) {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) throw const MalformedBranchRequest();
  return ref.read(branchRequestsRepositoryProvider).open();
}, retry: (_, _) => null);

/// One private document of a request, held in memory only.
final branchDocumentProvider = FutureProvider.autoDispose
    .family<Uint8List, ({String request, String document, bool reviewer})>((
      ref,
      key,
    ) {
      if (!key.reviewer) ref.watch(currentWorkspaceProvider);
      return ref
          .read(branchRequestsRepositoryProvider)
          .document(key.request, key.document, reviewer: key.reviewer);
    }, retry: (_, _) => null);

/// Where the records of branch requests are kept: the company, whatever
/// branch is selected, because a request belongs to the company.
CacheContext branchRequestContext(Workspace workspace) => CacheContext(
  env: cacheEnvironment,
  userId: workspace.userId,
  companyId: workspace.companyId,
  branch: 'all',
  generation: workspace.generation,
);

/// Whether the two request bodies carry the same details as [saved].
bool _sameDetails(BranchRequest saved, Map<String, Object?> request) {
  final details = request['details'];
  return details is Map &&
      saved.details.entries.every((e) => details[e.key.name] == e.value);
}

/// Whether [saved] is what sending [request] makes: the same request with
/// the same details at a later version, or an open one with the same details.
///
/// RON-410: sending makes version + 1 and always ends `submitted`, which a
/// waiting request already was, so only the version tells. One that is
/// returned at version + 1 was moved by the reviewer, not by this send.
bool isSentBranchRequest(BranchRequest saved, Map<String, Object?> request) {
  if (!_sameDetails(saved, request)) return false;
  final id = request['id'];
  if (id != null) {
    final steps = saved.version - (request['version'] as int);
    return saved.id == id &&
        steps >= (saved.status == BranchRequestStatus.submitted ? 1 : 2);
  }
  final branchId = request['branchId'];
  return branchId == null
      ? saved.isNew
      : !saved.isNew && saved.branchId == branchId;
}

/// What became of a request sent earlier whose answer never came.
enum EarlierSend {
  /// None is open for this target.
  none,

  /// It reached the server.
  received,

  /// It may still be on its way.
  waiting,

  /// The server does not have it and can no longer receive it.
  notReceived,
}

/// How long after its last attempt a request can no longer arrive: longer
/// than the app's and the server's own limits for an upload.
const branchRequestSettleAfter = Duration(minutes: 3);

/// P08: settles the earlier sends for the same target (a new branch, a
/// change to [branchId], or the edit or correction of request [id]) against what
/// the server has now, before another one may be sent.
Future<({EarlierSend state, Map<String, Object?>? request})>
settleEarlierBranchRequests({
  required OperationRecordStore records,
  required CacheContext context,
  required List<BranchRequest> open,
  required BranchRegistry registry,
  required DateTime now,
  String? id,
  int? branchId,
}) async {
  var state = EarlierSend.none;
  Map<String, Object?>? last;
  for (final record in await records.unresolved(
    context,
    WriteOperation.branchRequestSubmit,
  )) {
    final request = Map<String, Object?>.from(
      OperationRecordStore.payloadOf(record)['request'] as Map,
    );
    if (request['id'] != id || request['branchId'] != branchId) continue;
    Future<void> settle(OperationState to) =>
        records.settle(context, record.operationUuid, to);
    final details = request['details'] as Map;
    if (open.any((saved) => isSentBranchRequest(saved, request)) ||
        // Already approved: the branch exists now.
        (id == null &&
            branchId == null &&
            registry.branches.any((b) => b.code == details['code']))) {
      await settle(OperationState.confirmed);
      state = EarlierSend.received;
    } else if (id != null &&
        !open.any((s) => s.id == id && s.version == request['version'])) {
      // The request moved on, so the server would refuse that version now.
      await settle(OperationState.refused);
      continue;
    } else if (now.difference(record.lastAttemptAt ?? record.createdAt) <
        branchRequestSettleAfter) {
      state = EarlierSend.waiting;
    } else {
      await settle(OperationState.refused);
      state = EarlierSend.notReceived;
    }
    last = request;
  }
  return (state: state, request: last);
}

/// The cancellations on the branch screen. [busy] is being sent; those in
/// [unknown] have no answer yet, by request ID.
@immutable
class BranchCancelState {
  const BranchCancelState({this.busy, this.unknown = const {}, this.problem});

  final String? busy;
  final Set<String> unknown;
  final String? problem;
}

/// RON-366: cancels open requests. The operation record is saved first and
/// its UUID is the key. After a lost answer the open requests are re-read:
/// a request that is gone was cancelled, one still there at the same
/// version was not, and only then may the user send the same cancellation
/// again (P08, P09).
class BranchRequestCancel extends Notifier<BranchCancelState> {
  final _records = <String, OperationRecord>{};

  @override
  BranchCancelState build() {
    ref.watch(currentWorkspaceProvider);
    _records.clear();
    return const BranchCancelState();
  }

  OperationRecordStore get _store => ref.read(operationRecordStoreProvider);

  BranchCancelState _with({String? busy, String? problem}) => BranchCancelState(
    busy: busy,
    unknown: {..._records.keys},
    problem: problem,
  );

  /// Settles the cancellations sent earlier against [open], as just read.
  Future<void> reconcile(List<BranchRequest> open) async {
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null || state.busy != null) return;
    final context = branchRequestContext(workspace);
    final store = _store;
    final left = <String, OperationRecord>{};
    for (final record in await store.unresolved(
      context,
      WriteOperation.branchRequestCancel,
    )) {
      final payload = OperationRecordStore.payloadOf(record);
      final id = payload['id'] as String;
      final saved = open.where((request) => request.id == id).firstOrNull;
      if (saved != null && saved.version == payload['version']) {
        left[id] = record;
      } else {
        await store.settle(
          context,
          record.operationUuid,
          saved == null ? OperationState.confirmed : OperationState.refused,
        );
      }
    }
    if (!ref.mounted || state.busy != null) return;
    if (left.isEmpty && _records.isEmpty) return;
    _records
      ..clear()
      ..addAll(left);
    state = _with(problem: state.problem);
  }

  /// Sends the cancellation of [request]; true when the server confirmed
  /// it. One whose answer was lost is sent again as it was.
  Future<bool> cancel(BranchRequest request) async {
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null || state.busy != null) return false;
    state = _with(busy: request.id);
    final context = branchRequestContext(workspace);
    final store = _store;
    final repository = ref.read(branchRequestsRepositoryProvider);
    final OperationRecord record;
    try {
      record =
          _records[request.id] ??
          await store.begin(
            context,
            operation: WriteOperation.branchRequestCancel,
            payload: {'id': request.id, 'version': request.version},
          );
    } on Object {
      // Not saved, so not sent (P09).
      if (ref.mounted) state = _with(problem: branchCancelRefusal(null));
      return false;
    }
    final version = OperationRecordStore.payloadOf(record)['version'] as int;
    final uuid = record.operationUuid;
    var settled = OperationState.confirmed;
    String? problem;
    try {
      await store.markAttempt(context, uuid).catchError((_) {});
      await sendWrite(
        WriteOperation.branchRequestCancel,
        (options) => repository.cancel(request.id, version, options),
        key: uuid,
      );
    } on Object catch (error) {
      switch (applicantWriteFailureOf(error)) {
        case ApplicantWriteFailure.unknown:
          settled = OperationState.unknown;
        case ApplicantWriteFailure.notSent:
          settled = OperationState.refused;
          problem =
              'Not sent: access is being checked again. Try again in a moment.';
        case ApplicantWriteFailure.conflict:
        case ApplicantWriteFailure.refused:
          settled = OperationState.refused;
          problem = branchCancelRefusal(
            (error as DioException).response?.statusCode,
          );
      }
    }
    await store.settle(context, uuid, settled).catchError((_) {});
    if (!ref.mounted) return false;
    if (settled == OperationState.unknown) {
      _records[request.id] = record;
    } else {
      _records.remove(request.id);
    }
    state = _with(problem: problem);
    // The list says what happened; the screen then calls [reconcile].
    ref.invalidate(branchRequestsProvider);
    ref.invalidate(branchRegistryProvider);
    return settled == OperationState.confirmed;
  }
}

final branchRequestCancelProvider =
    NotifierProvider.autoDispose<BranchRequestCancel, BranchCancelState>(
      BranchRequestCancel.new,
    );
