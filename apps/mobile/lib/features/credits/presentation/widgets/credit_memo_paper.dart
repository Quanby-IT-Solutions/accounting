import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/credits/data/credit_memo_source.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_editor_provider.dart';
import 'package:mobile/features/setup/data/company_logo.dart';
import 'package:mobile/features/setup/presentation/providers/company_logo_provider.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';

/// The notice every credit memo carries
/// (`SUPPLEMENTARY_DOCUMENT_INPUT_TAX_NOTICE`).
const _inputTaxNotice = 'THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX';

String _peso(BigInt cents) =>
    formatMoney(unscaled(cents, moneyPlaces), symbol: 'PHP ');

/// A credit memo that has not been issued, drawn on the phone in the issued
/// document's order (RON-406): never a substitute for its PDF.
class CreditMemoPaper extends StatelessWidget {
  const CreditMemoPaper(this.memo, {super.key});

  final CreditMemoPreviewData memo;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final source = memo.source;
    final seller = source?.seller;
    final customer = source?.customer;
    final line = memo.line;
    final balance = memo.resultingBalance;
    final brand = seller?.tradeName ?? seller?.name;

    Widget fact(String label, String value) =>
        FactRow(label, value, joined: true);
    Widget check(String label, bool checked) => Semantics(
      checked: checked,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            checked ? Icons.check_box_outlined : Icons.check_box_outline_blank,
            size: 18,
            color: theme.colorScheme.onSurfaceVariant,
          ),
          const SizedBox(width: AppSpacing.s8),
          Expanded(child: Text(label, style: theme.textTheme.bodyMedium)),
        ],
      ),
    );

    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: 'Credit memo preview',
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.s16),
        decoration: AppSurfaces.card(theme.colorScheme),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            const _Logo(),
            if (brand != null)
              Text(brand, style: AppTypography.rowTitle(theme)),
            if (seller?.name case final name?)
              Text(name, style: theme.textTheme.bodyMedium),
            if (seller?.tin case final tin?) Text('TIN: $tin', style: helper),
            if (seller?.address case final address?)
              Text(address, style: helper),
            const SizedBox(height: AppSpacing.s12),
            Text('CREDIT MEMO', style: AppTypography.sectionTitle(theme)),
            fact('Credit Memo No.', 'Assigned when posted'),
            const SizedBox(height: AppSpacing.s8),
            check('Quantity return', memo.kind == CreditKind.quantityReturn),
            check(
              'Amount reduction — no goods returned',
              memo.kind == CreditKind.priceReduction,
            ),
            fact('Date', printedDate(memo.issueDate)),
            const Divider(height: AppSpacing.s24),
            Text('SOLD TO:', style: AppTypography.rowTitle(theme)),
            fact('Registered Name', customer?.name ?? ''),
            fact('TIN', customer == null ? '' : customer.tin ?? '-'),
            fact(
              'Business Address',
              customer == null ? '' : customer.address ?? '-',
            ),
            const Divider(height: AppSpacing.s24),
            Text(
              'Reference Invoice No. '
              '${source?.originalDocumentNo ?? memo.invoiceNo}',
              style: AppTypography.rowTitle(theme),
            ),
            fact(
              'Invoice Date',
              printedDate(source?.transactionDate ?? memo.invoiceDate),
            ),
            fact('Reason for Credit', memo.reason.trim()),
            if (source != null && source.transactionNo.trim().isNotEmpty)
              Text(
                'Original transaction reference: ${source.transactionNo}',
                style: helper,
              ),
            const Divider(height: AppSpacing.s24),
            if (line != null) ...[
              Text(
                '${line.lineNo}. ${line.description}',
                style: theme.textTheme.bodyMedium,
              ),
              fact('Qty. returned', memo.quantity),
              fact('Unit Price', formatMoney(line.unitPrice, symbol: 'PHP ')),
              fact('VAT credited', _peso(memo.vat)),
              fact('Amount credited', _peso(memo.amount)),
              const Divider(height: AppSpacing.s24),
            ],
            for (final (label, amount) in memo.taxRows)
              fact(label, _peso(amount)),
            const SizedBox(height: AppSpacing.s8),
            FactRow('TOTAL CREDIT', _peso(memo.amount), strong: true),
            fact(
              'Resulting invoice balance',
              balance == null ? '' : _peso(balance),
            ),
            const SizedBox(height: AppSpacing.s12),
            Text(_inputTaxNotice, style: AppTypography.rowTitle(theme)),
          ],
        ),
      ),
    );
  }
}

/// The company's invoice logo, or nothing while it loads or has none.
class _Logo extends ConsumerWidget {
  const _Logo();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final key = logoStorageKey(
      ref.watch(invoiceTemplateProvider).value?.logoUrl ?? '',
    );
    final bytes = key == null
        ? null
        : ref.watch(companyLogoBytesProvider(key)).value;
    if (bytes == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s8),
      child: Align(
        alignment: AlignmentDirectional.centerStart,
        child: Image.memory(
          bytes,
          height: 56,
          fit: BoxFit.contain,
          semanticLabel: 'Company logo',
          errorBuilder: (_, _, _) => const SizedBox.shrink(),
        ),
      ),
    );
  }
}
