import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Where a row's hairline starts when the row leads with an avatar: the
/// row's padding, the avatar and the gap after it.
const double setupAvatarIndent =
    AppSpacing.s16 + AppSizes.avatar + AppSpacing.s12;

/// The divider indent of a setup list row: under the text when the row has
/// its avatar, from the row's edge at large text, where the avatar is
/// dropped.
double setupRowIndent(BuildContext context) =>
    MediaQuery.textScalerOf(context).scale(1) > 1.5
    ? AppSpacing.s16
    : setupAvatarIndent;

/// One row of a lazily built list that reads as a single hairline group
/// (UIUX-P5): the first row draws the group's top edge and corners, the
/// last its bottom, and every row but the first a hairline above it. The
/// list still builds only the rows on screen.
class SetupGroupRow extends StatelessWidget {
  const SetupGroupRow({
    super.key,
    required this.index,
    required this.count,
    required this.child,
  });

  final int index;

  /// How many rows the group has.
  final int count;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final first = index == 0;
    final last = index == count - 1;
    const corner = Radius.circular(AppRadii.card);
    final radius = BorderRadius.vertical(
      top: first ? corner : Radius.zero,
      bottom: last ? corner : Radius.zero,
    );
    final side = AppSurfaces.hairline(colors);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppSurfaces.cardFill(colors),
        borderRadius: radius,
        border: Border(
          left: side,
          right: side,
          top: first ? side : BorderSide.none,
          bottom: last ? side : BorderSide.none,
        ),
      ),
      child: ClipRRect(
        borderRadius: radius,
        // The rows paint their ink on this.
        child: Material(
          type: MaterialType.transparency,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (!first)
                Divider(
                  height: 1,
                  thickness: 1,
                  indent: setupRowIndent(context),
                  color: colors.outlineVariant,
                ),
              child,
            ],
          ),
        ),
      ),
    );
  }
}

/// A muted line with an icon: why an action is off, or what a list shows.
/// The words carry the meaning; the icon is decoration.
class SetupNote extends StatelessWidget {
  const SetupNote(this.text, {super.key, this.icon = Icons.info_outline});

  final String text;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ExcludeSemantics(
          child: Padding(
            padding: const EdgeInsets.only(top: 1),
            child: Icon(
              icon,
              size: 16,
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ),
        const SizedBox(width: AppSpacing.s8),
        Expanded(child: Text(text, style: AppTypography.helper(theme))),
      ],
    );
  }
}

/// A list screen's one primary action (UIUX-P5): 56 dp, for the bar pinned
/// under the list, with the reason it is off in words above it. Give it to
/// `ActionFooterLayout`.
class SetupAddBar extends StatelessWidget {
  const SetupAddBar({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon = Icons.add,
    this.reason,
  });

  final String label;

  /// Null disables it; say why in [reason].
  final VoidCallback? onPressed;
  final IconData icon;
  final String? reason;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      if (reason case final why?) ...[
        SetupNote(why),
        const SizedBox(height: AppSpacing.s8),
      ],
      FilledButton.icon(
        style: FilledButton.styleFrom(
          minimumSize: const Size.fromHeight(AppSizes.control),
        ),
        onPressed: onPressed,
        icon: Icon(icon),
        label: Text(label, textAlign: TextAlign.center),
      ),
    ],
  );
}

/// A filter that is either on or off ("Show archived"), as a chip for the
/// filter line. On, it shows a check as well as its fill, so its state is
/// never colour alone.
class SetupFilterToggle extends StatelessWidget {
  const SetupFilterToggle({
    super.key,
    required this.label,
    required this.value,
    required this.onChanged,
  });

  final String label;
  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) => FilterChip(
    materialTapTargetSize: MaterialTapTargetSize.padded,
    // Wraps at large text instead of running off the screen.
    label: Text(label, softWrap: true, maxLines: 3),
    selected: value,
    onSelected: onChanged,
  );
}

/// The statuses the web's setup lists filter by.
const setupStatuses = ['Draft', 'Active', 'For Review', 'Archived'];

/// RON-318: the web's "Filter by status", as a chip that opens its choices.
/// `null` is the list's usual view.
class SetupStatusFilter extends StatelessWidget {
  const SetupStatusFilter({
    super.key,
    required this.value,
    required this.onChanged,
  });

  final String? value;
  final ValueChanged<String?> onChanged;

  @override
  Widget build(BuildContext context) => MenuAnchor(
    menuChildren: [
      for (final status in <String?>[null, ...setupStatuses])
        MenuItemButton(
          key: ValueKey('status-filter-${status ?? 'all'}'),
          leadingIcon: Icon(
            Icons.check,
            color: status == value
                ? null
                : Theme.of(context).colorScheme.surface.withValues(alpha: 0),
          ),
          onPressed: () => onChanged(status),
          child: Text(status ?? 'All statuses'),
        ),
    ],
    builder: (context, menu, _) => ActionChip(
      key: const ValueKey('status-filter'),
      materialTapTargetSize: MaterialTapTargetSize.padded,
      avatar: const Icon(Icons.filter_list),
      label: Text('Status: ${value ?? 'All'}'),
      onPressed: () => menu.isOpen ? menu.close() : menu.open(),
    ),
  );
}

/// RON-318: the web's summary figures of a setup list, on one line.
class SetupCounts extends StatelessWidget {
  const SetupCounts(this.counts, {super.key});

  final List<(String, int)> counts;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: AppSpacing.s8),
    child: Text(
      [for (final (label, count) in counts) '$label: $count'].join(' \u00b7 '),
      style: AppTypography.helper(Theme.of(context)),
    ),
  );
}

/// The filter line under a list's search (UIUX-P5): the on/off chips, then
/// "Clear filters" while a filter is on. One line where it fits; on a
/// narrow phone "Clear filters" drops under the chips rather than off the
/// screen's edge.
class SetupFilterLine extends StatelessWidget {
  const SetupFilterLine({super.key, required this.chips, this.onClear});

  final List<Widget> chips;

  /// Shows "Clear filters" when set (only while a filter is on).
  final VoidCallback? onClear;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: AppSpacing.s8),
    child: Wrap(
      spacing: AppSpacing.s8,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        ...chips,
        if (onClear != null)
          TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: onClear,
            child: const Text('Clear filters'),
          ),
      ],
    ),
  );
}
