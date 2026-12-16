import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';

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
    this.documentType,
  });

  final InvoiceDraftController controller;
  final TextEditingController termsController;
  final VoidCallback onPickDueDate;

  /// INV-17: the invoice type row, shown first when given.
  final Widget? documentType;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final canCharge = controller.canCharge;
    final chosen = controller.saleType;
    final shows = controller.showsChargeFields;
    final customer = controller.buyer.customer;
    final arStatus = customer?.arStatus ?? '';
    final helper = AppTypography.helper(theme);
    return EditorGroup(
      title: 'Sale',
      children: [
        if (documentType case final type?) ...[
          type,
          const SizedBox(height: AppSpacing.s16),
        ],
        // UIUX-P5: one full-width control, 48 dp, the words only.
        SegmentedButton<SaleType>(
          key: const ValueKey('invoice-sale-type'),
          expandedInsets: EdgeInsets.zero,
          style: const ButtonStyle(
            minimumSize: WidgetStatePropertyAll(
              Size(AppSizes.controlSmall, AppSizes.controlSmall),
            ),
            visualDensity: VisualDensity.standard,
          ),
          segments: [
            const ButtonSegment(value: SaleType.cash, label: Text('Cash sale')),
            ButtonSegment(
              value: SaleType.charge,
              label: const Text('Charge sale'),
              enabled: canCharge || chosen == SaleType.charge,
            ),
          ],
          selected: {chosen},
          showSelectedIcon: false,
          onSelectionChanged: (picked) => controller.setSaleType(picked.single),
        ),
        if (!canCharge) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(
            chosen == SaleType.charge
                ? chargeFallsBackText
                : chargeNeedsCustomerText,
            key: const ValueKey('invoice-charge-hint'),
            style: helper,
          ),
        ],
        EditorReasons(controller.chargeFieldErrors('salesType')),
        if (shows) ...[
          if (arStatus.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.s12),
            Text(
              'Customer credit status: $arStatus',
              key: const ValueKey('invoice-charge-ar-status'),
              style: helper,
            ),
          ],
          const SizedBox(height: AppSpacing.s16),
          InputDecorator(
            key: const ValueKey('invoice-due-date'),
            decoration: const InputDecoration(
              labelText: 'Due date (optional)',
              helperText: 'When the customer will pay.',
              // The two 48 dp buttons set the height; the text sits beside.
              contentPadding: EdgeInsetsDirectional.fromSTEB(
                AppSpacing.s16,
                AppSpacing.s4,
                AppSpacing.s4,
                AppSpacing.s4,
              ),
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
          EditorReasons(controller.chargeFieldErrors('dueDate')),
          const SizedBox(height: AppSpacing.s16),
          TextField(
            key: const ValueKey('invoice-terms'),
            controller: termsController,
            maxLength: invoiceTermsMaxLength,
            onChanged: controller.setTerms,
            decoration: const InputDecoration(
              labelText: 'Terms (optional)',
              hintText: 'For example, Net 30',
            ),
          ),
          EditorReasons(controller.chargeFieldErrors('terms')),
          const SizedBox(height: AppSpacing.s4),
          Text(chargeReceivableText, style: helper),
        ],
      ],
    );
  }
}
