import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';

/// INV-9: the help under the CWT entry (AC3).
const withholdingHelpText =
    'Withheld by the buyer. It lowers the amount to collect; sales and VAT '
    'stay the same.';

/// Shown while the company's tax treatments load.
const taxOptionsLoadingText = 'Loading the tax treatments\u2026';

/// Shown when they could not be loaded.
const taxOptionsFailedText =
    'The tax treatments could not be loaded. Lines use their item\u2019s tax '
    'setting until they are.';

/// The choice that leaves a line's treatment to its item's saved setting.
const itemTaxSettingLabel = 'Item\u2019s tax setting';

final _decimalInput = FilteringTextInputFormatter.allow(RegExp(r'[0-9.\-]'));

/// INV-9 (M09, guide §6): each line's tax treatment, price basis and
/// ordinary discount, and the recorded CWT. Only the treatments the seller's
/// registration allows are offered (AC1); the server prices everything and
/// the preview shows its figures (AC2, AC3).
class InvoiceTaxReviewSection extends StatelessWidget {
  const InvoiceTaxReviewSection({
    super.key,
    required this.controller,
    required this.withholdingController,
    required this.taxOptions,
    required this.sellerVatRegistrationType,
    this.loading = false,
    this.failed = false,
    this.onRetry,
  });

  final InvoiceDraftController controller;
  final TextEditingController withholdingController;

  /// The company's active treatments, or `null` while none are loaded.
  final List<TaxOption>? taxOptions;

  /// `vat`, `non_vat`, `unconfigured`, or empty while unknown.
  final String sellerVatRegistrationType;
  final bool loading;
  final bool failed;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final nonVat = sellerVatRegistrationType == 'non_vat';
    final allowed = allowedTaxOptions(
      taxOptions ?? const [],
      sellerVatRegistrationType,
    );
    final lines = controller.lines;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Semantics(
            header: true,
            child: Text(
              'Tax and discounts',
              style: theme.textTheme.titleMedium,
            ),
          ),
        ),
        if (loading) ...[
          const LinearProgressIndicator(semanticsLabel: taxOptionsLoadingText),
          const SizedBox(height: 4),
          Text(taxOptionsLoadingText, style: theme.textTheme.bodySmall),
        ] else if (failed) ...[
          Text(taxOptionsFailedText, style: theme.textTheme.bodySmall),
          if (onRetry != null)
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton(
                onPressed: onRetry,
                child: const Text('Retry tax treatments'),
              ),
            ),
        ],
        if (lines.isEmpty)
          Text(
            'Add an item to review its tax treatment.',
            style: theme.textTheme.bodyMedium,
          )
        else
          for (final (index, line) in lines.indexed)
            _LineTax(
              key: ValueKey('invoice-tax-line-${controller.lineKey(index)}'),
              controller: controller,
              index: index,
              line: line,
              allowed: allowed,
              nonVatSeller: nonVat,
              server: _serverLine(controller.preview, index),
            ),
        const SizedBox(height: 12),
        TextField(
          key: const ValueKey('invoice-withholding'),
          controller: withholdingController,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          inputFormatters: [_decimalInput],
          onChanged: controller.setWithholdingTax,
          decoration: InputDecoration(
            labelText: 'Creditable withholding tax (CWT, optional)',
            helperText: withholdingHelpText,
            helperMaxLines: 3,
            border: const OutlineInputBorder(),
            errorText: controller.withholdingErrors.isEmpty
                ? null
                : controller.withholdingErrors.join(' '),
            errorMaxLines: 3,
          ),
        ),
      ],
    );
  }

  static PreviewLine? _serverLine(InvoicePreview? preview, int index) {
    if (preview == null) return null;
    for (final line in preview.lines) {
      if (line.lineNo == index + 1) return line;
    }
    return null;
  }
}

bool _noDiscount(String amount) =>
    RegExp(r'^0*(\.0*)?$').hasMatch(amount.trim());

class _LineTax extends StatefulWidget {
  const _LineTax({
    super.key,
    required this.controller,
    required this.index,
    required this.line,
    required this.allowed,
    required this.nonVatSeller,
    required this.server,
  });

  final InvoiceDraftController controller;
  final int index;
  final LinePick line;
  final List<TaxOption> allowed;
  final bool nonVatSeller;
  final PreviewLine? server;

  @override
  State<_LineTax> createState() => _LineTaxState();
}

class _LineTaxState extends State<_LineTax> {
  late final _discount = TextEditingController(
    text: widget.line.discountAmount,
  );

  @override
  void dispose() {
    _discount.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final line = widget.line;
    final index = widget.index;
    final controller = widget.controller;
    final picked = [
      for (final tax in widget.allowed)
        if (tax.id == line.taxConfigId) tax,
    ];
    final selected = picked.isEmpty ? null : picked.first;
    // A treatment the seller may not use is never kept as the value shown.
    final notAllowed = line.taxConfigId != null && selected == null;
    final vatable = selected == null || selected.taxType == 'vatable';
    final discountErrors = controller.lineFieldErrors(index, 'discountAmount');
    // R2-F5: the server's reason shows on the treatment it is about.
    final taxErrors = [
      if (notAllowed) 'This treatment isn’t allowed for this seller. Pick one.',
      ...controller.lineFieldErrors(index, 'taxConfigId'),
    ];
    final server = widget.server;
    return Card(
      color: theme.colorScheme.surface,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Line ${index + 1}: ${line.label}',
              style: theme.textTheme.titleSmall,
            ),
            const SizedBox(height: 8),
            DropdownButtonFormField<String?>(
              key: ValueKey('line-$index-tax'),
              initialValue: selected?.id,
              isExpanded: true,
              decoration: InputDecoration(
                labelText: 'Tax treatment',
                border: const OutlineInputBorder(),
                errorText: taxErrors.isEmpty ? null : taxErrors.join(' '),
                errorMaxLines: 3,
              ),
              items: [
                const DropdownMenuItem<String?>(
                  value: null,
                  child: Text(itemTaxSettingLabel),
                ),
                for (final tax in widget.allowed)
                  DropdownMenuItem<String?>(
                    value: tax.id,
                    child: Text(
                      taxOptionLabel(tax, nonVatSeller: widget.nonVatSeller),
                    ),
                  ),
              ],
              onChanged: (id) => controller.setLineTax(index, id),
            ),
            if (!widget.nonVatSeller && vatable)
              SwitchListTile(
                key: ValueKey('line-$index-vat-inclusive'),
                contentPadding: EdgeInsets.zero,
                title: const Text('Price includes VAT'),
                subtitle: Text(
                  line.vatInclusive
                      ? 'The unit price already includes VAT.'
                      : 'VAT is added on top of the unit price.',
                ),
                value: line.vatInclusive,
                onChanged: (value) =>
                    controller.setLineVatInclusive(index, value),
              ),
            const SizedBox(height: 8),
            TextField(
              key: ValueKey('line-$index-discount'),
              controller: _discount,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              inputFormatters: [_decimalInput],
              onChanged: (v) => controller.setLineDiscount(index, v),
              decoration: InputDecoration(
                labelText: 'Discount (optional)',
                helperText:
                    'An ordinary discount on this line, not a '
                    'statutory benefit.',
                helperMaxLines: 2,
                border: const OutlineInputBorder(),
                errorText: discountErrors.isEmpty
                    ? null
                    : discountErrors.join(' '),
                errorMaxLines: 3,
              ),
            ),
            if (server != null && server.taxType.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                'Server: ${lineTaxTypeLabel(server.taxType)}'
                '${_noDiscount(server.discountAmount) ? '' : ' \u00b7 discount ${server.discountAmount}'}'
                ' \u00b7 VAT ${server.vatAmount} \u00b7 net ${server.netAmount}',
                key: ValueKey('line-$index-server-tax'),
                style: theme.textTheme.bodySmall,
              ),
            ],
          ],
        ),
      ),
    );
  }
}
