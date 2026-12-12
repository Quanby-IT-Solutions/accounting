import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/cards/hero_summary_card.dart';
import 'package:mobile/shared/widgets/cards/unified_kpi_card.dart';
import 'package:mobile/shared/widgets/lists/chunked_list.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/filter_bottom_sheet.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// The dashboard (DSH-1, M05): the server's invoice totals and counts for a
/// period, branch, status, email status and search. Every number comes from
/// `invoiceReports.overview`; nothing is summed on the device (P05), and no
/// number is shown unless the server just answered with it (no cache).
class DashboardScreen extends ConsumerStatefulWidget {
  const DashboardScreen({super.key});

  @override
  ConsumerState<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends ConsumerState<DashboardScreen> {
  String? _periodError;
  final _search = TextEditingController();
  final _filterFocus = FocusNode();

  @override
  void dispose() {
    _search.dispose();
    _filterFocus.dispose();
    super.dispose();
  }

  DashboardFilters get _filters => ref.read(dashboardFiltersProvider.notifier);

  Future<void> _pickPeriod(ReportFilters current) async {
    final today = BusinessDate.todayInManila(
      ref.read(dashboardClockProvider)(),
    );
    final picked = await showDateRangePicker(
      context: context,
      initialEntryMode: DatePickerEntryMode.input,
      firstDate: DateTime.utc(2000),
      lastDate: today.toUtcMidnight(),
      initialDateRange: DateTimeRange(
        start: current.from.toUtcMidnight(),
        end: current.to.toUtcMidnight(),
      ),
      helpText: 'Report period (Philippine dates)',
      saveText: 'Apply',
      confirmText: 'Apply',
    );
    if (picked == null || !mounted) return;
    applyPeriod(
      BusinessDate.fromPicked(picked.start),
      BusinessDate.fromPicked(picked.end),
    );
  }

  /// Applies a period, or shows why it cannot be asked for (it is never sent).
  @visibleForTesting
  void applyPeriod(BusinessDate from, BusinessDate to) {
    setState(() => _periodError = _filters.setPeriod(from, to));
  }

  List<FilterSheetSection<Object?>> _sections(
    ReportFilters filters,
    Workspace workspace,
    List<BranchWorkspace> branches,
  ) {
    final locked = workspace.branchId != null;
    return [
      FilterSheetSection<Object?>(
        id: 'branch',
        title: 'Branch',
        locked: locked,
        lockedText: locked ? workspace.branchName : null,
        selected: filters.branchId,
        options: [
          (null, 'All branches (reporting)'),
          for (final branch in branches) (branch.id, branch.label),
        ],
      ),
      FilterSheetSection<Object?>(
        id: 'status',
        title: 'Invoice status',
        selected: filters.status,
        options: [
          (null, 'All statuses'),
          for (final status in ReportStatus.values) (status, status.label),
        ],
      ),
      FilterSheetSection<Object?>(
        id: 'delivery',
        title: 'Email status',
        selected: filters.delivery,
        options: [
          (null, 'All email statuses'),
          for (final delivery in ReportDelivery.values)
            (delivery, delivery.label),
        ],
      ),
    ];
  }

  /// Apply calls each changed setter once, in one synchronous batch, so the
  /// report is asked for once.
  Future<void> _openFilters(List<FilterSheetSection<Object?>> sections) async {
    final picked = await showFilterBottomSheet(context, sections: sections);
    if (!mounted) return;
    _filterFocus.requestFocus();
    if (picked == null) return;
    final current = ref.read(dashboardFiltersProvider);
    final branch = picked['branch'] as int?;
    final status = picked['status'] as ReportStatus?;
    final delivery = picked['delivery'] as ReportDelivery?;
    if (branch != current.branchId) _filters.setBranch(branch);
    if (status != current.status) _filters.setStatus(status);
    if (delivery != current.delivery) _filters.setDelivery(delivery);
  }

  void _clearFilters() {
    _search.clear();
    _filters
      ..setBranch(null)
      ..setStatus(null)
      ..setDelivery(null)
      ..setSearch('');
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.dashboardReportView)) {
      // The server is asked anyway, so it decides and audits; only the
      // denied state is ever shown (AC5).
      ref.watch(dashboardDeniedProbeProvider);
      return const _Page(children: [AppErrorState(ViewState.denied)]);
    }
    final filters = ref.watch(dashboardFiltersProvider);
    final report = ref.watch(dashboardReportProvider);
    void retry() => ref.invalidate(dashboardReportProvider);
    // A refusal shows the lock card alone: no filters, no numbers.
    if (report.hasError &&
        !report.isLoading &&
        viewStateForError(report.error) == ViewState.denied) {
      return _Page(
        children: [
          AppErrorState(
            ViewState.denied,
            onRetry: retry,
            retryWhenDenied: true,
          ),
        ],
      );
    }
    final theme = Theme.of(context);
    final companyWide = workspace.branchId == null && filters.branchId == null;
    final branches = workspace.branchId == null
        ? ref.watch(dashboardBranchesProvider).value ??
              const <BranchWorkspace>[]
        : const <BranchWorkspace>[];
    final sections = _sections(filters, workspace, branches);
    final branchName = workspace.branchId != null
        ? workspace.branchName
        : branches.where((b) => b.id == filters.branchId).firstOrNull?.label;

    return RefreshIndicator(
      color: BrandColors.accentInk(Theme.of(context).colorScheme),
      onRefresh: () => ref.refresh(dashboardReportProvider.future),
      child: _Page(
        children: [
          Row(
            children: [
              Expanded(
                child: Semantics(
                  hint:
                      'Totals from the server for the period and filters '
                      'below.',
                  child: ListSearchField(
                    controller: _search,
                    labelText: 'Search',
                    hintText: 'Invoice number or customer',
                    maxLength: 100,
                    onSubmitted: _filters.setSearch,
                    onCleared: () => _filters.setSearch(''),
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.s8),
              FilterButton(
                activeCount: activeFilterCount(sections),
                focusNode: _filterFocus,
                onPressed: () => _openFilters(sections),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s8),
          Wrap(
            spacing: AppSpacing.s8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              _PeriodChip(filters: filters, onTap: () => _pickPeriod(filters)),
              if (filters.branchId != null && workspace.branchId == null)
                ActiveFilterChip(
                  label: 'Branch: ${branchName ?? filters.branchId}',
                  onRemove: () => _filters.setBranch(null),
                ),
              if (filters.status case final status?)
                ActiveFilterChip(
                  label: 'Status: ${status.label}',
                  onRemove: () => _filters.setStatus(null),
                ),
              if (filters.delivery case final delivery?)
                ActiveFilterChip(
                  label: 'Email: ${delivery.label}',
                  onRemove: () => _filters.setDelivery(null),
                ),
              Text('Philippine dates', style: AppTypography.helper(theme)),
            ],
          ),
          if (_periodError case final error?)
            Semantics(
              liveRegion: true,
              child: Text(
                error,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.error,
                ),
              ),
            ),
          if (companyWide) ...[
            const SizedBox(height: AppSpacing.s8),
            Semantics(
              container: true,
              child: Text(
                'All branches (reporting): totals cover every branch of '
                '${workspace.companyName}.',
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.s12),
          _ReportView(
            scope: companyWide
                ? 'All branches (reporting)'
                : branchName ?? 'One branch',
            onClearFilters:
                activeFilterCount(sections) > 0 || filters.search.isNotEmpty
                ? _clearFilters
                : null,
          ),
        ],
      ),
    );
  }
}

/// The scrolling page: its last row clears the floating nav.
class _Page extends StatelessWidget {
  const _Page({required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => ListView(
    keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
    padding: const EdgeInsets.fromLTRB(16, 8, 16, AppLayout.navClearance),
    children: children,
  );
}

class _PeriodChip extends StatelessWidget {
  const _PeriodChip({required this.filters, required this.onTap});

  final ReportFilters filters;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final text = '${filters.from.label} – ${filters.to.label}';
    return Semantics(
      button: true,
      label: 'Report period, $text. Change',
      excludeSemantics: true,
      onTap: onTap,
      child: Material(
        color: colors.surfaceContainer,
        shape: const StadiumBorder(),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.calendar_today_outlined, size: 18),
                  const SizedBox(width: AppSpacing.s8),
                  Flexible(child: Text(text)),
                  const Icon(Icons.expand_more, size: 18),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The report, or the state that stands in for it. A failed or refused load
/// shows its state only: never numbers from an earlier answer (AC3).
class _ReportView extends ConsumerWidget {
  const _ReportView({required this.scope, required this.onClearFilters});

  final String scope;
  final VoidCallback? onClearFilters;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final report = ref.watch(dashboardReportProvider);
    if (report.hasError && !report.isLoading) {
      return AppErrorState(
        viewStateForError(report.error),
        onRetry: () => ref.invalidate(dashboardReportProvider),
      );
    }
    final value = report.hasError ? null : report.value;
    // New filters or a new workspace: the numbers on hand answer an older
    // question, so none are shown. A refresh of the same one only dims.
    if (value == null || report.isReloading) {
      return const AppLoadingSkeleton(layout: SkeletonLayout.dashboard);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        RefreshingIndicator(active: report.isLoading),
        Opacity(
          opacity: report.isLoading ? 0.6 : 1,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _Hero(report: value, loading: report.isLoading, scope: scope),
              const SizedBox(height: AppSpacing.s28),
              _Totals(report: value),
              const SizedBox(height: AppSpacing.s28),
              _Preview(
                report: value,
                loading: report.isLoading,
                onClearFilters: onClearFilters,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// Net invoiced and "Export CSV" (DSH-2). The file is the server's
/// (`invoiceReports.exportCsv`) for the filters the totals were loaded with,
/// checked for formula cells, then handed to the OS share sheet.
class _Hero extends ConsumerWidget {
  const _Hero({
    required this.report,
    required this.loading,
    required this.scope,
  });

  final DashboardReport report;
  final bool loading;
  final String scope;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final access = ref.watch(accessProvider).value;
    final state = ref.watch(dashboardExportProvider);
    final availability = access == null
        ? ActionAvailability.hidden
        : actionAvailability(
            access,
            Capability.dashboardReportView,
            revalidation: ref.watch(resumeRevalidationProvider),
          );
    final enabled =
        availability == ActionAvailability.enabled &&
        !loading &&
        !state.busy &&
        report.totals.recordCount > 0;
    final outcome = state.outcome;
    final message = outcome == null
        ? null
        : csvExportMessage(outcome, count: report.totals.recordCount);
    final neutral =
        outcome == CsvExportOutcome.changed ||
        outcome == CsvExportOutcome.review ||
        outcome == CsvExportOutcome.tooLarge;
    final generated = formatManilaInstant(report.generatedAt);
    final visible = availability != ActionAvailability.hidden;
    return HeroSummaryCard(
      kicker: 'Net invoiced',
      amount: report.totals.netInvoiced,
      semanticsLabel: 'Net invoiced, ${formatMoney(report.totals.netInvoiced)}',
      helper: 'Original invoiced less posted credits.',
      pills: [scope, 'Generated ${generated.split(', ').last}'],
      actionLabel: !visible
          ? null
          : state.busy
          ? 'Preparing export'
          : 'Export CSV',
      actionIcon: Icons.ios_share,
      busy: state.busy,
      disabledReason: disabledReason(availability),
      onAction: enabled
          ? () {
              final box = context.findRenderObject() as RenderBox?;
              final origin = box == null
                  ? null
                  : box.localToGlobal(Offset.zero) & box.size;
              ref
                  .read(dashboardExportProvider.notifier)
                  .export(
                    report,
                    ref.read(dashboardFiltersProvider),
                    origin: origin,
                  );
            }
          : null,
      message: !visible
          ? null
          : Semantics(
              liveRegion: true,
              container: true,
              child: message == null
                  ? const SizedBox.shrink()
                  : Container(
                      margin: const EdgeInsets.only(top: 8),
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: neutral ? colors.surface : colors.errorContainer,
                        borderRadius: AppRadii.tileRadius,
                      ),
                      child: Text(
                        message,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: neutral
                              ? colors.onSurface
                              : colors.onErrorContainer,
                        ),
                      ),
                    ),
            ),
    );
  }
}

class _Totals extends StatelessWidget {
  const _Totals({required this.report});

  final DashboardReport report;

  static KpiItem _kpi(String label, String value, String helper) => KpiItem(
    label: label,
    value: value,
    helper: helper,
    semanticsLabel: '$label, ${formatMoney(value)}',
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = report.totals;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text('Amounts', style: AppTypography.sectionTitle(theme)),
        ),
        const SizedBox(height: AppSpacing.s12),
        UnifiedKpiCard(
          items: [
            _kpi('Original invoiced', t.originalInvoiced, 'Before credits'),
            _kpi('Posted credits', t.credits, 'Deducted from net'),
            _kpi('Outstanding', t.outstanding, 'As reported by server'),
            _kpi(
              'Recorded tender refunds',
              t.tenderRefunds,
              'Shown apart, not netted',
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.s28),
        GroupedListCard(
          title: 'Invoice counts',
          children: [
            _Count('Matching records', formatCount(t.recordCount)),
            _Count('Issued', formatCount(t.issuedCount)),
            _Count('Drafts', formatCount(t.draftCount)),
            _Count('Voided', formatCount(t.voidedCount)),
            _Count('Cancelled', formatCount(t.cancelledCount)),
          ],
        ),
        const SizedBox(height: AppSpacing.s12),
        Text(
          'Drafts, voided and cancelled invoices and historical imports are '
          'not counted in the amounts.',
          style: AppTypography.helper(theme),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(
          'Generated ${formatManilaInstant(report.generatedAt)} '
          'Philippine time.',
          style: AppTypography.helper(theme),
        ),
      ],
    );
  }
}

class _Count extends StatelessWidget {
  const _Count(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      container: true,
      label: '$label, $value',
      excludeSemantics: true,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(
            children: [
              Expanded(child: Text(label, style: theme.textTheme.bodyLarge)),
              const SizedBox(width: 12),
              Flexible(
                child: Text(
                  value,
                  textAlign: TextAlign.end,
                  style: AppTypography.moneyRow(theme),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The invoices behind the totals (DSH-2): at most 100, from the same
/// answer as the totals, so the same filters. The app never sums them.
class _Preview extends ConsumerStatefulWidget {
  const _Preview({
    required this.report,
    required this.loading,
    required this.onClearFilters,
  });

  final DashboardReport report;
  final bool loading;
  final VoidCallback? onClearFilters;

  @override
  ConsumerState<_Preview> createState() => _PreviewState();
}

class _PreviewState extends ConsumerState<_Preview> {
  final _chunks = ChunkedList<ReportRow>();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final report = widget.report;
    final count = report.totals.recordCount;
    final rows = report.rows;
    _chunks.update(rows, resetKey: report);
    final workspace = ref.watch(currentWorkspaceProvider);
    final filters = ref.watch(dashboardFiltersProvider);
    final access = ref.watch(accessProvider).value;
    final canOpen = access?.can(Capability.invoiceRegisterView) ?? false;
    final companyWide = workspace?.branchId == null && filters.branchId == null;
    final summary = count == 0
        ? 'No invoices match these filters.'
        : report.truncated
        ? 'Showing the first ${formatCount(rows.length)} of '
              '${formatCount(count)} matching invoices.'
        : count == 1
        ? '1 matching invoice.'
        : '${formatCount(count)} matching invoices.';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            'Matching invoices',
            style: AppTypography.sectionTitle(theme),
          ),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(summary, style: theme.textTheme.bodyMedium),
        const SizedBox(height: AppSpacing.s12),
        if (count == 0)
          AppEmptyState(
            kind: EmptyKind.noMatch,
            message: 'Try another period or clear a filter.',
            onClearFilters: widget.onClearFilters,
          ),
        if (rows.isNotEmpty)
          GroupedListCard(
            dividerIndent: 72,
            children: [
              for (final row in _chunks.visible)
                _PreviewRow(
                  row: row,
                  showBranch: companyWide,
                  canOpen: canOpen,
                ),
            ],
          ),
        if (_chunks.hasMore)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s12),
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: () => setState(_chunks.showMore),
              child: const Text('Load more'),
            ),
          )
        else if (report.truncated && canOpen)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s12),
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: () => context.go('/invoices'),
              child: const Text('Open Invoices register'),
            ),
          ),
      ],
    );
  }
}

class _PreviewRow extends StatelessWidget {
  const _PreviewRow({
    required this.row,
    required this.showBranch,
    required this.canOpen,
  });

  final ReportRow row;
  final bool showBranch;
  final bool canOpen;

  static final _zero = RegExp(r'^0*\.?0*$');

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final customer = row.customerName?.trim().isNotEmpty == true
        ? row.customerName!
        : 'No customer';
    final hasRefunds = !_zero.hasMatch(row.tenderRefunds);
    final branch = showBranch ? row.branchName : null;
    final label = [
      'Invoice ${row.invoiceNo}',
      row.issueDate.label,
      customer,
      ?branch,
      row.status.label,
      'Net ${formatMoney(row.netAmount)}',
      'Outstanding ${formatMoney(row.outstanding)}',
      if (hasRefunds)
        'Recorded tender refunds ${formatMoney(row.tenderRefunds)}',
      if (!row.includedInTotals) 'Not in sales totals',
    ].join(', ');
    return EntityRowTile(
      icon: Icons.description_outlined,
      title: row.invoiceNo,
      subtitle: '${row.issueDate.label} · $customer',
      thirdLine: branch,
      amount: row.netAmount,
      amountPrefix: 'Net ',
      status: row.status.label,
      semanticsLabel: label,
      onTap: canOpen
          ? () => context.go('/invoices/${row.id}', extra: row.customerName)
          : null,
      footer: [
        const SizedBox(height: AppSpacing.s4),
        Wrap(
          spacing: AppSpacing.s12,
          runSpacing: AppSpacing.s4,
          alignment: WrapAlignment.spaceBetween,
          children: [
            if (!row.includedInTotals)
              const StatusPill('Not in sales totals', tone: StatusTone.tag),
            Text(
              'Outstanding ${formatMoney(row.outstanding)}',
              style: AppTypography.helper(theme),
            ),
            // Shown apart, never netted against the amount above (M05).
            if (hasRefunds)
              Text(
                'Recorded tender refunds ${formatMoney(row.tenderRefunds)}',
                style: AppTypography.helper(theme),
              ),
          ],
        ),
      ],
    );
  }
}
