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
import 'package:mobile/features/dashboard/data/payment_summary.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/widgets/report_period_and_payments.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/shared/widgets/cards/composition_bar.dart';
import 'package:mobile/shared/widgets/cards/daily_bar_chart.dart';
import 'package:mobile/shared/widgets/cards/hero_summary_card.dart';
import 'package:mobile/shared/widgets/cards/unified_kpi_card.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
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

  /// Keeps the search field (and its focus) while the report under it
  /// goes from loaded to loading and back.
  final _searchKey = GlobalKey();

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
      initialEntryMode: DatePickerEntryMode.calendar,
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
    List<BranchWorkspace> branches, {
    bool ownBillingAvailable = false,
  }) {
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
      // DSH-4: offered only where the server says the workspace may ask
      // for it, or while it is applied (so it can be cleared).
      if (ownBillingAvailable || filters.ownBillingOnly)
        FilterSheetSection<Object?>(
          id: 'ownBilling',
          title: 'ESP own billing',
          selected: filters.ownBillingOnly ? true : null,
          options: const [
            (null, 'All invoices'),
            (true, 'ESP own billing only'),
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
    final ownBilling = picked['ownBilling'] == true;
    if (branch != current.branchId) _filters.setBranch(branch);
    if (status != current.status) _filters.setStatus(status);
    if (delivery != current.delivery) _filters.setDelivery(delivery);
    if (picked.containsKey('ownBilling') &&
        ownBilling != current.ownBillingOnly) {
      _filters.setOwnBillingOnly(ownBilling);
    }
  }

  void _clearFilters() {
    _search.clear();
    _filters
      ..setBranch(null)
      ..setStatus(null)
      ..setDelivery(null)
      ..setSearch('')
      ..setOwnBillingOnly(false);
  }

  /// A quick period (DSH-4): applied at once, like a picked range.
  void _applyPreset(ReportPreset preset) => applyPeriod(preset.from, preset.to);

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
    // DSH-4: "ESP own billing only" refused (403). As on the web, the way on
    // is to clear the filter; no numbers, and not the account-wide lock.
    if (filters.ownBillingOnly &&
        report.hasError &&
        !report.isLoading &&
        viewStateForError(report.error) == ViewState.denied) {
      return _Page(
        children: [
          OwnBillingRefusedNotice(
            onClear: () => _filters.setOwnBillingOnly(false),
          ),
        ],
      );
    }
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
    final sections = _sections(
      filters,
      workspace,
      branches,
      ownBillingAvailable:
          !report.hasError && report.value?.ownBillingAvailable == true,
    );
    final branchName = workspace.branchId != null
        ? workspace.branchName
        : branches.where((b) => b.id == filters.branchId).firstOrNull?.label;

    final colors = theme.colorScheme;
    // The search narrows the report, so it sits with the invoices it
    // finds; the figure comes first (UIUX-P5).
    final search = KeyedSubtree(
      key: _searchKey,
      child: Semantics(
        hint: 'Narrows the totals and the invoices to a number or customer.',
        child: ListSearchField(
          controller: _search,
          labelText: 'Search',
          hintText: 'Invoice number or customer',
          maxLength: 100,
          onSubmitted: _filters.setSearch,
          onCleared: () => _filters.setSearch(''),
        ),
      ),
    );

    return RefreshIndicator(
      color: BrandColors.accentInk(Theme.of(context).colorScheme),
      onRefresh: () => ref.refresh(dashboardReportProvider.future),
      child: _Page(
        children: [
          Row(
            children: [
              Expanded(
                child: Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: _PeriodChip(
                    filters: filters,
                    onTap: () => _pickPeriod(filters),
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
          ReportPresetChips(
            filters: filters,
            presets: reportPresets(
              BusinessDate.todayInManila(ref.read(dashboardClockProvider)()),
            ),
            onSelected: _applyPreset,
          ),
          const SizedBox(height: AppSpacing.s4),
          Wrap(
            spacing: AppSpacing.s8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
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
              if (filters.ownBillingOnly)
                ActiveFilterChip(
                  label: 'ESP own billing only',
                  onRemove: () => _filters.setOwnBillingOnly(false),
                ),
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.s4,
                  vertical: AppSpacing.s4,
                ),
                child: Text(
                  'Philippine dates',
                  style: AppTypography.helper(theme),
                ),
              ),
            ],
          ),
          if (_periodError case final error?)
            Semantics(
              liveRegion: true,
              container: true,
              child: Padding(
                padding: const EdgeInsets.only(top: AppSpacing.s4),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ExcludeSemantics(
                      child: Icon(
                        Icons.error_outline,
                        size: 18,
                        color: colors.error,
                      ),
                    ),
                    const SizedBox(width: AppSpacing.s8),
                    Expanded(
                      child: Text(
                        error,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: colors.error,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          if (companyWide) ...[
            const SizedBox(height: AppSpacing.s8),
            Semantics(
              container: true,
              child: Container(
                padding: const EdgeInsets.all(AppSpacing.s12),
                decoration: BoxDecoration(
                  color: colors.surfaceContainer,
                  borderRadius: AppRadii.tileRadius,
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ExcludeSemantics(
                      child: Icon(
                        LucideIcons.chartBar,
                        size: 18,
                        color: colors.onSurfaceVariant,
                      ),
                    ),
                    const SizedBox(width: AppSpacing.s8),
                    Expanded(
                      child: Text(
                        'All branches (reporting): totals cover every branch '
                        'of ${workspace.companyName}.',
                        style: theme.textTheme.bodyMedium?.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.s16),
          _ReportView(
            scope: companyWide
                ? 'All branches (reporting)'
                : branchName ?? 'One branch',
            search: search,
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

/// The scrolling page: its last row clears the floating nav. Built whole,
/// not lazily: the search field sits under the figures now, and it must be
/// there to type into (and to keep its focus) while it is off screen.
class _Page extends StatelessWidget {
  const _Page({required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    physics: const AlwaysScrollableScrollPhysics(),
    keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
    padding: EdgeInsets.fromLTRB(16, 8, 16, AppLayout.clearance(context)),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: children,
    ),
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
        color: AppSurfaces.cardFill(colors),
        shape: StadiumBorder(side: AppSurfaces.hairline(colors)),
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
                  const Icon(LucideIcons.calendarDays, size: 18),
                  const SizedBox(width: AppSpacing.s8),
                  Flexible(
                    child: Text(
                      text,
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.s4),
                  Icon(
                    LucideIcons.chevronDown,
                    size: 16,
                    color: colors.onSurfaceVariant,
                  ),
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
  const _ReportView({
    required this.scope,
    required this.search,
    required this.onClearFilters,
  });

  final String scope;

  /// The search field, shown with the invoices it finds in every state,
  /// so a search can be changed while the report loads or after it failed.
  final Widget search;
  final VoidCallback? onClearFilters;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final report = ref.watch(dashboardReportProvider);
    if (report.hasError && !report.isLoading) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AppErrorState(
            viewStateForError(report.error),
            onRetry: () => ref.invalidate(dashboardReportProvider),
          ),
          const SizedBox(height: AppSpacing.s24),
          _SearchSection(search: search),
        ],
      );
    }
    final value = report.hasError ? null : report.value;
    // New filters or a new workspace: the numbers on hand answer an older
    // question, so none are shown. A refresh of the same one only dims.
    if (value == null || report.isReloading) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const AppLoadingSkeleton(layout: SkeletonLayout.dashboard),
          const SizedBox(height: AppSpacing.s24),
          _SearchSection(search: search),
        ],
      );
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
              const SizedBox(height: AppSpacing.s24),
              if (value.payment != null) ...[
                PaymentSummaryCard(report: value),
                const SizedBox(height: AppSpacing.s24),
              ],
              _Totals(report: value),
              const SizedBox(height: AppSpacing.s24),
              _Preview(
                report: value,
                loading: report.isLoading,
                search: search,
                onClearFilters: onClearFilters,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// The head of the invoices behind the totals: its label, then the search
/// that narrows them (and the totals above).
class _SearchSection extends StatelessWidget {
  const _SearchSection({required this.search, this.summary});

  final Widget search;

  /// How many invoices match, once the server has answered.
  final String? summary;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final count = summary;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const AppGroupLabel('Matching invoices'),
        search,
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.s4,
            AppSpacing.s8,
            AppSpacing.s4,
            0,
          ),
          child: Text(
            'Search narrows the totals above too.',
            style: AppTypography.helper(theme),
          ),
        ),
        if (count != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s4,
              AppSpacing.s12,
              AppSpacing.s4,
              0,
            ),
            child: Text(count, style: theme.textTheme.bodyMedium),
          ),
      ],
    );
  }
}

/// Net invoiced and "Export CSV" (DSH-2). The file is the server's
/// (`invoiceReports.exportCsv`) for the filters the totals were loaded with,
/// checked for formula cells, then handed to the OS share sheet.
class _Hero extends ConsumerStatefulWidget {
  const _Hero({
    required this.report,
    required this.loading,
    required this.scope,
  });

  final DashboardReport report;
  final bool loading;
  final String scope;

  @override
  ConsumerState<_Hero> createState() => _HeroState();
}

class _HeroState extends ConsumerState<_Hero> {
  /// The day picked on the chart (DSH-3), or null for the period total.
  BusinessDate? _day;

  @override
  void didUpdateWidget(_Hero old) {
    super.didUpdateWidget(old);
    // A new answer: the day on hand belonged to the old one.
    if (!identical(old.report, widget.report)) _day = null;
  }

  static String _issued(int count) =>
      count == 1 ? '1 invoice issued' : '${formatCount(count)} invoices issued';

  @override
  Widget build(BuildContext context) {
    final report = widget.report;
    final loading = widget.loading;
    final scope = widget.scope;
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
    // Net is the original less posted credits, so the bar is those two
    // server totals side by side. Skipped when they can't be compared.
    final composition = CompositionBar(
      total: report.totals.originalInvoiced,
      part: report.totals.credits,
      title: 'Share of original invoiced',
      restLabel: 'Kept as net',
      partLabel: 'Credited',
    );
    final analytics = report.analytics;
    final filters = ref.watch(dashboardFiltersProvider);
    final day = analytics?.daily.where((d) => d.date == _day).firstOrNull;
    final dayName = day == null ? null : DailyBarChart.dayLabel(day.date);
    return HeroSummaryCard(
      kicker: 'Net invoiced',
      // A picked day shows that day's own server figures; nothing is
      // worked out on the phone (P05).
      amount: day?.netInvoiced ?? report.totals.netInvoiced,
      semanticsLabel: day == null
          ? 'Net invoiced, ${formatMoney(report.totals.netInvoiced)}'
          : 'Net invoiced on $dayName, ${formatMoney(day.netInvoiced)}, '
                '${_issued(day.issuedCount)}, '
                '${formatMoney(day.appliedPayments)} collected',
      announce: day != null,
      helper: day == null
          ? 'Original invoiced less posted credits.'
          : '$dayName · ${_issued(day.issuedCount)} · '
                '${formatMoney(day.appliedPayments)} collected',
      pills: [scope, 'Generated ${generated.split(', ').last}'],
      chart: analytics == null
          ? composition
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                DailyBarChart(
                  from: filters.from,
                  to: filters.to,
                  bars: [
                    for (final d in analytics.daily)
                      DailyBar(
                        date: d.date,
                        amount: d.netInvoiced,
                        count: d.issuedCount,
                      ),
                  ],
                  selected: day?.date,
                  onSelected: (date) => setState(() => _day = date),
                  today: BusinessDate.todayInManila(
                    ref.watch(dashboardClockProvider)(),
                  ),
                ),
                const SizedBox(height: AppSpacing.s8),
                // The same period in words, each figure the server's.
                Text(
                  'Collected ${formatMoney(analytics.appliedPayments)} · '
                  '${formatCount(analytics.fullySettledCount)} settled · '
                  '${formatCount(analytics.openBalanceCount)} with a balance',
                  style: AppTypography.helper(theme),
                ),
                if (CompositionBar.share(
                      report.totals.credits,
                      report.totals.originalInvoiced,
                    ) !=
                    null) ...[
                  const SizedBox(height: AppSpacing.s16),
                  composition,
                ],
              ],
            ),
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
                      margin: const EdgeInsets.only(top: AppSpacing.s8),
                      padding: const EdgeInsets.all(AppSpacing.s12),
                      decoration: BoxDecoration(
                        color: neutral
                            ? colors.surfaceContainer
                            : colors.errorContainer,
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
        const AppGroupLabel('Amounts'),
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
        const SizedBox(height: AppSpacing.s24),
        const AppGroupLabel('Invoice counts'),
        GroupedListCard(
          children: [
            _Count('Matching records', formatCount(t.recordCount)),
            _Count('Issued', formatCount(t.issuedCount)),
            _Count('Drafts', formatCount(t.draftCount)),
            _Count('Voided', formatCount(t.voidedCount)),
            _Count('Cancelled', formatCount(t.cancelledCount)),
          ],
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.s4,
            AppSpacing.s8,
            AppSpacing.s4,
            0,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Drafts, voided and cancelled invoices and historical '
                'imports are not counted in the amounts.',
                style: AppTypography.helper(theme),
              ),
              const SizedBox(height: AppSpacing.s4),
              Text(
                'Generated ${formatManilaInstant(report.generatedAt)} '
                'Philippine time.',
                style: AppTypography.helper(theme),
              ),
            ],
          ),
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
              const SizedBox(width: AppSpacing.s12),
              // The figure sits at the row's right edge.
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 160),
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
    required this.search,
    required this.onClearFilters,
  });

  final DashboardReport report;
  final bool loading;
  final Widget search;
  final VoidCallback? onClearFilters;

  @override
  ConsumerState<_Preview> createState() => _PreviewState();
}

class _PreviewState extends ConsumerState<_Preview> {
  final _chunks = ChunkedList<ReportRow>();

  @override
  Widget build(BuildContext context) {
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
        _SearchSection(search: widget.search, summary: summary),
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
      'Original ${formatMoney(row.originalAmount)}',
      'Posted credit ${formatMoney(row.creditAmount)}',
      'Email ${row.delivery.label}',
      if (hasRefunds)
        'Recorded tender refunds ${formatMoney(row.tenderRefunds)}',
      if (!row.includedInTotals) 'Not in sales totals',
    ].join(', ');
    return EntityRowTile(
      identifier: true,
      icon: Icons.description_outlined,
      title: row.invoiceNo,
      subtitle: customer,
      thirdLine: [row.issueDate.label, ?branch].join(' · '),
      amount: row.netAmount,
      amountPrefix: 'Net ',
      status: row.status.label,
      semanticsLabel: label,
      // RON-319: the web's Email status, Original and Posted credit columns.
      footer: [
        Padding(
          padding: const EdgeInsets.only(top: AppSpacing.s4),
          child: Text(
            'Original ${formatMoney(row.originalAmount)} \u00b7 '
            'Posted credit ${formatMoney(row.creditAmount)}\n'
            'Email: ${row.delivery.label}',
            style: AppTypography.helper(theme),
          ),
        ),
      ],
      onTap: canOpen
          ? () => context.go('/invoices/${row.id}', extra: row.customerName)
          : null,
      tags: [
        if (!row.includedInTotals)
          const StatusPill('Not in sales totals', tone: StatusTone.tag),
      ],
      amountNotes: [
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
    );
  }
}
