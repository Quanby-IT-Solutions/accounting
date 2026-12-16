import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/shared/widgets/amount_text.dart';

/// The four figures beside net invoiced (RON-376): Outstanding, Collected,
/// Posted invoices (RON-423: the web's card; the credits are in "Sales
/// movement") and Drafts, each a card with its caption. All from the
/// server's answer; Collected is left out when the answer has no
/// `analytics`.
///
/// Two by two on a phone, one row of four on a medium window, and one
/// column beside the hero on a wide one. Large text takes fewer columns.
class DashboardMetrics extends StatelessWidget {
  const DashboardMetrics({super.key, required this.report});

  final DashboardReport report;

  static String _invoices(int count, String what) =>
      count == 1 ? '1 invoice $what' : '${formatCount(count)} invoices $what';

  @override
  Widget build(BuildContext context) {
    final totals = report.totals;
    final payment = report.payment;
    final cards = [
      _MetricCard(
        icon: LucideIcons.clock,
        label: 'Outstanding',
        amount: totals.outstanding,
        caption: payment == null
            ? 'Not yet paid'
            : _invoices(payment.openBalanceCount, 'with a balance'),
      ),
      if (payment != null)
        _MetricCard(
          icon: LucideIcons.checkCheck,
          label: 'Collected',
          amount: payment.appliedPayments,
          caption: _invoices(payment.fullySettledCount, 'settled'),
        ),
      _MetricCard(
        icon: LucideIcons.fileText,
        label: 'Posted invoices',
        count: totals.issuedCount,
        caption: 'Counted in net invoiced',
      ),
      _MetricCard(
        icon: LucideIcons.circleDashed,
        label: 'Drafts',
        count: totals.draftCount,
        caption: 'Not issued yet',
      ),
    ];
    final scale = MediaQuery.textScalerOf(context).scale(1);
    final columns = switch (AppWidthClass.of(context)) {
      AppWidthClass.compact => scale > 1.5 ? 1 : 2,
      AppWidthClass.medium => scale > 1.5 ? 2 : 4,
      AppWidthClass.expanded => 1,
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      spacing: AppSpacing.s8,
      children: [
        for (var i = 0; i < cards.length; i += columns)
          if (columns == 1)
            cards[i]
          else
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: AppSpacing.s8,
                children: [
                  for (var c = i; c < i + columns; c++)
                    if (c < cards.length)
                      Expanded(child: cards[c])
                    else if (i > 0)
                      const Spacer(),
                ],
              ),
            ),
      ],
    );
  }
}

class _MetricCard extends StatelessWidget {
  const _MetricCard({
    required this.icon,
    required this.label,
    required this.caption,
    this.amount = '',
    this.count,
  });

  final IconData icon;
  final String label;

  /// A decimal string from the server, or [count] for a number of invoices.
  final String amount;
  final int? count;
  final String caption;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final number = count;
    return DecoratedBox(
      decoration: AppSurfaces.card(colors),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(
              container: true,
              label:
                  '$label, '
                  '${number == null ? formatMoney(amount) : formatCount(number)}',
              excludeSemantics: true,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      Icon(icon, size: 16, color: colors.onSurfaceVariant),
                      const SizedBox(width: AppSpacing.s8),
                      Expanded(
                        child: Text(label, style: AppTypography.helper(theme)),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.s4),
                  if (number == null)
                    AmountText(amount, style: AppTypography.moneyKpi(theme))
                  else
                    Text(
                      formatCount(number),
                      style: AppTypography.moneyKpi(theme),
                    ),
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.s4),
            Text(
              caption,
              style: AppTypography.helper(
                theme,
              ).copyWith(fontSize: 12, fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }
}
