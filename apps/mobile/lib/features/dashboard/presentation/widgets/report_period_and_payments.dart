import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/data/payment_summary.dart';
import 'package:mobile/features/invoices/presentation/widgets/record_actions.dart';

/// The quick periods (DSH-4, RON-376), in one row that scrolls sideways on a
/// phone and wraps on a wider window, then Custom, which opens the date picker. A tap applies a period at once; the
/// chip of the period on screen is marked selected, Custom when none is.
/// Philippine dates (P06).
class ReportPresetChips extends StatelessWidget {
  const ReportPresetChips({
    super.key,
    required this.filters,
    required this.presets,
    required this.onSelected,
    required this.onCustom,
  });

  final ReportFilters filters;
  final List<ReportPreset> presets;
  final ValueChanged<ReportPreset> onSelected;
  final VoidCallback onCustom;

  @override
  Widget build(BuildContext context) {
    final chips = [
      for (final preset in presets)
        _chip(
          context,
          label: preset.label,
          selected: preset.matches(filters),
          tooltip:
              '${preset.label}: ${preset.from.label} to ${preset.to.label}',
          onTap: () => onSelected(preset),
        ),
      _chip(
        context,
        label: 'Custom',
        selected: !presets.any((p) => p.matches(filters)),
        tooltip: 'Custom: choose the dates',
        onTap: onCustom,
      ),
    ];
    return Semantics(
      container: true,
      label: 'Quick periods',
      child: AppWidthClass.of(context) == AppWidthClass.compact
          ? SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              clipBehavior: Clip.none,
              child: Row(spacing: AppSpacing.s8, children: chips),
            )
          : Wrap(spacing: AppSpacing.s8, children: chips),
    );
  }

  Widget _chip(
    BuildContext context, {
    required String label,
    required bool selected,
    required String tooltip,
    required VoidCallback onTap,
  }) {
    final colors = Theme.of(context).colorScheme;
    return ChoiceChip(
      label: Text(label),
      labelStyle: TextStyle(
        fontWeight: FontWeight.w600,
        color: selected ? colors.onPrimary : colors.onSurface,
      ),
      selected: selected,
      selectedColor: colors.primary,
      backgroundColor: AppSurfaces.cardFill(colors),
      side: selected
          ? BorderSide(color: colors.primary)
          : AppSurfaces.hairline(colors),
      showCheckmark: false,
      materialTapTargetSize: MaterialTapTargetSize.padded,
      shape: const StadiumBorder(),
      onSelected: (_) => onTap(),
      tooltip: tooltip,
    );
  }
}

/// What shows when "ESP own billing only" is applied and the server refused
/// it (403): the workspace may no longer ask for it. As on the web, the only
/// way on is to clear the filter; no numbers are shown.
class OwnBillingRefusedNotice extends StatelessWidget {
  const OwnBillingRefusedNotice({super.key, required this.onClear});

  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return ActionNote(
      'ESP own billing availability could not be verified. Clear this filter '
      'to return to the standard report.',
      live: true,
      tone: ActionNoteTone.unknown,
      trailing: OutlinedButton(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(48, AppSizes.controlSmall),
          foregroundColor: colors.onSurface,
          side: BorderSide(color: colors.outline),
          shape: const StadiumBorder(),
        ),
        onPressed: onClear,
        child: const Text('Clear ESP own-billing filter'),
      ),
    );
  }
}
