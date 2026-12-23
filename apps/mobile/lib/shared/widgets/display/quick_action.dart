import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// How a [QuickAction] is drawn (RON-380).
enum QuickActionShape {
  /// A round icon with its label under it, in a [QuickActionRow].
  round,

  /// The screen's main action: a filled pill, 56 dp high, as wide as the
  /// page.
  bar,

  /// A filled pill as wide as its label, for the corner of a page.
  floating,

  /// A low outlined box, icon over label, for a row of secondary actions
  /// (RON-461).
  tile,
}

/// One round action with its label under it (UIUX-P5; the row under the
/// balance in Wise, Revolut and Zoho Invoice). A disabled one stays
/// visible; give the reason elsewhere on the screen or in [tooltip].
class QuickAction extends StatelessWidget {
  const QuickAction({
    super.key,
    required this.icon,
    required this.label,
    required this.onPressed,
    this.primary = false,
    this.tooltip,
    this.shape = QuickActionShape.round,
  });

  final QuickActionShape shape;
  final IconData icon;
  final String label;

  /// Null disables it.
  final VoidCallback? onPressed;

  /// The one filled action of the row.
  final bool primary;
  final String? tooltip;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final enabled = onPressed != null;
    if (shape == QuickActionShape.tile) {
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s4),
        child: OutlinedButton(
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(48, 56),
            padding: const EdgeInsets.all(AppSpacing.s4),
            foregroundColor: colors.onSurface,
            side: AppSurfaces.hairline(colors),
            shape: RoundedRectangleBorder(borderRadius: AppRadii.mediumRadius),
          ),
          onPressed: onPressed,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 20),
              const SizedBox(height: AppSpacing.s4),
              Text(
                label,
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.labelMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                  color: enabled ? colors.onSurface : colors.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
      );
    }
    if (shape != QuickActionShape.round) {
      final wide = shape == QuickActionShape.bar;
      return FilledButton.icon(
        style: FilledButton.styleFrom(
          minimumSize: wide
              ? const Size.fromHeight(AppSizes.control)
              : const Size(AppSizes.control, AppSizes.control),
          // Opaque when disabled too: a floating one lies over the page.
          disabledBackgroundColor: colors.surfaceContainerHigh,
          disabledForegroundColor: colors.onSurfaceVariant,
        ),
        onPressed: onPressed,
        icon: Icon(icon),
        label: Text(label, textAlign: TextAlign.center),
      );
    }
    final fill = !enabled
        ? colors.surfaceContainer
        : primary
        ? colors.primary
        : colors.surfaceContainerHigh;
    final ink = !enabled
        ? colors.onSurfaceVariant
        : primary
        ? colors.onPrimary
        : colors.onSurface;
    final action = Semantics(
      button: true,
      enabled: enabled,
      label: label,
      excludeSemantics: true,
      onTap: onPressed,
      child: InkWell(
        onTap: onPressed,
        borderRadius: AppRadii.mediumRadius,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minWidth: 64, minHeight: 48),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s4,
              vertical: AppSpacing.s4,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 52,
                  height: 52,
                  decoration: BoxDecoration(
                    color: fill,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(icon, size: 22, color: ink),
                ),
                const SizedBox(height: AppSpacing.s8),
                Text(
                  label,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.labelMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                    color: enabled ? colors.onSurface : colors.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    final tip = tooltip;
    return tip == null ? action : Tooltip(message: tip, child: action);
  }
}

/// A row of [QuickAction]s sharing the width evenly; at large text they
/// wrap instead of squeezing.
class QuickActionRow extends StatelessWidget {
  const QuickActionRow({super.key, required this.actions});

  final List<QuickAction> actions;

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.textScalerOf(context).scale(1) > 1.3) {
      return Wrap(
        spacing: AppSpacing.s8,
        runSpacing: AppSpacing.s8,
        children: actions,
      );
    }
    // RON-461: tiles share one height when a label takes two lines.
    final tiles = actions.every((a) => a.shape == QuickActionShape.tile);
    final row = Row(
      crossAxisAlignment: tiles
          ? CrossAxisAlignment.stretch
          : CrossAxisAlignment.start,
      children: [for (final action in actions) Expanded(child: action)],
    );
    return tiles ? IntrinsicHeight(child: row) : row;
  }
}
