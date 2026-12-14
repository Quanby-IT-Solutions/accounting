import 'package:flutter/material.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/data/payment_summary.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

/// The quick periods (DSH-4): Month to date, Last month and Last 90 days,
/// as on the web. A tap applies the period at once; the chip of the period
/// on screen is marked selected. Philippine dates (P06).
class ReportPresetChips extends StatelessWidget {
  const ReportPresetChips({
    super.key,
    required this.filters,
    required this.presets,
    required this.onSelected,
  });

  final ReportFilters filters;
  final List<ReportPreset> presets;
  final ValueChanged<ReportPreset> onSelected;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      label: 'Quick periods',
      child: Wrap(
        spacing: AppSpacing.s8,
        runSpacing: AppSpacing.s4,
        children: [
          for (final preset in presets)
            ChoiceChip(
              label: Text(preset.label),
              selected: preset.matches(filters),
              showCheckmark: false,
              materialTapTargetSize: MaterialTapTargetSize.padded,
              shape: const StadiumBorder(),
              onSelected: (_) => onSelected(preset),
              tooltip:
                  '${preset.label}: ${preset.from.label} to ${preset.to.label}',
            ),
        ],
      ),
    );
  }
}

/// What shows when "ESP own billing only" is applied and the server refused
/// it (403): the workspace may no longer ask for it. As on the web, the only
/// way on is to clear the filter; no numbers are shown.
class OwnBillingRefusedNotice extends StatelessWidget {
  const OwnBillingRefusedNotice({super.key, required this.onClear});

  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return ActionNote(
      'ESP own billing availability could not be verified. Clear this filter '
      'to return to the standard report.',
      live: true,
      tone: ActionNoteTone.unknown,
      trailing: OutlinedButton(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(48, AppSizes.controlSmall),
          foregroundColor: colors.onSurface,
          side: BorderSide(color: colors.outline),
          shape: const StadiumBorder(),
        ),
        onPressed: onClear,
        child: const Text('Clear ESP own-billing filter'),
      ),
    );
  }
}

/// The payment summary (DSH-4): for invoices dated in the period, the
/// payments applied to them, the share of net invoiced that is, and how many
/// have no balance due or an open balance. Every figure is the server's
/// (`analytics`); the share is the only thing worked out here, in whole
/// numbers on the cents. Nothing shows without `analytics`.
class PaymentSummaryCard extends StatelessWidget {
  const PaymentSummaryCard({super.key, required this.report});

  final DashboardReport report;

  @override
  Widget build(BuildContext context) {
    final payment = report.payment;
    if (payment == null) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final net = report.totals.netInvoiced;
    final share = net == '0.00'
        ? null
        : appliedShare(payment.appliedPayments, net);
    Widget row(Widget child) => Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s12,
      ),
      child: child,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const AppGroupLabel('Payment summary'),
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.s4,
            0,
            AppSpacing.s4,
            AppSpacing.s12,
          ),
          child: Text(
            'For invoices dated in this period',
            style: AppTypography.helper(theme),
          ),
        ),
        GroupedListCard(
          children: [
            row(
              FactRow(
                'Payments applied',
                formatMoney(payment.appliedPayments),
                strong: true,
              ),
            ),
            row(
              Text(
                share == null
                    ? 'No net invoiced amount in this selection.'
                    : '$share% of net invoiced applied',
                style: theme.textTheme.bodyMedium,
              ),
            ),
            row(
              FactRow('No balance due', formatCount(payment.fullySettledCount)),
            ),
            row(
              FactRow(
                'With an open balance',
                formatCount(payment.openBalanceCount),
              ),
            ),
          ],
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.s4,
            AppSpacing.s8,
            AppSpacing.s4,
            0,
          ),
          child: Text(
            'Payments applied include recorded withholding.',
            style: AppTypography.helper(theme),
          ),
        ),
      ],
    );
  }
}
