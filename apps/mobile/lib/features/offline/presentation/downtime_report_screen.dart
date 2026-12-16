import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/navigation/app_links.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/features/offline/presentation/manual_invoice_history_screen.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/offline/data/downtime_report.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:mobile/core/theme/brand_colors.dart';

part 'downtime_report_screen.g.dart';

/// The report's own route (Invoices → Downtime Report).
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

    final large = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    void applyTyped() => applyFilters(
      DowntimeReportFilters(
        filters.from,
        filters.to,
        deviceOrUser: _deviceOrUser.text,
      ),
    );
    final filterField = TextField(
      controller: _deviceOrUser,
      decoration: const InputDecoration(labelText: 'Device or user (optional)'),
      textInputAction: TextInputAction.search,
      onSubmitted: (value) => applyFilters(
        DowntimeReportFilters(filters.from, filters.to, deviceOrUser: value),
      ),
    );
    final applyButton = OutlinedButton(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(48, AppSizes.control),
      ),
      onPressed: applyTyped,
      child: const Text('Apply filter'),
    );
    Widget export(String label, IconData icon, String format) =>
        FilledButton.tonalIcon(
          style: FilledButton.styleFrom(
            minimumSize: const Size(48, AppSizes.controlSmall),
          ),
          onPressed: loaded == null || _exporting
              ? null
              : () => _export(format, filters, loaded),
          icon: Icon(icon),
          label: Text(label),
        );
    final csv = export('Export CSV', Icons.table_view_outlined, 'csv');
    final pdf = export('Export PDF', Icons.picture_as_pdf_outlined, 'pdf');

    return ActionFooterLayout(
      actions: [
        // OFF-8: record a paper original (report-only evidence): the
        // screen's one primary action.
        if (access.can(Capability.downtimePaperRecord))
          FilledButton.icon(
            style: FilledButton.styleFrom(
              minimumSize: const Size(48, AppSizes.control),
            ),
            onPressed: () => context.go('$downtimeReportPath/record'),
            icon: const Icon(Icons.post_add_outlined),
            label: const Text('Record paper invoice'),
          ),
      ],
      builder: (context, inline) => RefreshIndicator(
        color: BrandColors.accentInk(Theme.of(context).colorScheme),
        onRefresh: () => ref.refresh(downtimeReportProvider.future),
        child: ListView(
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.fromLTRB(16, 16, 16, 32),
          ),
          children: [
            // One compact block: the period and the optional filter.
            Material(
              color: AppSurfaces.cardFill(theme.colorScheme),
              shape: AppSurfaces.cardShape(theme.colorScheme),
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.s16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    OfflinePeriodField(
                      label: 'Report period (Philippine dates)',
                      semanticsName: 'Report period',
                      value: periodText,
                      errorText: _filterError,
                      onTap: () => _pickPeriod(filters),
                    ),
                    const SizedBox(height: AppSpacing.s12),
                    if (large) ...[
                      filterField,
                      const SizedBox(height: AppSpacing.s8),
                      applyButton,
                    ] else
                      Row(
                        children: [
                          Expanded(child: filterField),
                          const SizedBox(width: AppSpacing.s8),
                          applyButton,
                        ],
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.s12),
            // The two exports, side by side, with the same filters.
            if (large) ...[
              csv,
              const SizedBox(height: AppSpacing.s8),
              pdf,
            ] else
              Row(
                children: [
                  Expanded(child: csv),
                  const SizedBox(width: AppSpacing.s8),
                  Expanded(child: pdf),
                ],
              ),
            if (_exportMessage != null) ...[
              const SizedBox(height: AppSpacing.s12),
              OfflineNote(
                _exportMessage!,
                icon: Icons.error_outline,
                tone: OfflineTone.caution,
                live: true,
              ),
            ],
            const SizedBox(height: AppSpacing.s12),
            OfflineNote(scope, icon: Icons.account_tree_outlined),
            const SizedBox(height: AppSpacing.s24),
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
                  const SizedBox(height: AppSpacing.s24),
                  const OfflineSectionTitle('Issued during downtime'),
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
            // What the report is, under it (UIUX-P5 rule 1).
            Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.s4,
                AppSpacing.s16,
                AppSpacing.s4,
                0,
              ),
              child: Text(
                'Invoices issued during downtime. Rows and totals come '
                'from the server; dates recorded without a time stay '
                'date-only.',
                style: AppTypography.helper(theme),
              ),
            ),
            ...inline,
          ],
        ),
      ),
    );
  }
}

class _Totals extends StatelessWidget {
  const _Totals(this.totals);

  final DowntimeTotals totals;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      OfflineSectionTitle('Totals (${totals.count})'),
      // The server's totals, digit for digit (P05).
      OfflineMetricGrid([
        (label: 'Total', value: totals.total),
        (label: 'VAT', value: totals.vat),
        (label: 'VATable', value: totals.vatable),
        (label: 'Exempt', value: totals.exempt),
        (label: 'Zero-rated', value: totals.zeroRated),
      ]),
    ],
  );
}

/// One row: its serial and source, the total at the right, then what the
/// server recorded for it.
class _RowFacts extends ConsumerWidget {
  const _RowFacts(this.row);

  final DowntimeReportRow row;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final total = AmountText(
      row.total,
      alignment: stacked
          ? AlignmentDirectional.centerStart
          : AlignmentDirectional.centerEnd,
    );
    final title = Text(
      row.provisionalNumber,
      style: AppTypography.rowTitle(
        theme,
      ).copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
    );
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (stacked) ...[
            title,
            const SizedBox(height: AppSpacing.s4),
            total,
          ] else
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: title),
                const SizedBox(width: AppSpacing.s12),
                ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 140),
                  child: total,
                ),
              ],
            ),
          const SizedBox(height: AppSpacing.s8),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: StatusPill(row.source.label, tone: StatusTone.tag),
          ),
          const SizedBox(height: AppSpacing.s8),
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
          // RON-319: the web's TIN and VAT breakdown columns, the server's
          // strings (P05).
          OfflineFact('TIN', row.customerTin),
          OfflineFact('VATable', row.vatable),
          OfflineFact('VAT', row.vat),
          OfflineFact('Exempt', row.exempt),
          OfflineFact('Zero-rated', row.zeroRated),
          OfflineFact('Status', row.status),
          OfflineFact('Adjustment notice', row.noticeNumber),
          if (row.paperRecordId case final id?) _PaperCopyActions(id),
        ],
      ),
    );
  }
}

/// RON-319: the web's "Paper source copy" column: open the non-posting copy
/// or copy its authenticated link. The server serves a copy only from All
/// branches, so a concrete branch is told that instead.
class _PaperCopyActions extends ConsumerWidget {
  const _PaperCopyActions(this.recordId);

  final int recordId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(currentWorkspaceProvider)?.branchId != null) {
      return const OfflineNote(
        'Source-record copies are available only from All branches.',
        icon: Icons.info_outline,
      );
    }
    final link = paperCopyLink(ref.watch(appLinkHostsProvider), recordId);
    final style = OutlinedButton.styleFrom(
      minimumSize: const Size(48, AppSizes.controlSmall),
    );
    return Wrap(
      spacing: AppSpacing.s8,
      runSpacing: AppSpacing.s8,
      children: [
        OutlinedButton.icon(
          style: style,
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => Scaffold(
                appBar: const AppCompactHeader.sub(title: 'Source-record copy'),
                body: PaperSourceCopyScreen(recordId: recordId),
              ),
            ),
          ),
          icon: const Icon(Icons.description_outlined),
          label: const Text('View non-posting copy'),
        ),
        if (link != null)
          OutlinedButton.icon(
            style: style,
            onPressed: () => copyPaperCopyLink(context, link),
            icon: const Icon(Icons.link),
            label: const Text('Copy authenticated link'),
          ),
      ],
    );
  }
}
