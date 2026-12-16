import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';

/// INV-9: the help under the CWT entry (AC3).
const withholdingHelpText =
    'Withheld by the buyer. It lowers the amount to collect; sales and VAT '
    'stay the same.';

/// INV-18: the heading and help of the CWT split, as the web words them.
const withholdingAllocationTitle = 'Withholding by tax class';
const withholdingAllocationHelpText =
    'This invoice has sales in more than one tax class. Optionally enter how '
    'much of the CWT applies to each class; the amounts must add up to the '
    'total withholding tax.';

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
    final helper = AppTypography.helper(theme);
    const inset = EdgeInsets.symmetric(horizontal: AppSpacing.s16);
    return EditorGroup(
      title: 'Tax and discounts',
      flush: true,
      children: [
        if (loading)
          Padding(
            padding: inset.copyWith(top: AppSpacing.s16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const LinearProgressIndicator(
                  semanticsLabel: taxOptionsLoadingText,
                ),
                const SizedBox(height: AppSpacing.s4),
                Text(taxOptionsLoadingText, style: helper),
              ],
            ),
          )
        else if (failed)
          Padding(
            padding: inset.copyWith(top: AppSpacing.s16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(taxOptionsFailedText, style: helper),
                if (onRetry != null)
                  TextButton(
                    onPressed: onRetry,
                    child: const Text('Retry tax treatments'),
                  ),
              ],
            ),
          ),
        if (lines.isEmpty)
          Padding(
            padding: const EdgeInsets.all(AppSpacing.s16),
            child: Text(
              'Add an item to review its tax treatment.',
              style: helper,
            ),
          )
        else
          for (final (index, line) in lines.indexed) ...[
            _LineTax(
              key: ValueKey('invoice-tax-line-${controller.lineKey(index)}'),
              controller: controller,
              index: index,
              line: line,
              allowed: allowed,
              nonVatSeller: nonVat,
              server: _serverLine(controller.preview, index),
            ),
          ],
        const EditorDivider(indent: 0),
        Padding(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: TextField(
            key: const ValueKey('invoice-withholding'),
            controller: withholdingController,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [_decimalInput],
            onChanged: controller.setWithholdingTax,
            decoration: InputDecoration(
              labelText: 'Creditable withholding tax (CWT, optional)',
              helperText: withholdingHelpText,
              helperMaxLines: 3,
              errorText: controller.withholdingErrors.isEmpty
                  ? null
                  : controller.withholdingErrors.join(' '),
              errorMaxLines: 3,
            ),
          ),
        ),
        if (controller.withholdingAllocation.applies)
          _AllocationFields(controller: controller),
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
    final helper = AppTypography.helper(theme);
    // UIUX-P5: a flat block in the group, under a hairline.
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (index > 0) const EditorDivider(indent: 0),
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.s16,
            AppSpacing.s16,
            AppSpacing.s16,
            AppSpacing.s16,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Line ${index + 1}: ${line.label}',
                style: AppTypography.rowTitle(theme),
              ),
              const SizedBox(height: AppSpacing.s12),
              DropdownButtonFormField<String?>(
                key: ValueKey('line-$index-tax'),
                initialValue: selected?.id,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: 'Tax treatment',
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
                )
              else
                const SizedBox(height: AppSpacing.s16),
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
                  errorText: discountErrors.isEmpty
                      ? null
                      : discountErrors.join(' '),
                  errorMaxLines: 3,
                ),
              ),
              if (server != null && server.taxType.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.s8),
                Text(
                  'Server: ${lineTaxTypeLabel(server.taxType)}'
                  '${_noDiscount(server.discountAmount) ? '' : ' \u00b7 discount ${server.discountAmount}'}'
                  ' \u00b7 VAT ${server.vatAmount} \u00b7 net ${server.netAmount}',
                  key: ValueKey('line-$index-server-tax'),
                  style: helper,
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

/// INV-18: the CWT amount per tax class, shown only when the invoice has
/// sales in two or more classes and a CWT (the web's
/// `resolveInvoiceWithholdingAllocation`). Amounts stay the strings typed;
/// the check is in exact cents.
class _AllocationFields extends StatefulWidget {
  const _AllocationFields({required this.controller});

  final InvoiceDraftController controller;

  @override
  State<_AllocationFields> createState() => _AllocationFieldsState();
}

class _AllocationFieldsState extends State<_AllocationFields> {
  final _fields = <String, TextEditingController>{};

  TextEditingController _field(String taxType) => _fields.putIfAbsent(
    taxType,
    () => TextEditingController(text: widget.controller.allocationFor(taxType)),
  );

  @override
  void dispose() {
    for (final field in _fields.values) {
      field.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final controller = widget.controller;
    final allocation = controller.withholdingAllocation;
    final errors = [
      if (allocation.error != null) allocation.error!,
      ...controller.allocationErrors,
    ];
    return Padding(
      key: const ValueKey('invoice-withholding-allocation'),
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.s16,
        0,
        AppSpacing.s16,
        AppSpacing.s16,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            withholdingAllocationTitle,
            style: AppTypography.rowTitle(theme),
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(
            withholdingAllocationHelpText,
            style: AppTypography.helper(theme),
          ),
          for (final (taxType, label) in allocation.classes) ...[
            const SizedBox(height: AppSpacing.s12),
            TextField(
              key: ValueKey('invoice-withholding-$taxType'),
              controller: _field(taxType),
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              inputFormatters: [_decimalInput],
              onChanged: (value) => controller.setAllocation(taxType, value),
              decoration: InputDecoration(labelText: 'CWT on $label'),
            ),
          ],
          if (errors.isNotEmpty) EditorReasons(errors),
        ],
      ),
    );
  }
}
