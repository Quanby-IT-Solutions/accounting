import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/features/setup/presentation/providers/branch_registry_provider.dart';
import 'package:mobile/features/setup/presentation/screens/branch_forms.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';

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
    final availability = actionAvailability(
      access,
      Capability.setupBranchManage,
      revalidation: ref.watch(resumeRevalidationProvider),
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
        if (offered)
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
        onRefresh: () => ref.refresh(branchRegistryProvider.future),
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
                  onEdit: enabled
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
  });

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
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Series code: ${branch.code}'),
              const SizedBox(height: AppSpacing.s4),
              Text(
                'TIN branch suffix: '
                '${branch.tinBranchSuffix.isEmpty ? '—' : branch.tinBranchSuffix}',
              ),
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
          ListTile(
            contentPadding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s16,
            ),
            onTap: row.isCompanySeries || onEditSeries == null
                ? null
                : () => onEditSeries!(row),
            trailing: row.isCompanySeries || onEditSeries == null
                ? null
                : const Icon(Icons.edit),
            title: Text(row.label, style: AppTypography.rowTitle(theme)),
            subtitle: Text(_describe(row), style: AppTypography.helper(theme)),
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
        if (onEdit != null)
          Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s8,
              vertical: AppSpacing.s4,
            ),
            child: Wrap(
              spacing: AppSpacing.s8,
              children: [
                TextButton.icon(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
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

  String _describe(RegistrySeries row) => [
    'Prefix: ${row.prefix.isEmpty ? 'none' : row.prefix}',
    'Range: ${row.startNo} to ${row.endNo}',
    row.exhausted ? 'Range used up' : 'Next: ${row.nextNo}',
    'Last issued: ${row.lastIssued ?? 'none'}',
    'ATP: ${_or(row.atpNo)}',
    'PTU: ${_or(row.ptuNo)}',
  ].join('\n');

  static String _or(String? value) =>
      value == null || value.isEmpty ? '—' : value;
}
