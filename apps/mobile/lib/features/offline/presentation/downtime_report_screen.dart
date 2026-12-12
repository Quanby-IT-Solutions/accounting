import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/offline/data/downtime_report.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/cards/unified_kpi_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:mobile/core/theme/brand_colors.dart';

part 'downtime_report_screen.g.dart';

/// The report's own route (More → Downtime Report).
const downtimeReportPath = '/more/downtime-report';

/// No automatic retry: a refused or failed read shows its state and Retry.
Duration? _noRetry(int retryCount, Object error) => null;

/// The clock "this month" is taken from (tests move it).
@riverpod
DateTime Function() downtimeReportClock(Ref ref) => DateTime.now;

/// The filters for the current workspace; a new workspace starts again from
/// this month in Manila with no device or user filter.
@riverpod
class DowntimeReportFilterState extends _$DowntimeReportFilterState {
  @override
  DowntimeReportFilters build() {
    ref.watch(currentWorkspaceProvider);
    final today = BusinessDate.todayInManila(
      ref.read(downtimeReportClockProvider)(),
    );
    return DowntimeReportFilters(today.startOfMonth, today);
  }

  /// Applies filters, or returns why they cannot be asked for (never sent).
  String? apply(DowntimeReportFilters filters) {
    final error = reportPeriodError(filters.from, filters.to);
    if (error == null) state = filters;
    return error;
  }
}

/// The report for the filters, fresh from the server, never cached. The
/// server decides the branch scope (OFF-7).
@Riverpod(retry: _noRetry)
Future<DowntimeReport?> downtimeReport(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null || access == null) return null;
  if (!access.can(Capability.downtimeReportView)) return null;
  final filters = ref.watch(downtimeReportFilterStateProvider);
  return ref.watch(downtimeReportRepositoryProvider).report(filters);
}

/// Opening the report without `downtime.report.view` (AC4): the server is
/// still asked, so it decides and audits; the app shows only denied.
@Riverpod(retry: _noRetry)
Future<void> downtimeReportDeniedProbe(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return;
  final today = BusinessDate.todayInManila(
    ref.read(downtimeReportClockProvider)(),
  );
  try {
    await ref
        .read(downtimeReportRepositoryProvider)
        .report(DowntimeReportFilters(today.startOfMonth, today));
  } catch (_) {
    // Refused (403, audited by the server) or failed: denied either way.
  }
}

/// The fixed message for an export that did not reach the share sheet.
String _exportFailure(Object error) {
  if (error is DioException) {
    switch (error.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.connectionError:
        return 'No connection. Check it and try again. No file was made.';
      case DioExceptionType.badResponse:
        if (error.response?.statusCode == 403) {
          return 'You don’t have access to export this report. No file was '
              'made.';
        }
        return 'The export couldn’t be prepared. Try again.';
      default:
        return 'The export couldn’t be prepared. Try again.';
    }
  }
  return 'The export couldn’t be prepared. Try again.';
}

/// Invoices issued during downtime (OFF-7, M27): server rows and totals for
/// a period and an optional device or user, exported as CSV or PDF with the
/// same filters. Read-only.
class DowntimeReportScreen extends ConsumerStatefulWidget {
  const DowntimeReportScreen({super.key});

  @override
  ConsumerState<DowntimeReportScreen> createState() =>
      _DowntimeReportScreenState();
}

class _DowntimeReportScreenState extends ConsumerState<DowntimeReportScreen> {
  final _deviceOrUser = TextEditingController();
  String? _filterError;
  String? _exportMessage;
  bool _exporting = false;

  @override
  void dispose() {
    _deviceOrUser.dispose();
    super.dispose();
  }

  Future<void> _pickPeriod(DowntimeReportFilters current) async {
    final today = BusinessDate.todayInManila(
      ref.read(downtimeReportClockProvider)(),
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
    applyFilters(
      DowntimeReportFilters(
        BusinessDate.fromPicked(picked.start),
        BusinessDate.fromPicked(picked.end),
        deviceOrUser: current.deviceOrUser,
      ),
    );
  }

  /// Applies filters, or shows why they cannot be asked for.
  @visibleForTesting
  void applyFilters(DowntimeReportFilters filters) {
    setState(() {
      _exportMessage = null;
      _filterError = ref
          .read(downtimeReportFilterStateProvider.notifier)
          .apply(filters);
    });
  }

  /// Exports exactly the report on screen: same filters, same row count.
  Future<void> _export(
    String format,
    DowntimeReportFilters filters,
    DowntimeReport report,
  ) async {
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    setState(() {
      _exporting = true;
      _exportMessage = null;
    });
    String? message;
    File? file;
    try {
      final export = await ref
          .read(downtimeReportRepositoryProvider)
          .export(filters, format);
      // Dropped when the workspace or the filters changed meanwhile (P03).
      // The workspace is compared by its identity (user, company, branch):
      // a re-emitted but identical workspace is the same context.
      final now = ref.read(currentWorkspaceProvider);
      if (!mounted ||
          ref.read(downtimeReportFilterStateProvider) != filters ||
          now == null ||
          now.userId != workspace.userId ||
          now.companyId != workspace.companyId ||
          now.branchId != workspace.branchId) {
        return;
      }
      final name =
          'downtime-report-${filters.from.toIso()}-to-${filters.to.toIso()}';
      if (format == 'pdf') {
        await ref.read(pdfPlatformProvider).share(export.bytes, '$name.pdf');
      } else {
        switch (checkDowntimeCsv(export.bytes, report.rows.length)) {
          case null:
            final dir = await ref.read(csvExportDirectoryProvider)(workspace);
            file = File('${dir.path}/$name.csv');
            await file.writeAsBytes(export.bytes, flush: true);
            await ref.read(csvSharePlatformProvider).share(file, '$name.csv');
          case DowntimeCsvRejection.rowCount:
            message =
                'The report changed while exporting. Reload it and export '
                'again. No file was shared.';
          case DowntimeCsvRejection.malformed:
          case DowntimeCsvRejection.unsafeCell:
            message = 'The export failed a safety check and was not shared.';
        }
      }
    } catch (error) {
      message = _exportFailure(error);
    } finally {
      try {
        if (file != null && file.existsSync()) await file.delete();
      } catch (_) {}
      if (mounted) {
        setState(() {
          _exporting = false;
          _exportMessage = message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    if (!access.can(Capability.downtimeReportView)) {
      ref.watch(downtimeReportDeniedProbeProvider);
      return const StateView(
        ViewState.denied,
        message: 'Your account can’t view the downtime report here.',
      );
    }
    final theme = Theme.of(context);
    final filters = ref.watch(downtimeReportFilterStateProvider);
    final report = ref.watch(downtimeReportProvider);
    final loaded = report.value;
    final scope = access.facts.isAdmin
        ? 'Company-wide: every branch’s offline and legacy manual invoices '
              'and the paper register.'
        : 'Your assigned branch only. Paper register records have no branch, '
              'so they are not included.';
    final periodText = '${filters.from.label} – ${filters.to.label}';

    return RefreshIndicator(
      color: BrandColors.accentInk(Theme.of(context).colorScheme),
      onRefresh: () => ref.refresh(downtimeReportProvider.future),
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          Material(
            color: theme.colorScheme.surfaceContainer,
            borderRadius: AppRadii.cardRadius,
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Invoices issued during downtime. Rows and totals come '
                    'from the server; dates recorded without a time stay '
                    'date-only.',
                    style: theme.textTheme.bodyMedium,
                  ),
                  const SizedBox(height: 8),
                  Semantics(
                    container: true,
                    child: Text(
                      scope,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Semantics(
            button: true,
            label: 'Report period, $periodText. Change',
            excludeSemantics: true,
            child: InkWell(
              onTap: () => _pickPeriod(filters),
              child: InputDecorator(
                decoration: InputDecoration(
                  labelText: 'Report period (Philippine dates)',
                  errorText: _filterError,
                  errorMaxLines: 3,
                  suffixIcon: const Icon(Icons.date_range),
                ),
                child: Text(periodText),
              ),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _deviceOrUser,
            decoration: const InputDecoration(
              labelText: 'Device or user (optional)',
            ),
            textInputAction: TextInputAction.search,
            onSubmitted: (value) => applyFilters(
              DowntimeReportFilters(
                filters.from,
                filters.to,
                deviceOrUser: value,
              ),
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              OutlinedButton(
                onPressed: () => applyFilters(
                  DowntimeReportFilters(
                    filters.from,
                    filters.to,
                    deviceOrUser: _deviceOrUser.text,
                  ),
                ),
                child: const Text('Apply filter'),
              ),
              FilledButton.icon(
                onPressed: loaded == null || _exporting
                    ? null
                    : () => _export('csv', filters, loaded),
                icon: const Icon(Icons.table_view_outlined),
                label: const Text('Export CSV'),
              ),
              OutlinedButton.icon(
                onPressed: loaded == null || _exporting
                    ? null
                    : () => _export('pdf', filters, loaded),
                icon: const Icon(Icons.picture_as_pdf_outlined),
                label: const Text('Export PDF'),
              ),
              // OFF-8: record a paper original (report-only evidence).
              if (access.can(Capability.downtimePaperRecord))
                FilledButton.tonalIcon(
                  onPressed: () => context.go('$downtimeReportPath/record'),
                  icon: const Icon(Icons.post_add_outlined),
                  label: const Text('Record paper invoice'),
                ),
            ],
          ),
          if (_exportMessage != null) ...[
            const SizedBox(height: 8),
            Semantics(
              liveRegion: true,
              child: Text(
                _exportMessage!,
                style: TextStyle(color: theme.colorScheme.error),
              ),
            ),
          ],
          const SizedBox(height: 16),
          ...report.when(
            skipLoadingOnRefresh: false,
            loading: () => [const StateView(ViewState.loading)],
            error: (error, _) => [
              StateView(
                viewStateForError(error),
                onRetry: () => ref.invalidate(downtimeReportProvider),
              ),
            ],
            data: (data) {
              if (data == null) return [const StateView(ViewState.loading)];
              return [
                _Totals(data.totals),
                const SizedBox(height: AppSpacing.s16),
                if (data.rows.isEmpty)
                  const AppEmptyState(
                    kind: EmptyKind.noData,
                    message:
                        'Nothing was issued during downtime in this period.',
                  )
                else
                  OfflineChunkedCard<DowntimeReportRow>(
                    items: data.rows,
                    resetKey: filters,
                    rowBuilder: _RowFacts.new,
                  ),
              ];
            },
          ),
        ],
      ),
    );
  }
}

class _Totals extends StatelessWidget {
  const _Totals(this.totals);

  final DowntimeTotals totals;

  @override
  Widget build(BuildContext context) {
    KpiItem item(String label, String value) => KpiItem(
      label: label,
      value: value,
      semanticsLabel: '$label, ${formatMoney(value)}',
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        OfflineSectionTitle('Totals (${totals.count})'),
        UnifiedKpiCard(
          items: [
            item('Total', totals.total),
            item('VAT', totals.vat),
            item('VATable', totals.vatable),
            item('Exempt', totals.exempt),
            item('Zero-rated', totals.zeroRated),
          ],
        ),
      ],
    );
  }
}

class _RowFacts extends StatelessWidget {
  const _RowFacts(this.row);

  final DowntimeReportRow row;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(AppSpacing.s16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          row.provisionalNumber,
          style: AppTypography.rowTitle(Theme.of(context)),
        ),
        const SizedBox(height: AppSpacing.s4),
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: StatusPill(row.source.label, tone: StatusTone.tag),
        ),
        const SizedBox(height: AppSpacing.s4),
        OfflineFact('Final serial', row.finalNumber),
        OfflineFact(
          row.dateOnly ? 'Date (date only)' : 'Created (Manila)',
          row.createdLabel,
        ),
        OfflineFact(
          'Synced',
          row.syncedAt == null ? null : formatManilaInstant(row.syncedAt!),
        ),
        OfflineFact('Device', row.deviceId),
        OfflineFact('Issued by', row.issuedBy),
        OfflineFact('Customer', row.customerName),
        OfflineFact('Total', formatMoney(row.total)),
        OfflineFact('Status', row.status),
        OfflineFact('Adjustment notice', row.noticeNumber),
      ],
    ),
  );
}
