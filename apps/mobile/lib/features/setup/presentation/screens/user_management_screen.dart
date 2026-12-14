import 'package:mobile/core/format/business_date.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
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
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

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
    final availability = queueableAvailability(
      access,
      Capability.setupUserManage,
      ref.watch(resumeRevalidationProvider),
    );
    final offered =
        availability != ActionAvailability.hidden &&
        availability != ActionAvailability.readOnly;
    final enabled = availability == ActionAvailability.enabled;
    final reason = enabled
        ? null
        : disabledReason(availability) ??
              'Only a company Admin can manage users.';
    final users = ref.watch(staffUsersProvider);
    return switch (users) {
      // UIUX-P5: search first, the role and status chips on one line, the
      // people as one hairline group, and "Add user" in the bar under it.
      AsyncData(:final value) => ActionFooterLayout(
        actions: [
          if (offered)
            SetupAddBar(
              label: 'Add user',
              icon: Icons.person_add_outlined,
              onPressed: enabled ? () => _open(null) : null,
              reason: reason,
            ),
        ],
        builder: (context, inline) => RefreshIndicator(
          color: BrandColors.accentInk(theme.colorScheme),
          onRefresh: () => ref.refresh(staffUsersProvider.future),
          child: ListView(
            padding: AppLayout.scrollPadding(
              context,
              const EdgeInsets.all(AppSpacing.s16),
            ),
            children: [
              // Large text or a short screen: the action leads the list.
              ...inline.reversed,
              ListSearchField(
                controller: _search,
                labelText: 'Search users',
                onChanged: (_) => setState(() {}),
              ),
              const SizedBox(height: AppSpacing.s8),
              _filters(theme, value),
              if (reason != null && !offered) ...[
                const SizedBox(height: AppSpacing.s8),
                SetupNote(reason),
              ],
              const SizedBox(height: AppSpacing.s12),
              // Staff page grants and branch (SET-10).
              const StaffAccessEntry(),
              const SizedBox(height: AppSpacing.s16),
              ..._rows(theme, value, workspace.userId),
            ],
          ),
        ),
      ),
      AsyncError(:final error) => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(staffUsersProvider),
      ),
      _ => const StateView(ViewState.loading),
    };
  }

  /// Role, then status, on one line that scrolls sideways. Each chip
  /// counts the rows it would show; the chosen one carries a check.
  Widget _filters(ThemeData theme, List<StaffUser> users) =>
      SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          children: [
            for (final role in const [
              null,
              StaffRole.admin,
              StaffRole.accountant,
            ]) ...[
              ChoiceChip(
                key: ValueKey('role-${role?.name ?? 'all'}'),
                materialTapTargetSize: MaterialTapTargetSize.padded,
                label: Text(
                  '${role?.label ?? 'All roles'} '
                  '(${users.where((u) => _matches(u, role, _status)).length})',
                ),
                selected: _role == role,
                onSelected: (_) => setState(() => _role = role),
              ),
              const SizedBox(width: AppSpacing.s8),
            ],
            SizedBox(
              height: AppSpacing.s24,
              child: VerticalDivider(
                width: AppSpacing.s8,
                color: theme.colorScheme.outlineVariant,
              ),
            ),
            for (final status in _Status.values) ...[
              const SizedBox(width: AppSpacing.s8),
              ChoiceChip(
                key: ValueKey('status-${status.name}'),
                materialTapTargetSize: MaterialTapTargetSize.padded,
                label: Text(
                  '${status.label} '
                  '(${users.where((u) => _matches(u, _role, status)).length})',
                ),
                selected: _status == status,
                onSelected: (_) => setState(() => _status = status),
              ),
            ],
          ],
        ),
      );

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

  List<Widget> _rows(ThemeData theme, List<StaffUser> users, String selfId) {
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
      Padding(
        padding: const EdgeInsets.only(
          left: AppSpacing.s4,
          bottom: AppSpacing.s8,
        ),
        child: Semantics(
          liveRegion: true,
          container: true,
          child: Text(
            'Showing ${shown.length} of ${countNoun(users.length, 'user')}',
            style: theme.textTheme.bodySmall,
          ),
        ),
      ),
      GroupedListCard(
        dividerIndent: setupRowIndent(context),
        children: [
          for (final user in shown)
            EntityRowTile(
              onTap: () => _open(user),
              initials: AppAvatar.initialsOf(user.name),
              title: user.id == selfId ? '${user.name} (you)' : user.name,
              subtitle: user.email,
              subtitleLines: 2,
              thirdLine: [
                user.role.label,
                if (user.position.isNotEmpty) user.position,
                if (user.locked) 'Locked',
              ].join(' · '),
              // RON-318: the web's "Last Login" column and password note.
              footer: [
                Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.s4),
                  child: Text(
                    [
                      'Last login: ${switch (user.lastLoginAt) {
                        final at? => formatManilaInstant(at),
                        null => 'Never',
                      }}',
                      if (user.mustChangePassword && !user.isSuspended)
                        'Password change required',
                    ].join('\n'),
                    style: AppTypography.helper(theme),
                  ),
                ),
              ],
              // Only what needs noticing: an active account has no pill.
              status: user.isSuspended ? 'Inactive' : null,
            ),
        ],
      ),
    ];
  }
}
