import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/dashboard/presentation/widgets/dashboard_lists.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The web's three cards, "The last 12 months at a glance": Posted invoices,
/// Sales and To collect. Like the web's, they stay on the last 12 months
/// whatever the report below is filtered to. Every figure is the server's
/// (P05); a failed read shows a dash and why, never an earlier figure (P11).
class DashboardSummary extends ConsumerWidget {
  const DashboardSummary({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final answer = ref.watch(dashboardGlanceProvider);
    final data = answer.hasError || answer.isReloading ? null : answer.value;
    final waiting = !answer.hasError || answer.isLoading
        ? 'Loading…'
        : viewStateForError(answer.error) == ViewState.offline
        ? 'Connect to the internet to see this.'
        : 'This could not be loaded. Pull down to try again.';
    final access = ref.watch(accessProvider).value;
    final open = access?.can(Capability.invoiceRegisterView) == true
        ? () => openInvoiceList(context, ref)
        : null;
    final payment = data?.payment;
    final cards = [
      _SummaryCard(
        hue: StatusHue.info,
        icon: LucideIcons.receiptText,
        label: 'Posted invoices',
        value: data == null ? '—' : formatCount(data.totals.issuedCount),
        chips: payment == null
            ? const []
            : [
                '${formatCount(payment.fullySettledCount)} no balance due',
                '${formatCount(payment.openBalanceCount)} with a balance',
              ],
        note: payment != null
            ? null
            : data == null
            ? waiting
            : 'Last 12 months',
        onTap: open,
      ),
      _SummaryCard(
        hue: StatusHue.accent,
        icon: LucideIcons.chartLine,
        label: 'Sales',
        value: data == null ? '—' : formatMoney(data.totals.netInvoiced),
        note: data == null ? waiting : 'Last 12 months, after credits',
        onTap: open,
      ),
      _SummaryCard(
        hue: StatusHue.positive,
        icon: LucideIcons.wallet,
        label: 'To collect',
        value: data == null ? '—' : formatMoney(data.totals.outstanding),
        note: data == null ? waiting : 'Unpaid, last 12 months',
        onTap: open,
      ),
    ];
    if (AppWidthClass.of(context) == AppWidthClass.compact) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpacing.s8,
        children: cards,
      );
    }
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: AppSpacing.s8,
        children: [for (final card in cards) Expanded(child: card)],
      ),
    );
  }
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({
    required this.hue,
    required this.icon,
    required this.label,
    required this.value,
    this.chips = const [],
    this.note,
    this.onTap,
  });

  final StatusHue hue;
  final IconData icon;
  final String label;
  final String value;
  final List<String> chips;
  final String? note;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final (wash, ink) = BrandColors.status(colors, hue);
    final small = AppTypography.helper(theme).copyWith(color: colors.onSurface);
    return Semantics(
      container: true,
      button: onTap != null,
      label: [label, value, ...chips, ?note].join(', '),
      excludeSemantics: true,
      onTap: onTap,
      child: Material(
        color: Color.alphaBlend(wash.withValues(alpha: 0.45), colors.surface),
        shape: RoundedRectangleBorder(
          borderRadius: AppRadii.tileRadius,
          side: BorderSide(color: ink.withValues(alpha: 0.22)),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.s12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(AppSpacing.s8),
                      decoration: BoxDecoration(
                        color: wash,
                        borderRadius: AppRadii.tileRadius,
                      ),
                      child: Icon(icon, size: 18, color: ink),
                    ),
                    const SizedBox(width: AppSpacing.s12),
                    Expanded(
                      child: Text(label, style: AppTypography.rowTitle(theme)),
                    ),
                    if (onTap != null)
                      Icon(LucideIcons.chevronRight, size: 18, color: ink),
                  ],
                ),
                const SizedBox(height: AppSpacing.s4),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: AlignmentDirectional.centerStart,
                  child: Text(
                    value,
                    maxLines: 1,
                    style: AppTypography.moneyKpi(
                      theme,
                    ).copyWith(fontSize: 30, color: ink),
                  ),
                ),
                const SizedBox(height: AppSpacing.s4),
                if (note case final note?) Text(note, style: small),
                if (chips.isNotEmpty)
                  Wrap(
                    spacing: AppSpacing.s8,
                    runSpacing: AppSpacing.s4,
                    children: [
                      for (final chip in chips)
                        DecoratedBox(
                          decoration: BoxDecoration(
                            color: wash,
                            borderRadius: BorderRadius.circular(
                              AppRadii.circle,
                            ),
                          ),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: AppSpacing.s12,
                              vertical: AppSpacing.s4,
                            ),
                            child: Text(chip, style: small),
                          ),
                        ),
                    ],
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
