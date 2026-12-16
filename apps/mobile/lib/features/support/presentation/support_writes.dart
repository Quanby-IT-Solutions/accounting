import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/support/data/service_notices.dart';
import 'package:mobile/features/support/data/support_tickets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// The writes of the Support and Service Notices screens (SUP-1, SUP-2),
/// sent the way every registered write is: the `operation_record` (UUID and
/// exact payload) is saved first, its UUID is the `Idempotency-Key`, and
/// nothing is resent automatically. A lost answer keeps the record as
/// unknown; the screen re-reads the list, and only Try again resends the
/// same UUID and payload (P08, P09).
class SupportWriteState {
  const SupportWriteState({
    this.busy = false,
    this.unknown,
    this.outcome,
    this.done,
  });

  /// A write is in flight; every other write waits.
  final bool busy;

  /// A write whose answer was lost, until a re-read or Try again settles it.
  final OperationRecord? unknown;

  /// How the last write ended, and which one it was.
  final SupportWriteOutcome? outcome;
  final OperationRecord? done;

  /// The operation of [unknown] or [done].
  WriteOperation? get lastOperation => _operationOf(done ?? unknown);
}

WriteOperation? _operationOf(OperationRecord? record) => record == null
    ? null
    : WriteOperation.values.where((op) => op.id == record.kind).firstOrNull;

/// The fixed message for how [record]'s write ended, or null.
String? supportWriteMessage(
  OperationRecord? record,
  SupportWriteOutcome? outcome,
) {
  if (record == null || outcome == null) return null;
  final payload = OperationRecordStore.payloadOf(record);
  final id = payload['id'];
  final operation = _operationOf(record);
  return switch (outcome) {
    SupportWriteOutcome.done => switch (operation) {
      WriteOperation.supportTicketOpen => 'Your support ticket is open.',
      WriteOperation.supportTicketAcknowledge =>
        'Support ticket #$id was acknowledged.',
      WriteOperation.supportTicketResolve =>
        'Support ticket #$id was resolved.',
      WriteOperation.serviceNoticeAcknowledge => 'Acknowledgment recorded.',
      _ => null,
    },
    SupportWriteOutcome.invalid =>
      'Check the subject and description and try again.',
    SupportWriteOutcome.denied =>
      operation == WriteOperation.supportTicketOpen
          ? 'Your account can’t open a support ticket in this workspace.'
          : operation == WriteOperation.serviceNoticeAcknowledge
          ? 'Your account can’t acknowledge this notice here.'
          : 'Only a company administrator can do this in this workspace.',
    SupportWriteOutcome.gone =>
      operation == WriteOperation.serviceNoticeAcknowledge
          ? 'This notice is no longer active.'
          : 'This ticket is no longer open.',
    SupportWriteOutcome.paused =>
      'Access is being checked again. Try again in a moment.',
    SupportWriteOutcome.offline =>
      'No connection. Check it and try again. Nothing was sent.',
    SupportWriteOutcome.unknown =>
      'No answer from the server: this may or may not have been saved. The '
          'list was read again; if it isn’t shown there, Try again sends the '
          'same request.',
    SupportWriteOutcome.queued => queuedMessage,
    SupportWriteOutcome.failed => 'This couldn’t be saved. Try again.',
  };
}

/// One screen's writes. [operations] are the kinds it sends; an unanswered
/// one of them, kept from an earlier visit, is shown again on opening.
class SupportWrites extends Notifier<SupportWriteState> {
  SupportWrites(this.operations);

  final List<WriteOperation> operations;

  /// Changes on every rebuild, so an answer for an earlier workspace is
  /// dropped (P03).
  Object _token = Object();

  @override
  SupportWriteState build() {
    final workspace = ref.watch(currentWorkspaceProvider);
    _token = Object();
    if (workspace != null) _restore(CacheContext.of(workspace), _token);
    return const SupportWriteState();
  }

  Future<void> _restore(CacheContext context, Object token) async {
    try {
      final store = ref.read(operationRecordStoreProvider);
      for (final operation in operations) {
        final open = await store.unresolved(context, operation);
        if (open.isEmpty) continue;
        if (!ref.mounted || !identical(token, _token)) return;
        if (state.busy || state.unknown != null) return;
        state = SupportWriteState(
          unknown: open.first,
          outcome: SupportWriteOutcome.unknown,
        );
        return;
      }
    } catch (_) {
      // No local database (tests, or a purge meanwhile): nothing to show.
    }
  }

  /// Saves [payload] as a new `operation_record` of [operation], then sends
  /// it. One write at a time; none while an unknown one waits.
  Future<SupportWriteOutcome?> send(
    WriteOperation operation,
    Map<String, Object?> payload,
  ) async {
    if (state.busy || state.unknown != null) return null;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return null;
    final context = CacheContext.of(workspace);
    final store = ref.read(operationRecordStoreProvider);
    final token = _token;
    state = const SupportWriteState(busy: true);
    final OperationRecord record;
    try {
      record = await store.begin(
        context,
        operation: operation,
        payload: payload,
      );
    } catch (_) {
      if (ref.mounted && identical(token, _token)) {
        state = const SupportWriteState(outcome: SupportWriteOutcome.failed);
      }
      return SupportWriteOutcome.failed;
    }
    return _dispatch(context, record, token);
  }

  /// Sends the unknown write again: the same UUID and stored payload.
  Future<SupportWriteOutcome?> retry() async {
    final record = state.unknown;
    final workspace = ref.read(currentWorkspaceProvider);
    if (state.busy || record == null || workspace == null) return null;
    final token = _token;
    state = SupportWriteState(busy: true, unknown: record);
    return _dispatch(CacheContext.of(workspace), record, token);
  }

  /// Settles the unknown write when the re-read list shows it took effect.
  Future<void> reconcile(bool Function(OperationRecord record) applied) async {
    final record = state.unknown;
    final workspace = ref.read(currentWorkspaceProvider);
    if (state.busy || record == null || workspace == null) return;
    if (!applied(record)) return;
    final token = _token;
    try {
      await ref
          .read(operationRecordStoreProvider)
          .settle(
            CacheContext.of(workspace),
            record.operationUuid,
            OperationState.confirmed,
          );
    } catch (_) {}
    if (!ref.mounted || !identical(token, _token)) return;
    state = SupportWriteState(outcome: SupportWriteOutcome.done, done: record);
  }

  Future<SupportWriteOutcome?> _dispatch(
    CacheContext context,
    OperationRecord record,
    Object token,
  ) async {
    final store = ref.read(operationRecordStoreProvider);
    SupportWriteOutcome outcome;
    try {
      await store.markAttempt(context, record.operationUuid);
      await _sendRecord(record);
      outcome = SupportWriteOutcome.done;
    } catch (error) {
      outcome = supportWriteOutcomeFor(error);
    }
    try {
      await store.settle(context, record.operationUuid, switch (outcome) {
        SupportWriteOutcome.done => OperationState.confirmed,
        SupportWriteOutcome.unknown => OperationState.unknown,
        _ => OperationState.refused,
      });
    } catch (_) {}
    if (!ref.mounted || !identical(token, _token)) return null;
    state = outcome == SupportWriteOutcome.unknown
        ? SupportWriteState(unknown: record, outcome: outcome)
        : SupportWriteState(outcome: outcome, done: record);
    return outcome;
  }

  Future<void> _sendRecord(OperationRecord record) async {
    final payload = OperationRecordStore.payloadOf(record);
    final key = record.operationUuid;
    final tickets = ref.read(supportTicketsRepositoryProvider);
    switch (_operationOf(record)) {
      case WriteOperation.supportTicketOpen:
        await tickets.open(
          subject: payload['subject'] as String,
          body: payload['body'] as String,
          key: key,
        );
      case WriteOperation.supportTicketAcknowledge:
        await tickets.acknowledge(payload['id'] as String, key: key);
      case WriteOperation.supportTicketResolve:
        await tickets.resolve(payload['id'] as String, key: key);
      case WriteOperation.serviceNoticeAcknowledge:
        await ref
            .read(serviceNoticesRepositoryProvider)
            .acknowledge(payload['id'] as String, key: key);
      default:
        throw StateError('Not a support write');
    }
  }
}

/// The Support screen's writes (SUP-1).
final supportTicketWritesProvider =
    NotifierProvider.autoDispose<SupportWrites, SupportWriteState>(
      () => SupportWrites(const [
        WriteOperation.supportTicketOpen,
        WriteOperation.supportTicketAcknowledge,
        WriteOperation.supportTicketResolve,
      ]),
    );

/// The Service Notices screen's writes (SUP-2).
final serviceNoticeWritesProvider =
    NotifierProvider.autoDispose<SupportWrites, SupportWriteState>(
      () => SupportWrites(const [WriteOperation.serviceNoticeAcknowledge]),
    );
