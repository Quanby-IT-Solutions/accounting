import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// UIUX-P5: the pieces a record screen needs around the shared
/// `QuickAction` when an action is a widget with its own state (the buyer
/// link, the buyer email): the same drawing on a real Material button, a
/// row that takes any widgets, and the note that explains an action.

/// The face of a quick action: a round tile with the icon and the label
/// under it, drawn exactly like the shared `QuickAction`. Used as the child
/// of a Material button, which supplies the tap, focus and semantics.
class QuickActionFace extends StatelessWidget {
  const QuickActionFace({
    super.key,
    required this.icon,
    required this.label,
    required this.enabled,
    this.busy = false,
  });

  final IconData icon;
  final String label;
  final bool enabled;

  /// Shows a spinner in the tile instead of the icon.
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final ink = enabled ? colors.onSurface : colors.onSurfaceVariant;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 52,
          height: 52,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: enabled
                ? colors.surfaceContainerHigh
                : colors.surfaceContainer,
            shape: BoxShape.circle,
          ),
          child: busy
              ? SizedBox.square(
                  dimension: 20,
                  child: CircularProgressIndicator(strokeWidth: 2, color: ink),
                )
              : Icon(icon, size: 22, color: ink),
        ),
        const SizedBox(height: AppSpacing.s8),
        Text(
          label,
          textAlign: TextAlign.center,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: theme.textTheme.labelMedium?.copyWith(
            fontWeight: FontWeight.w600,
            color: ink,
          ),
        ),
      ],
    );
  }
}

/// The style that turns a Material button into a quick action: no fill or
/// outline of its own (the [QuickActionFace] draws the tile), at least
/// 64 x 48.
ButtonStyle quickActionButtonStyle(ThemeData theme) => ButtonStyle(
  backgroundColor: const WidgetStatePropertyAll(Colors.transparent),
  foregroundColor: WidgetStatePropertyAll(theme.colorScheme.onSurface),
  overlayColor: WidgetStatePropertyAll(
    theme.colorScheme.onSurface.withValues(alpha: 0.06),
  ),
  shadowColor: const WidgetStatePropertyAll(Colors.transparent),
  elevation: const WidgetStatePropertyAll(0),
  side: const WidgetStatePropertyAll(BorderSide.none),
  minimumSize: const WidgetStatePropertyAll(Size(64, 48)),
  padding: const WidgetStatePropertyAll(EdgeInsets.all(AppSpacing.s4)),
  shape: WidgetStatePropertyAll(
    RoundedRectangleBorder(borderRadius: AppRadii.mediumRadius),
  ),
);

/// A row of quick actions of any kind, laid out like the shared
/// `QuickActionRow`: an even share of the width each, wrapping at large
/// text instead of squeezing. Children that build nothing take no room.
class QuickActionStrip extends StatelessWidget {
  const QuickActionStrip({super.key, required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    if (children.isEmpty) return const SizedBox.shrink();
    if (MediaQuery.textScalerOf(context).scale(1) > 1.3) {
      return Wrap(
        spacing: AppSpacing.s8,
        runSpacing: AppSpacing.s8,
        children: children,
      );
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [for (final child in children) Expanded(child: child)],
    );
  }
}

enum ActionNoteTone {
  /// Explains: why something is off, or what a step does.
  info,

  /// An outcome nobody knows yet: neutral, never red.
  unknown,

  /// A refusal or a failure.
  danger,
}

/// One sentence about an action, next to it (UIUX-P5 rules 1 and 5): an
/// icon and the words. [ActionNoteTone.danger] sits on the danger wash;
/// the others are quiet helper text.
class ActionNote extends StatelessWidget {
  const ActionNote(
    this.text, {
    super.key,
    this.tone = ActionNoteTone.info,
    this.live = false,
    this.trailing,
  });

  final String text;
  final ActionNoteTone tone;

  /// Announced when it appears or changes.
  final bool live;

  /// A follow-up action under the words.
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final (Color? fill, Color ink, IconData icon) = switch (tone) {
      ActionNoteTone.info => (
        null,
        colors.onSurfaceVariant,
        Icons.info_outline,
      ),
      ActionNoteTone.unknown => (
        colors.surfaceContainer,
        colors.onSurface,
        Icons.help_outline,
      ),
      ActionNoteTone.danger => (
        BrandColors.status(colors, StatusHue.danger).$1,
        BrandColors.status(colors, StatusHue.danger).$2,
        Icons.error_outline,
      ),
    };
    final follow = trailing;
    final words = Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ExcludeSemantics(
          child: Padding(
            padding: const EdgeInsets.only(top: 1),
            child: Icon(icon, size: 16, color: ink),
          ),
        ),
        const SizedBox(width: AppSpacing.s8),
        Expanded(
          child: Text(
            text,
            style: fill == null
                ? AppTypography.helper(theme)
                : theme.textTheme.bodyMedium?.copyWith(color: ink),
          ),
        ),
      ],
    );
    final body = follow == null
        ? words
        : Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              words,
              const SizedBox(height: AppSpacing.s8),
              follow,
            ],
          );
    return Semantics(
      container: true,
      liveRegion: live,
      child: fill == null
          ? body
          : Container(
              padding: const EdgeInsets.all(AppSpacing.s12),
              decoration: BoxDecoration(
                color: fill,
                borderRadius: AppRadii.mediumRadius,
              ),
              child: body,
            ),
    );
  }
}
