import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/features/setup/presentation/providers/branch_registry_provider.dart';
import 'package:mobile/features/setup/presentation/providers/branch_requests_provider.dart';
import 'package:mobile/features/setup/presentation/screens/branch_forms.dart';
import 'package:mobile/features/setup/presentation/widgets/branch_requests_section.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';

/// Branch & Numbering (SET-5, M19): the company's branches and each one's
/// document series. Opening it only reads.
class BranchNumberingScreen extends ConsumerStatefulWidget {
  const BranchNumberingScreen({super.key});

  @override
  ConsumerState<BranchNumberingScreen> createState() =>
      _BranchNumberingScreenState();
}

/// Above this many branches the list gets a search field.
const _searchAbove = 8;

class _BranchNumberingScreenState extends ConsumerState<BranchNumberingScreen> {
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _open(BuildContext context, Widget form) async {
    final saved = await Navigator.of(
      context,
    ).push<String>(MaterialPageRoute(builder: (_) => form));
    if (saved != null && context.mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(saved)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    // The pages the server lets read the directory, as on the web.
    if (!access.grant(GrantRoutes.companyProfile) &&
        !access.grant(GrantRoutes.salesInvoice) &&
        !access.grant('/accounting/sales-invoice-official-receipt') &&
        !access.grant(GrantRoutes.invoiceSetup)) {
      return const StateView(ViewState.denied);
    }
    final availability = queueableAvailability(
      access,
      Capability.setupBranchManage,
      ref.watch(resumeRevalidationProvider),
    );
    final registry = ref.watch(branchRegistryProvider);
    return switch (registry) {
      AsyncData(:final value) => _list(context, value, availability),
      AsyncError(:final error) => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(branchRegistryProvider),
      ),
      _ => const StateView(ViewState.loading),
    };
  }

  /// UIUX-P5: search first (long lists only), each branch one hairline
  /// group that opens on its name and state, and the one primary action in
  /// the bar under the list.
  Widget _list(
    BuildContext context,
    BranchRegistry registry,
    ActionAvailability availability,
  ) {
    final theme = Theme.of(context);
    final offered =
        registry.ready &&
        registry.canWrite &&
        availability != ActionAvailability.hidden &&
        availability != ActionAvailability.readOnly;
    final enabled = offered && availability == ActionAvailability.enabled;
    final reason = enabled
        ? null
        : !registry.ready
        ? 'The server database needs an update before branches and '
              'series can be saved.'
        : disabledReason(availability) ??
              'Your account can view branches but not change them.';
    // RON-366: with approval on, a new branch or a change to one outside the
    // head office is a request, sent online only.
    final approval = offered && registry.approvalRequired;
    final access = ref.watch(accessProvider).value;
    final requestable = access == null
        ? ActionAvailability.checking
        : actionAvailability(
            access,
            Capability.setupBranchManage,
            revalidation: ref.watch(resumeRevalidationProvider),
          );
    final canRequest = approval && requestable == ActionAvailability.enabled;
    final searchable = registry.branches.length > _searchAbove;
    final query = searchable ? _search.text.trim().toLowerCase() : '';
    final shown = [
      for (final branch in registry.branches)
        if (query.isEmpty ||
            branch.name.toLowerCase().contains(query) ||
            branch.code.contains(query))
          branch,
    ];
    return ActionFooterLayout(
      actions: [
        if (approval)
          SetupAddBar(
            label: 'Request a new branch',
            onPressed: canRequest
                ? () => context.push(branchRequestPath)
                : null,
            reason: disabledReason(requestable),
          )
        else if (offered)
          SetupAddBar(
            label: 'Add branch',
            onPressed: enabled
                ? () => _open(context, const BranchFormScreen())
                : null,
            reason: reason,
          ),
      ],
      builder: (context, inline) => RefreshIndicator(
        color: BrandColors.accentInk(theme.colorScheme),
        onRefresh: () {
          ref.invalidate(branchRequestsProvider);
          return ref.refresh(branchRegistryProvider.future);
        },
        child: ListView(
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.all(AppSpacing.s16),
          ),
          children: [
            // Large text or a short screen: the action leads the list.
            ...inline.reversed,
            if (searchable) ...[
              ListSearchField(
                controller: _search,
                labelText: 'Search branches',
                onChanged: (_) => setState(() {}),
              ),
              const SizedBox(height: AppSpacing.s12),
            ],
            if (reason != null && !offered) ...[
              SetupNote(reason),
              const SizedBox(height: AppSpacing.s8),
            ],
            if (registry.actorBranchId != null) ...[
              const SetupNote(
                'Showing the selected branch only. Choose All branches to see '
                'every branch.',
              ),
              const SizedBox(height: AppSpacing.s8),
            ],
            if (approval) BranchRequestsSection(enabled: canRequest),
            if (registry.branches.isEmpty)
              const AppEmptyState(
                kind: EmptyKind.noData,
                icon: Icons.store_mall_directory_outlined,
                message: 'No branches yet.',
              )
            else if (shown.isEmpty)
              AppEmptyState(
                kind: EmptyKind.noMatch,
                message: 'No branches match.',
                onClearFilters: () => setState(_search.clear),
              )
            else
              Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.s12),
                child: Text(
                  countNoun(shown.length, 'branch', 'branches'),
                  style: theme.textTheme.bodySmall,
                ),
              ),
            for (final branch in shown)
              Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.s24),
                child: _BranchCard(
                  key: ValueKey('branch-${branch.id}'),
                  branch: branch,
                  series: registry.seriesFor(branch.code),
                  // RON-366: the head office is still saved directly.
                  onRequestChange:
                      canRequest &&
                          !branch.isHeadOffice &&
                          !registry.changeRequests.containsKey(branch.id)
                      ? () => context.push(
                          '$branchRequestPath?branch=${branch.id}',
                        )
                      : null,
                  changeStatus: switch (registry.changeRequests[branch.id]) {
                    null => null,
                    true => 'Corrections needed',
                    false => 'Change for review',
                  },
                  onEdit: enabled && (!approval || branch.isHeadOffice)
                      ? () => _open(context, BranchFormScreen(branch: branch))
                      : null,
                  // The head office keeps the company series, which the
                  // server never creates or resets from here.
                  onAddSeries: enabled && branch.code != headOfficeSeriesCode
                      ? () => _open(context, SeriesFormScreen(branch: branch))
                      : null,
                  onEditSeries: enabled
                      ? (row) => _open(
                          context,
                          SeriesFormScreen(branch: branch, series: row),
                        )
                      : null,
                ),
              ),
            if (shown.isNotEmpty)
              Text(
                'The series code numbers a branch’s documents. The TIN branch '
                'suffix is the one registered with the BIR.',
                style: AppTypography.helper(theme),
              ),
          ],
        ),
      ),
    );
  }
}

/// One branch as a hairline group: its name and state first, then its
/// identifiers, its document series as rows, and its quiet actions last.
class _BranchCard extends StatelessWidget {
  const _BranchCard({
    super.key,
    required this.branch,
    required this.series,
    required this.onEdit,
    required this.onAddSeries,
    required this.onEditSeries,
    this.onRequestChange,
    this.changeStatus,
  });

  /// RON-366: asks for a change instead of editing the branch directly.
  final VoidCallback? onRequestChange;

  /// RON-366: the branch's open change request, in words.
  final String? changeStatus;

  final RegistryBranch branch;
  final List<RegistrySeries> series;
  final VoidCallback? onEdit;
  final VoidCallback? onAddSeries;
  final void Function(RegistrySeries row)? onEditSeries;

  static const _pad = EdgeInsets.symmetric(
    horizontal: AppSpacing.s16,
    vertical: AppSpacing.s12,
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final facts = [
      if (branch.isHeadOffice) 'Head office',
      if (branch.isActive != null) branch.isActive! ? 'Active' : 'Inactive',
    ];
    return GroupedListCard(
      children: [
        EntityRowTile(
          icon: branch.isHeadOffice
              ? Icons.apartment_outlined
              : Icons.store_mall_directory_outlined,
          title: branch.name,
          subtitle: facts.isEmpty ? null : facts.join(' · '),
          status: '${series.length} series',
          statusTone: StatusTone.tag,
        ),
        Padding(
          padding: _pad,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // UIUX-P5: label and value rows; each still reads
              // "label: value".
              FactRow('Series code', branch.code, joined: true),
              const SizedBox(height: AppSpacing.s4),
              FactRow(
                'TIN branch suffix',
                branch.tinBranchSuffix.isEmpty ? '—' : branch.tinBranchSuffix,
                joined: true,
              ),
              if (changeStatus case final status?) ...[
                const SizedBox(height: AppSpacing.s4),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: StatusPill(status, tone: StatusTone.outlined),
                ),
              ],
              if (branch.address.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.s4),
                Text(branch.address, style: AppTypography.helper(theme)),
              ],
            ],
          ),
        ),
        if (series.isEmpty)
          Padding(
            padding: _pad,
            child: Text(
              'No document series yet.',
              style: AppTypography.helper(theme),
            ),
          ),
        for (final row in series)
          _SeriesTile(
            row: row,
            onEdit: row.isCompanySeries || onEditSeries == null
                ? null
                : () => onEditSeries!(row),
          ),
        if (branch.code == headOfficeSeriesCode && series.isNotEmpty)
          Padding(
            padding: _pad,
            child: Text(
              'The head office uses the company series. It is not changed '
              'here.',
              style: AppTypography.helper(theme),
            ),
          ),
        if (onEdit != null || onRequestChange != null || onAddSeries != null)
          Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s8,
              vertical: AppSpacing.s4,
            ),
            child: Wrap(
              spacing: AppSpacing.s8,
              children: [
                if (onRequestChange != null)
                  TextButton.icon(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: onRequestChange,
                    icon: const Icon(Icons.edit_outlined, size: 18),
                    label: const Text('Request a change'),
                  ),
                if (onEdit != null)
                  TextButton.icon(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: onEdit,
                    icon: const Icon(Icons.edit_outlined, size: 18),
                    label: const Text('Edit branch'),
                  ),
                if (onAddSeries != null)
                  TextButton.icon(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: onAddSeries,
                    icon: const Icon(Icons.add, size: 18),
                    label: const Text('Add series'),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}

/// One document series of a branch (UIUX-P5): its name, then its facts as
/// compact label and value rows. An editable one is one tap target with a
/// pencil.
class _SeriesTile extends StatelessWidget {
  const _SeriesTile({required this.row, required this.onEdit});

  final RegistrySeries row;
  final VoidCallback? onEdit;

  static String _or(String? value) =>
      value == null || value.isEmpty ? '—' : value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final facts = [
      ('Prefix', row.prefix.isEmpty ? 'none' : row.prefix),
      ('Range', '${row.startNo} to ${row.endNo}'),
      row.exhausted ? ('Range used up', '') : ('Next', '${row.nextNo}'),
      ('Last issued', '${row.lastIssued ?? 'none'}'),
      ('ATP', _or(row.atpNo)),
      ('PTU', _or(row.ptuNo)),
    ];
    final content = Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(row.label, style: AppTypography.rowTitle(theme)),
                const SizedBox(height: AppSpacing.s4),
                for (final (label, value) in facts)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 2),
                    child: FactRow(label, value, joined: true),
                  ),
              ],
            ),
          ),
          if (onEdit != null) ...[
            const SizedBox(width: AppSpacing.s16),
            Icon(Icons.edit, color: theme.colorScheme.onSurfaceVariant),
          ],
        ],
      ),
    );
    if (onEdit == null) return content;
    return MergeSemantics(
      child: Semantics(
        button: true,
        child: InkWell(onTap: onEdit, child: content),
      ),
    );
  }
}
