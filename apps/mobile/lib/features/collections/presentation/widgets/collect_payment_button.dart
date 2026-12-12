import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';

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
    return TextButton.icon(
      style: TextButton.styleFrom(minimumSize: const Size.fromHeight(48)),
      onPressed: () => context.push('/invoices/$invoiceId/receipts'),
      icon: const Icon(Icons.receipt_long_outlined),
      label: const Text('Payments and receipts'),
    );
  }
}

class CollectPaymentButton extends ConsumerWidget {
  const CollectPaymentButton({super.key, required this.invoiceId});

  final int invoiceId;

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
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(48),
          ),
          onPressed: availability == ActionAvailability.enabled
              ? () => context.push('/invoices/$invoiceId/collect')
              : null,
          icon: const Icon(Icons.point_of_sale_outlined),
          label: const Text('Collect payment'),
        ),
        if (reason != null)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(reason, style: Theme.of(context).textTheme.bodySmall),
          ),
      ],
    );
  }
}
