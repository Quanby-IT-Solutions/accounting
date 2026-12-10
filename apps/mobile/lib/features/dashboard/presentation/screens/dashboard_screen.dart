import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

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

  @override
  void dispose() {
    _search.dispose();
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
      return const StateView(ViewState.denied);
    }
    final filters = ref.watch(dashboardFiltersProvider);
    final theme = Theme.of(context);
    final companyWide = workspace.branchId == null && filters.branchId == null;

    return RefreshIndicator(
      onRefresh: () => ref.refresh(dashboardReportProvider.future),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: [
          Semantics(
            header: true,
            child: Text(
              'Invoice dashboard',
              style: theme.textTheme.headlineSmall,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Totals from the server for the period and filters below.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 16),
          _PeriodField(
            filters: filters,
            error: _periodError,
            onTap: () => _pickPeriod(filters),
          ),
          const SizedBox(height: 12),
          _BranchField(filters: filters),
          const SizedBox(height: 12),
          DropdownButtonFormField<ReportStatus?>(
            initialValue: filters.status,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Invoice status'),
            items: [
              const DropdownMenuItem(value: null, child: Text('All statuses')),
              for (final status in ReportStatus.values)
                DropdownMenuItem(value: status, child: Text(status.label)),
            ],
            onChanged: _filters.setStatus,
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<ReportDelivery?>(
            initialValue: filters.delivery,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Email status'),
            items: [
              const DropdownMenuItem(
                value: null,
                child: Text('All email statuses'),
              ),
              for (final delivery in ReportDelivery.values)
                DropdownMenuItem(value: delivery, child: Text(delivery.label)),
            ],
            onChanged: _filters.setDelivery,
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _search,
            decoration: InputDecoration(
              labelText: 'Search',
              hintText: 'Invoice number or customer',
              suffixIcon: IconButton(
                tooltip: 'Search',
                icon: const Icon(Icons.search),
                onPressed: () => _filters.setSearch(_search.text),
              ),
            ),
            inputFormatters: [LengthLimitingTextInputFormatter(100)],
            textInputAction: TextInputAction.search,
            onSubmitted: _filters.setSearch,
          ),
          if (companyWide) ...[
            const SizedBox(height: 16),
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
          const SizedBox(height: 16),
          const _ReportView(),
        ],
      ),
    );
  }
}

class _PeriodField extends StatelessWidget {
  const _PeriodField({
    required this.filters,
    required this.error,
    required this.onTap,
  });

  final ReportFilters filters;
  final String? error;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final text = '${filters.from.label} – ${filters.to.label}';
    return Semantics(
      button: true,
      label: 'Report period, $text. Change',
      excludeSemantics: true,
      child: InkWell(
        onTap: onTap,
        child: InputDecorator(
          decoration: InputDecoration(
            labelText: 'Report period (Philippine dates)',
            errorText: error,
            errorMaxLines: 3,
            suffixIcon: const Icon(Icons.date_range),
          ),
          child: Text(text),
        ),
      ),
    );
  }
}

class _BranchField extends ConsumerWidget {
  const _BranchField({required this.filters});

  final ReportFilters filters;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final workspace = ref.watch(currentWorkspaceProvider)!;
    if (workspace.branchId != null) {
      return InputDecorator(
        decoration: const InputDecoration(labelText: 'Branch'),
        child: Text(workspace.branchName),
      );
    }
    final branches = ref.watch(dashboardBranchesProvider).value ?? const [];
    return DropdownButtonFormField<int?>(
      initialValue: filters.branchId,
      isExpanded: true,
      decoration: const InputDecoration(labelText: 'Branch'),
      items: [
        const DropdownMenuItem(
          value: null,
          child: Text('All branches (reporting)'),
        ),
        for (final branch in branches)
          DropdownMenuItem(value: branch.id, child: Text(branch.label)),
      ],
      onChanged: ref.read(dashboardFiltersProvider.notifier).setBranch,
    );
  }
}

/// The report, or the state that stands in for it. A failed or refused load
/// shows its state only: never numbers from an earlier answer (AC3).
class _ReportView extends ConsumerWidget {
  const _ReportView();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final report = ref.watch(dashboardReportProvider);
    if (report.hasError && !report.isLoading) {
      return StateView(
        viewStateForError(report.error),
        onRetry: () => ref.invalidate(dashboardReportProvider),
      );
    }
    final value = report.hasError ? null : report.value;
    if (value == null) return const StateView(ViewState.loading);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        RefreshingIndicator(active: report.isLoading),
        _Totals(report: value),
      ],
    );
  }
}

class _Totals extends StatelessWidget {
  const _Totals({required this.report});

  final DashboardReport report;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = report.totals;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Semantics(
              container: true,
              label: 'Net invoiced, ${formatMoney(t.netInvoiced)}',
              excludeSemantics: true,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Net invoiced', style: theme.textTheme.titleSmall),
                  const SizedBox(height: 4),
                  Text(
                    formatMoney(t.netInvoiced),
                    style: theme.textTheme.headlineMedium,
                  ),
                  Text(
                    'Original invoiced less posted credits.',
                    style: theme.textTheme.bodySmall,
                  ),
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: 8),
        _Row('Original invoiced', formatMoney(t.originalInvoiced)),
        _Row('Posted credits', formatMoney(t.credits)),
        _Row('Outstanding', formatMoney(t.outstanding)),
        _Row('Recorded tender refunds', formatMoney(t.tenderRefunds)),
        const Divider(height: 24),
        _Row('Matching records', formatCount(t.recordCount)),
        _Row('Issued', formatCount(t.issuedCount)),
        _Row('Drafts', formatCount(t.draftCount)),
        _Row('Voided', formatCount(t.voidedCount)),
        _Row('Cancelled', formatCount(t.cancelledCount)),
        const SizedBox(height: 12),
        Text(
          'Drafts, voided and cancelled invoices and historical imports are '
          'not counted in the amounts.',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 4),
        Text(
          'Generated ${formatManilaInstant(report.generatedAt)} '
          'Philippine time.',
          style: theme.textTheme.bodySmall,
        ),
      ],
    );
  }
}

class _Row extends StatelessWidget {
  const _Row(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      container: true,
      label: '$label, $value',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: Text(label, style: theme.textTheme.bodyMedium)),
            const SizedBox(width: 12),
            Flexible(
              child: Text(
                value,
                textAlign: TextAlign.end,
                style: theme.textTheme.bodyLarge?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
