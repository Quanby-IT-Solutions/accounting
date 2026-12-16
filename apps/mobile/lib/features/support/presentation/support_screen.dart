import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/admin/presentation/platform_support_actions.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/support/data/support_tickets.dart';
import 'package:mobile/features/support/presentation/service_notices_screen.dart';
import 'package:mobile/features/support/presentation/support_writes.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The Support screen's route (Setup → Support).
const supportPath = '/more/support';

/// One page of tickets for the current workspace: the latest (`null`) or
/// the one before a ticket ID. Fresh, never cached (P03); no automatic
/// retry.
final supportPageProvider = FutureProvider.autoDispose
    .family<SupportPage, String?>((ref, beforeId) {
      ref.watch(currentWorkspaceProvider);
      return ref
          .watch(supportTicketsRepositoryProvider)
          .list(beforeId: beforeId);
    }, retry: (_, _) => null);

/// Support (SUP-1, web parity): open a ticket when the server allows it,
/// the company's or your own tickets with Acknowledge and Resolve for a
/// company administrator, and the support contacts, read-only.
class SupportScreen extends ConsumerStatefulWidget {
  const SupportScreen({super.key});

  @override
  ConsumerState<SupportScreen> createState() => _SupportScreenState();
}

class _SupportScreenState extends ConsumerState<SupportScreen> {
  final _subject = TextEditingController();
  final _body = TextEditingController();

  /// The page shown: null for the latest.
  String? _beforeId;
  String? _formProblem;

  @override
  void dispose() {
    _subject.dispose();
    _body.dispose();
    super.dispose();
  }

  void _reload() => ref.invalidate(supportPageProvider(null));

  Future<void> _open() async {
    final problem = supportTicketProblem(_subject.text, _body.text);
    setState(() => _formProblem = problem);
    if (problem != null) return;
    final outcome = await ref.read(supportTicketWritesProvider.notifier).send(
      WriteOperation.supportTicketOpen,
      {'subject': _subject.text.trim(), 'body': _body.text.trim()},
    );
    if (!mounted || outcome == null) return;
    if (outcome == SupportWriteOutcome.done ||
        outcome == SupportWriteOutcome.queued) {
      _subject.clear();
      _body.clear();
      setState(() => _beforeId = null);
    }
    _reload();
  }

  Future<void> _ticketAction(WriteOperation operation, String id) async {
    final outcome = await ref.read(supportTicketWritesProvider.notifier).send(
      operation,
      {'id': id},
    );
    if (!mounted || outcome == null) return;
    ref.invalidate(supportPageProvider(_beforeId));
    if (_beforeId != null) _reload();
  }

  Future<void> _retry() async {
    await ref.read(supportTicketWritesProvider.notifier).retry();
    if (mounted) ref.invalidate(supportPageProvider(_beforeId));
  }

  @override
  Widget build(BuildContext context) {
    final workspace = ref.watch(currentWorkspaceProvider);
    if (workspace == null) return const StateView(ViewState.loading);
    final theme = Theme.of(context);
    final page = ref.watch(supportPageProvider(_beforeId));
    final writes = ref.watch(supportTicketWritesProvider);
    final revalidation = ref.watch(resumeRevalidationProvider);
    // An unknown write settles once the page shows it took effect.
    ref.listen(supportPageProvider(_beforeId), (_, next) {
      final data = next.value;
      if (data == null) return;
      ref
          .read(supportTicketWritesProvider.notifier)
          .reconcile((record) => ticketWriteApplied(record, data));
    });
    final paused = switch (revalidation.phase) {
      RevalidationPhase.idle => null,
      RevalidationPhase.checking => checkingAccessReason,
      RevalidationPhase.unconfirmed => unconfirmedAccessReason,
    };
    final locked = writes.busy || writes.unknown != null || paused != null;
    final data = page.value;
    final canSubmit = data?.canSubmit ?? false;

    final message = supportWriteMessage(
      writes.done ?? writes.unknown,
      writes.outcome,
    );
    final banner = message == null
        ? null
        : _WriteBanner(
            message: message,
            outcome: writes.outcome!,
            onRetry: writes.unknown == null || writes.busy ? null : _retry,
          );

    return ActionFooterLayout(
      actions: [
        if (canSubmit)
          FilledButton(
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(AppSizes.control),
            ),
            onPressed: locked ? null : _open,
            child: Text(writes.busy ? 'Saving…' : 'Open ticket'),
          ),
      ],
      builder: (context, inline) => RefreshIndicator(
        color: BrandColors.accentInk(theme.colorScheme),
        onRefresh: () => ref.refresh(supportPageProvider(_beforeId).future),
        child: ListView(
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.fromLTRB(16, 16, 16, 32),
          ),
          children: [
            Text(
              'Request help with invoice access, transmission, retrieval, or '
              'migration.',
              style: AppTypography.helper(theme),
            ),
            const SizedBox(height: AppSpacing.s16),
            // RON-416: the menu no longer lists the notices. Pushed, so Back
            // returns here with what was typed.
            GroupedListCard(
              children: [
                EntityRowTile(
                  icon: LucideIcons.megaphone,
                  title: 'Service Notices',
                  showChevron: true,
                  onTap: () => context.push(serviceNoticesPath),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.s24),
            if (banner != null) ...[
              banner,
              const SizedBox(height: AppSpacing.s16),
            ],
            if (paused != null) ...[
              OfflineNote(paused, icon: Icons.hourglass_empty),
              const SizedBox(height: AppSpacing.s16),
            ],
            ...page.when(
              skipLoadingOnRefresh: false,
              loading: () => [const StateView(ViewState.loading)],
              error: (error, _) => [
                StateView(
                  viewStateForError(error),
                  onRetry: () => ref.invalidate(supportPageProvider(_beforeId)),
                ),
              ],
              data: (data) => [
                if (data.canSubmit) ...[
                  FormSection(
                    title: 'Open a ticket',
                    children: [
                      TextField(
                        controller: _subject,
                        enabled: !locked,
                        maxLength: supportSubjectMax,
                        textInputAction: TextInputAction.next,
                        decoration: const InputDecoration(labelText: 'Subject'),
                      ),
                      TextField(
                        controller: _body,
                        enabled: !locked,
                        maxLength: supportBodyMax,
                        minLines: 4,
                        maxLines: 8,
                        keyboardType: TextInputType.multiline,
                        decoration: InputDecoration(
                          labelText: 'Description',
                          errorText: _formProblem,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.s24),
                ],
                _Contacts(data.contacts),
                // RON-322: the server says who may edit them.
                if (data.canEditContacts)
                  EditSupportContactsButton(
                    contacts: data.contacts,
                    enabled: !locked,
                    onSaved: () => ref.invalidate(supportPageProvider),
                  ),
                const SizedBox(height: AppSpacing.s24),
                AppGroupLabel(
                  data.canResolve ? 'Company tickets' : 'Your tickets',
                ),
                if (data.tickets.isEmpty)
                  const AppEmptyState(
                    kind: EmptyKind.noData,
                    message: 'No support tickets.',
                  )
                else
                  GroupedListCard(
                    children: [
                      for (final ticket in data.tickets)
                        _TicketRow(
                          ticket: ticket,
                          canResolve: data.canResolve,
                          enabled: !locked,
                          onAcknowledge: () => _ticketAction(
                            WriteOperation.supportTicketAcknowledge,
                            ticket.id,
                          ),
                          onResolve: () => _ticketAction(
                            WriteOperation.supportTicketResolve,
                            ticket.id,
                          ),
                        ),
                    ],
                  ),
                _Pager(
                  newer: _beforeId == null
                      ? null
                      : () => setState(() => _beforeId = null),
                  newerLabel: 'Latest tickets',
                  older: data.nextCursor == null
                      ? null
                      : () => setState(() => _beforeId = data.nextCursor),
                  olderLabel: 'Older tickets',
                ),
              ],
            ),
            ...inline,
          ],
        ),
      ),
    );
  }
}

/// Whether [page] shows that [record]'s ticket write took effect: the new
/// ticket open and yours, the ticket acknowledged, or resolved.
bool ticketWriteApplied(OperationRecord record, SupportPage page) {
  final payload = OperationRecordStore.payloadOf(record);
  final operation = WriteOperation.values
      .where((op) => op.id == record.kind)
      .firstOrNull;
  return switch (operation) {
    WriteOperation.supportTicketOpen => page.tickets.any(
      (t) =>
          t.open &&
          t.openedByCurrentUser &&
          t.subject == payload['subject'] &&
          t.body == payload['body'],
    ),
    WriteOperation.supportTicketAcknowledge => page.tickets.any(
      (t) => t.id == payload['id'] && t.firstResponseAt != null,
    ),
    WriteOperation.supportTicketResolve => page.tickets.any(
      (t) => t.id == payload['id'] && t.status == 'resolved',
    ),
    _ => false,
  };
}

/// The last write's fixed message: done on the positive wash, unknown
/// neutral with Try again (never red), a refusal on the danger wash.
class _WriteBanner extends StatelessWidget {
  const _WriteBanner({
    required this.message,
    required this.outcome,
    required this.onRetry,
  });

  final String message;
  final SupportWriteOutcome outcome;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final (tone, icon) = switch (outcome) {
      SupportWriteOutcome.done => (
        OfflineTone.ready,
        Icons.check_circle_outline,
      ),
      SupportWriteOutcome.unknown => (OfflineTone.neutral, Icons.help_outline),
      SupportWriteOutcome.queued ||
      SupportWriteOutcome.paused ||
      SupportWriteOutcome.offline => (OfflineTone.caution, Icons.cloud_off),
      _ => (OfflineTone.danger, Icons.error_outline),
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        OfflineNote(message, icon: icon, tone: tone, live: true),
        if (outcome == SupportWriteOutcome.unknown) ...[
          const SizedBox(height: AppSpacing.s8),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(48, AppSizes.controlSmall),
              ),
              onPressed: onRetry,
              icon: const Icon(Icons.refresh),
              label: const Text('Try again'),
            ),
          ),
        ],
      ],
    );
  }
}

/// The support contacts.
class _Contacts extends StatelessWidget {
  const _Contacts(this.contacts);

  final SupportContacts contacts;

  @override
  Widget build(BuildContext context) {
    if (contacts.isEmpty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          const AppGroupLabel('Support contacts'),
          Text(
            'Support contact details are pending.',
            style: AppTypography.helper(Theme.of(context)),
          ),
        ],
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const AppGroupLabel('Support contacts'),
        OfflineFactsCard([
          ('Contact channels', contacts.channels.trim()),
          ('Support hours', contacts.hours.trim()),
          ('Escalation', contacts.escalation.trim()),
        ]),
      ],
    );
  }
}

/// One ticket: number and subject, its status, when it was opened and
/// acknowledged (Manila), the description, and the administrator actions.
class _TicketRow extends StatelessWidget {
  const _TicketRow({
    required this.ticket,
    required this.canResolve,
    required this.enabled,
    required this.onAcknowledge,
    required this.onResolve,
  });

  final SupportTicket ticket;
  final bool canResolve;
  final bool enabled;
  final VoidCallback onAcknowledge;
  final VoidCallback onResolve;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = ticket.status.isEmpty
        ? ticket.status
        : '${ticket.status[0].toUpperCase()}${ticket.status.substring(1)}';
    final acknowledged = ticket.firstResponseAt;
    // The web's rules: only an open ticket; acknowledge only someone else's
    // ticket that nobody acknowledged yet.
    final canAcknowledge =
        canResolve &&
        ticket.open &&
        acknowledged == null &&
        !ticket.openedByCurrentUser;
    final canClose = canResolve && ticket.open;
    Widget action(String label, IconData icon, VoidCallback onPressed) =>
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(48, AppSizes.controlSmall),
          ),
          onPressed: enabled ? onPressed : null,
          icon: Icon(icon),
          label: Text(label),
        );
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Wrap(
            spacing: AppSpacing.s8,
            runSpacing: AppSpacing.s4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                '#${ticket.id} ${ticket.subject}',
                style: AppTypography.rowTitle(theme),
              ),
              StatusPill(
                status,
                tone: ticket.open ? StatusTone.outlined : StatusTone.strong,
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(
            '${formatManilaInstant(ticket.createdAt)} (Manila)',
            style: AppTypography.helper(theme),
          ),
          if (acknowledged != null)
            Text(
              'Acknowledged ${formatManilaInstant(acknowledged)} (Manila)',
              style: AppTypography.helper(theme),
            ),
          const SizedBox(height: AppSpacing.s8),
          Text(ticket.body, style: theme.textTheme.bodyMedium),
          if (canAcknowledge || canClose) ...[
            const SizedBox(height: AppSpacing.s12),
            Wrap(
              spacing: AppSpacing.s8,
              runSpacing: AppSpacing.s8,
              children: [
                if (canAcknowledge)
                  action(
                    'Acknowledge ticket',
                    Icons.mark_email_read_outlined,
                    onAcknowledge,
                  ),
                if (canClose)
                  action('Resolve ticket', Icons.task_alt_outlined, onResolve),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// "Latest" and "Older" page buttons, as on the web.
class _Pager extends StatelessWidget {
  const _Pager({
    required this.newer,
    required this.newerLabel,
    required this.older,
    required this.olderLabel,
  });

  final VoidCallback? newer;
  final String newerLabel;
  final VoidCallback? older;
  final String olderLabel;

  @override
  Widget build(BuildContext context) {
    if (newer == null && older == null) return const SizedBox.shrink();
    Widget button(String label, VoidCallback onPressed) => OutlinedButton(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(48, AppSizes.controlSmall),
      ),
      onPressed: onPressed,
      child: Text(label),
    );
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s12),
      child: Wrap(
        spacing: AppSpacing.s8,
        runSpacing: AppSpacing.s8,
        children: [
          if (newer case final onNewer?) button(newerLabel, onNewer),
          if (older case final onOlder?) button(olderLabel, onOlder),
        ],
      ),
    );
  }
}

/// The pager, for the Service Notices screen too.
Widget supportPager({
  required VoidCallback? newer,
  required String newerLabel,
  required VoidCallback? older,
  required String olderLabel,
}) => _Pager(
  newer: newer,
  newerLabel: newerLabel,
  older: older,
  olderLabel: olderLabel,
);

/// The write banner, for the Service Notices screen too.
Widget supportWriteBanner({
  required String message,
  required SupportWriteOutcome outcome,
  required VoidCallback? onRetry,
}) => _WriteBanner(message: message, outcome: outcome, onRetry: onRetry);
