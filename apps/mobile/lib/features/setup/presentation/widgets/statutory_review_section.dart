import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/statutory_review.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

/// The web's "Statutory Benefit Classification" fields (RON-317): the review
/// outcome, the categories, the evidence and the LPG and kerosene sizes.
class StatutoryReviewSection extends StatelessWidget {
  const StatutoryReviewSection({
    super.key,
    required this.value,
    required this.evidence,
    required this.lpgUnitKg,
    required this.keroseneUnitLitres,
    required this.errors,
    required this.enabled,
    required this.onReview,
    required this.onCategory,
    this.saved,
  });

  final StatutoryReview value;
  final TextEditingController evidence;
  final TextEditingController lpgUnitKg;
  final TextEditingController keroseneUnitLitres;
  final Map<String, String> errors;
  final bool enabled;
  final ValueChanged<String> onReview;
  final void Function(String code, bool selected) onCategory;

  /// The saved classification in words, for a saved item.
  final String? saved;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return FormSection(
      title: 'Statutory benefit classification',
      description:
          'Review the item’s covered category. An ID or commercial '
          'Discountable flag does not establish statutory eligibility.',
      children: [
        if (saved != null) Text(saved!, style: theme.textTheme.bodySmall),
        DropdownButtonFormField<String>(
          key: const ValueKey('statutory-review'),
          initialValue: value.review,
          isExpanded: true,
          decoration: const InputDecoration(
            labelText: 'Review outcome',
            border: OutlineInputBorder(),
          ),
          items: [
            for (final option in statutoryReviewOptions)
              DropdownMenuItem(value: option, child: Text(option)),
          ],
          onChanged: enabled ? (v) => onReview(v ?? value.review) : null,
        ),
        if (value.review == reviewedEligible)
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final entry in statutoryCategoryLabels.entries)
                CheckboxListTile(
                  key: ValueKey('statutory-${entry.key}'),
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  title: Text(entry.value),
                  value: value.codes.contains(entry.key),
                  onChanged: enabled
                      ? (v) => onCategory(entry.key, v ?? false)
                      : null,
                ),
              if (errors['categories'] case final String error)
                Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.s4),
                  child: Text(
                    error,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.error,
                    ),
                  ),
                ),
            ],
          ),
        if (value.review != unclassified)
          _field(
            evidence,
            'Classification evidence / reference',
            'evidence',
            lines: null,
            maxLength: 2000,
          ),
        if (value.needsLpg)
          _field(lpgUnitKg, 'LPG kilograms per catalog unit', 'lpgUnitKg'),
        if (value.needsKerosene)
          _field(
            keroseneUnitLitres,
            'Kerosene litres per catalog unit',
            'keroseneUnitLitres',
          ),
      ],
    );
  }

  Widget _field(
    TextEditingController controller,
    String label,
    String key, {
    int? lines = 1,
    int? maxLength,
  }) => TextFormField(
    controller: controller,
    enabled: enabled,
    maxLines: lines,
    maxLength: maxLength,
    keyboardType: lines == null
        ? TextInputType.multiline
        : const TextInputType.numberWithOptions(decimal: true),
    decoration: InputDecoration(
      labelText: label,
      errorText: errors[key],
      errorMaxLines: 3,
      counterText: '',
      border: const OutlineInputBorder(),
    ),
  );
}
