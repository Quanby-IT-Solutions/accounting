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
    final theme = Theme.of(context);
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
      AsyncData(:final value) => RefreshIndicator(
        color: BrandColors.accentInk(Theme.of(context).colorScheme),
        onRefresh: () => ref.refresh(branchRegistryProvider.future),
        child: ListView(
          padding: AppLayout.scrollPadding(context, const EdgeInsets.all(16)),
          children: [
            Text(
              'The series code numbers a branch’s documents. The TIN branch '
              'suffix is the one registered with the BIR.',
              style: AppTypography.helper(theme),
            ),
            if (value.actorBranchId != null) ...[
              const SizedBox(height: 8),
              Text(
                'Showing the selected branch only. Choose All branches to see '
                'every branch.',
                style: theme.textTheme.bodySmall,
              ),
            ],
            const SizedBox(height: 12),
            ..._body(context, value, availability),
          ],
        ),
      ),
      AsyncError(:final error) => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(branchRegistryProvider),
      ),
      _ => const StateView(ViewState.loading),
    };
  }

  List<Widget> _body(
    BuildContext context,
    BranchRegistry registry,
    ActionAvailability availability,
  ) {
    final small = Theme.of(context).textTheme.bodySmall;
    final offered =
        registry.ready &&
        registry.canWrite &&
        availability != ActionAvailability.hidden &&
        availability != ActionAvailability.readOnly;
    final enabled = offered && availability == ActionAvailability.enabled;
    final searchable = registry.branches.length > _searchAbove;
    final query = searchable ? _search.text.trim().toLowerCase() : '';
    final shown = [
      for (final branch in registry.branches)
        if (query.isEmpty ||
            branch.name.toLowerCase().contains(query) ||
            branch.code.contains(query))
          branch,
    ];
    return [
      if (offered)
        FilledButton.icon(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          onPressed: enabled
              ? () => _open(context, const BranchFormScreen())
              : null,
          icon: const Icon(Icons.add),
          label: const Text('Add branch'),
        ),
      if (!enabled) ...[
        const SizedBox(height: 8),
        Text(
          !registry.ready
              ? 'The server database needs an update before branches and '
                    'series can be saved.'
              : disabledReason(availability) ??
                    'Your account can view branches but not change them.',
          style: small,
        ),
      ],
      if (searchable) ...[
        const SizedBox(height: 12),
        ListSearchField(
          controller: _search,
          labelText: 'Search branches',
          onChanged: (_) => setState(() {}),
        ),
      ],
      const SizedBox(height: 16),
      if (registry.branches.isEmpty)
        const AppEmptyState(kind: EmptyKind.noData, message: 'No branches yet.')
      else if (shown.isEmpty)
        AppEmptyState(
          kind: EmptyKind.noMatch,
          message: 'No branches match.',
          onClearFilters: () => setState(_search.clear),
        ),
      for (final branch in shown)
        Padding(
          padding: const EdgeInsets.only(bottom: 16),
          child: _BranchCard(
            key: ValueKey('branch-${branch.id}'),
            branch: branch,
            series: registry.seriesFor(branch.code),
            onEdit: enabled
                ? () => _open(context, BranchFormScreen(branch: branch))
                : null,
            // The head office keeps the company series, which the server
            // never creates or resets from here.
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
    ];
  }
}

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

  static const _pad = EdgeInsets.symmetric(horizontal: 16, vertical: 12);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final facts = [
      if (branch.isHeadOffice) 'Head office',
      if (branch.isActive != null) branch.isActive! ? 'Active' : 'Inactive',
    ];
    return GroupedListCard(
      title: branch.name,
      trailing: StatusPill('${series.length} series', tone: StatusTone.tag),
      children: [
        Padding(
          padding: _pad,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (facts.isNotEmpty) Text(facts.join(' · ')),
              const SizedBox(height: 4),
              Text('Series code: ${branch.code}'),
              Text(
                'TIN branch suffix: '
                '${branch.tinBranchSuffix.isEmpty ? '—' : branch.tinBranchSuffix}',
              ),
              Text(branch.address, style: AppTypography.helper(theme)),
            ],
          ),
        ),
        if (series.isEmpty)
          const Padding(padding: _pad, child: Text('No document series yet.')),
        for (final row in series)
          ListTile(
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
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            child: Wrap(
              spacing: 8,
              children: [
                TextButton(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: onEdit,
                  child: const Text('Edit branch'),
                ),
                if (onAddSeries != null)
                  TextButton(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: onAddSeries,
                    child: const Text('Add series'),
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
