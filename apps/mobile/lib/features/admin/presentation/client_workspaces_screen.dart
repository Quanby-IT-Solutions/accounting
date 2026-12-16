import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/admin_write.dart';
import 'package:mobile/features/admin/data/client_workspaces_admin.dart';
import 'package:mobile/features/admin/presentation/admin_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The Client Workspaces screen's route (Setup → Client Workspaces).
const clientWorkspacesPath = '/more/client-workspaces';

/// RON-320: firm and platform administrators only, as on the web. The list,
/// and what each row allows, are the server's.
class ClientWorkspacesScreen extends StatelessWidget {
  const ClientWorkspacesScreen({super.key});

  @override
  Widget build(BuildContext context) => AdminGate(
    allowed: (facts) => facts.isPlatformAdmin || facts.isFirmAdmin,
    builder: (_) => const _ClientList(),
  );
}

class _ClientList extends ConsumerStatefulWidget {
  const _ClientList();

  @override
  ConsumerState<_ClientList> createState() => _ClientListState();
}

class _ClientListState extends ConsumerState<_ClientList> {
  final _writes = AdminWrites();
  final _search = TextEditingController();
  String? _notice;
  bool _noticeFailed = false;
  bool _busy = false;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _reload() => ref.invalidate(clientDirectoryProvider);

  void _say(String message, {bool failed = false}) => setState(() {
    _notice = message;
    _noticeFailed = failed;
  });

  Future<void> _add(ClientDirectory directory) async {
    var legalName = '', tradeName = '', tin = '';
    final repository = ref.read(clientWorkspacesAdminRepositoryProvider);
    final created = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) => AdminFormDialog(
        title: 'Add client workspace',
        action: 'Create client workspace',
        intro: [
          'Create a separate set of books for this client. Complete its '
              'registration and accounting setup after opening it.',
          ?directory.creationMessage,
        ].join(' '),
        canSubmit: () => legalName.trim().isNotEmpty,
        fields: (enabled, changed) => [
          TextFormField(
            enabled: enabled,
            maxLength: 200,
            textInputAction: TextInputAction.next,
            decoration: const InputDecoration(
              labelText: 'Registered / legal name',
            ),
            onChanged: (value) {
              legalName = value;
              changed();
            },
          ),
          TextFormField(
            enabled: enabled,
            maxLength: 200,
            textInputAction: TextInputAction.next,
            decoration: const InputDecoration(
              labelText: 'Trade name (optional)',
            ),
            onChanged: (value) => tradeName = value,
          ),
          TextFormField(
            enabled: enabled,
            maxLength: 30,
            decoration: const InputDecoration(
              labelText: 'TIN (optional)',
              helperText:
                  'Use the client’s registration details. You can '
                  'complete these in Company Profile.',
              helperMaxLines: 4,
            ),
            onChanged: (value) => tin = value,
          ),
        ],
        submit: () async {
          final body = <String, Object?>{
            'legalName': legalName.trim(),
            if (tradeName.trim().isNotEmpty) 'tradeName': tradeName.trim(),
            if (tin.trim().isNotEmpty) 'tin': tin.trim(),
          };
          final outcome = await _writes.send(
            WriteOperation.clientCreate,
            body,
            (options) => repository.create(body, options),
          );
          if (outcome == AdminWriteOutcome.unknown) _reload();
          return outcome == AdminWriteOutcome.done
              ? null
              : adminFailureMessage(
                  outcome,
                  invalid:
                      'Enter a valid client TIN, or leave it blank until '
                      'Company Profile is ready.',
                  conflict:
                      'This TIN already belongs to a company workspace. '
                      'Existing companies cannot be claimed here.',
                );
        },
      ),
    );
    if (!mounted || created != true) return;
    _search.clear();
    _say(
      'Client workspace created. Switch to it to enter its own company and '
      'tax registration details.',
    );
    _reload();
  }

  Future<void> _setStatus(AdminClient client) async {
    final restore = client.isArchived;
    final confirmed = await confirmAdminAction(
      context,
      title: restore ? 'Restore client?' : 'Archive client?',
      message:
          '${restore ? 'Restore' : 'Archive'} ${client.name}? Saved records '
          'and staff assignments are retained.',
      action: restore ? 'Restore' : 'Archive',
    );
    if (!confirmed || !mounted) return;
    final status = restore ? 'active' : 'archived';
    setState(() => _busy = true);
    final repository = ref.read(clientWorkspacesAdminRepositoryProvider);
    final outcome = await _writes.send(
      WriteOperation.clientStatus,
      {'id': client.id, 'status': status},
      (options) => repository.setStatus(client.id, status, options),
    );
    if (!mounted) return;
    _busy = false;
    outcome == AdminWriteOutcome.done
        ? _say(
            restore
                ? 'Client workspace restored.'
                : 'Client workspace archived. Its records remain saved.',
          )
        : _say(adminFailureMessage(outcome), failed: true);
    _reload();
  }

  Future<void> _open(AdminClient client) async {
    setState(() => _busy = true);
    try {
      await ref
          .read(workspaceControllerProvider.notifier)
          .openClientWorkspace(client.id);
    } catch (_) {
      if (!mounted) return;
      _busy = false;
      _say('This workspace could not be opened. Try again.', failed: true);
      _reload();
      return;
    }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _delete(AdminClient client) async {
    var typed = '';
    final repository = ref.read(clientWorkspacesAdminRepositoryProvider);
    final deleted = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) => AdminFormDialog(
        title: 'Delete client workspace?',
        action: 'Delete client',
        destructive: true,
        intro:
            'Deleting ${client.name} removes it from the workspace list and '
            'blocks access for everyone. Its accounting records are retained. '
            'This action cannot be undone here.',
        canSubmit: () => typed.trim() == client.name.trim(),
        fields: (enabled, changed) => [
          Text(
            client.name,
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: AppSpacing.s8),
          TextFormField(
            enabled: enabled,
            autocorrect: false,
            enableSuggestions: false,
            decoration: const InputDecoration(
              labelText: 'Type the client name to confirm',
            ),
            onChanged: (value) {
              typed = value;
              changed();
            },
          ),
        ],
        submit: () async {
          final name = typed.trim();
          final outcome = await _writes.send(
            WriteOperation.clientDelete,
            {'id': client.id, 'confirmationName': name},
            (options) => repository.remove(client.id, name, options),
          );
          if (outcome == AdminWriteOutcome.unknown) _reload();
          return outcome == AdminWriteOutcome.done
              ? null
              : adminFailureMessage(
                  outcome,
                  conflict:
                      'This client can’t be deleted now. Its name may have '
                      'changed, it may be a user’s home company or manage other '
                      'workspaces, or it is the workspace you are in.',
                );
        },
      ),
    );
    if (!mounted) return;
    if (deleted == true) {
      _say('Client workspace deleted. Its accounting records are retained.');
    }
    _reload();
  }

  @override
  Widget build(BuildContext context) {
    final workspace = ref.watch(currentWorkspaceProvider);
    if (workspace == null && ref.watch(noCompanyProvider) == null) {
      return const StateView(ViewState.loading);
    }
    final theme = Theme.of(context);
    final directory = ref.watch(clientDirectoryProvider);
    final paused = adminPausedReason(ref);
    final locked = _busy || paused != null;
    final notice = _notice;

    return RefreshIndicator(
      onRefresh: () => ref.refresh(clientDirectoryProvider.future),
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          Text(
            'Keep each client’s company profile, books, invoices, and tax '
            'returns in its own workspace.',
            style: AppTypography.helper(theme),
          ),
          const SizedBox(height: AppSpacing.s16),
          if (notice != null) AdminNotice(notice, failed: _noticeFailed),
          if (paused != null) AdminNotice(paused, failed: true),
          ...directory.when(
            skipLoadingOnRefresh: false,
            loading: () => [const StateView(ViewState.loading)],
            error: (error, _) => [
              StateView(viewStateForError(error), onRetry: _reload),
            ],
            data: (data) {
              final term = _search.text.trim().toLowerCase();
              final visible = data.workspaces
                  .where(
                    (w) => '${w.name} ${w.tradeName ?? ''} ${w.tin}'
                        .toLowerCase()
                        .contains(term),
                  )
                  .toList();
              // An account with no company of its own has no switcher, so
              // it opens a client from here, as on the web.
              final noHome = !data.workspaces.any((w) => w.isHome);
              return [
                if (data.canCreate) ...[
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: AdminAction(
                      label: 'Add client workspace',
                      icon: Icons.add,
                      onPressed: locked ? null : () => _add(data),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s16),
                ],
                if (data.canManage && !data.firmEnabled) ...[
                  Text(
                    'Adding your first client enables client workspace '
                    'management for your home company. Each new client starts '
                    'with its own company setup.',
                    style: AppTypography.helper(theme),
                  ),
                  const SizedBox(height: AppSpacing.s16),
                ],
                TextField(
                  controller: _search,
                  decoration: const InputDecoration(
                    labelText: 'Search name or TIN',
                    prefixIcon: Icon(Icons.search),
                  ),
                  onChanged: (_) => setState(() {}),
                ),
                const SizedBox(height: AppSpacing.s8),
                Text(
                  '${data.portfolioInvoiceCount} portfolio invoices · '
                  '${visible.length} '
                  'workspace${visible.length == 1 ? '' : 's'}',
                  style: AppTypography.helper(theme),
                ),
                const SizedBox(height: AppSpacing.s12),
                if (visible.isEmpty)
                  AppEmptyState(
                    kind: EmptyKind.noData,
                    message: term.isEmpty
                        ? 'No client workspaces are assigned to you yet. Ask '
                              'your company administrator for access.'
                        : 'No client workspaces match your search.',
                  )
                else
                  GroupedListCard(
                    children: [
                      for (final client in visible)
                        _ClientRow(
                          client: client,
                          current: client.id == data.activeCompanyId,
                          manage: data.canManage && client.canManage,
                          enabled: !locked,
                          // As on the web: not the workspace you are in.
                          canArchive:
                              client.isArchived ||
                              client.id != workspace?.companyId,
                          canDeleteNow:
                              client.id != workspace?.companyId &&
                              client.id != data.activeCompanyId,
                          onStaff: () => context.go(
                            '$clientWorkspacesPath/'
                            '${Uri.encodeComponent(client.id)}/staff',
                          ),
                          onStatus: () => _setStatus(client),
                          onDelete: () => _delete(client),
                          onOpen:
                              noHome &&
                                  client.canEnter &&
                                  !client.isArchived &&
                                  client.id != workspace?.companyId
                              ? () => _open(client)
                              : null,
                        ),
                    ],
                  ),
              ];
            },
          ),
        ],
      ),
    );
  }
}

class _ClientRow extends StatelessWidget {
  const _ClientRow({
    required this.client,
    required this.current,
    required this.manage,
    required this.enabled,
    required this.canArchive,
    required this.canDeleteNow,
    required this.onStaff,
    required this.onStatus,
    required this.onDelete,
    required this.onOpen,
  });

  final AdminClient client;
  final VoidCallback? onOpen;
  final bool current;
  final bool manage;
  final bool enabled;
  final bool canArchive;
  final bool canDeleteNow;
  final VoidCallback onStaff;
  final VoidCallback onStatus;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final delete = client.canDelete && !client.isHome;
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(client.displayName, style: AppTypography.rowTitle(theme)),
          if (client.tradeName != null && client.tradeName != client.name)
            Text(client.name, style: helper),
          Text(
            client.isHome ? 'Home company' : 'Client workspace',
            style: helper,
          ),
          const SizedBox(height: AppSpacing.s8),
          Wrap(
            spacing: AppSpacing.s8,
            runSpacing: AppSpacing.s4,
            children: [
              StatusPill(
                client.statusLabel,
                tone: client.isArchived
                    ? StatusTone.neutral
                    : client.onboardingFinished
                    ? StatusTone.info
                    : StatusTone.outlined,
              ),
              if (current)
                const StatusPill('Current workspace', tone: StatusTone.tag),
            ],
          ),
          const SizedBox(height: AppSpacing.s8),
          Text(
            'TIN ${client.tin.isEmpty ? 'Not configured' : client.tin}',
            style: helper,
          ),
          Text('Invoices ${client.invoiceCount}', style: helper),
          Text('Your access: ${client.accessLabel}', style: helper),
          if (onOpen != null) ...[
            const SizedBox(height: AppSpacing.s12),
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: AdminAction(
                label: 'Open workspace',
                icon: Icons.login,
                onPressed: enabled ? onOpen : null,
              ),
            ),
          ],
          if (manage || delete) ...[
            const SizedBox(height: AppSpacing.s12),
            Wrap(
              spacing: AppSpacing.s8,
              runSpacing: AppSpacing.s8,
              children: [
                if (manage) ...[
                  AdminAction(
                    label: 'Staff access',
                    icon: Icons.group_outlined,
                    onPressed: enabled ? onStaff : null,
                  ),
                  AdminAction(
                    label: client.isArchived ? 'Restore' : 'Archive',
                    icon: client.isArchived
                        ? Icons.unarchive_outlined
                        : Icons.archive_outlined,
                    onPressed: enabled && canArchive ? onStatus : null,
                  ),
                ],
                if (delete)
                  AdminAction(
                    label: 'Delete client',
                    icon: Icons.delete_outline,
                    onPressed: enabled && canDeleteNow ? onDelete : null,
                  ),
              ],
            ),
            if ((manage && !canArchive) || (delete && !canDeleteNow)) ...[
              const SizedBox(height: AppSpacing.s8),
              Text(
                'Switch to another workspace before archiving or deleting '
                'this client.',
                style: helper,
              ),
            ],
          ],
        ],
      ),
    );
  }
}
