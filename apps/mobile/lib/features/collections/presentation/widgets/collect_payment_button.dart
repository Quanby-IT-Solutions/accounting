import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';
import 'package:mobile/shared/widgets/amount_text.dart';

/// "Collect payment" on an issued charge invoice's detail (COL-1). Disabled
/// with the reason in a read-only or All branches workspace, or while access
/// is being, or could not be, rechecked after a resume (offline, AC4).
/// "Payments and receipts" on an issued charge invoice (COL-2): its
/// collection history, read-only. Hidden without the key.
class PaymentsAndReceiptsButton extends ConsumerWidget {
  const PaymentsAndReceiptsButton({super.key, required this.invoiceId});

  final int invoiceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null ||
        actionAvailability(access, Capability.collectionPaymentRecord) ==
            ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    // UIUX-P5: one of the record's quick actions.
    return TextButton(
      style: quickActionButtonStyle(Theme.of(context)),
      onPressed: () => context.push('/invoices/$invoiceId/receipts'),
      child: const QuickActionFace(
        icon: Icons.receipt_long_outlined,
        label: 'Payments and receipts',
        enabled: true,
      ),
    );
  }
}

class CollectPaymentButton extends ConsumerWidget {
  const CollectPaymentButton({
    super.key,
    required this.invoiceId,
    this.balance,
  });

  final int invoiceId;

  /// RON-377: the server's balance (a decimal string), shown as "Balance
  /// due" before the button. Null shows the button alone.
  final String? balance;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final availability = actionAvailability(
      access,
      Capability.collectionPaymentRecord,
      revalidation: ref.watch(resumeRevalidationProvider),
    );
    if (availability == ActionAvailability.hidden) {
      return const SizedBox.shrink();
    }
    final reason = disabledReason(availability);
    // UIUX-P5: the record's one primary action, a 56 dp pill.
    final button = FilledButton.icon(
      style: FilledButton.styleFrom(
        minimumSize: const Size.fromHeight(AppSizes.control),
        shape: const StadiumBorder(),
      ),
      onPressed: availability == ActionAvailability.enabled
          ? () => context.push('/invoices/$invoiceId/collect')
          : null,
      icon: const Icon(Icons.point_of_sale_outlined),
      label: const Text('Collect payment'),
    );
    final due = balance;
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (due == null)
          button
        else if (stacked) ...[
          _BalanceDue(due),
          const SizedBox(height: AppSpacing.s8),
          button,
        ] else
          Row(
            children: [
              // The button keeps its words; a long balance is scaled down.
              Expanded(flex: 2, child: _BalanceDue(due)),
              const SizedBox(width: AppSpacing.s16),
              Expanded(flex: 3, child: button),
            ],
          ),
        if (reason != null)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s8),
            child: ActionNote(reason),
          ),
      ],
    );
  }
}

/// "Balance due" and the server's figure, beside the action that settles it.
class _BalanceDue extends StatelessWidget {
  const _BalanceDue(this.balance);

  final String balance;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return MergeSemantics(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text('Balance due', style: AppTypography.helper(theme)),
          AmountText(
            balance,
            style: AppTypography.moneyRow(theme).copyWith(fontSize: 18),
            alignment: AlignmentDirectional.centerStart,
          ),
        ],
      ),
    );
  }
}
