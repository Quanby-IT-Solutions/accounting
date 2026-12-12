import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/delivery/data/buyer_delivery.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'buyer_email_section.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The account may not read this invoice's delivery history here.
class DeliveryNotGranted implements Exception {
  const DeliveryNotGranted();
}

/// An invoice's buyer delivery attempts, always fresh (never cached).
@Riverpod(retry: _noRetry)
Future<List<DeliveryEvent>> buyerDeliveryHistory(Ref ref, int invoiceId) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null ||
      access == null ||
      !access.can(Capability.invoiceRegisterView)) {
    throw const DeliveryNotGranted();
  }
  return ref.read(buyerDeliveryRepositoryProvider).history(invoiceId);
}

enum BuyerEmailPhase {
  idle,

  /// Saved on the phone and on its way, or checking the history.
  sending,

  /// The server answered: SMTP accepted, or pending.
  answered,

  /// The server recorded a failed attempt, or refused the request.
  refused,

  /// No answer: the attempt may or may not exist. Never resent on its own.
  unknown,
}

enum BuyerEmailFailure {
  denied(
    'Your account can’t email invoices for this invoice in this workspace.',
  ),
  failed(
    'The email was not sent. Check the buyer’s email address and the email '
    'settings, then try again. The attempt is in the history below.',
  ),
  paused('Checking your session and workspace. Try again when it finishes.'),
  notSaved(
    'The send could not be saved on this phone, so it was not sent. Try '
    'again.',
  ),
  unknown(
    'No answer from the server, so the email may or may not have been sent. '
    'Check again reads the delivery history; nothing is resent on its own.',
  ),
  nothingYet(
    'The history shows no new attempt yet. Check again later, or send again: '
    'the same request is sent, and the server sends it once.',
  );

  const BuyerEmailFailure(this.message);
  final String message;
}

class BuyerEmailState {
  const BuyerEmailState({
    this.phase = BuyerEmailPhase.idle,
    this.outcome,
    this.failure,
    this.checked = false,
  });

  final BuyerEmailPhase phase;
  final DeliveryStatus? outcome;
  final BuyerEmailFailure? failure;

  /// After an unknown outcome: whether Check again has found nothing yet
  /// (only then is Send again offered).
  final bool checked;

  bool get sending => phase == BuyerEmailPhase.sending;
  bool get unknown => phase == BuyerEmailPhase.unknown;
}

/// Emails one invoice to the buyer (DLV-2, RF-3): the `operation_record`
/// (UUID and payload `{id}`) is saved first and its UUID is the
/// `Idempotency-Key`. A lost answer is shown as unknown and never resent
/// automatically (AC3); Check again re-reads the history. Starts over for
/// every workspace (P03).
@riverpod
class BuyerEmail extends _$BuyerEmail {
  OperationRecord? _operation;
  CacheContext? _context;

  /// The newest attempt in the history when the send started: a newer one
  /// found by Check again is this send.
  int _baseline = 0;

  @override
  BuyerEmailState build(int invoiceId) {
    ref.watch(currentWorkspaceProvider);
    _operation = null;
    _context = null;
    _baseline = 0;
    return const BuyerEmailState();
  }

  Future<void> send() async {
    if (state.sending || state.unknown) return;
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    final known = ref.read(buyerDeliveryHistoryProvider(invoiceId)).value;
    _baseline = known == null || known.isEmpty ? 0 : attemptsOf(known).first.id;
    state = const BuyerEmailState(phase: BuyerEmailPhase.sending);
    final context = CacheContext.of(workspace);
    try {
      _operation = await ref
          .read(operationRecordStoreProvider)
          .begin(
            context,
            operation: WriteOperation.invoiceEmail,
            payload: {'id': invoiceId},
          );
      _context = context;
    } catch (_) {
      if (!ref.mounted) return;
      state = const BuyerEmailState(
        phase: BuyerEmailPhase.refused,
        failure: BuyerEmailFailure.notSaved,
      );
      return;
    }
    if (!ref.mounted) return;
    await _dispatch();
  }

  /// After an unknown outcome: re-read the history; a newer attempt there
  /// is this send and settles it (AC3).
  Future<void> checkAgain() async {
    if (!state.unknown || _operation == null) return;
    state = const BuyerEmailState(phase: BuyerEmailPhase.sending);
    ref.invalidate(buyerDeliveryHistoryProvider(invoiceId));
    DeliveryAttempt? found;
    try {
      final events = await ref.read(
        buyerDeliveryHistoryProvider(invoiceId).future,
      );
      found = attemptsOf(
        events,
      ).where((attempt) => attempt.id > _baseline).firstOrNull;
    } catch (_) {
      found = null;
    }
    if (!ref.mounted) return;
    if (found == null) {
      state = const BuyerEmailState(
        phase: BuyerEmailPhase.unknown,
        failure: BuyerEmailFailure.nothingYet,
        checked: true,
      );
      return;
    }
    await _settleFrom(found.status);
  }

  /// After Check again found nothing: the same UUID and payload, once.
  Future<void> sendAgain() async {
    if (!state.unknown || !state.checked || _operation == null) return;
    state = const BuyerEmailState(phase: BuyerEmailPhase.sending);
    await _dispatch();
  }

  Future<void> _settleFrom(DeliveryStatus status) async {
    final records = ref.read(operationRecordStoreProvider);
    final uuid = _operation!.operationUuid, context = _context!;
    final failed = status == DeliveryStatus.failed;
    await records.settle(
      context,
      uuid,
      failed ? OperationState.refused : OperationState.confirmed,
    );
    if (!ref.mounted) return;
    _operation = null;
    state = failed
        ? const BuyerEmailState(
            phase: BuyerEmailPhase.refused,
            outcome: DeliveryStatus.failed,
            failure: BuyerEmailFailure.failed,
          )
        : BuyerEmailState(phase: BuyerEmailPhase.answered, outcome: status);
  }

  Future<void> _dispatch() async {
    final records = ref.read(operationRecordStoreProvider);
    final operation = _operation!, context = _context!;
    final uuid = operation.operationUuid;
    void refresh() => ref.invalidate(buyerDeliveryHistoryProvider(invoiceId));

    Future<void> refused(
      BuyerEmailFailure failure, [
      DeliveryStatus? outcome,
    ]) async {
      await records.settle(context, uuid, OperationState.refused);
      if (!ref.mounted) return;
      _operation = null;
      refresh();
      state = BuyerEmailState(
        phase: BuyerEmailPhase.refused,
        outcome: outcome,
        failure: failure,
      );
    }

    try {
      await records.markAttempt(context, uuid);
      final status = await ref
          .read(buyerDeliveryRepositoryProvider)
          .send(OperationRecordStore.payloadOf(operation), uuid);
      await records.settle(context, uuid, OperationState.confirmed);
      if (!ref.mounted) return;
      _operation = null;
      refresh();
      state = BuyerEmailState(phase: BuyerEmailPhase.answered, outcome: status);
    } on DioException catch (error) {
      if (!ref.mounted) return;
      if (error.error is WritesPaused) {
        return refused(BuyerEmailFailure.paused);
      }
      final status = error.response?.statusCode;
      if (status == 403) return refused(BuyerEmailFailure.denied);
      if (status != null &&
          status >= 400 &&
          status < 500 &&
          !const {408, 409, 429}.contains(status)) {
        // The server recorded a failed attempt (or refused the invoice).
        return refused(BuyerEmailFailure.failed, DeliveryStatus.failed);
      }
      await _unknown(records, context, uuid);
    } on MalformedDelivery {
      if (!ref.mounted) return;
      await _unknown(records, context, uuid);
    }
  }

  Future<void> _unknown(
    OperationRecordStore records,
    CacheContext context,
    String uuid,
  ) async {
    await records.settle(context, uuid, OperationState.unknown);
    if (!ref.mounted) return;
    state = const BuyerEmailState(
      phase: BuyerEmailPhase.unknown,
      failure: BuyerEmailFailure.unknown,
    );
  }
}

/// "Email to buyer" and the delivery history for an issued invoice (DLV-2).
/// Sending takes `invoice.delivery.send` and waits for the history (P11);
/// the history needs only the invoice grant. The caller decides eligibility
/// (`canShareWithBuyer`).
class BuyerEmailSection extends ConsumerWidget {
  const BuyerEmailSection({super.key, required this.invoiceId});

  final int invoiceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null || !access.can(Capability.invoiceRegisterView)) {
      return const SizedBox.shrink();
    }
    final history = ref.watch(buyerDeliveryHistoryProvider(invoiceId));
    final readiness = history.isLoading
        ? HistoryReadiness.loading
        : history.hasError
        ? HistoryReadiness.failed
        : HistoryReadiness.ready;
    final availability = actionAvailability(
      access,
      Capability.invoiceDeliverySend,
      revalidation: ref.watch(resumeRevalidationProvider),
      history: readiness,
    );
    final provider = buyerEmailProvider(invoiceId);
    final state = ref.watch(provider);
    final theme = Theme.of(context);
    final enabled =
        availability == ActionAvailability.enabled && !state.sending;

    Future<void> confirmAndSend() async {
      final ok = await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
          scrollable: true,
          title: const Text('Email this invoice to the buyer?'),
          content: const Text(
            'The invoice PDF and a link that expires in 7 days are emailed to '
            'the buyer’s address on file, once. The history below shows what '
            'the mail server did with it.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialog).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialog).pop(true),
              child: const Text('Send'),
            ),
          ],
        ),
      );
      if (ok == true) await ref.read(provider.notifier).send();
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (availability != ActionAvailability.hidden) ...[
          const SizedBox(height: 12),
          if (state.unknown) ...[
            FilledButton.tonalIcon(
              style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: () => ref.read(provider.notifier).checkAgain(),
              icon: const Icon(Icons.refresh),
              label: const Text('Check again'),
            ),
            if (state.checked) ...[
              const SizedBox(height: 8),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, 48),
                ),
                onPressed: availability == ActionAvailability.enabled
                    ? () => ref.read(provider.notifier).sendAgain()
                    : null,
                icon: const Icon(Icons.send_outlined),
                label: const Text('Send again'),
              ),
            ],
          ] else
            FilledButton.tonalIcon(
              style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: enabled ? confirmAndSend : null,
              icon: state.sending
                  ? const SizedBox.square(
                      dimension: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.email_outlined),
              label: Text(state.sending ? 'Sending…' : 'Email to buyer'),
            ),
          // Grant and context reasons are the same key as the buyer link
          // button just above, which already shows them; only the history's
          // own reasons are shown here.
          if (const {
                ActionAvailability.historyLoading,
                ActionAvailability.historyFailed,
              }.contains(availability) &&
              disabledReason(availability) != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  disabledReason(availability)!,
                  style: theme.textTheme.bodySmall,
                ),
              ),
            ),
          if (state.phase == BuyerEmailPhase.answered && state.outcome != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  '${state.outcome!.label}: ${state.outcome!.meaning}',
                  style: theme.textTheme.bodyMedium,
                ),
              ),
            ),
          if (state.failure case final failure?)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  failure.message,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: theme.colorScheme.error,
                  ),
                ),
              ),
            ),
        ],
        const SizedBox(height: 16),
        Semantics(
          header: true,
          child: Text('Email history', style: theme.textTheme.titleMedium),
        ),
        const SizedBox(height: 4),
        history.when(
          loading: () => const Padding(
            padding: EdgeInsets.symmetric(vertical: 8),
            child: LinearProgressIndicator(),
          ),
          error: (error, _) => error is DeliveryNotGranted
              ? Text(
                  'Your account can’t see this invoice’s email history.',
                  style: theme.textTheme.bodyMedium,
                )
              : Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  children: [
                    Text(
                      'The email history could not be loaded.',
                      style: theme.textTheme.bodyMedium,
                    ),
                    TextButton(
                      onPressed: () => ref.invalidate(
                        buyerDeliveryHistoryProvider(invoiceId),
                      ),
                      child: const Text('Try again'),
                    ),
                  ],
                ),
          data: (events) {
            final attempts = attemptsOf(events);
            if (attempts.isEmpty) {
              return Text(
                'This invoice has not been emailed yet.',
                style: theme.textTheme.bodyMedium,
              );
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final attempt in attempts) _AttemptTile(attempt: attempt),
              ],
            );
          },
        ),
      ],
    );
  }
}

class _AttemptTile extends StatelessWidget {
  const _AttemptTile({required this.attempt});

  final DeliveryAttempt attempt;

  @override
  Widget build(BuildContext context) {
    final status = attempt.status;
    final when = formatManilaInstant(attempt.startedAt);
    final to = attempt.latest.recipient;
    final reason = status == DeliveryStatus.failed
        ? failureReason(attempt.latest.errorCategory)
        : null;
    final detail = [
      status.meaning,
      if (reason != null) reason,
      if (to != null) 'To $to',
      when,
    ].join(' ');
    final icon = switch (status) {
      DeliveryStatus.smtpAccepted => Icons.outbox_outlined,
      DeliveryStatus.pending => Icons.schedule,
      DeliveryStatus.failed => Icons.error_outline,
      DeliveryStatus.unknown => Icons.help_outline,
    };
    return Semantics(
      container: true,
      label: 'Email attempt, ${status.label}. $detail',
      excludeSemantics: true,
      child: ListTile(
        contentPadding: EdgeInsets.zero,
        leading: Icon(icon),
        title: Text(status.label),
        subtitle: Text(
          [
            status.meaning,
            if (reason != null) reason,
            if (to != null) 'To $to',
            when,
          ].join('\n'),
        ),
      ),
    );
  }
}
