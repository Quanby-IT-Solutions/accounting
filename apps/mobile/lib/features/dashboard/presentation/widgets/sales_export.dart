import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';

/// "Refresh" and "Export applied report CSV" (DSH-2), the web's two actions
/// beside "Sales movement". The file is the server's
/// (`invoiceReports.exportCsv`) for the filters the totals were loaded with,
/// checked for formula cells, then handed to the OS share sheet.
class SalesReportActions extends ConsumerWidget {
  const SalesReportActions({super.key, this.report});

  /// The report on screen; nothing is exported without one.
  final DashboardReport? report;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final access = ref.watch(accessProvider).value;
    final state = ref.watch(dashboardExportProvider);
    final loading = ref.watch(dashboardReportProvider).isLoading;
    final data = report;
    final availability = access == null
        ? ActionAvailability.hidden
        : actionAvailability(
            access,
            Capability.dashboardReportView,
            revalidation: ref.watch(resumeRevalidationProvider),
          );
    final visible = availability != ActionAvailability.hidden;
    final enabled =
        availability == ActionAvailability.enabled &&
        data != null &&
        !loading &&
        !state.busy &&
        data.totals.recordCount > 0;
    final outcome = data == null ? null : state.outcome;
    final message = outcome == null
        ? null
        : csvExportMessage(outcome, count: data!.totals.recordCount);
    final neutral =
        outcome == CsvExportOutcome.changed ||
        outcome == CsvExportOutcome.review ||
        outcome == CsvExportOutcome.tooLarge;
    final reason = disabledReason(availability);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Wrap(
          spacing: AppSpacing.s8,
          runSpacing: AppSpacing.s8,
          alignment: WrapAlignment.end,
          children: [
            TextButton(
              onPressed: loading
                  ? null
                  : () {
                      ref.invalidate(dashboardReportProvider);
                      ref.invalidate(dashboardGlanceProvider);
                    },
              child: const Text('Refresh'),
            ),
            if (visible)
              OutlinedButton.icon(
                onPressed: enabled
                    ? () {
                        final box = context.findRenderObject() as RenderBox?;
                        final origin = box == null
                            ? null
                            : box.localToGlobal(Offset.zero) & box.size;
                        ref
                            .read(dashboardExportProvider.notifier)
                            .export(
                              data,
                              ref.read(dashboardFiltersProvider),
                              origin: origin,
                            );
                      }
                    : null,
                icon: const Icon(Icons.ios_share, size: 18),
                label: Text(state.busy ? 'Preparing export' : 'Export CSV'),
              ),
          ],
        ),
        if (visible && reason != null)
          Text(
            reason,
            textAlign: TextAlign.end,
            style: AppTypography.helper(theme),
          ),
        if (visible)
          Semantics(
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
      ],
    );
  }
}
