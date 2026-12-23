import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/data/payment_summary.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_hero.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_metrics.dart';
import 'package:mobile/features/dashboard/presentation/widgets/report_period_and_payments.dart';
import 'package:mobile/features/dashboard/presentation/widgets/sales_movement_section.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/shared/widgets/lists/filter_bottom_sheet.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// The dashboard (DSH-1, M05): the server's invoice totals and counts for a
/// period, branch, status, email status and search. Every number comes from
/// `invoiceReports.overview`. Only "Sales movement" (RON-423) adds its days
/// up, in whole cents as the web does (P05). No number is shown unless the
/// server just answered with it (no cache).
class DashboardScreen extends ConsumerStatefulWidget {
  const DashboardScreen({super.key, this.header, this.tools});

  /// The web's greeting and its two actions, above the filters (RON-458).
  final Widget? header;

  /// Shown under "Sales movement" (RON-369: `DashboardTools`), also while the
  /// report loads or after it failed. It asks the server on its own.
  final Widget? tools;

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
    // The search narrows the report, so it heads "Sales movement"; the
    // figure comes first (UIUX-P5).
    final search = KeyedSubtree(
      key: _searchKey,
      child: Semantics(
        hint: 'Narrows every figure to an invoice number or customer.',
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
      onRefresh: () {
        if (widget.tools != null) {
          ref.invalidate(setupReadinessProvider);
          ref.invalidate(dashboardGlanceProvider);
        }
        return ref.refresh(dashboardReportProvider.future);
      },
      child: _Page(
        children: [
          if (widget.header case final header?) ...[
            header,
            const SizedBox(height: AppSpacing.s16),
          ],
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
            presets: periodChips(
              BusinessDate.todayInManila(ref.read(dashboardClockProvider)()),
            ),
            onSelected: _applyPreset,
            onCustom: () => _pickPeriod(filters),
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
            tools: widget.tools,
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
    this.tools,
  });

  final String scope;
  final Widget? tools;

  /// The search field, shown in every state, so a search can be changed
  /// while the report loads or after it failed.
  final Widget search;
  final VoidCallback? onClearFilters;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final report = ref.watch(dashboardReportProvider);
    final filters = ref.watch(dashboardFiltersProvider);
    Widget page(Widget top, {DashboardReport? data}) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        top,
        const SizedBox(height: AppSpacing.s24),
        SalesMovementSection(
          from: filters.from,
          to: filters.to,
          scope: scope,
          search: search,
          report: data,
          onClearFilters: onClearFilters,
        ),
        if (tools case final tools?) ...[
          const SizedBox(height: AppSpacing.s24),
          tools,
        ],
      ],
    );
    if (report.hasError && !report.isLoading) {
      return page(
        AppErrorState(
          viewStateForError(report.error),
          onRetry: () => ref.invalidate(dashboardReportProvider),
        ),
      );
    }
    final value = report.hasError ? null : report.value;
    // New filters or a new workspace: the numbers on hand answer an older
    // question, so none are shown. A refresh of the same one only dims,
    // except ESP own billing, whose right is checked again first (RON-423).
    if (value == null ||
        report.isReloading ||
        (filters.ownBillingOnly && report.isLoading)) {
      return page(const AppLoadingSkeleton(layout: SkeletonLayout.dashboard));
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        RefreshingIndicator(active: report.isLoading),
        Opacity(
          opacity: report.isLoading ? 0.6 : 1,
          child: page(
            _HeroAndMetrics(
              hero: DashboardHero(
                report: value,
                loading: report.isLoading,
                scope: scope,
              ),
              report: value,
            ),
            data: value,
          ),
        ),
      ],
    );
  }
}

/// The figure and its four metric cards (RON-376): under each other, or side
/// by side on a wide window.
class _HeroAndMetrics extends StatelessWidget {
  const _HeroAndMetrics({required this.hero, required this.report});

  final Widget hero;
  final DashboardReport report;

  @override
  Widget build(BuildContext context) {
    final metrics = DashboardMetrics(report: report);
    if (AppWidthClass.of(context) != AppWidthClass.expanded) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          hero,
          const SizedBox(height: AppSpacing.s12),
          metrics,
        ],
      );
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(flex: 5, child: hero),
        const SizedBox(width: AppSpacing.s12),
        Expanded(flex: 3, child: metrics),
      ],
    );
  }
}
