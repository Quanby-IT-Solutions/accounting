import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/delivery/data/buyer_delivery.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'buyer_email_section.g.dart';

Duration? _noRetry(int retryCount, Object error) => null;

/// The account may not read this invoice's delivery history here.
class DeliveryNotGranted implements Exception {
  const DeliveryNotGranted();
}

/// An invoice's buyer delivery history (email attempts, and since DLV-5 the
/// buyer's openings and the recorded shares), always fresh (never cached).
@Riverpod(retry: _noRetry)
Future<BuyerHistory> buyerDeliveryHistory(Ref ref, int invoiceId) async {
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
    final known = ref
        .read(buyerDeliveryHistoryProvider(invoiceId))
        .value
        ?.emails;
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
      final events = (await ref.read(
        buyerDeliveryHistoryProvider(invoiceId).future,
      )).emails;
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

/// Whether sending is available for [invoiceId] here: `invoice.delivery.send`
/// and the history read (P11). The history needs only the invoice grant.
ActionAvailability _sendAvailability(WidgetRef ref, Access access, int id) {
  final history = ref.watch(buyerDeliveryHistoryProvider(id));
  final readiness = history.isLoading
      ? HistoryReadiness.loading
      : history.hasError
      ? HistoryReadiness.failed
      : HistoryReadiness.ready;
  return actionAvailability(
    access,
    Capability.invoiceDeliverySend,
    revalidation: ref.watch(resumeRevalidationProvider),
    history: readiness,
  );
}

/// "Email to buyer" for an issued invoice (DLV-2), one of the record's
/// quick actions (UIUX-P5). Sending is confirmed first. After a lost
/// answer it becomes "Check again"; nothing is resent on its own (AC3).
/// The caller decides eligibility (`canShareWithBuyer`).
class BuyerEmailAction extends ConsumerWidget {
  const BuyerEmailAction({super.key, required this.invoiceId});

  final int invoiceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null || !access.can(Capability.invoiceRegisterView)) {
      return const SizedBox.shrink();
    }
    final availability = _sendAvailability(ref, access, invoiceId);
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    final provider = buyerEmailProvider(invoiceId);
    final state = ref.watch(provider);
    final style = quickActionButtonStyle(Theme.of(context));

    Future<void> confirmAndSend() async {
      final ok = await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
          scrollable: true,
          title: const Text('Email this invoice to the buyer?'),
          content: const Text(
            'The invoice PDF and a link to it are emailed to '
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

    if (state.unknown) {
      return FilledButton(
        style: style,
        onPressed: () => ref.read(provider.notifier).checkAgain(),
        child: const QuickActionFace(
          icon: Icons.refresh,
          label: 'Check again',
          enabled: true,
        ),
      );
    }
    final enabled =
        availability == ActionAvailability.enabled && !state.sending;
    return FilledButton(
      style: style,
      onPressed: enabled ? confirmAndSend : null,
      child: QuickActionFace(
        icon: Icons.email_outlined,
        label: state.sending ? 'Sending…' : 'Email to buyer',
        enabled: enabled,
        busy: state.sending,
      ),
    );
  }
}

/// What [BuyerEmailAction] has to say, under the row of actions: why it
/// waits, what the server answered, and after an unknown outcome that
/// Check again found nothing, "Send again". Nothing when there is nothing.
class BuyerEmailNotes extends ConsumerWidget {
  const BuyerEmailNotes({super.key, required this.invoiceId});

  final int invoiceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null || !access.can(Capability.invoiceRegisterView)) {
      return const SizedBox.shrink();
    }
    final availability = _sendAvailability(ref, access, invoiceId);
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    final provider = buyerEmailProvider(invoiceId);
    final state = ref.watch(provider);
    final colors = Theme.of(context).colorScheme;
    // Grant and context reasons are the same key as the buyer link action
    // beside it, which already shows them; only the history's own reasons
    // are shown here.
    final historyReason =
        const {
          ActionAvailability.historyLoading,
          ActionAvailability.historyFailed,
        }.contains(availability)
        ? disabledReason(availability)
        : null;
    final outcome = state.phase == BuyerEmailPhase.answered
        ? state.outcome
        : null;
    final failure = state.failure;
    final sendAgain = state.unknown && state.checked;
    Widget gap(Widget child) => Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s8),
      child: child,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (historyReason != null) gap(ActionNote(historyReason, live: true)),
        if (outcome != null)
          gap(ActionNote('${outcome.label}: ${outcome.meaning}', live: true)),
        if (failure != null)
          gap(
            ActionNote(
              failure.message,
              live: true,
              // An unknown outcome is its own neutral state, never red.
              tone:
                  const {
                    BuyerEmailFailure.unknown,
                    BuyerEmailFailure.nothingYet,
                    BuyerEmailFailure.paused,
                  }.contains(failure)
                  ? ActionNoteTone.unknown
                  : ActionNoteTone.danger,
              trailing: !sendAgain
                  ? null
                  : OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(48, AppSizes.controlSmall),
                        foregroundColor: colors.onSurface,
                        side: BorderSide(color: colors.outline),
                        shape: const StadiumBorder(),
                      ),
                      onPressed: availability == ActionAvailability.enabled
                          ? () => ref.read(provider.notifier).sendAgain()
                          : null,
                      icon: const Icon(Icons.send_outlined),
                      label: const Text('Send again'),
                    ),
            ),
          ),
      ],
    );
  }
}

/// The delivery history of an issued invoice (DLV-2): one hairline group
/// of attempts under its label, always fresh. It needs only the invoice
/// grant. Sending is [BuyerEmailAction].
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
    final theme = Theme.of(context);
    Widget quiet(Widget child) => Container(
      padding: const EdgeInsets.all(AppSpacing.s16),
      decoration: AppSurfaces.card(theme.colorScheme),
      child: child,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const AppGroupLabel('Email history'),
        history.when(
          loading: () => quiet(
            const Padding(
              padding: EdgeInsets.symmetric(vertical: AppSpacing.s8),
              child: LinearProgressIndicator(),
            ),
          ),
          error: (error, _) => error is DeliveryNotGranted
              ? quiet(
                  Text(
                    'Your account can’t see this invoice’s email history.',
                    style: AppTypography.helper(theme),
                  ),
                )
              : Container(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.s16,
                    AppSpacing.s8,
                    AppSpacing.s8,
                    AppSpacing.s8,
                  ),
                  decoration: AppSurfaces.card(theme.colorScheme),
                  child: Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: AppSpacing.s8,
                    children: [
                      Text(
                        'The email history could not be loaded.',
                        style: theme.textTheme.bodyMedium,
                      ),
                      TextButton(
                        style: TextButton.styleFrom(
                          minimumSize: const Size(48, 48),
                        ),
                        onPressed: () => ref.invalidate(
                          buyerDeliveryHistoryProvider(invoiceId),
                        ),
                        child: const Text('Try again'),
                      ),
                    ],
                  ),
                ),
          data: (history) {
            final attempts = attemptsOf(history.emails);
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              spacing: AppSpacing.s16,
              children: [
                if (attempts.isNotEmpty)
                  EmailAttemptList(attempts: attempts)
                else if (history.providerFailures.isEmpty)
                  quiet(
                    Text(
                      'This invoice has not been emailed yet.',
                      style: AppTypography.helper(theme),
                    ),
                  ),
                if (history.providerFailures.isNotEmpty)
                  EmailProviderFailureList(events: history.providerFailures),
                if (history.accesses.isNotEmpty)
                  BuyerAccessGroup(events: history.accesses),
              ],
            );
          },
        ),
      ],
    );
  }
}

/// The email attempts as one hairline group, newest first, each with what
/// was sent when recorded. Also the register's Email history (RON-331).
class EmailAttemptList extends StatelessWidget {
  const EmailAttemptList({super.key, required this.attempts});

  final List<DeliveryAttempt> attempts;

  @override
  Widget build(BuildContext context) => GroupedListCard(
    dividerIndent: AppSpacing.s16 + AppSizes.avatar + AppSpacing.s12,
    children: [
      for (final attempt in attempts)
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            _EmailStatusTile(event: attempt.latest, when: attempt.startedAt),
            if (_hasContent(attempt)) _EmailContent(event: attempt.latest),
          ],
        ),
    ],
  );
}

class EmailProviderFailureList extends StatelessWidget {
  const EmailProviderFailureList({super.key, required this.events});

  final List<DeliveryEvent> events;

  @override
  Widget build(BuildContext context) => GroupedListCard(
    dividerIndent: AppSpacing.s16 + AppSizes.avatar + AppSpacing.s12,
    children: [
      for (final event in events)
        _EmailStatusTile(event: event, when: event.occurredAt),
    ],
  );
}

/// RON-315: the web shows the content of an accepted SMTP email, and the
/// message ID of any attempt that has one.
bool _hasContent(DeliveryAttempt attempt) =>
    attempt.latest.messageId != null ||
    (attempt.latest.channel == 'smtp' &&
        attempt.status == DeliveryStatus.smtpAccepted);

class _EmailContent extends StatelessWidget {
  const _EmailContent({required this.event});

  final DeliveryEvent event;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final sent =
        event.channel == 'smtp' && event.status == DeliveryStatus.smtpAccepted;
    final message = event.message;
    Widget part(String label, String value) => Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s8),
      child: MergeSemantics(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(label, style: helper),
            Text(value, style: theme.textTheme.bodyMedium),
          ],
        ),
      ),
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.s16,
        0,
        AppSpacing.s16,
        AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (sent && message != null) ...[
            part('Subject', message.subject),
            part('Message', message.body),
            part('Attachment', message.attachmentName),
          ] else if (sent)
            Text(
              'Message content wasn\u2019t recorded for this email.',
              style: helper,
            ),
          if (event.messageId case final id?) part('Message ID', id),
        ],
      ),
    );
  }
}

class _EmailStatusTile extends StatelessWidget {
  const _EmailStatusTile({required this.event, required this.when});

  final DeliveryEvent event;
  final DateTime when;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = event.status;
    final providerFailure = event.channel == 'provider';
    final time = formatManilaInstant(when);
    final to = event.recipient;
    final reason = status == DeliveryStatus.failed && !providerFailure
        ? failureReason(event.errorCategory)
        : null;
    final meaning = providerFailure
        ? 'The mail provider reported that the email could not be delivered.'
        : status.meaning;
    final detail = [
      meaning,
      if (reason != null) reason,
      if (to != null) 'To $to',
      time,
    ].join(' ');
    final icon = switch (status) {
      DeliveryStatus.smtpAccepted => Icons.outbox_outlined,
      DeliveryStatus.pending => Icons.schedule,
      DeliveryStatus.failed => Icons.error_outline,
      DeliveryStatus.unknown => Icons.help_outline,
    };
    final tone = switch (status) {
      DeliveryStatus.smtpAccepted => StatusTone.info,
      DeliveryStatus.pending => StatusTone.outlined,
      DeliveryStatus.failed => StatusTone.danger,
      DeliveryStatus.unknown => StatusTone.neutral,
    };
    final helper = AppTypography.helper(theme);
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final heading = providerFailure
        ? status.label
        : 'Email attempt, ${status.label}';
    return Semantics(
      container: true,
      label: '$heading. $detail',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s12,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (!large) ...[
              AppAvatar(icon: icon),
              const SizedBox(width: AppSpacing.s12),
            ],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  StatusPill(status.label, tone: tone),
                  const SizedBox(height: AppSpacing.s8),
                  if (to != null)
                    Text('To $to', style: theme.textTheme.bodyMedium),
                  Text(
                    [meaning, if (reason != null) reason].join(' '),
                    style: helper,
                  ),
                  const SizedBox(height: AppSpacing.s4),
                  Text(time, style: helper),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The buyer's openings of the invoice (DLV-5), newest first. The history
/// shows the channel, the document format and the time in Manila. The server keeps the
/// latest 100 per channel; the first [_shown] show, then "Show all".
class BuyerAccessGroup extends StatefulWidget {
  const BuyerAccessGroup({super.key, required this.events});

  final List<BuyerAccessEvent> events;

  @override
  State<BuyerAccessGroup> createState() => _BuyerAccessGroupState();
}

class _BuyerAccessGroupState extends State<BuyerAccessGroup> {
  static const _shown = 10;
  bool _all = false;

  @override
  Widget build(BuildContext context) {
    final events = widget.events;
    final visible = _all || events.length <= _shown
        ? events
        : events.take(_shown).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const AppGroupLabel('Buyer access'),
        GroupedListCard(
          dividerIndent: AppSpacing.s16 + AppSizes.avatar + AppSpacing.s12,
          children: [for (final event in visible) _AccessTile(event: event)],
        ),
        if (visible.length < events.length)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: () => setState(() => _all = true),
              child: Text('Show all ${events.length}'),
            ),
          ),
      ],
    );
  }
}

class _AccessTile extends StatelessWidget {
  const _AccessTile({required this.event});

  final BuyerAccessEvent event;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final when = '${formatManilaInstant(event.occurredAt)}, Philippine time';
    final details = [
      if (!event.emailReceived) ?event.channelLabel,
      ?event.formatLabel,
    ].join(' · ');
    final icon = switch (event.channel) {
      'qr' => Icons.qr_code_2,
      'email-link' => Icons.mark_email_read_outlined,
      _ => Icons.link,
    };
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    return Semantics(
      container: true,
      label: [event.label, if (details.isNotEmpty) details, when].join('. '),
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s12,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (!large) ...[
              AppAvatar(icon: icon),
              const SizedBox(width: AppSpacing.s12),
            ],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(event.label, style: AppTypography.rowTitle(theme)),
                  if (details.isNotEmpty) Text(details, style: helper),
                  const SizedBox(height: AppSpacing.s4),
                  Text(when, style: helper),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
