import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/registered_tax.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';

/// SET-2: the registered-tax entries of Company Profile, at most
/// [maxRegisteredTaxes]. [errors] holds the server's refusals by its field
/// key: `registeredTaxTypes`, `registeredTaxTypes.<row>` or
/// `registeredTaxTypes.<row>.<column>`.
class RegisteredTaxesSection extends StatelessWidget {
  const RegisteredTaxesSection({
    super.key,
    required this.rows,
    required this.errors,
    required this.enabled,
    required this.canChange,
    required this.onChanged,
    required this.onAdd,
  });

  final List<RegisteredTax> rows;
  final Map<String, String> errors;
  final bool enabled;
  final bool canChange;
  final ValueChanged<List<RegisteredTax>> onChanged;
  final VoidCallback onAdd;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final error = theme.textTheme.bodyMedium?.copyWith(
      color: theme.colorScheme.error,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Semantics(
          header: true,
          child: Text(
            'Registered taxes',
            style: AppTypography.groupLabel(theme),
          ),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(
          'As printed on the Certificate of Registration. Up to '
          '$maxRegisteredTaxes entries.',
          style: AppTypography.helper(theme),
        ),
        if (errors['registeredTaxTypes'] case final text?)
          Text(text, style: error),
        if (rows.isEmpty) ...[
          const SizedBox(height: AppSpacing.s8),
          Text('No registered taxes', style: AppTypography.helper(theme)),
        ],
        for (final (index, row) in rows.indexed)
          Padding(
            key: ValueKey(row.id),
            padding: const EdgeInsets.only(top: 12),
            // An entry inside the section: a hairline tile, one step in.
            child: Material(
              color: theme.colorScheme.surface,
              shape: RoundedRectangleBorder(
                borderRadius: AppRadii.tileRadius,
                side: AppSurfaces.hairline(theme.colorScheme),
              ),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.s12,
                  AppSpacing.s4,
                  AppSpacing.s12,
                  AppSpacing.s12,
                ),
                child: Column(
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            'Registered tax ${index + 1}',
                            style: AppTypography.rowTitle(theme),
                          ),
                        ),
                        if (canChange)
                          IconButton(
                            tooltip: 'Remove registered tax ${index + 1}',
                            icon: const Icon(Icons.delete_outline),
                            onPressed: enabled
                                ? () => onChanged([
                                    for (final other in rows)
                                      if (other.id != row.id) other,
                                  ])
                                : null,
                          ),
                      ],
                    ),
                    if (errors['registeredTaxTypes.$index'] ??
                            errors['registeredTaxTypes.$index.id']
                        case final text?)
                      Text(text, style: error),
                    for (final (key, label, maxLength) in registeredTaxColumns)
                      Padding(
                        padding: const EdgeInsets.only(top: AppSpacing.s12),
                        child: key == 'filingStartDate'
                            ? CalendarDateField(
                                key: ValueKey('${row.id}.$key'),
                                label: label,
                                initialValue: row[key],
                                enabled: enabled,
                                errorText:
                                    errors['registeredTaxTypes.$index.$key'],
                                errorMaxLines: 3,
                                clearable: true,
                                onChanged: (value) => onChanged([
                                  for (final other in rows)
                                    other.id == row.id
                                        ? other.set(key, value)
                                        : other,
                                ]),
                              )
                            : TextFormField(
                                key: ValueKey('${row.id}.$key'),
                                initialValue: row[key],
                                enabled: enabled,
                                maxLength: maxLength,
                                decoration: InputDecoration(
                                  labelText: label,
                                  counterText: '',
                                  errorText:
                                      errors['registeredTaxTypes.$index.$key'],
                                  errorMaxLines: 3,
                                  border: const OutlineInputBorder(),
                                ),
                                onChanged: (value) => onChanged([
                                  for (final other in rows)
                                    other.id == row.id
                                        ? other.set(key, value)
                                        : other,
                                ]),
                              ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        if (canChange) ...[
          const SizedBox(height: AppSpacing.s12),
          OutlinedButton.icon(
            onPressed: enabled && rows.length < maxRegisteredTaxes
                ? onAdd
                : null,
            icon: const Icon(Icons.add),
            label: const Text('Add registered tax'),
          ),
          if (rows.length >= maxRegisteredTaxes)
            Text(
              'The list is full ($maxRegisteredTaxes entries).',
              style: AppTypography.helper(theme),
            ),
        ],
      ],
    );
  }
}
