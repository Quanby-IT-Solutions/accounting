import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_export_provider.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/shared/widgets/cards/composition_bar.dart';
import 'package:mobile/shared/widgets/cards/daily_bar_chart.dart';
import 'package:mobile/shared/widgets/cards/hero_summary_card.dart';

/// `Dec 1 – 10`, `Nov 29 – Dec 3`, `Dec 10`; with the years when they differ.
String periodLabel(BusinessDate from, BusinessDate to) {
  if (from == to) return DailyBarChart.dayLabel(from);
  if (from.year != to.year) return '${from.label} – ${to.label}';
  final end = from.month == to.month ? '${to.day}' : DailyBarChart.dayLabel(to);
  return '${DailyBarChart.dayLabel(from)} – $end';
}

/// Net invoiced and "Export CSV" (DSH-2). The file is the server's
/// (`invoiceReports.exportCsv`) for the filters the totals were loaded with,
/// checked for formula cells, then handed to the OS share sheet.
class DashboardHero extends ConsumerStatefulWidget {
  const DashboardHero({
    super.key,
    required this.report,
    required this.loading,
    required this.scope,
  });

  final DashboardReport report;
  final bool loading;
  final String scope;

  @override
  ConsumerState<DashboardHero> createState() => _DashboardHeroState();
}

class _DashboardHeroState extends ConsumerState<DashboardHero> {
  /// The day picked on the chart (DSH-3), or null for the period total.
  BusinessDate? _day;

  @override
  void didUpdateWidget(DashboardHero old) {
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
      period: periodLabel(filters.from, filters.to),
      pills: [scope],
      footnote: 'Generated ${generated.split(', ').last}',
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
                  barColor: BrandColors.heroBar(colors),
                  today: BusinessDate.todayInManila(
                    ref.watch(dashboardClockProvider)(),
                  ),
                ),
                const SizedBox(height: AppSpacing.s8),
                // The same period in words, each figure the server's.
                Builder(
                  builder: (context) => Text(
                    'Collected ${formatMoney(analytics.appliedPayments)} · '
                    '${formatCount(analytics.fullySettledCount)} settled · '
                    '${formatCount(analytics.openBalanceCount)} with a balance',
                    style: AppTypography.helper(Theme.of(context)),
                  ),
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
