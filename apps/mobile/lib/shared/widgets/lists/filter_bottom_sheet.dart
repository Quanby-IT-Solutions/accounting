import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// One single-select section of a [showFilterBottomSheet] ("Status",
/// "Source", "Branch"…). [options] pair a value (null = "any") with its
/// label; [defaultValue] is what Reset goes back to. A [locked] section is
/// a read-only row with a lock (Branch in a branch workspace).
class FilterSheetSection<T> {
  const FilterSheetSection({
    required this.id,
    required this.title,
    required this.options,
    required this.selected,
    this.defaultValue,
    this.locked = false,
    this.lockedText,
  });

  final String id;

  /// The exact label tests and QA use.
  final String title;
  final List<(T?, String)> options;
  final T? selected;
  final T? defaultValue;
  final bool locked;
  final String? lockedText;

  bool get isActive => !locked && selected != defaultValue;
}

/// How many sheet filters differ from their defaults (the badge; search
/// and the period chip are not counted).
int activeFilterCount(Iterable<FilterSheetSection<Object?>> sections) =>
    sections.where((s) => s.isActive).length;

/// Opens the filter sheet (spec 2.3). Returns the chosen values by section
/// id when Apply is tapped (once, in one batch), or null when the sheet is
/// closed any other way, which discards the pending changes.
Future<Map<String, Object?>?> showFilterBottomSheet(
  BuildContext context, {
  required List<FilterSheetSection<Object?>> sections,
  String title = 'Filters',
}) => showModalBottomSheet<Map<String, Object?>>(
  useRootNavigator: true,

  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  showDragHandle: true,
  constraints: BoxConstraints(
    maxHeight: MediaQuery.sizeOf(context).height * 0.9,
  ),
  builder: (context) => FilterBottomSheet(title: title, sections: sections),
);

/// The sheet's body (UIUX-P5): title with close, one hairline group of
/// radio rows per filter, and a sticky footer with a quiet Reset beside
/// the one filled Apply (56 dp).
class FilterBottomSheet extends StatefulWidget {
  const FilterBottomSheet({
    super.key,
    required this.sections,
    this.title = 'Filters',
  });

  final List<FilterSheetSection<Object?>> sections;
  final String title;

  @override
  State<FilterBottomSheet> createState() => _FilterBottomSheetState();
}

class _FilterBottomSheetState extends State<FilterBottomSheet> {
  late final Map<String, Object?> _pending = {
    for (final s in widget.sections) s.id: s.selected,
  };

  void _reset() {
    HapticFeedback.selectionClick();
    setState(() {
      for (final s in widget.sections) {
        if (!s.locked) _pending[s.id] = s.defaultValue;
      }
    });
  }

  void _apply() {
    HapticFeedback.selectionClick();
    Navigator.of(context).pop(Map<String, Object?>.of(_pending));
  }

  void _pick(String id, Object? value) {
    HapticFeedback.selectionClick();
    setState(() => _pending[id] = value);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Semantics(
      scopesRoute: true,
      namesRoute: true,
      explicitChildNodes: true,
      label: widget.title,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s24,
              0,
              AppSpacing.s8,
              AppSpacing.s4,
            ),
            child: Row(
              children: [
                Expanded(
                  child: Semantics(
                    header: true,
                    child: Text(
                      widget.title,
                      style: AppTypography.sectionTitle(theme),
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Close',
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
          ),
          Flexible(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.s16,
                AppSpacing.s4,
                AppSpacing.s16,
                AppSpacing.s16,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (final (index, section) in widget.sections.indexed) ...[
                    if (index > 0) const SizedBox(height: AppSpacing.s16),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(
                        AppSpacing.s8,
                        AppSpacing.s8,
                        AppSpacing.s8,
                        AppSpacing.s8,
                      ),
                      child: Semantics(
                        header: true,
                        child: Text(
                          section.title,
                          style: AppTypography.groupLabel(theme),
                        ),
                      ),
                    ),
                    // UIUX-P5: one hairline group of radio rows per section.
                    Material(
                      color: AppSurfaces.cardFill(colors),
                      shape: AppSurfaces.cardShape(colors),
                      clipBehavior: Clip.antiAlias,
                      child: section.locked
                          ? ListTile(
                              contentPadding: const EdgeInsets.symmetric(
                                horizontal: AppSpacing.s16,
                              ),
                              leading: Icon(
                                Icons.lock_outline,
                                color: colors.onSurfaceVariant,
                              ),
                              title: Text(
                                section.lockedText ??
                                    section.options
                                        .firstWhere(
                                          (o) => o.$1 == section.selected,
                                          orElse: () => (null, ''),
                                        )
                                        .$2,
                              ),
                            )
                          : Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                for (final (i, option)
                                    in section.options.indexed) ...[
                                  if (i > 0)
                                    Divider(
                                      height: 1,
                                      thickness: 1,
                                      indent: 52,
                                      color: colors.outlineVariant,
                                    ),
                                  FilterOptionRow(
                                    label: option.$2,
                                    selected: _pending[section.id] == option.$1,
                                    onTap: () => _pick(section.id, option.$1),
                                  ),
                                ],
                              ],
                            ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          Material(
            color: Colors.transparent,
            child: DecoratedBox(
              decoration: BoxDecoration(
                border: Border(top: AppSurfaces.hairline(colors)),
              ),
              child: SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.s8,
                    AppSpacing.s12,
                    AppSpacing.s16,
                    AppSpacing.s12,
                  ),
                  child: Row(
                    children: [
                      TextButton(
                        style: TextButton.styleFrom(
                          minimumSize: const Size(72, AppSizes.controlSmall),
                          foregroundColor: BrandColors.accentInk(colors),
                          shape: const StadiumBorder(),
                          textStyle: theme.textTheme.bodyLarge?.copyWith(
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        onPressed: _reset,
                        child: const Text('Reset'),
                      ),
                      const SizedBox(width: AppSpacing.s8),
                      Expanded(
                        child: FilledButton(
                          style: FilledButton.styleFrom(
                            minimumSize: const Size.fromHeight(
                              AppSizes.control,
                            ),
                            shape: const StadiumBorder(),
                            textStyle: theme.textTheme.bodyLarge?.copyWith(
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          onPressed: _apply,
                          child: const Text('Apply'),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One option of a filter section (UIUX-P5): a radio row, at least 48 dp,
/// read as a radio button with its state. Never colour only: the selected
/// row has the filled dot and a heavier label.
class FilterOptionRow extends StatelessWidget {
  const FilterOptionRow({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Semantics(
      container: true,
      inMutuallyExclusiveGroup: true,
      checked: selected,
      label: label,
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s16,
              vertical: AppSpacing.s8,
            ),
            child: Row(
              children: [
                Icon(
                  selected
                      ? Icons.radio_button_checked
                      : Icons.radio_button_unchecked,
                  size: 22,
                  color: selected
                      ? BrandColors.accentInk(colors)
                      : colors.outline,
                ),
                const SizedBox(width: AppSpacing.s12),
                Expanded(
                  child: Text(
                    label,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The filter button with its count badge (spec 2.3; UIUX-P5): 52 dp like
/// the search beside it, on a hairline; "Filters" or "Filters, N active",
/// in the soft brand wash when N > 0.
class FilterButton extends StatelessWidget {
  const FilterButton({
    super.key,
    required this.activeCount,
    required this.onPressed,
    this.focusNode,
  });

  final int activeCount;
  final VoidCallback? onPressed;

  /// Focus returns here when the sheet closes.
  final FocusNode? focusNode;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final label = activeCount == 0 ? 'Filters' : 'Filters, $activeCount active';
    final (wash, ink) = BrandColors.avatar(colors);
    return Semantics(
      container: true,
      label: label,
      button: true,
      excludeSemantics: true,
      onTap: onPressed,
      child: IconButton(
        focusNode: focusNode,
        tooltip: label,
        constraints: const BoxConstraints.tightFor(width: 52, height: 52),
        style: ButtonStyle(
          backgroundColor: WidgetStatePropertyAll(
            activeCount > 0 ? wash : colors.surfaceContainerLow,
          ),
          foregroundColor: WidgetStatePropertyAll(
            activeCount > 0 ? ink : colors.onSurface,
          ),
          shape: WidgetStatePropertyAll(
            RoundedRectangleBorder(
              borderRadius: AppRadii.fieldRadius,
              side: activeCount > 0
                  ? BorderSide.none
                  : AppSurfaces.hairline(colors),
            ),
          ),
        ),
        onPressed: onPressed,
        icon: Badge(
          isLabelVisible: activeCount > 0,
          backgroundColor: BrandColors.accentInk(colors),
          textColor: colors.surface,
          label: Text('$activeCount'),
          child: const Icon(Icons.tune),
        ),
      ),
    );
  }
}

/// A dismissible active-filter chip ("Status: Posted" ✕). The ✕ keeps a
/// 48 dp hit area and calls [onRemove] (the same setter with null).
class ActiveFilterChip extends StatelessWidget {
  const ActiveFilterChip({
    super.key,
    required this.label,
    required this.onRemove,
  });

  final String label;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    // UIUX-P5: the soft brand wash of a set filter, with its ✕.
    final (wash, ink) = BrandColors.avatar(colors);
    return InputChip(
      materialTapTargetSize: MaterialTapTargetSize.padded,
      backgroundColor: wash,
      shape: const StadiumBorder(),
      side: BorderSide.none,
      labelStyle: theme.textTheme.labelLarge?.copyWith(
        fontWeight: FontWeight.w600,
        color: ink,
      ),
      deleteIconColor: ink,
      label: Text(label),
      onDeleted: onRemove,
      deleteButtonTooltipMessage: 'Remove $label',
    );
  }
}
