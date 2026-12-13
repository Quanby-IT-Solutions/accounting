import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/staff_users.dart';
import 'package:mobile/features/setup/presentation/providers/staff_users_provider.dart';
import 'package:mobile/features/setup/presentation/screens/staff_access_screen.dart';
import 'package:mobile/features/setup/presentation/screens/staff_user_form_screen.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';

enum _Status {
  all('All'),
  active('Active'),
  inactive('Inactive');

  const _Status(this.label);

  final String label;

  bool matches(StaffUser user) => switch (this) {
    _Status.all => true,
    _Status.active => !user.isSuspended,
    _Status.inactive => user.isSuspended,
  };
}

/// User Management (SET-9, M23): the company's staff, searched and filtered
/// by role and status, with their counts.
class UserManagementScreen extends ConsumerStatefulWidget {
  const UserManagementScreen({super.key});

  @override
  ConsumerState<UserManagementScreen> createState() =>
      _UserManagementScreenState();
}

class _UserManagementScreenState extends ConsumerState<UserManagementScreen> {
  final _search = TextEditingController();
  StaffRole? _role;
  _Status _status = _Status.all;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _open(StaffUser? user) async {
    final done = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => StaffUserFormScreen(user: user)),
    );
    if (done != null && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(done)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.grant(GrantRoutes.userManagement)) {
      return const StateView(ViewState.denied);
    }
    final availability = actionAvailability(
      access,
      Capability.setupUserManage,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    final users = ref.watch(staffUsersProvider);
    return switch (users) {
      AsyncData(:final value) => RefreshIndicator(
        color: BrandColors.accentInk(Theme.of(context).colorScheme),
        onRefresh: () => ref.refresh(staffUsersProvider.future),
        child: ListView(
          padding: AppLayout.scrollPadding(context, const EdgeInsets.all(16)),
          children: [
            if (availability != ActionAvailability.hidden &&
                availability != ActionAvailability.readOnly)
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(52),
                ),
                onPressed: availability == ActionAvailability.enabled
                    ? () => _open(null)
                    : null,
                icon: const Icon(Icons.person_add),
                label: const Text('Add user'),
              ),
            if (availability != ActionAvailability.enabled) ...[
              const SizedBox(height: 8),
              Text(
                disabledReason(availability) ??
                    'Only a company Admin can manage users.',
                style: AppTypography.helper(theme),
              ),
            ],
            const SizedBox(height: 12),
            // Staff page grants and branch (SET-10).
            const StaffAccessEntry(),
            const SizedBox(height: 12),
            ListSearchField(
              controller: _search,
              labelText: 'Search users',
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              children: [
                for (final role in const [
                  null,
                  StaffRole.admin,
                  StaffRole.accountant,
                ])
                  ChoiceChip(
                    key: ValueKey('role-${role?.name ?? 'all'}'),
                    label: Text(
                      '${role?.label ?? 'All roles'} '
                      '(${value.where((u) => _matches(u, role, _status)).length})',
                    ),
                    selected: _role == role,
                    onSelected: (_) => setState(() => _role = role),
                  ),
              ],
            ),
            Wrap(
              spacing: 8,
              children: [
                for (final status in _Status.values)
                  ChoiceChip(
                    key: ValueKey('status-${status.name}'),
                    label: Text(
                      '${status.label} '
                      '(${value.where((u) => _matches(u, _role, status)).length})',
                    ),
                    selected: _status == status,
                    onSelected: (_) => setState(() => _status = status),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            ..._rows(value, workspace.userId),
          ],
        ),
      ),
      AsyncError(:final error) => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(staffUsersProvider),
      ),
      _ => const StateView(ViewState.loading),
    };
  }

  /// Whether [user] is listed under [role] and [status] with the current
  /// search, so each chip counts the rows it would show.
  bool _matches(StaffUser user, StaffRole? role, _Status status) {
    if (role != null && user.role != role) return false;
    if (!status.matches(user)) return false;
    final query = _search.text.trim().toLowerCase();
    return query.isEmpty ||
        [
          user.name,
          user.fullname,
          user.email,
          user.username,
          user.position,
        ].any((v) => v.toLowerCase().contains(query));
  }

  List<Widget> _rows(List<StaffUser> users, String selfId) {
    final shown = users.where((u) => _matches(u, _role, _status)).toList();
    if (shown.isEmpty) {
      final filtered =
          _search.text.trim().isNotEmpty ||
          _role != null ||
          _status != _Status.all;
      return [
        AppEmptyState(
          kind: filtered ? EmptyKind.noMatch : EmptyKind.noData,
          message: 'No users match.',
          onClearFilters: () => setState(() {
            _search.clear();
            _role = null;
            _status = _Status.all;
          }),
        ),
      ];
    }
    return [
      GroupedListCard(
        dividerIndent: 72,
        children: [
          for (final user in shown)
            EntityRowTile(
              onTap: () => _open(user),
              icon: Icons.person_outline,
              title: user.id == selfId ? '${user.name} (you)' : user.name,
              subtitle: user.email,
              subtitleLines: 2,
              thirdLine: [
                user.role.label,
                if (user.position.isNotEmpty) user.position,
                if (user.locked) 'Locked',
              ].join(' · '),
              footer: [
                if (user.isSuspended)
                  const Padding(
                    padding: EdgeInsets.only(top: 4),
                    child: Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: StatusPill('Inactive'),
                    ),
                  ),
              ],
            ),
        ],
      ),
    ];
  }
}
