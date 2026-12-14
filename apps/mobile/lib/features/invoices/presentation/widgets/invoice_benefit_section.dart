import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/invoices/data/invoice_benefit.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';

/// Explains the section under its heading.
const benefitHelpText =
    'Only reviewed eligible items get a benefit, and only after the '
    'beneficiary is verified. The server decides each line and prices it.';

/// INV-10 (M09, guide §6): the beneficiary and the verification its
/// programme needs (AC1). The server applies the benefit or says why not
/// (AC2); a change after verification asks for it again (AC3).
class InvoiceBenefitSection extends StatefulWidget {
  const InvoiceBenefitSection({super.key, required this.controller});

  final InvoiceDraftController controller;

  @override
  State<InvoiceBenefitSection> createState() => _InvoiceBenefitSectionState();
}

class _InvoiceBenefitSectionState extends State<InvoiceBenefitSection> {
  final _texts = <String, TextEditingController>{};

  /// The field's controller; cleared when the draft's value is cleared
  /// (a switch or Start over).
  TextEditingController _text(String key, String value) {
    final text = _texts.putIfAbsent(
      key,
      () => TextEditingController(text: value),
    );
    if (value.isEmpty && text.text.isNotEmpty) text.clear();
    return text;
  }

  @override
  void dispose() {
    for (final text in _texts.values) {
      text.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final draft = widget.controller;
    final benefit = draft.benefit;
    final codes = lineStatutoryCodes(draft.lines);
    final locked = draft.locked;
    final cue = benefitCue(benefit, codes);
    final helper = AppTypography.helper(theme);
    const gap = SizedBox(height: AppSpacing.s12);
    String? group;
    // UIUX-P5: one hairline group. With no beneficiary it is a single
    // choice; picking one opens the verification under it.
    return EditorGroup(
      title: 'Statutory benefit',
      children: [
        Text(benefitHelpText, style: helper),
        gap,
        DropdownButtonFormField<String>(
          key: ValueKey('benefit-type-${benefit.type}'),
          initialValue: benefit.type,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Beneficiary type'),
          items: [
            const DropdownMenuItem(
              value: '',
              child: Text('No statutory benefit'),
            ),
            for (final (code, label) in beneficiaryTypes)
              DropdownMenuItem(value: code, child: Text(label)),
          ],
          onChanged: locked
              ? null
              : (value) => draft.setBeneficiaryType(value ?? ''),
        ),
        if (benefit.selected) ...[
          gap,
          TextField(
            key: const ValueKey('benefit-id'),
            controller: _text('idNo', benefit.idNo),
            readOnly: locked,
            decoration: InputDecoration(
              labelText: beneficiaryIdLabel(benefit.type),
            ),
            onChanged: draft.setBeneficiaryIdNo,
          ),
          gap,
          TextField(
            key: const ValueKey('benefit-name'),
            controller: _text('name', benefit.name),
            readOnly: locked,
            decoration: const InputDecoration(labelText: 'Beneficiary name'),
            onChanged: draft.setBeneficiaryName,
          ),
          gap,
          TextField(
            key: const ValueKey('benefit-address'),
            controller: _text('address', benefit.address),
            readOnly: locked,
            decoration: const InputDecoration(labelText: 'Beneficiary address'),
            onChanged: draft.setBeneficiaryAddress,
          ),
          for (final field in benefitFields(benefit, codes)) ...[
            if (field.group != null && field.group != group) ...[
              const SizedBox(height: AppSpacing.s16),
              Semantics(
                header: true,
                child: Text(
                  group = field.group!,
                  style: AppTypography.groupLabel(theme),
                ),
              ),
            ],
            if (field.isCheck)
              CheckboxListTile(
                key: ValueKey('benefit-${field.key}'),
                value: benefit.flag(field.key),
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                title: Text(field.label),
                onChanged: locked
                    ? null
                    : (ticked) =>
                          draft.setBenefitFlag(field.key, ticked ?? false),
              )
            else if (field.kind == BenefitFieldKind.date) ...[
              gap,
              CalendarDateField(
                fieldKey: ValueKey('benefit-${field.key}'),
                label: field.label,
                controller: _text(field.key, benefit.text(field.key)),
                readOnly: locked,
                clearable: true,
                lastDate: DateTime.now(),
                onChanged: (value) => draft.setBenefitText(field.key, value),
              ),
            ] else ...[
              gap,
              TextField(
                key: ValueKey('benefit-${field.key}'),
                controller: _text(field.key, benefit.text(field.key)),
                readOnly: locked,
                keyboardType: switch (field.kind) {
                  BenefitFieldKind.money || BenefitFieldKind.quantity =>
                    const TextInputType.numberWithOptions(decimal: true),
                  BenefitFieldKind.date => TextInputType.datetime,
                  _ => TextInputType.text,
                },
                inputFormatters: switch (field.kind) {
                  BenefitFieldKind.money || BenefitFieldKind.quantity => [
                    FilteringTextInputFormatter.allow(RegExp(r'[0-9.]')),
                  ],
                  BenefitFieldKind.date => [
                    FilteringTextInputFormatter.allow(RegExp(r'[0-9\-]')),
                  ],
                  _ => null,
                },
                decoration: InputDecoration(labelText: field.label),
                onChanged: (value) => draft.setBenefitText(field.key, value),
              ),
            ],
          ],
          if (draft.lines.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.s16),
            Semantics(
              header: true,
              child: Text(
                'Line classification',
                style: AppTypography.groupLabel(theme),
              ),
            ),
            const SizedBox(height: AppSpacing.s4),
          ],
          for (final (index, line) in draft.lines.indexed)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.s4),
              child: Text(
                'Line ${index + 1}, ${line.label}: ${line.item.statutoryLabel}',
                key: ValueKey('benefit-line-$index'),
                style: helper,
              ),
            ),
          if (draft.reverificationRequired) ...[
            gap,
            Semantics(
              liveRegion: true,
              child: const EditorCallout(
                hue: StatusHue.caution,
                icon: Icons.verified_user_outlined,
                children: [Text(reverifyText)],
              ),
            ),
          ],
          if (cue != null)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.s8),
              child: Text(cue, style: helper),
            ),
          EditorReasons(draft.benefitErrors),
        ],
      ],
    );
  }
}
