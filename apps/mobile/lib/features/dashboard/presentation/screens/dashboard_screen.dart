import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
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
        const SizedBox(height: 24),
        _Preview(report: value, loading: report.isLoading),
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

/// The invoices behind the totals (DSH-2): at most 100, from the same
/// answer as the totals, so the same filters. The app never sums them.
class _Preview extends ConsumerWidget {
  const _Preview({required this.report, required this.loading});

  final DashboardReport report;
  final bool loading;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final count = report.totals.recordCount;
    final rows = report.rows;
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
          child: Text('Matching invoices', style: theme.textTheme.titleMedium),
        ),
        const SizedBox(height: 4),
        Text(summary, style: theme.textTheme.bodyMedium),
        const SizedBox(height: 12),
        _ExportButton(report: report, loading: loading),
        const SizedBox(height: 12),
        for (final row in rows)
          _PreviewRow(row: row, showBranch: companyWide, canOpen: canOpen),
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
    final content = Padding(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                row.invoiceNo,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
              Text(row.status.label, style: theme.textTheme.labelMedium),
              if (!row.includedInTotals)
                Text(
                  'Not in sales totals',
                  style: theme.textTheme.labelMedium?.copyWith(
                    color: theme.colorScheme.outline,
                  ),
                ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            '${row.issueDate.label} · $customer',
            style: theme.textTheme.bodyMedium,
          ),
          if (branch != null) Text(branch, style: theme.textTheme.bodySmall),
          const SizedBox(height: 4),
          Wrap(
            spacing: 16,
            runSpacing: 2,
            children: [
              Text(
                'Net ${formatMoney(row.netAmount)}',
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
              Text(
                'Outstanding ${formatMoney(row.outstanding)}',
                style: theme.textTheme.bodyMedium,
              ),
            ],
          ),
          // Shown apart, never netted against the amount above (M05).
          if (hasRefunds)
            Text(
              'Recorded tender refunds ${formatMoney(row.tenderRefunds)}',
              style: theme.textTheme.bodySmall,
            ),
        ],
      ),
    );
    return Semantics(
      container: true,
      button: canOpen,
      label: label,
      excludeSemantics: true,
      child: Card(
        margin: const EdgeInsets.only(bottom: 8),
        clipBehavior: Clip.antiAlias,
        child: canOpen
            ? InkWell(
                onTap: () =>
                    context.go('/invoices/${row.id}', extra: row.customerName),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 48),
                  child: content,
                ),
              )
            : content,
      ),
    );
  }
}

/// "Export CSV" (DSH-2). The file is the server's
/// (`invoiceReports.exportCsv`) for the filters the totals were loaded with,
/// checked for formula cells, then handed to the OS share sheet.
class _ExportButton extends ConsumerWidget {
  const _ExportButton({required this.report, required this.loading});

  final DashboardReport report;
  final bool loading;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final access = ref.watch(accessProvider).value;
    final state = ref.watch(dashboardExportProvider);
    final availability = access == null
        ? ActionAvailability.hidden
        : actionAvailability(
            access,
            Capability.dashboardReportView,
            revalidation: ref.watch(resumeRevalidationProvider),
          );
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    final reason = disabledReason(availability);
    final enabled =
        availability == ActionAvailability.enabled &&
        !loading &&
        !state.busy &&
        report.totals.recordCount > 0;
    final outcome = state.outcome;
    final message = outcome == null
        ? null
        : csvExportMessage(outcome, count: report.totals.recordCount);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: FilledButton.tonalIcon(
            style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: enabled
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
            icon: state.busy
                ? const SizedBox.square(
                    dimension: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.ios_share),
            label: Text(state.busy ? 'Preparing export' : 'Export CSV'),
          ),
        ),
        if (reason != null) ...[
          const SizedBox(height: 4),
          Text(reason, style: theme.textTheme.bodySmall),
        ],
        Semantics(
          liveRegion: true,
          container: true,
          child: message == null
              ? const SizedBox.shrink()
              : Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    message,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color:
                          outcome == CsvExportOutcome.changed ||
                              outcome == CsvExportOutcome.review ||
                              outcome == CsvExportOutcome.tooLarge
                          ? null
                          : theme.colorScheme.error,
                    ),
                  ),
                ),
        ),
      ],
    );
  }
}
