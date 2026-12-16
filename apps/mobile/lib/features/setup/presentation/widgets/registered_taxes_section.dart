import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/bir_forms.dart';
import 'package:mobile/features/setup/data/registered_tax.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';

/// SET-2: the registered-tax entries of Company Profile, at most
/// [maxRegisteredTaxes]. [errors] holds the server's refusals by its field
/// key: `registeredTaxTypes`, `registeredTaxTypes.<row>` or
/// `registeredTaxTypes.<row>.<column>`.
///
/// RON-318: "Choose BIR form" is the web's form dropdown; choosing one fills
/// the filing frequency and due date. A form type can still be typed, and a
/// saved one the catalog does not know is kept.
class RegisteredTaxesSection extends StatefulWidget {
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
  State<RegisteredTaxesSection> createState() => _RegisteredTaxesSectionState();
}

class _RegisteredTaxesSectionState extends State<RegisteredTaxesSection> {
  /// Bumped by a chosen form, so the filled fields show their new text.
  final _chosen = <String, int>{};

  Future<void> _chooseForm(String rowId) async {
    final form = await showModalBottomSheet<BirForm>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      useSafeArea: true,
      builder: (context) => ListView(
        children: [
          for (final (category, forms) in birFormGroups) ...[
            Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.s16,
                AppSpacing.s12,
                AppSpacing.s16,
                AppSpacing.s4,
              ),
              child: Semantics(
                header: true,
                child: Text(
                  category,
                  style: AppTypography.groupLabel(Theme.of(context)),
                ),
              ),
            ),
            for (final form in forms)
              ListTile(
                key: ValueKey('bir-form-${form.formNo}'),
                title: Text(form.formNo),
                subtitle: Text(form.shortTitle),
                onTap: () => Navigator.of(context).pop(form),
              ),
          ],
        ],
      ),
    );
    if (form == null || !mounted) return;
    setState(() => _chosen[rowId] = (_chosen[rowId] ?? 0) + 1);
    widget.onChanged([
      for (final row in widget.rows)
        row.id == rowId
            ? row
                  .set('formType', form.formNo)
                  .set('filingFrequency', form.frequency)
                  .set('filingDueDate', form.dueDate)
            : row,
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final rows = widget.rows;
    final errors = widget.errors;
    final enabled = widget.enabled;
    final canChange = widget.canChange;
    final onChanged = widget.onChanged;
    final onAdd = widget.onAdd;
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
            'Registered Taxes (COR)',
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
                                key: ValueKey(
                                  '${row.id}.$key.${_chosen[row.id] ?? 0}',
                                ),
                                initialValue: row[key],
                                enabled: enabled,
                                // The web locks the form's own frequency.
                                readOnly:
                                    key == 'filingFrequency' &&
                                    findBirForm(row['formType'])?.frequency ==
                                        row[key],
                                maxLength: maxLength,
                                minLines: 1,
                                maxLines: key == 'filingDueDate' ? 4 : 1,
                                decoration: InputDecoration(
                                  labelText: label,
                                  counterText: '',
                                  errorText:
                                      errors['registeredTaxTypes.$index.$key'],
                                  errorMaxLines: 3,
                                  border: const OutlineInputBorder(),
                                  suffixIcon: key == 'formType' && canChange
                                      ? IconButton(
                                          tooltip: 'Choose BIR form',
                                          icon: const Icon(
                                            Icons.arrow_drop_down,
                                          ),
                                          onPressed: enabled
                                              ? () => _chooseForm(row.id)
                                              : null,
                                        )
                                      : null,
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
