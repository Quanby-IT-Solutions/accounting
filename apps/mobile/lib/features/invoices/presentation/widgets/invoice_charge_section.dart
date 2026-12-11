import 'package:flutter/material.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';

/// INV-7: shown while the charge choice can't be used.
const chargeNeedsCustomerText =
    'A charge sale needs a picked customer (not the walk-in customer).';

/// Shown when charge was chosen but the buyer can't carry it.
const chargeFallsBackText =
    'Pick a customer to charge this sale. Until then it is sent as a cash '
    'sale.';

/// Shown under a charge sale's fields.
const chargeReceivableText =
    'Posted as a receivable: nothing is paid now, so the balance equals the '
    'total until a collection is recorded. The server checks this '
    'customer\u2019s credit status when you preview and post.';

/// INV-7: cash or charge sale, and a charge sale's due date and terms (AC1).
/// The section holds no state; it reads and calls [controller].
class InvoiceSaleSection extends StatelessWidget {
  const InvoiceSaleSection({
    super.key,
    required this.controller,
    required this.termsController,
    required this.onPickDueDate,
  });

  final InvoiceDraftController controller;
  final TextEditingController termsController;
  final VoidCallback onPickDueDate;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final canCharge = controller.canCharge;
    final chosen = controller.saleType;
    final shows = controller.showsChargeFields;
    final customer = controller.buyer.customer;
    final arStatus = customer?.arStatus ?? '';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Semantics(
            header: true,
            child: Text('Sale', style: theme.textTheme.titleMedium),
          ),
        ),
        SegmentedButton<SaleType>(
          key: const ValueKey('invoice-sale-type'),
          segments: [
            const ButtonSegment(
              value: SaleType.cash,
              label: Text('Cash sale'),
              icon: Icon(Icons.payments_outlined),
            ),
            ButtonSegment(
              value: SaleType.charge,
              label: const Text('Charge sale'),
              icon: const Icon(Icons.receipt_long_outlined),
              enabled: canCharge || chosen == SaleType.charge,
            ),
          ],
          selected: {chosen},
          showSelectedIcon: false,
          onSelectionChanged: (picked) => controller.setSaleType(picked.single),
        ),
        if (!canCharge) ...[
          const SizedBox(height: 4),
          Text(
            chosen == SaleType.charge
                ? chargeFallsBackText
                : chargeNeedsCustomerText,
            key: const ValueKey('invoice-charge-hint'),
            style: theme.textTheme.bodySmall,
          ),
        ],
        _ChargeReasons(controller.chargeFieldErrors('salesType')),
        if (shows) ...[
          if (arStatus.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              'Customer credit status: $arStatus',
              key: const ValueKey('invoice-charge-ar-status'),
              style: theme.textTheme.bodySmall,
            ),
          ],
          const SizedBox(height: 12),
          InputDecorator(
            key: const ValueKey('invoice-due-date'),
            decoration: const InputDecoration(
              labelText: 'Due date (optional)',
              helperText: 'When the customer will pay.',
              border: OutlineInputBorder(),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    controller.dueDate.isEmpty
                        ? 'No due date'
                        : controller.dueDate,
                  ),
                ),
                if (controller.dueDate.isNotEmpty)
                  IconButton(
                    tooltip: 'Clear due date',
                    icon: const Icon(Icons.clear),
                    onPressed: () => controller.setDueDate(''),
                  ),
                IconButton(
                  key: const ValueKey('invoice-due-date-pick'),
                  tooltip: 'Pick due date',
                  icon: const Icon(Icons.calendar_month_outlined),
                  onPressed: onPickDueDate,
                ),
              ],
            ),
          ),
          _ChargeReasons(controller.chargeFieldErrors('dueDate')),
          const SizedBox(height: 12),
          TextField(
            key: const ValueKey('invoice-terms'),
            controller: termsController,
            maxLength: invoiceTermsMaxLength,
            onChanged: controller.setTerms,
            decoration: const InputDecoration(
              labelText: 'Terms (optional)',
              hintText: 'For example, Net 30',
              border: OutlineInputBorder(),
            ),
          ),
          _ChargeReasons(controller.chargeFieldErrors('terms')),
          const SizedBox(height: 4),
          Text(chargeReceivableText, style: theme.textTheme.bodySmall),
        ],
      ],
    );
  }
}

class _ChargeReasons extends StatelessWidget {
  const _ChargeReasons(this.reasons);

  final List<String> reasons;

  @override
  Widget build(BuildContext context) {
    if (reasons.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Semantics(
      liveRegion: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final reason in reasons)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                reason,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.error,
                ),
              ),
            ),
        ],
      ),
    );
  }
}
