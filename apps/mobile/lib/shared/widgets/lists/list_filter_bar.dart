import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:mobile/shared/widgets/lists/filter_bottom_sheet.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// The pinned bar above a long list (list UX spec, section 3.1): the
/// search field first, then optional extra rows (tabs, switches), a
/// horizontally scrolling row of filter chips with a trailing
/// "Clear filters", and a small live-region count line.
///
/// Phase 0 (all-pages UI/UX spec 2.3, C1): with [onOpenFilters] the search
/// shares its row with a [FilterButton] (badge = [activeFilterCount]) that
/// opens the filter sheet, and [activeChips] (dismissible "Status: Posted"
/// chips) and [period] wrap under it. Without it the bar is unchanged.
///
/// It sits above the list in a `Column(bar, Expanded(list))`, so the list
/// stays the first vertical scrollable and the filters never scroll away.
class ListFilterBar extends StatelessWidget {
  const ListFilterBar({
    super.key,
    required this.search,
    this.top = const [],
    this.below = const [],
    this.filters = const [],
    this.onClearFilters,
    this.countText,
    this.onOpenFilters,
    this.activeFilterCount = 0,
    this.filterButtonFocusNode,
    this.period,
    this.activeChips = const [],
  });

  /// The search field. Kept first so it is first in focus order.
  final Widget search;

  /// Rows shown above the search, such as tabs.
  final List<Widget> top;

  /// Rows shown under the search, such as an archived switch.
  final List<Widget> below;

  /// The filter chips ([ListFilterChip]s).
  final List<Widget> filters;

  /// Shows a "Clear filters" button when set (only when a filter is on).
  final VoidCallback? onClearFilters;

  /// "Showing X of Y …" or "Showing X …"; hidden when null.
  final String? countText;

  /// Opens the filter sheet; shows the filter button beside the search.
  final VoidCallback? onOpenFilters;

  /// Non-default sheet filters (search and the period are not counted).
  final int activeFilterCount;
  final FocusNode? filterButtonFocusNode;

  /// The period/date chip, kept outside the sheet.
  final Widget? period;

  /// Dismissible active-filter chips ([ActiveFilterChip]); they wrap.
  final List<Widget> activeChips;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final chips = <Widget>[
      for (final chip in filters) ...[chip, const SizedBox(width: 8)],
      if (onClearFilters != null)
        TextButton(
          style: clearFiltersStyle(theme),
          onPressed: onClearFilters,
          child: const Text('Clear filters'),
        ),
    ];
    final content = Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          for (final row in top) ...[row, const SizedBox(height: 8)],
          if (onOpenFilters == null)
            search
          else
            Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Expanded(child: search),
                const SizedBox(width: AppSpacing.s8),
                FilterButton(
                  activeCount: activeFilterCount,
                  onPressed: onOpenFilters,
                  focusNode: filterButtonFocusNode,
                ),
              ],
            ),
          ...below,
          if (period != null || activeChips.isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [?period, ...activeChips],
            ),
          ],
          if (chips.isNotEmpty) ...[
            const SizedBox(height: 8),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(children: chips),
            ),
          ],
          if (countText != null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Semantics(
                liveRegion: true,
                container: true,
                child: Text(countText!, style: AppTypography.helper(theme)),
              ),
            ),
        ],
      ),
    );
    // REL-2: on a short screen (large text, or the keyboard up) the bar
    // takes at most 40 % of the height left and scrolls inside it, so the
    // list and every filter stay reachable. Taller screens keep it as is.
    return Material(
      color: theme.colorScheme.surface,
      child: ViewHeightBuilder(
        child: content,
        builder: (context, available, content) => available >= compactHeight
            ? content
            : ConstrainedBox(
                constraints: BoxConstraints(
                  maxHeight: (available * 0.4).clamp(0, double.infinity),
                ),
                child: SingleChildScrollView(child: content),
              ),
      ),
    );
  }

  /// Below this height (logical pixels, keyboard excluded) the bar scrolls.
  static const compactHeight = 480.0;

  /// The quiet "Clear filters" link at the end of a chip row (UIUX-P5).
  static ButtonStyle clearFiltersStyle(ThemeData theme) => TextButton.styleFrom(
    minimumSize: const Size(48, 48),
    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s12),
    foregroundColor: BrandColors.accentInk(theme.colorScheme),
    shape: const StadiumBorder(),
    textStyle: theme.textTheme.labelLarge?.copyWith(
      fontWeight: FontWeight.w600,
    ),
  );
}

/// A filter chip for [ListFilterBar]. Unset it shows just its [label]
/// ("Status"); set it shows "Status: Posted" with a check, so its state is
/// never colour only. [semanticsLabel] replaces what it reads aloud.
class ListFilterChip extends StatelessWidget {
  const ListFilterChip({
    super.key,
    required this.label,
    required this.value,
    required this.onTap,
    this.semanticsLabel,
    this.showValue = true,
  });

  final String label;

  /// False keeps just the label and the check when set, where the value is
  /// written next to the chip (RON-377).
  final bool showValue;

  /// The chosen value's text, or null when unset.
  final String? value;
  final VoidCallback onTap;
  final String? semanticsLabel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final set = value != null;
    // UIUX-P5: a pill on a hairline; set, it takes the soft brand wash and
    // a check, so its state is never colour only.
    final (wash, ink) = BrandColors.avatar(colors);
    final chip = FilterChip(
      materialTapTargetSize: MaterialTapTargetSize.padded,
      selected: set,
      showCheckmark: true,
      checkmarkColor: ink,
      backgroundColor: AppSurfaces.cardFill(colors),
      selectedColor: wash,
      shape: const StadiumBorder(),
      side: set ? BorderSide.none : AppSurfaces.hairline(colors),
      labelStyle: theme.textTheme.labelLarge?.copyWith(
        fontWeight: FontWeight.w600,
        color: set ? ink : colors.onSurface,
      ),
      label: Text(set && showValue ? '$label: $value' : label),
      onSelected: (_) => onTap(),
    );
    if (semanticsLabel == null) return chip;
    return Semantics(
      button: true,
      label: semanticsLabel,
      excludeSemantics: true,
      onTap: onTap,
      child: chip,
    );
  }
}

/// One row of quick choices above a list, one of them on (RON-377): the
/// chosen chip is filled and has a check, so it is never colour only. The
/// row scrolls sideways when it is wider than the list.
class QuickFilterRow<T> extends StatelessWidget {
  const QuickFilterRow({
    super.key,
    required this.options,
    required this.selected,
    required this.onSelected,
  });

  final List<(T, String)> options;

  /// Null when the list's filter is none of the [options].
  final T? selected;
  final ValueChanged<T> onSelected;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final (fill, ink) = BrandColors.hero(colors);
    return _EdgeFade(
      child: Row(
        children: [
          for (final (index, (value, label)) in options.indexed) ...[
            if (index > 0) const SizedBox(width: AppSpacing.s4),
            ChoiceChip(
              materialTapTargetSize: MaterialTapTargetSize.padded,
              selected: value == selected,
              checkmarkColor: ink,
              backgroundColor: AppSurfaces.cardFill(colors),
              selectedColor: fill,
              shape: const StadiumBorder(),
              side: value == selected
                  ? BorderSide.none
                  : AppSurfaces.hairline(colors),
              labelStyle: theme.textTheme.labelLarge?.copyWith(
                fontWeight: FontWeight.w600,
                color: value == selected ? ink : colors.onSurface,
              ),
              labelPadding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.s4,
              ),
              label: Text(label),
              onSelected: (_) {
                if (value != selected) onSelected(value);
              },
            ),
          ],
        ],
      ),
    );
  }
}

/// A sideways scroll that fades at an edge with more beyond it (RON-460),
/// so a cut chip reads as "scroll", not as clipped.
class _EdgeFade extends StatefulWidget {
  const _EdgeFade({required this.child});

  final Widget child;

  @override
  State<_EdgeFade> createState() => _EdgeFadeState();
}

class _EdgeFadeState extends State<_EdgeFade> {
  bool _before = false;
  bool _after = false;

  bool _update(ScrollMetrics metrics) {
    final before = metrics.extentBefore > 0.5;
    final after = metrics.extentAfter > 0.5;
    if (before != _before || after != _after) {
      setState(() {
        _before = before;
        _after = after;
      });
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    // Only the alpha counts in the mask.
    final solid = Theme.of(context).colorScheme.surface;
    final rtl = Directionality.of(context) == TextDirection.rtl;
    return NotificationListener<ScrollMetricsNotification>(
      onNotification: (n) => _update(n.metrics),
      child: NotificationListener<ScrollNotification>(
        onNotification: (n) => _update(n.metrics),
        child: ShaderMask(
          blendMode: BlendMode.dstIn,
          shaderCallback: (bounds) {
            final fade = (32 / bounds.width).clamp(0.0, 0.5);
            return LinearGradient(
              begin: rtl ? Alignment.centerRight : Alignment.centerLeft,
              end: rtl ? Alignment.centerLeft : Alignment.centerRight,
              colors: [
                _before ? Colors.transparent : solid,
                solid,
                solid,
                _after ? Colors.transparent : solid,
              ],
              stops: [0, fade, 1 - fade, 1],
            ).createShader(bounds);
          },
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: widget.child,
          ),
        ),
      ),
    );
  }
}

/// Opens a bottom sheet of radio [options] for a filter chip. Returns the
/// chosen option wrapped in a record (so "none" can be chosen), or null
/// when dismissed.
Future<({T? value})?> showListFilterSheet<T>(
  BuildContext context, {
  required String title,
  required T? selected,
  required List<(T?, String)> options,
}) => showModalBottomSheet<({T? value})>(
  useRootNavigator: true,
  useSafeArea: true,
  context: context,
  showDragHandle: true,
  isScrollControlled: true,
  builder: (context) => SafeArea(
    child: SingleChildScrollView(
      child: RadioGroup<int>(
        groupValue: options.indexWhere((o) => o.$1 == selected),
        onChanged: (index) {
          if (index == null) return;
          Navigator.of(context).pop((value: options[index].$1));
        },
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 0, 24, 8),
              child: Semantics(
                header: true,
                child: Text(
                  title,
                  style: AppTypography.sectionTitle(Theme.of(context)),
                ),
              ),
            ),
            for (var i = 0; i < options.length; i++)
              RadioListTile<int>(value: i, title: Text(options[i].$2)),
          ],
        ),
      ),
    ),
  ),
);

/// "1 invoice" / "3 invoices".
String countNoun(int count, String singular, [String? plural]) =>
    '$count ${count == 1 ? singular : (plural ?? '${singular}s')}';

/// The pinned search field (spec 2.3, C9; UIUX-P5): 52 dp, radius 14, a soft
/// fill inside a hairline, a magnifier, and a 48 dp clear ✕ while it holds
/// text. Each screen keeps its own [labelText] and [hintText].
class ListSearchField extends StatelessWidget {
  const ListSearchField({
    super.key,
    required this.controller,
    required this.labelText,
    this.hintText,
    this.onChanged,
    this.onSubmitted,
    this.onCleared,
    this.focusNode,
    this.maxLength,
  });

  /// The most characters accepted.
  final int? maxLength;
  final TextEditingController controller;
  final String labelText;
  final String? hintText;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;

  /// Called after ✕ empties the field (send the empty search).
  final VoidCallback? onCleared;
  final FocusNode? focusNode;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final border = OutlineInputBorder(
      borderRadius: AppRadii.fieldRadius,
      borderSide: BorderSide(color: colors.outlineVariant),
    );
    return ValueListenableBuilder<TextEditingValue>(
      valueListenable: controller,
      builder: (context, value, _) => TextField(
        controller: controller,
        focusNode: focusNode,
        inputFormatters: [
          if (maxLength != null) LengthLimitingTextInputFormatter(maxLength),
        ],
        textInputAction: TextInputAction.search,
        onChanged: onChanged,
        onSubmitted: onSubmitted,
        decoration: InputDecoration(
          labelText: labelText,
          hintText: hintText,
          filled: true,
          fillColor: colors.surfaceContainerLow,
          // 52 dp at normal text: shorter than a form field (56).
          isDense: true,
          contentPadding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.s12,
            vertical: 14,
          ),
          prefixIcon: Icon(Icons.search, color: colors.onSurfaceVariant),
          prefixIconConstraints: const BoxConstraints(
            minWidth: 48,
            minHeight: 48,
          ),
          border: border,
          enabledBorder: border,
          focusedBorder: border.copyWith(
            borderSide: BorderSide(
              color: BrandColors.accentInk(colors),
              width: 2,
            ),
          ),
          suffixIcon: value.text.isEmpty
              ? null
              : IconButton(
                  tooltip: 'Clear search',
                  icon: const Icon(Icons.close),
                  onPressed: () {
                    controller.clear();
                    onChanged?.call('');
                    onCleared?.call();
                  },
                ),
        ),
      ),
    );
  }
}
