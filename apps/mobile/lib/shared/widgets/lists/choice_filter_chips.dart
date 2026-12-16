import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// A list's one-of-several filter (RON-379): pills on one line that scrolls
/// sideways when it is too narrow, so the rows below keep their room. The
/// chosen one is filled and checked, so it is never colour only.
class ChoiceFilterChips<T> extends StatelessWidget {
  const ChoiceFilterChips({
    super.key,
    required this.value,
    required this.options,
    required this.onChanged,
  });

  final T value;
  final List<(T, String)> options;
  final ValueChanged<T> onChanged;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        spacing: AppSpacing.s8,
        children: [
          for (final (option, label) in options)
            ChoiceChip(
              materialTapTargetSize: MaterialTapTargetSize.padded,
              selected: option == value,
              checkmarkColor: colors.onPrimary,
              backgroundColor: AppSurfaces.cardFill(colors),
              selectedColor: colors.primary,
              shape: const StadiumBorder(),
              side: option == value
                  ? BorderSide.none
                  : AppSurfaces.hairline(colors),
              labelStyle: theme.textTheme.labelLarge?.copyWith(
                fontWeight: FontWeight.w600,
                color: option == value ? colors.onPrimary : colors.onSurface,
              ),
              label: Text(label),
              onSelected: (_) => onChanged(option),
            ),
        ],
      ),
    );
  }
}
