import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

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
  });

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
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [for (final action in actions) Expanded(child: action)],
    );
  }
}
