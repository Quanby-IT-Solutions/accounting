import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/admin_write.dart';
import 'package:mobile/features/admin/data/client_workspaces_admin.dart';
import 'package:mobile/features/admin/presentation/admin_widgets.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// RON-320: who of the home company's staff may enter one client, and as
/// what (the web's "Staff access" dialog).
class ClientStaffScreen extends StatelessWidget {
  const ClientStaffScreen({super.key, required this.clientId});

  final String clientId;

  @override
  Widget build(BuildContext context) => AdminGate(
    allowed: (facts) => facts.isPlatformAdmin || facts.isFirmAdmin,
    builder: (_) => _Staff(clientId),
  );
}

class _Staff extends ConsumerStatefulWidget {
  const _Staff(this.clientId);

  final String clientId;

  @override
  ConsumerState<_Staff> createState() => _StaffState();
}

class _StaffState extends ConsumerState<_Staff> {
  final _writes = AdminWrites();
  String? _staffId;
  String _role = 'accountant';
  String? _notice;
  bool _failed = false;
  bool _busy = false;

  void _reload() {
    ref.invalidate(clientMembersProvider(widget.clientId));
    ref.invalidate(clientDirectoryProvider);
  }

  Future<void> _run(
    WriteOperation operation,
    Map<String, Object?> payload,
    Future<void> Function(Options options) request,
    String done,
  ) async {
    setState(() {
      _busy = true;
      _notice = null;
    });
    final outcome = await _writes.send(operation, payload, request);
    if (!mounted) return;
    setState(() {
      _busy = false;
      _failed = outcome != AdminWriteOutcome.done;
      _notice = _failed ? adminFailureMessage(outcome) : done;
      if (!_failed && operation == WriteOperation.clientMemberSave) {
        _staffId = null;
      }
    });
    _reload();
  }

  Future<void> _remove(ClientMember member) async {
    final confirmed = await confirmAdminAction(
      context,
      title: 'Remove access?',
      message:
          'Remove ${member.label} from this client? Their saved accounting '
          'records are retained.',
      action: 'Remove access',
    );
    if (!confirmed || !mounted) return;
    final repository = ref.read(clientWorkspacesAdminRepositoryProvider);
    await _run(
      WriteOperation.clientMemberRemove,
      {'id': widget.clientId, 'userId': member.userId},
      (options) => repository.revoke(widget.clientId, member.userId, options),
      'Staff access removed.',
    );
  }

  Future<void> _save() async {
    final userId = _staffId;
    if (userId == null) return;
    final role = _role;
    final repository = ref.read(clientWorkspacesAdminRepositoryProvider);
    await _run(
      WriteOperation.clientMemberSave,
      {'id': widget.clientId, 'userId': userId, 'role': role},
      (options) => repository.assign(widget.clientId, userId, role, options),
      'Client access saved.',
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final directory = ref.watch(clientDirectoryProvider);
    final data = directory.value;
    if (data == null) {
      return directory.hasError
          ? StateView(viewStateForError(directory.error), onRetry: _reload)
          : const StateView(ViewState.loading);
    }
    final client = data.byId(widget.clientId);
    if (client == null || !data.canManage || !client.canManage) {
      return const StateView(ViewState.denied);
    }
    final members = ref.watch(clientMembersProvider(widget.clientId));
    final paused = adminPausedReason(ref);
    final locked = _busy || paused != null;
    final notice = _notice;

    return ListView(
      padding: AppLayout.scrollPadding(
        context,
        const EdgeInsets.fromLTRB(16, 16, 16, 32),
      ),
      children: [
        Text(
          'Staff access — ${client.displayName}',
          style: AppTypography.sectionTitle(theme),
        ),
        const SizedBox(height: AppSpacing.s8),
        Text(
          'Assign existing staff from your home company to this client. Client '
          'access does not grant access to your other clients.',
          style: AppTypography.helper(theme),
        ),
        const SizedBox(height: AppSpacing.s16),
        if (notice != null) AdminNotice(notice, failed: _failed),
        if (paused != null) AdminNotice(paused, failed: true),
        ...members.when(
          skipLoadingOnRefresh: false,
          loading: () => [const StateView(ViewState.loading)],
          error: (error, _) => [
            StateView(viewStateForError(error), onRetry: _reload),
          ],
          data: (list) => [
            if (list.isEmpty)
              Text(
                'No explicit staff assignments yet. Home-company '
                'administrators retain client management access.',
                style: AppTypography.helper(theme),
              )
            else
              GroupedListCard(
                children: [
                  for (final member in list)
                    Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppSpacing.s16,
                        vertical: AppSpacing.s12,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            member.label,
                            style: AppTypography.rowTitle(theme),
                          ),
                          Text(
                            '${member.email} · '
                            '${clientRoleLabels[member.role] ?? member.role}',
                            style: AppTypography.helper(theme),
                          ),
                          const SizedBox(height: AppSpacing.s8),
                          Align(
                            alignment: AlignmentDirectional.centerStart,
                            child: AdminAction(
                              label: 'Remove access',
                              icon: Icons.person_remove_outlined,
                              onPressed: locked ? null : () => _remove(member),
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
          ],
        ),
        const SizedBox(height: AppSpacing.s24),
        DropdownButtonFormField<String>(
          // A saved assignment clears the choice.
          key: ValueKey(_staffId),
          initialValue: _staffId,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Staff member'),
          hint: const Text('Choose a home-company staff member'),
          items: [
            for (final staff in data.staff)
              DropdownMenuItem(
                value: staff.id,
                child: Text(
                  '${staff.label} — ${staff.email}',
                  overflow: TextOverflow.ellipsis,
                ),
              ),
          ],
          onChanged: locked
              ? null
              : (value) => setState(() => _staffId = value),
        ),
        const SizedBox(height: AppSpacing.s16),
        DropdownButtonFormField<String>(
          initialValue: _role,
          isExpanded: true,
          decoration: const InputDecoration(
            labelText: 'Client role',
            helperText:
                'Administrators manage this client’s setup. Accountants work '
                'on permitted records. Viewers have read access.',
            helperMaxLines: 4,
          ),
          items: [
            for (final role in clientRoleLabels.entries)
              DropdownMenuItem(value: role.key, child: Text(role.value)),
          ],
          onChanged: locked
              ? null
              : (value) => setState(() => _role = value ?? _role),
        ),
        if (data.staff.isEmpty) ...[
          const SizedBox(height: AppSpacing.s12),
          Text(
            'Add staff in your home company’s User Management first.',
            style: AppTypography.helper(theme),
          ),
        ],
        const SizedBox(height: AppSpacing.s16),
        FilledButton(
          style: FilledButton.styleFrom(
            minimumSize: const Size.fromHeight(AppSizes.control),
          ),
          onPressed: locked || _staffId == null ? null : _save,
          child: Text(_busy ? 'Saving…' : 'Save client access'),
        ),
      ],
    );
  }
}
