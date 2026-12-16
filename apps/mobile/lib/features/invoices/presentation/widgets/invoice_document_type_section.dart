import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';

/// INV-17: why the type can't change on a numbered draft (the server keeps
/// a numbered draft's type).
const documentTypeNumberedText =
    'A numbered draft keeps its invoice type. Start a new draft for another '
    'type.';

/// INV-17: why the type can't change while a recorded benefit is kept.
const documentTypeRecordedText =
    'The invoice type is kept with the recorded statutory benefit. Review the '
    'benefit to change it.';

/// INV-17: a client ledger extract doesn't establish the original's type
/// (the web's wording).
const ledgerDocumentTypeText =
    'The ledger does not establish whether the original was an invoice or an '
    'official receipt.';

/// INV-17: shown when the company's issuing scope allows only one type.
const documentTypeSingleText =
    'Your company’s issuing scope allows only this invoice type.';

/// INV-17: the invoice type row: the type and its help, and Change, which
/// opens the types the company may issue ([onChange]). [lockedReason] says
/// why it can't change; `null` when it can.
class InvoiceDocumentTypeTile extends StatelessWidget {
  const InvoiceDocumentTypeTile({
    super.key,
    required this.type,
    required this.onChange,
    this.lockedReason,
    this.label = 'Invoice Type',
  });

  final InvoiceDocumentType type;
  final VoidCallback? onChange;
  final String? lockedReason;
  final String label;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final reason = lockedReason;
    return Column(
      key: const ValueKey('invoice-document-type'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          children: [
            Expanded(
              child: Semantics(
                container: true,
                label: '$label: ${type.label}',
                excludeSemantics: true,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label, style: helper),
                    Text(type.label, style: AppTypography.rowTitle(theme)),
                  ],
                ),
              ),
            ),
            if (reason == null)
              TextButton(
                key: const ValueKey('invoice-document-type-change'),
                onPressed: onChange,
                child: const Text('Change'),
              ),
          ],
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(type.description, style: helper),
        Text(reason ?? documentTypeHelpText, style: helper),
      ],
    );
  }
}

/// INV-17: the read-only type of a client ledger extract.
class LedgerDocumentTypeTile extends StatelessWidget {
  const LedgerDocumentTypeTile({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    return Column(
      key: const ValueKey('invoice-document-type-unconfirmed'),
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Original document type', style: helper),
        Text('Unconfirmed', style: AppTypography.rowTitle(theme)),
        const SizedBox(height: AppSpacing.s4),
        Text(ledgerDocumentTypeText, style: helper),
      ],
    );
  }
}

/// INV-17: the types the company may issue ([allowed]), with the web's
/// labels and help; answers the one picked, or `null`.
Future<InvoiceDocumentType?> showDocumentTypeSheet(
  BuildContext context, {
  required List<InvoiceDocumentType> allowed,
  required InvoiceDocumentType current,
}) => showModalBottomSheet<InvoiceDocumentType>(
  context: context,
  useRootNavigator: true,
  useSafeArea: true,
  showDragHandle: true,
  isScrollControlled: true,
  builder: (context) {
    final theme = Theme.of(context);
    return SingleChildScrollView(
      padding: const EdgeInsets.only(bottom: AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s16),
            child: Text(
              'Invoice type',
              style: AppTypography.sectionTitle(theme),
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          for (final type in allowed)
            Semantics(
              selected: type == current,
              inMutuallyExclusiveGroup: true,
              child: ListTile(
                key: ValueKey('invoice-document-type-${type.wire}'),
                minTileHeight: AppSizes.control,
                leading: Icon(
                  type == current
                      ? Icons.radio_button_checked
                      : Icons.radio_button_unchecked,
                ),
                title: Text(type.label),
                subtitle: Text(type.description),
                onTap: () => Navigator.of(context).pop(type),
              ),
            ),
          if (allowed.length < 2)
            Padding(
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Text(
                documentTypeSingleText,
                style: AppTypography.helper(theme),
              ),
            ),
        ],
      ),
    );
  },
);

/// INV-16: a saved draft's recorded statutory benefit. While it is kept,
/// the saved amounts and evidence stay and the two web actions are offered
/// (reverify, or review without benefits); once one is chosen, the review
/// confirmation is asked before the draft can be saved.
class InvoiceRecordedBenefitCard extends StatelessWidget {
  const InvoiceRecordedBenefitCard({
    super.key,
    required this.controller,
    required this.taxOptions,
    required this.onNeedTaxOptions,
  });

  final InvoiceDraftController controller;

  /// The company's tax treatments, or `null` while they are not loaded:
  /// the review restores each line's ordinary treatment from them.
  final List<TaxOption>? taxOptions;
  final VoidCallback onNeedTaxOptions;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final kept = controller.recordedBenefitKept;
    final review = controller.benefitReview;
    final taxes = taxOptions;
    void start(BenefitReview choice) {
      if (taxes == null) {
        onNeedTaxOptions();
        return;
      }
      controller.reviewRecordedBenefit(choice, taxes);
    }

    return EditorGroup(
      key: const ValueKey('invoice-recorded-benefit'),
      title: 'Recorded statutory benefit',
      children: [
        if (kept) ...[
          Text(recordedBenefitText, style: helper),
          const SizedBox(height: AppSpacing.s12),
          OutlinedButton(
            key: const ValueKey('invoice-benefit-reverify'),
            onPressed: controller.locked
                ? null
                : () => start(BenefitReview.apply),
            child: const Text('Reverify / Recalculate benefits'),
          ),
          const SizedBox(height: AppSpacing.s8),
          OutlinedButton(
            key: const ValueKey('invoice-benefit-review-without'),
            onPressed: controller.locked
                ? null
                : () => start(BenefitReview.none),
            child: const Text('Review without statutory benefits'),
          ),
          if (taxes == null) ...[
            const SizedBox(height: AppSpacing.s8),
            Text(
              'The tax treatments load first, so each line gets back its '
              'ordinary treatment.',
              style: helper,
            ),
          ],
        ] else if (review != null)
          CheckboxListTile(
            key: const ValueKey('invoice-benefit-ordinary-reviewed'),
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            value: controller.ordinaryInputsReviewed,
            onChanged: controller.locked
                ? null
                : (value) =>
                      controller.setOrdinaryInputsReviewed(value ?? false),
            title: const Text(ordinaryInputsReviewedText),
          ),
      ],
    );
  }
}
