import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/invoices/data/invoice_benefit.dart';
import 'package:mobile/features/invoices/data/invoice_buyer.dart';
import 'package:mobile/features/invoices/data/invoice_document_type.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_number.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/data/invoice_withholding.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_benefit_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_document_type_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_sections.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_group_discount_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_pickers.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';

/// RON-419: the web's Create Invoice form as one page, used online and
/// offline alike: the same sections, order, labels, help and rules
/// (`apps/web/app/(site)/(workspace)/accounting/sales-invoice/page.tsx`).
/// Every entry lives in the [InvoiceDraftController]; the two screens give
/// the form what differs: where the totals, customers and items come from.

const invoiceNumberHelpText =
    'The next invoice number is given when you post it.';
const invoiceDateHelpText =
    'Philippine date preview only. The server sets the final date when the '
    'electronic invoice is issued.';
const priceBasisHelpText = 'Applies to every line in this invoice.';
const nonVatPriceHelpText =
    'The entered price is the selling price. No VAT is added or extracted.';
const mixedPriceBasisText =
    'The lines of this draft have different price bases. Choose one to use it '
    'for every line.';
const perLineTaxText = 'Mixed / per-line tax treatments';
const invoiceWideTaxHelpText =
    'Applies to every line. Choose Mixed / per-line tax treatments to use '
    'different treatments.';
const perLineTaxHelpText =
    'Choose each line\u2019s tax treatment. VATable, VAT-exempt, and '
    'zero-rated sales can share one invoice.';
const nonVatTaxHelpText =
    'Keep sales classified for percentage tax or exemption. Use Exempt sales '
    'when no percentage tax applies, including a valid 8% election.';
const taxOptionsLoadingText = 'Loading the tax treatments\u2026';
const taxOptionsFailedText =
    'The tax treatments could not be loaded. Lines use their item\u2019s tax '
    'setting until they are.';
const noTaxTreatmentsText =
    'No active tax treatments are configured. Add the treatments your company '
    'uses in Tax Settings.';
const dueDateCashText = 'Not needed for cash sales.';
const dueDateChargeText = 'Required when the customer will pay later.';
const beneficiaryHelpText =
    'Record the beneficiary\u2019s ID category and number. Identification '
    'alone does not apply a discount or change VAT.';
const applyBenefitsText = 'Apply verified statutory benefits to eligible items';
const applyBenefitsHelpText =
    'Reviewed item classifications and verified beneficiary context determine '
    'the benefit for each line. Identification alone does not apply a '
    'discount. Ordinary promotions are compared rather than added to '
    'statutory discounts.';
const linesHelpText =
    'Enter the quantity and unit price for each item. Amounts and invoice '
    'totals update as you edit.';
const withholdingLabel = 'Less: Creditable Withholding Tax (CWT)';
const totalsTitle = 'Sales and amount due';
const totalsHelpText =
    'Calculated from the line items, price basis and tax treatment.';
const totalsWaitingText = 'Totals are waiting for complete line items';
const cashWithholdingText =
    'Cash Sales CWT is applied when the invoice is posted. The cash receipt '
    'is the amount due after CWT.';
const chargeWithholdingText =
    'Charge Sales CWT is settled when payment is recorded.';
const withholdingAllocationTitle = 'Withholding by tax class';
const withholdingAllocationHelpText =
    'This invoice has sales in more than one tax class. Optionally enter how '
    'much of the CWT applies to each class; the amounts must add up to the '
    'total withholding tax.';
const discountBaseHelpText =
    'Net discounts used in the VAT calculation. Entered line discounts and '
    'statutory benefit amounts are shown separately.';
const nonVatDiscountHelpText =
    'Calculated from the line items and their discount basis.';

/// The longest notes an invoice takes.
const _notesMaxLength = 8000;

/// "Item Description", or "Nature of Service" on a service invoice.
String lineDescriptionLabel(InvoiceDocumentType type) =>
    type == InvoiceDocumentType.serviceInvoice
    ? 'Nature of Service'
    : 'Item Description';

/// The company's tax treatments as the form needs them.
class InvoiceFormTaxes {
  const InvoiceFormTaxes({
    required this.sellerType,
    this.options = const [],
    this.loading = false,
    this.failed = false,
    this.onRetry,
    this.emptyText = noTaxTreatmentsText,
  });

  /// Said when there are no treatments to choose.
  final String emptyText;

  /// `vat`, `non_vat`, `unconfigured`, or empty while unknown.
  final String sellerType;
  final List<TaxOption> options;
  final bool loading;
  final bool failed;
  final VoidCallback? onRetry;

  bool get nonVat => sellerType == 'non_vat';
  List<TaxOption> get allowed => allowedTaxOptions(options, sellerType);

  String labelOf(TaxOption tax) => taxOptionLabel(tax, nonVatSeller: nonVat);
}

/// The totals as the form shows them: the server's preview online, the
/// phone's estimate offline. The form works out none of them (P05).
class InvoiceFormTotals {
  const InvoiceFormTotals({
    this.preview,
    this.waiting,
    this.errors = const [],
    this.note,
    this.busy = false,
    this.stale = false,
    this.estimate = false,
    this.allocation = const WithholdingAllocation(),
    this.onRetry,
  });

  final InvoicePreview? preview;

  /// Why there are no totals yet, or `null`.
  final String? waiting;

  /// What the server, or the estimate, refused about the whole invoice.
  final List<String> errors;

  /// What these totals are (a preview, or the offline estimate).
  final String? note;
  final bool busy;
  final bool stale;

  /// Worked out on the phone; the server confirms them at sync.
  final bool estimate;
  final WithholdingAllocation allocation;

  /// Offered when the totals could not be loaded.
  final VoidCallback? onRetry;

  PreviewLine? line(int index) {
    if (stale) return null;
    for (final line in preview?.lines ?? const <PreviewLine>[]) {
      if (line.lineNo == index + 1) return line;
    }
    return null;
  }
}

/// The form itself: every section, in the web's order.
class InvoiceForm extends StatelessWidget {
  const InvoiceForm({
    super.key,
    required this.controller,
    required this.companyName,
    required this.taxes,
    required this.totals,
    required this.onPickCustomer,
    required this.onPickItem,
    required this.onChangeDocumentType,
    required this.onPickDueDate,
    required this.preview,
    this.numbering,
    this.branch,
    this.invoiceNumberHelp = invoiceNumberHelpText,
    this.invoiceDateHelp = invoiceDateHelpText,
    this.documentTypeLocked,
    this.recordedBenefit,
    this.lineExtra,
    this.sendNote,
    this.newBuyerNote =
        'A new name is saved as a customer when the invoice is saved.',
    this.itemsFailed = false,
    this.onRetryItems,
  });

  final InvoiceDraftController controller;
  final String companyName;
  final InvoiceFormTaxes taxes;
  final InvoiceFormTotals totals;
  final VoidCallback onPickCustomer;
  final ValueChanged<int> onPickItem;
  final VoidCallback onChangeDocumentType;
  final VoidCallback onPickDueDate;

  /// The invoice preview: the printed layout, made on the phone when offline.
  final Widget preview;

  /// Number setup, when a new invoice has no series yet (RON-414).
  final Widget? numbering;

  /// The issuing branch, shown only where the web shows it.
  final Widget? branch;
  final String invoiceNumberHelp;
  final String invoiceDateHelp;

  /// Why the invoice type can't change, or `null`.
  final String? documentTypeLocked;

  /// A saved draft's recorded benefit and its two reviews (INV-16).
  final Widget? recordedBenefit;

  /// What the offline form adds under a line with no catalog link.
  final Widget? Function(int index)? lineExtra;

  /// Under the auto-email note: when that happens for an offline draft.
  final String? sendNote;
  final String newBuyerNote;
  final bool itemsFailed;
  final VoidCallback? onRetryItems;

  @override
  Widget build(BuildContext context) {
    const gap = SizedBox(height: AppSpacing.s16);
    final kept = controller.recordedBenefitKept;
    // INV-16: a kept recorded benefit fixes the lines, buyer, taxes and
    // benefit until it is reviewed.
    Widget keep(Widget child) => kept
        ? IgnorePointer(child: Opacity(opacity: 0.6, child: child))
        : child;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        ?numbering,
        _PrimarySection(form: this),
        gap,
        keep(_CustomerSection(form: this)),
        gap,
        _DeliverySection(form: this),
        gap,
        if (recordedBenefit case final card?) ...[card, if (!kept) gap],
        if (!kept) _BenefitSection(form: this),
        gap,
        keep(_LinesSection(form: this)),
        if (controller.showsGroupDiscount) ...[
          gap,
          InvoiceGroupDiscountSection(
            controller: controller,
            itemsFailed: itemsFailed,
            onRetryItems: onRetryItems,
          ),
        ],
        gap,
        _TotalsSection(form: this),
        gap,
        _ReferenceSection(controller: controller),
        gap,
        preview,
      ],
    );
  }
}

const _fieldGap = SizedBox(height: AppSpacing.s16);
const _helpLines = 12;

/// The characters an amount or quantity takes; nothing is rounded here.
final _decimalInput = FilteringTextInputFormatter.allow(RegExp(r'[0-9.\-]'));
const _decimalKeyboard = TextInputType.numberWithOptions(decimal: true);

/// A fact of the invoice the form shows and never asks for.
class InvoiceReadOnlyField extends StatelessWidget {
  const InvoiceReadOnlyField(this.label, this.value, {super.key, this.help});

  final String label;
  final String value;
  final String? help;

  @override
  Widget build(BuildContext context) => InputDecorator(
    decoration: InputDecoration(
      labelText: label,
      helperText: help,
      helperMaxLines: _helpLines,
      enabled: false,
    ),
    child: Text(value),
  );
}

class _PrimarySection extends StatelessWidget {
  const _PrimarySection({required this.form});

  final InvoiceForm form;

  @override
  Widget build(BuildContext context) {
    final controller = form.controller;
    final taxes = form.taxes;
    final kept = controller.recordedBenefitKept;
    final charge = controller.saleType == SaleType.charge;
    final basis = controller.priceIncludesVat;
    final allowed = taxes.allowed;
    final tax = allowed.any((t) => t.id == controller.invoiceTax)
        ? controller.invoiceTax
        : '';
    return EditorGroup(
      title: 'Primary Invoice',
      trailing: const EditorTag(
        'Draft',
        icon: Icons.edit_note,
        hue: StatusHue.neutral,
      ),
      children: [
        InvoiceReadOnlyField(
          'Invoice No.',
          noNumberYet,
          key: const ValueKey('invoice-number'),
          help: form.invoiceNumberHelp,
        ),
        _fieldGap,
        if (form.branch case final branch?) ...[branch, _fieldGap],
        InvoiceDocumentTypeTile(
          type: controller.documentType,
          onChange: form.onChangeDocumentType,
          lockedReason: form.documentTypeLocked,
        ),
        _fieldGap,
        InvoiceReadOnlyField(
          'Company',
          form.companyName,
          key: const ValueKey('invoice-company'),
          help: 'Locked to your company profile.',
        ),
        _fieldGap,
        InvoiceReadOnlyField(
          'Invoice Date (system-managed)',
          BusinessDate.todayInManila().toIso(),
          key: const ValueKey('invoice-date'),
          help: form.invoiceDateHelp,
        ),
        _fieldGap,
        Text('Sales Type', style: AppTypography.helper(Theme.of(context))),
        const SizedBox(height: AppSpacing.s4),
        SegmentedButton<SaleType>(
          key: const ValueKey('invoice-sale-type'),
          expandedInsets: EdgeInsets.zero,
          style: const ButtonStyle(
            minimumSize: WidgetStatePropertyAll(
              Size(AppSizes.controlSmall, AppSizes.controlSmall),
            ),
            visualDensity: VisualDensity.standard,
          ),
          segments: const [
            ButtonSegment(value: SaleType.cash, label: Text('Cash Sales')),
            ButtonSegment(value: SaleType.charge, label: Text('Charge Sales')),
          ],
          selected: {controller.saleType},
          showSelectedIcon: false,
          onSelectionChanged: (picked) => controller.setSaleType(picked.single),
        ),
        EditorReasons(controller.chargeFieldErrors('salesType')),
        _fieldGap,
        DropdownButtonFormField<InvoiceSalesChannel>(
          key: const ValueKey('invoice-sales-channel'),
          initialValue: controller.salesChannel == InvoiceSalesChannel.online
              ? InvoiceSalesChannel.online
              : InvoiceSalesChannel.physical,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Sales Channel'),
          items: [
            for (final channel in const [
              InvoiceSalesChannel.physical,
              InvoiceSalesChannel.online,
            ])
              DropdownMenuItem(value: channel, child: Text(channel.label)),
          ],
          onChanged: controller.locked
              ? null
              : (channel) {
                  if (channel != null) controller.setSalesChannel(channel);
                },
        ),
        _fieldGap,
        if (taxes.nonVat)
          const InvoiceReadOnlyField(
            'Price Basis',
            'No VAT \u2014 selling price',
            key: ValueKey('invoice-price-basis'),
            help: nonVatPriceHelpText,
          )
        else
          DropdownButtonFormField<bool>(
            key: const ValueKey('invoice-price-basis'),
            initialValue: basis,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: 'Price Basis',
              helperText: basis == null
                  ? mixedPriceBasisText
                  : priceBasisHelpText,
              helperMaxLines: _helpLines,
            ),
            items: const [
              DropdownMenuItem(value: true, child: Text('VAT Inclusive')),
              DropdownMenuItem(value: false, child: Text('VAT Exclusive')),
            ],
            onChanged: kept
                ? null
                : (value) {
                    if (value != null) controller.setPriceIncludesVat(value);
                  },
          ),
        _fieldGap,
        DropdownButtonFormField<String>(
          key: const ValueKey('invoice-tax'),
          initialValue: tax,
          isExpanded: true,
          decoration: InputDecoration(
            labelText: 'Tax Treatment',
            helperText: taxes.nonVat
                ? nonVatTaxHelpText
                : tax.isEmpty
                ? perLineTaxHelpText
                : invoiceWideTaxHelpText,
            helperMaxLines: _helpLines,
          ),
          items: [
            const DropdownMenuItem(
              value: '',
              child: Text(perLineTaxText, overflow: TextOverflow.ellipsis),
            ),
            for (final option in allowed)
              DropdownMenuItem(
                value: option.id,
                child: Text(
                  taxes.labelOf(option),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
          ],
          onChanged: kept ? null : (id) => controller.setInvoiceTax(id ?? ''),
        ),
        _TaxesNote(taxes: taxes),
        _fieldGap,
        InputDecorator(
          key: const ValueKey('invoice-due-date'),
          decoration: InputDecoration(
            labelText: 'Due Date',
            helperText: charge ? dueDateChargeText : dueDateCashText,
            helperMaxLines: _helpLines,
            enabled: charge,
            // The 48 dp buttons set the height; the text sits beside them.
            contentPadding: const EdgeInsetsDirectional.fromSTEB(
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
                  charge && controller.dueDate.isNotEmpty
                      ? controller.dueDate
                      : 'No due date',
                ),
              ),
              if (charge && controller.dueDate.isNotEmpty)
                IconButton(
                  tooltip: 'Clear due date',
                  icon: const Icon(Icons.clear),
                  onPressed: () => controller.setDueDate(''),
                ),
              IconButton(
                key: const ValueKey('invoice-due-date-pick'),
                tooltip: 'Pick due date',
                icon: const Icon(Icons.calendar_month_outlined),
                onPressed: charge ? form.onPickDueDate : null,
              ),
            ],
          ),
        ),
        EditorReasons([
          ...controller.chargeFieldErrors('dueDate'),
          ...controller.chargeFieldErrors('terms'),
        ]),
      ],
    );
  }
}

/// The treatments are loading, could not be loaded, or there are none.
class _TaxesNote extends StatelessWidget {
  const _TaxesNote({required this.taxes});

  final InvoiceFormTaxes taxes;

  @override
  Widget build(BuildContext context) {
    final helper = AppTypography.helper(Theme.of(context));
    final retry = taxes.onRetry;
    if (!taxes.loading && !taxes.failed && taxes.allowed.isNotEmpty) {
      return const SizedBox.shrink();
    }
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s8),
      child: taxes.loading
          ? const LinearProgressIndicator(semanticsLabel: taxOptionsLoadingText)
          : Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  taxes.failed ? taxOptionsFailedText : taxes.emptyText,
                  style: helper,
                ),
                if (taxes.failed && retry != null)
                  TextButton(
                    onPressed: retry,
                    child: const Text('Retry tax treatments'),
                  ),
              ],
            ),
    );
  }
}

class _CustomerSection extends StatelessWidget {
  const _CustomerSection({required this.form});

  final InvoiceForm form;

  @override
  Widget build(BuildContext context) {
    final controller = form.controller;
    final buyer = controller.buyer;
    final customer = buyer.customer;
    final cash = controller.saleType == SaleType.cash;
    final helper = AppTypography.helper(Theme.of(context));
    return EditorGroup(
      title: 'Customer Information',
      children: [
        SyncedTextField(
          key: const ValueKey('buyer-name'),
          value: buyer.name,
          readOnly: buyer.locked,
          onChanged: (text) => controller.setBuyer(buyer.typed(text)),
          decoration: InputDecoration(
            labelText: cash ? 'Registered Name (optional)' : 'Registered Name',
            hintText: 'Select or enter customer name',
            helperText: buyer.locked
                ? 'The walk-in customer is protected. Clear it to type '
                      'another buyer.'
                : customer != null
                ? null
                : cash
                ? buyerOptionalHelpText
                : buyerRequiredHelpText,
            helperMaxLines: _helpLines,
          ),
        ),
        EditorReasons([
          ?controller.buyerRefusalText,
          ...controller.buyerErrors,
        ]),
        const SizedBox(height: AppSpacing.s8),
        Wrap(
          spacing: AppSpacing.s8,
          runSpacing: AppSpacing.s4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            OutlinedButton.icon(
              key: const ValueKey('buyer-choose'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(48, AppSizes.controlSmall),
              ),
              onPressed: form.onPickCustomer,
              icon: const Icon(Icons.person_search),
              label: const Text('Choose', semanticsLabel: 'Choose a customer'),
            ),
            if (customer != null ||
                buyer.name.isNotEmpty ||
                buyer.tin.isNotEmpty ||
                buyer.address.isNotEmpty)
              TextButton(
                onPressed: () => controller.setBuyer(BuyerPick.empty),
                child: const Text('Clear buyer'),
              ),
            Semantics(
              liveRegion: true,
              child: Text(
                buyer.label,
                key: const ValueKey('buyer-selection'),
                style: helper,
              ),
            ),
          ],
        ),
        _fieldGap,
        SyncedTextField(
          key: const ValueKey('buyer-tin'),
          // A saved customer's own TIN and address; a typed one's are kept
          // with the new record.
          value: customer?.text('tin') ?? buyer.tin,
          readOnly: customer != null,
          onChanged: (v) => controller.setBuyer(buyer.withTin(v)),
          decoration: const InputDecoration(
            labelText: 'TIN (optional)',
            hintText: '000-000-000-000',
          ),
        ),
        _fieldGap,
        SyncedTextField(
          key: const ValueKey('buyer-address'),
          value: customer?.text('address') ?? buyer.address,
          readOnly: customer != null,
          minLines: 1,
          maxLines: 4,
          onChanged: (v) => controller.setBuyer(buyer.withAddress(v)),
          decoration: const InputDecoration(
            labelText: 'Business Address (optional)',
            hintText: 'Customer business address',
          ),
        ),
        if (customer == null && buyer.name.trim().isNotEmpty) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(form.newBuyerNote, style: helper),
        ],
      ],
    );
  }
}

/// The buyer's email and the beneficiary's identification.
class _DeliverySection extends StatelessWidget {
  const _DeliverySection({required this.form});

  final InvoiceForm form;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final controller = form.controller;
    final benefit = controller.benefit;
    final kept = controller.recordedBenefitKept;
    final savedEmail = controller.buyer.customer?.text('email').trim() ?? '';
    final oldNumber = controller.loadedDraft?.savedOscaPwdIdNo.trim() ?? '';
    return EditorGroup(
      title: 'Delivery and beneficiary',
      children: [
        SyncedTextField(
          key: const ValueKey('buyer-email'),
          value: controller.buyerEmail,
          onChanged: controller.setBuyerEmail,
          keyboardType: TextInputType.emailAddress,
          decoration: InputDecoration(
            labelText: 'Buyer email',
            hintText: savedEmail.isEmpty ? null : savedEmail,
            helperText:
                'Used for e-invoice delivery. A saved customer email is used '
                'when this is blank.',
            helperMaxLines: _helpLines,
          ),
        ),
        if (controller.buyerEmail.trim().isNotEmpty ||
            savedEmail.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(
            'The buyer is emailed automatically when this invoice is posted.',
            key: const ValueKey('buyer-auto-email-note'),
            style: helper,
          ),
          if (form.sendNote case final note?) ...[
            const SizedBox(height: AppSpacing.s4),
            Text(note, style: helper),
          ],
        ],
        _fieldGap,
        Semantics(
          header: true,
          child: Text(
            'Beneficiary identification',
            style: AppTypography.rowTitle(theme),
          ),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(beneficiaryHelpText, style: helper),
        const SizedBox(height: AppSpacing.s12),
        DropdownButtonFormField<String>(
          key: const ValueKey('benefit-type'),
          initialValue: benefit.type,
          isExpanded: true,
          decoration: const InputDecoration(
            labelText: 'Beneficiary Identification Type',
          ),
          items: [
            const DropdownMenuItem(value: '', child: Text('None')),
            for (final (code, label) in beneficiaryTypes)
              DropdownMenuItem(
                value: code,
                child: Text(label, overflow: TextOverflow.ellipsis),
              ),
          ],
          onChanged: controller.locked || kept
              ? null
              : (value) => controller.setBeneficiaryType(value ?? ''),
        ),
        _fieldGap,
        SyncedTextField(
          key: const ValueKey('benefit-id'),
          value: benefit.idNo,
          enabled: benefit.selected && !kept,
          maxLength: 120,
          onChanged: controller.setBeneficiaryIdNo,
          decoration: InputDecoration(
            labelText: beneficiaryIdLabel(benefit.type),
            hintText: 'Enter the ID number exactly as recorded',
            counterText: '',
          ),
        ),
        if (benefit.selected && benefit.idNo.trim().isEmpty && !kept)
          const EditorReasons([beneficiaryPairText]),
        if (oldNumber.isNotEmpty && !benefit.selected) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(
            'OSCA / SC / PWD ID No. (type not recorded): $oldNumber',
            style: helper,
          ),
        ],
        if (kept) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(
            'Reverify the recorded benefits before changing beneficiary '
            'identification.',
            style: helper,
          ),
        ],
      ],
    );
  }
}

class _BenefitSection extends StatelessWidget {
  const _BenefitSection({required this.form});

  final InvoiceForm form;

  @override
  Widget build(BuildContext context) {
    final controller = form.controller;
    return EditorGroup(
      title: 'Statutory benefits',
      children: [
        CheckboxListTile(
          key: const ValueKey('benefit-apply'),
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          value: controller.applyBenefits,
          onChanged: controller.locked
              ? null
              : (v) => controller.setApplyBenefits(v == true),
          title: const Text(applyBenefitsText),
          subtitle: const Text(applyBenefitsHelpText),
        ),
        if (controller.applyBenefits)
          InvoiceBenefitFields(controller: controller)
        else
          EditorReasons(controller.benefitErrors),
      ],
    );
  }
}

class _LinesSection extends StatelessWidget {
  const _LinesSection({required this.form});

  final InvoiceForm form;

  @override
  Widget build(BuildContext context) {
    final controller = form.controller;
    final help = form.taxes.nonVat
        ? ' No VAT is charged.'
        : switch (controller.priceIncludesVat) {
            true => ' Line amounts include VAT.',
            false => ' Line amounts exclude VAT; VAT is added in the summary.',
            null => '',
          };
    return EditorGroup(
      title: lineDescriptionLabel(controller.documentType),
      flush: true,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.s16,
            AppSpacing.s16,
            AppSpacing.s16,
            AppSpacing.s8,
          ),
          child: Text(
            '$linesHelpText$help',
            style: AppTypography.helper(Theme.of(context)),
          ),
        ),
        for (var i = 0; i < controller.lines.length; i++)
          _LineFields(
            key: ValueKey('invoice-line-${controller.lineKey(i)}'),
            form: form,
            index: i,
          ),
        const EditorDivider(indent: 0),
        EditorActionRow(
          key: const ValueKey('invoice-add-item'),
          icon: Icons.add,
          label: 'Add line item',
          onTap: controller.locked || controller.recordedBenefitKept
              ? null
              : controller.addBlankLine,
        ),
      ],
    );
  }
}

/// One line, its entries in the web's order.
class _LineFields extends StatelessWidget {
  const _LineFields({super.key, required this.form, required this.index});

  final InvoiceForm form;
  final int index;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final controller = form.controller;
    final line = controller.lines[index];
    final taxes = form.taxes;
    final no = index + 1;
    final kept = controller.recordedBenefitKept;
    final service =
        controller.documentType == InvoiceDocumentType.serviceInvoice;
    final allowed = taxes.allowed;
    final tax = allowed.where((t) => t.id == line.taxConfigId).firstOrNull;
    final priced = form.totals.line(index);
    String? errors(String field, [String? own]) {
      final reasons = [?own, ...controller.lineFieldErrors(index, field)];
      return reasons.isEmpty ? null : reasons.join(' ');
    }

    final quantity = SyncedTextField(
      key: ValueKey('line-$index-quantity'),
      value: line.quantity,
      keyboardType: _decimalKeyboard,
      inputFormatters: [_decimalInput],
      onChanged: (v) => controller.setQuantity(index, v),
      decoration: InputDecoration(
        labelText: 'Quantity',
        hintText: 'Enter quantity',
        errorText: errors('quantity'),
        errorMaxLines: _helpLines,
      ),
    );
    final unit = DropdownButtonFormField<String>(
      key: ValueKey('line-$index-unit'),
      initialValue: line.unit.isEmpty ? 'unit' : line.unit,
      isExpanded: true,
      decoration: const InputDecoration(labelText: 'Unit'),
      items: [
        for (final option in {
          ...invoiceUnitOptions,
          if (line.unit.isNotEmpty) line.unit,
        })
          DropdownMenuItem(value: option, child: Text(option)),
      ],
      onChanged: (value) {
        if (value != null) controller.setLineUnit(index, value);
      },
    );
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: 'Line $no',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          const EditorDivider(indent: 0),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s16,
              AppSpacing.s8,
              AppSpacing.s16,
              AppSpacing.s16,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: ExcludeSemantics(
                        child: Text(
                          'Line $no',
                          style: AppTypography.groupLabel(theme),
                        ),
                      ),
                    ),
                    IconButton(
                      key: ValueKey('line-$index-remove'),
                      tooltip: 'Remove line $no',
                      icon: const Icon(Icons.delete_outline),
                      onPressed:
                          controller.lines.length == 1 || controller.locked
                          ? null
                          : () => controller.removeLine(index),
                    ),
                  ],
                ),
                const SizedBox(height: AppSpacing.s8),
                Semantics(
                  button: true,
                  child: InkWell(
                    key: ValueKey('line-$index-catalog'),
                    borderRadius: AppRadii.fieldRadius,
                    onTap: controller.locked
                        ? null
                        : () => form.onPickItem(index),
                    child: InputDecorator(
                      decoration: const InputDecoration(
                        labelText: 'Product/Service catalog link (optional)',
                        suffixIcon: Icon(Icons.expand_more),
                      ),
                      child: Text(
                        line.isFreeText
                            ? descriptionOnlyText
                            : line.item.name.isEmpty
                            ? line.label
                            : line.item.name,
                      ),
                    ),
                  ),
                ),
                if (line.isFreeText) ?form.lineExtra?.call(index),
                _fieldGap,
                SyncedTextField(
                  key: ValueKey('line-$index-description'),
                  value: line.label,
                  minLines: 1,
                  maxLines: 4,
                  onChanged: (v) => controller.setLineDescription(index, v),
                  decoration: InputDecoration(
                    labelText: lineDescriptionLabel(controller.documentType),
                    hintText: service
                        ? 'Describe the nature of service'
                        : 'Describe the item',
                    helperText:
                        'Enter the description printed on the invoice. A '
                        'catalog link is optional.',
                    helperMaxLines: _helpLines,
                    errorText: errors('description'),
                    errorMaxLines: _helpLines,
                  ),
                ),
                _fieldGap,
                DropdownButtonFormField<String>(
                  key: ValueKey('line-$index-tax'),
                  initialValue: tax?.id,
                  isExpanded: true,
                  hint: const Text(
                    'Select line tax treatment',
                    overflow: TextOverflow.ellipsis,
                  ),
                  decoration: InputDecoration(
                    labelText: 'Tax Treatment',
                    errorText: errors(
                      'taxConfigId',
                      line.taxConfigId != null &&
                              tax == null &&
                              allowed.isNotEmpty
                          ? 'This treatment isn\u2019t allowed for this '
                                'seller. Pick one.'
                          : null,
                    ),
                    errorMaxLines: _helpLines,
                  ),
                  items: [
                    for (final option in allowed)
                      DropdownMenuItem(
                        value: option.id,
                        child: Text(
                          taxes.labelOf(option),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                  ],
                  onChanged: (id) => controller.setLineTax(index, id),
                ),
                if (priced != null &&
                    priced.benefit != null &&
                    priced.taxType.isNotEmpty) ...[
                  const SizedBox(height: AppSpacing.s4),
                  Text(
                    'Effective tax treatment: '
                    '${lineTaxTypeLabel(priced.taxType)}',
                    style: helper,
                  ),
                ],
                _fieldGap,
                if (large) ...[
                  quantity,
                  _fieldGap,
                  unit,
                ] else
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(child: quantity),
                      const SizedBox(width: AppSpacing.s12),
                      Expanded(child: unit),
                    ],
                  ),
                _fieldGap,
                SyncedTextField(
                  key: ValueKey('line-$index-unit-price'),
                  value: line.unitPrice,
                  keyboardType: _decimalKeyboard,
                  inputFormatters: [_decimalInput],
                  onChanged: (v) => controller.setUnitPrice(index, v),
                  decoration: InputDecoration(
                    labelText: 'Unit Price',
                    hintText: 'Enter price',
                    errorText: errors('unitPrice'),
                    errorMaxLines: _helpLines,
                  ),
                ),
                _fieldGap,
                SyncedTextField(
                  key: ValueKey('line-$index-discount'),
                  value: line.discountAmount,
                  enabled: !kept,
                  keyboardType: _decimalKeyboard,
                  inputFormatters: [_decimalInput],
                  onChanged: (v) => controller.setLineDiscount(index, v),
                  decoration: InputDecoration(
                    labelText: kept
                        ? 'Recorded line reduction'
                        : 'Ordinary promotional discount',
                    hintText: '0.00',
                    errorText: errors('discountAmount'),
                    errorMaxLines: _helpLines,
                  ),
                ),
                if (controller.applyBenefits && !kept)
                  CheckboxListTile(
                    key: ValueKey('line-$index-exclude-benefit'),
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    value: line.excludedFromBenefit,
                    onChanged: (v) =>
                        controller.setLineBenefitExcluded(index, v == true),
                    title: const Text(
                      'Exclude whole line from statutory benefits (companion '
                      'or other use)',
                    ),
                    subtitle: Text(
                      line.item.statutoryLabel,
                      key: ValueKey('benefit-line-$index'),
                    ),
                  ),
                EditorReasons(controller.lineErrors(index)),
                const SizedBox(height: AppSpacing.s12),
                _LineAmount(
                  key: ValueKey('line-$index-amount'),
                  priced: priced,
                  // INV-16: a kept recorded benefit keeps its amounts.
                  saved: kept
                      ? controller.loadedDraft?.lines
                                .elementAtOrNull(index)
                                ?.netAmount ??
                            ''
                      : '',
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

bool _zero(String amount) => RegExp(r'^0*(\.0*)?$').hasMatch(amount.trim());

/// "Calculated amount" of a line and what was taken off it.
class _LineAmount extends StatelessWidget {
  const _LineAmount({super.key, required this.priced, this.saved = ''});

  final PreviewLine? priced;
  final String saved;

  @override
  Widget build(BuildContext context) {
    final helper = AppTypography.helper(Theme.of(context));
    final line = priced;
    final benefit = line?.benefit;
    final amount = line?.netAmount ?? saved;
    Widget off(String label, String amount) => Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s4),
      child: FactRow(
        label,
        moneyOrTyped(amount),
        labelStyle: helper,
        valueStyle: helper,
      ),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        FactRow(
          'Calculated amount',
          amount.isEmpty ? 'Complete this line' : moneyOrTyped(amount),
          strong: amount.isNotEmpty,
        ),
        if (benefit != null) ...[
          if (!_zero(benefit.vatExemptionAmount))
            off('VAT exemption', benefit.vatExemptionAmount),
          off(
            benefit.regularPromotion
                ? 'Regular promotional discount'
                : 'Statutory discount',
            benefit.discountAmount,
          ),
        ] else if (line != null && !_zero(line.discountAmount))
          off('Line discount', line.discountAmount),
      ],
    );
  }
}

class _TotalsSection extends StatelessWidget {
  const _TotalsSection({required this.form});

  final InvoiceForm form;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final controller = form.controller;
    final totals = form.totals;
    final nonVat = form.taxes.nonVat;
    final preview = totals.preview;
    final sales = preview?.salesSummary;
    Widget row(String label, String? value, {String? help}) => Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.s4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          FactRow(label, value == null ? '\u2014' : moneyOrTyped(value)),
          if (help != null) Text(help, style: helper),
        ],
      ),
    );
    const line = Padding(
      padding: EdgeInsets.symmetric(vertical: AppSpacing.s8),
      child: EditorDivider(indent: 0),
    );
    final waiting = totals.waiting;
    final withholding = invoiceMoneyCents(controller.withholdingTax);
    final hasWithholding = withholding != null && withholding > BigInt.zero;
    final discounts = sales?.statutoryBenefit ?? false
        ? 'Less: Statutory / Line Discounts'
        : 'Less: Line Discounts';
    return EditorGroup(
      title: totalsTitle,
      trailing: totals.estimate
          ? const EditorTag(
              'Estimate',
              icon: Icons.calculate_outlined,
              hue: StatusHue.caution,
            )
          : null,
      children: [
        Text(totalsHelpText, style: helper),
        if (totals.note case final note?) ...[
          const SizedBox(height: AppSpacing.s4),
          Text(note, style: helper),
        ],
        const SizedBox(height: AppSpacing.s12),
        if (totals.busy) ...[
          const LinearProgressIndicator(semanticsLabel: 'Updating totals'),
          const SizedBox(height: AppSpacing.s12),
        ],
        Semantics(
          container: true,
          liveRegion: true,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (totals.stale)
                Text(
                  previewStaleText,
                  key: const ValueKey('invoice-preview-estimate'),
                  style: helper,
                )
              else if (waiting != null)
                EditorCallout(
                  hue: StatusHue.caution,
                  icon: Icons.info_outline,
                  children: [
                    const Text(
                      totalsWaitingText,
                      style: TextStyle(fontWeight: FontWeight.w600),
                    ),
                    Text(waiting),
                  ],
                ),
              if (totals.errors.isNotEmpty)
                EditorCallout(
                  children: [for (final reason in totals.errors) Text(reason)],
                ),
            ],
          ),
        ),
        if (totals.onRetry case final retry?) ...[
          const SizedBox(height: AppSpacing.s8),
          OutlinedButton(onPressed: retry, child: const Text('Retry preview')),
        ],
        const SizedBox(height: AppSpacing.s8),
        Opacity(
          opacity: totals.stale ? 0.5 : 1,
          child: Column(
            key: const ValueKey('invoice-preview-totals'),
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (nonVat) ...[
                row(
                  'Sales Subject to Percentage Tax (SSPT)',
                  sales?.nonVatSales,
                ),
                row('Exempt Sales', sales?.exemptSales),
                line,
                row('Total Sales', sales?.totalSalesVatInclusive),
              ] else ...[
                row('VATable Sales', preview?.total('VATable sales')),
                row('VAT Amount', preview?.total('VAT')),
                row('VAT Exempt Sales', preview?.total('VAT-exempt sales')),
                row('Zero-Rated Sales', preview?.total('Zero-rated sales')),
                line,
                row(
                  'Total Sales (VAT Inclusive)',
                  sales?.totalSalesVatInclusive,
                ),
                row('Less: VAT', sales?.lessVat),
                row('Amount: Net of VAT', sales?.amountNetOfVat),
              ],
              row(
                nonVat ? discounts : '$discounts (net of VAT)',
                sales?.discountBase,
                help: nonVat ? nonVatDiscountHelpText : discountBaseHelpText,
              ),
            ],
          ),
        ),
        const SizedBox(height: AppSpacing.s12),
        SyncedTextField(
          key: const ValueKey('invoice-withholding'),
          value: controller.withholdingTax,
          readOnly: controller.recordedBenefitKept,
          keyboardType: _decimalKeyboard,
          inputFormatters: [_decimalInput],
          onChanged: controller.setWithholdingTax,
          decoration: InputDecoration(
            labelText: withholdingLabel,
            hintText: '0.00',
            helperText: !hasWithholding
                ? null
                : controller.saleType == SaleType.cash
                ? cashWithholdingText
                : chargeWithholdingText,
            helperMaxLines: _helpLines,
            errorText: controller.withholdingErrors.isEmpty
                ? null
                : controller.withholdingErrors.join(' '),
            errorMaxLines: _helpLines,
          ),
        ),
        if (totals.allocation.applies)
          _AllocationFields(
            controller: controller,
            allocation: totals.allocation,
          ),
        const SizedBox(height: AppSpacing.s12),
        Opacity(
          opacity: totals.stale ? 0.5 : 1,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              row('Amount Due', sales?.amountDueBeforeVat),
              if (!nonVat) row('Add: VAT', preview?.total('VAT')),
              line,
              FactRow(
                'Total Amount Due',
                preview == null ? '\u2014' : moneyOrTyped(preview.amountDue),
                key: const ValueKey('invoice-total-amount-due'),
                labelStyle: AppTypography.rowTitle(theme),
                valueStyle: AppTypography.moneyKpi(theme),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// INV-18: the CWT by tax class, shown only when it applies.
class _AllocationFields extends StatelessWidget {
  const _AllocationFields({required this.controller, required this.allocation});

  final InvoiceDraftController controller;
  final WithholdingAllocation allocation;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final entered = controller.hasAllocationEntries;
    return Padding(
      key: const ValueKey('invoice-withholding-allocation'),
      padding: const EdgeInsets.only(top: AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Semantics(
            header: true,
            child: Text(
              withholdingAllocationTitle,
              style: AppTypography.rowTitle(theme),
            ),
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(
            withholdingAllocationHelpText,
            style: AppTypography.helper(theme),
          ),
          for (final (taxType, label) in allocation.classes) ...[
            const SizedBox(height: AppSpacing.s12),
            SyncedTextField(
              key: ValueKey('invoice-withholding-$taxType'),
              value: controller.allocationFor(taxType),
              keyboardType: _decimalKeyboard,
              inputFormatters: [_decimalInput],
              onChanged: (value) => controller.setAllocation(taxType, value),
              decoration: InputDecoration(
                labelText: 'CWT on $label',
                hintText: '0.00',
              ),
            ),
          ],
          EditorReasons([?allocation.error, ...controller.allocationErrors]),
          if (entered)
            Align(
              alignment: AlignmentDirectional.centerEnd,
              child: TextButton(
                onPressed: controller.clearAllocation,
                child: const Text('Clear breakdown'),
              ),
            ),
        ],
      ),
    );
  }
}

class _ReferenceSection extends StatelessWidget {
  const _ReferenceSection({required this.controller});

  final InvoiceDraftController controller;

  @override
  Widget build(BuildContext context) => EditorGroup(
    title: 'Reference and notes',
    children: [
      SyncedTextField(
        key: const ValueKey('invoice-reference'),
        value: controller.referenceInvoiceNo,
        onChanged: controller.setReferenceInvoiceNo,
        maxLength: 40,
        decoration: const InputDecoration(
          labelText: 'Reference invoice',
          hintText: 'Original invoice number, if this sale replaces one',
          helperText:
              'Use this when a price or amount increase needs a new sales '
              'invoice instead of a debit memo.',
          helperMaxLines: _helpLines,
          counterText: '',
        ),
      ),
      CheckboxListTile(
        key: const ValueKey('invoice-own-billing'),
        contentPadding: EdgeInsets.zero,
        controlAffinity: ListTileControlAffinity.leading,
        value: controller.ownBilling,
        onChanged: (v) => controller.setOwnBilling(v == true),
        // The web adds a parenthesis that the gated-feature scan bans
        // (REL-1), so the label stops at the name.
        title: const Text('Quanby own billing'),
      ),
      const SizedBox(height: AppSpacing.s8),
      SyncedTextField(
        key: const ValueKey('invoice-notes'),
        value: controller.notes,
        onChanged: controller.setNotes,
        minLines: 2,
        maxLines: 6,
        inputFormatters: [LengthLimitingTextInputFormatter(_notesMaxLength)],
        decoration: const InputDecoration(
          labelText: 'Notes',
          hintText: 'Internal notes',
        ),
      ),
    ],
  );
}

/// The top of the form: what it makes, and what saving does.
class InvoiceFormHeading extends StatelessWidget {
  const InvoiceFormHeading({
    super.key,
    required this.title,
    required this.description,
  });

  final String title;
  final String description;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            header: true,
            child: Text(title, style: AppTypography.subScreenTitle(theme)),
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(description, style: AppTypography.helper(theme)),
        ],
      ),
    );
  }
}
