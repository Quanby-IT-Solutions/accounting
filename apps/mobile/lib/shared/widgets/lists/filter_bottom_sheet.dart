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

/// The sheet's body: header with close, one section per filter, and a
/// sticky Reset / Apply footer.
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

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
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
            padding: const EdgeInsets.fromLTRB(16, 0, 4, 0),
            child: Row(
              children: [
                Expanded(
                  child: Semantics(
                    header: true,
                    child: Text(
                      widget.title,
                      style: theme.textTheme.titleLarge,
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
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (final section in widget.sections) ...[
                    Semantics(
                      header: true,
                      child: Text(
                        section.title,
                        style: theme.textTheme.titleSmall,
                      ),
                    ),
                    const SizedBox(height: 8),
                    if (section.locked)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(Icons.lock_outline),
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
                    else
                      Wrap(
                        spacing: 8,
                        runSpacing: 0,
                        children: [
                          for (final option in section.options)
                            ChoiceChip(
                              materialTapTargetSize:
                                  MaterialTapTargetSize.padded,
                              showCheckmark: true,
                              label: Text(option.$2),
                              selected: _pending[section.id] == option.$1,
                              onSelected: (_) {
                                HapticFeedback.selectionClick();
                                setState(
                                  () => _pending[section.id] = option.$1,
                                );
                              },
                            ),
                        ],
                      ),
                    const SizedBox(height: 16),
                  ],
                ],
              ),
            ),
          ),
          Material(
            color: theme.colorScheme.surface,
            child: SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size.fromHeight(52),
                        ),
                        onPressed: _reset,
                        child: const Text('Reset'),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: FilledButton(
                        style: FilledButton.styleFrom(
                          minimumSize: const Size.fromHeight(52),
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
        ],
      ),
    );
  }
}

/// The 48 dp filter button with its count badge (spec 2.3): "Filters" or
/// "Filters, N active"; tinted secondaryContainer when N > 0.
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
    return Semantics(
      container: true,
      label: label,
      button: true,
      excludeSemantics: true,
      onTap: onPressed,
      child: IconButton(
        focusNode: focusNode,
        tooltip: label,
        constraints: const BoxConstraints.tightFor(width: 48, height: 48),
        style: ButtonStyle(
          backgroundColor: WidgetStatePropertyAll(
            activeCount > 0
                ? colors.secondaryContainer
                : colors.surfaceContainer,
          ),
          foregroundColor: WidgetStatePropertyAll(
            activeCount > 0
                ? colors.onSecondaryContainer
                : colors.onSurfaceVariant,
          ),
          shape: WidgetStatePropertyAll(
            RoundedRectangleBorder(borderRadius: AppRadii.fieldRadius),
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
  Widget build(BuildContext context) => InputChip(
    materialTapTargetSize: MaterialTapTargetSize.padded,
    label: Text(label),
    onDeleted: onRemove,
    deleteButtonTooltipMessage: 'Remove $label',
  );
}
