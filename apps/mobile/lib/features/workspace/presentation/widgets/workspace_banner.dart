import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The persistent context banner (WSP-1, M04): the seller and branch every
/// screen is working in. "All branches" reads "All branches (reporting)"
/// (P04). Users with a choice get a Switch button; staff only see the banner.
class WorkspaceBanner extends ConsumerWidget {
  const WorkspaceBanner({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final workspace = ref.watch(currentWorkspaceProvider);
    if (workspace == null) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final reporting = workspace.branchId == null;
    final background = reporting
        ? colors.tertiaryContainer
        : colors.surfaceContainerHigh;
    final foreground = reporting
        ? colors.onTertiaryContainer
        : colors.onSurface;
    final canSwitch = switchChoices(ref, workspace).any;
    return Material(
      color: background,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 8, 4),
        child: Row(
          children: [
            Icon(
              reporting ? Icons.bar_chart : Icons.storefront_outlined,
              size: 20,
              color: foreground,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Semantics(
                container: true,
                label:
                    'Workspace: ${workspace.companyName}, '
                    '${workspace.branchBannerLabel}',
                excludeSemantics: true,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      workspace.companyName,
                      style: theme.textTheme.titleSmall?.copyWith(
                        color: foreground,
                      ),
                      overflow: TextOverflow.ellipsis,
                      maxLines: 1,
                    ),
                    Text(
                      workspace.branchBannerLabel,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: foreground,
                      ),
                      overflow: TextOverflow.ellipsis,
                      maxLines: 1,
                    ),
                  ],
                ),
              ),
            ),
            if (canSwitch)
              TextButton(
                onPressed: () => openWorkspaceSwitcher(context, ref),
                style: TextButton.styleFrom(
                  foregroundColor: foreground,
                  minimumSize: const Size(48, 48),
                ),
                // Spoken as "Switch workspace, button".
                child: const Text('Switch', semanticsLabel: 'Switch workspace'),
              )
            else
              const SizedBox(height: 48),
          ],
        ),
      ),
    );
  }
}

/// Which parts of the switcher [workspace] offers. The server decides the
/// options (`selectableCompanies`, the branch list); the capability keys
/// decide whether the shell offers them at all (`workspace.company.switch`,
/// `workspace.branch.select`). The server rechecks every switch (P02).
({bool company, bool branch, bool any}) switchChoices(
  WidgetRef ref,
  Workspace workspace,
) {
  final access = ref.watch(accessProvider).value;
  final company =
      workspace.canSwitchCompany &&
      (access?.can(Capability.workspaceCompanySwitch) ?? false);
  final branch =
      workspace.canSwitchBranch &&
      (access?.can(Capability.workspaceBranchSelect) ?? false);
  return (company: company, branch: branch, any: company || branch);
}

/// A target picked in the switcher.
class _Target {
  const _Target.company(this.companyId, this.label)
    : branchId = null,
      allBranches = false;
  const _Target.branch(this.companyId, int this.branchId, this.label)
    : allBranches = false;
  const _Target.allBranches(this.companyId)
    : branchId = null,
      allBranches = true,
      label = 'All branches (reporting)';

  final String companyId;
  final int? branchId;
  final bool allBranches;
  final String label;
}

/// Opens the switcher, then confirms and switches (WSP-1, RF-2).
Future<void> openWorkspaceSwitcher(BuildContext context, WidgetRef ref) async {
  final workspace = ref.read(currentWorkspaceProvider);
  if (workspace == null) return;
  final choices = switchChoices(ref, workspace);
  final messenger = ScaffoldMessenger.of(context);
  final target = await showModalBottomSheet<_Target>(
    useRootNavigator: true,

    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (context) => _SwitcherSheet(
      workspace: workspace,
      showCompanies: choices.company,
      showBranches: choices.branch,
    ),
  );
  if (target == null || !context.mounted) return;
  if (!await confirmWorkspaceSwitch(context, ref, target.label)) return;
  final outcome = await ref
      .read(workspaceControllerProvider.notifier)
      .switchTo(
        target.companyId,
        branchId: target.branchId,
        allBranches: target.allBranches,
      );
  final notice = switch (outcome) {
    SwitchOutcome.denied =>
      'You don’t have access to that workspace. You’re still in '
          '${workspace.companyName}.',
    SwitchOutcome.noBranch =>
      '${target.label} has no branch you can open yet; its setup isn’t '
          'finished. You’re still in ${workspace.companyName}.',
    _ => null,
  };
  if (notice != null) {
    messenger.showSnackBar(
      SnackBar(behavior: SnackBarBehavior.floating, content: Text(notice)),
    );
  }
}

/// Asks before leaving the workspace (P03), and before discarding unsaved
/// forms (RF-2). Returns whether to switch; on yes the forms are discarded.
Future<bool> confirmWorkspaceSwitch(
  BuildContext context,
  WidgetRef ref,
  String targetLabel,
) async {
  final unsaved = ref.read(unsavedChangesProvider).isNotEmpty;
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text('Switch to $targetLabel?'),
      content: Text(
        unsaved
            ? 'You have unsaved changes. Switching discards them. Anything '
                  'still loading stops, and this workspace’s screens close.'
            : 'Anything still loading stops, and this workspace’s screens '
                  'close.',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(true),
          child: Text(unsaved ? 'Discard and switch' : 'Switch'),
        ),
      ],
    ),
  );
  if (confirmed != true) return false;
  ref.read(unsavedChangesProvider.notifier).discardAll();
  return true;
}

class _SwitcherSheet extends ConsumerStatefulWidget {
  const _SwitcherSheet({
    required this.workspace,
    required this.showCompanies,
    required this.showBranches,
  });

  final Workspace workspace;
  final bool showCompanies;
  final bool showBranches;

  @override
  ConsumerState<_SwitcherSheet> createState() => _SwitcherSheetState();
}

class _SwitcherSheetState extends ConsumerState<_SwitcherSheet> {
  late Future<SwitchOptions> _options = _load();

  Future<SwitchOptions> _load() =>
      ref.read(workspaceControllerProvider.notifier).loadSwitchOptions();

  /// The row picked but not yet switched to.
  _Target? _pick;

  String _invoices(int? count) => switch (count) {
    null => '',
    1 => '1 invoice',
    _ => '$count invoices',
  };

  /// One radio-style row: a check and a secondaryContainer tint when
  /// selected. Tapping the current workspace drops the pick.
  Widget _row({
    required IconData icon,
    required String title,
    required String? subtitle,
    required bool current,
    required _Target target,
  }) {
    final colors = Theme.of(context).colorScheme;
    final pick = _pick;
    final picked =
        pick != null &&
        pick.companyId == target.companyId &&
        pick.branchId == target.branchId &&
        pick.allBranches == target.allBranches;
    return ListTile(
      leading: Icon(icon),
      title: Text(title),
      subtitle: subtitle == null ? null : Text(subtitle),
      selected: picked || (pick == null && current),
      selectedColor: colors.onSecondaryContainer,
      selectedTileColor: colors.secondaryContainer,
      trailing: current || picked
          ? Icon(Icons.check, semanticLabel: current ? 'Current' : 'Selected')
          : null,
      onTap: current
          ? (pick == null ? null : () => setState(() => _pick = null))
          : () => setState(() => _pick = target),
    );
  }

  @override
  Widget build(BuildContext context) {
    final workspace = widget.workspace;
    return FutureBuilder<SwitchOptions>(
      future: _options,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return StateView(
            viewStateForError(snapshot.error),
            onRetry: () => setState(() => _options = _load()),
          );
        }
        final options = snapshot.data;
        if (options == null) {
          return const SizedBox(
            height: 200,
            child: StateView(ViewState.loading),
          );
        }
        final companies = widget.showCompanies
            ? options.companies
            : const <ClientWorkspace>[];
        final branches = widget.showBranches ? options.branches : null;
        if (companies.isEmpty && branches == null) {
          return const StateView(
            ViewState.empty,
            title: 'Nothing to switch to',
            message: 'This workspace is the only one you can open.',
          );
        }
        final pick = _pick;
        return Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Flexible(
              child: ListView(
                shrinkWrap: true,
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                children: [
                  if (companies.isNotEmpty)
                    GroupedListCard(
                      title: 'Seller',
                      children: [
                        for (final company in companies)
                          _row(
                            icon: Icons.storefront_outlined,
                            title: company.displayName,
                            subtitle: [
                              if (company.isHome) 'Your firm',
                              _invoices(company.invoiceCount),
                            ].where((part) => part.isNotEmpty).join(' · '),
                            current: company.id == workspace.companyId,
                            target: _Target.company(
                              company.id,
                              company.displayName,
                            ),
                          ),
                      ],
                    ),
                  if (branches != null) ...[
                    if (companies.isNotEmpty) const SizedBox(height: 16),
                    GroupedListCard(
                      title: 'Branch of ${workspace.companyName}',
                      children: [
                        for (final branch in branches.branches)
                          _row(
                            icon: Icons.account_tree_outlined,
                            title: branch.label,
                            subtitle: branch.isHeadOffice
                                ? 'Head office'
                                : null,
                            current: branch.id == workspace.branchId,
                            target: _Target.branch(
                              workspace.companyId,
                              branch.id,
                              branch.label,
                            ),
                          ),
                        if (options.offersAllBranches)
                          _row(
                            icon: Icons.bar_chart,
                            title: 'All branches (reporting)',
                            subtitle: 'Reports only. Invoices need one branch.',
                            current: workspace.branchId == null,
                            target: _Target.allBranches(workspace.companyId),
                          ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
            StickyActionBar(
              child: FilledButton(
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(52),
                ),
                onPressed: pick == null
                    ? null
                    : () => Navigator.of(context).pop(pick),
                child: const Text('Switch'),
              ),
            ),
          ],
        );
      },
    );
  }
}
