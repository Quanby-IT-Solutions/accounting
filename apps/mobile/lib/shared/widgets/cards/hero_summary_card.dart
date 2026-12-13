import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/shared/widgets/amount_text.dart';

/// The figure a tab root is about (UIUX-P5; Mercury, Stripe, Revolut
/// Business): a sentence-case label, the server amount at 44, one caption,
/// an optional [chart] and up to two pills, on a soft wash of the brand.
/// Its one action sits under the panel, quiet, so the amount stays the
/// loudest thing on the screen.
class HeroSummaryCard extends StatelessWidget {
  const HeroSummaryCard({
    super.key,
    required this.kicker,
    required this.amount,
    this.helper,
    this.pills = const [],
    this.actionLabel,
    this.actionIcon,
    this.onAction,
    this.busy = false,
    this.disabledReason,
    this.semanticsLabel,
    this.message,
    this.chart,
    this.announce = false,
  });

  /// What the figure is ("Net invoiced"), shown in sentence case.
  final String kicker;

  /// A decimal amount string from the server.
  final String amount;
  final String? helper;

  /// At most two pills (the scope, when it was generated).
  final List<String> pills;
  final String? actionLabel;
  final IconData? actionIcon;

  /// Null disables the action (it stays visible).
  final VoidCallback? onAction;
  final bool busy;

  /// Why the action is disabled, shown beside it.
  final String? disabledReason;

  /// Reads the label and amount as one node with this label.
  final String? semanticsLabel;

  /// Shown under the action, such as an export result.
  final Widget? message;

  /// A drawing under the figure, such as a [CompositionBar].
  final Widget? chart;

  /// Whether a screen reader is told when the figure changes, as when a
  /// chart under it picks a day. Needs [semanticsLabel].
  final bool announce;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final (wash, _) = BrandColors.avatar(colors);
    final label = actionLabel;
    final reason = disabledReason;
    final drawing = chart;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          padding: const EdgeInsets.all(AppSpacing.s20),
          decoration: BoxDecoration(
            color: wash,
            borderRadius: AppRadii.heroRadius,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              _Summary(
                label: semanticsLabel,
                announce: announce,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(kicker, style: AppTypography.groupLabel(theme)),
                    const SizedBox(height: AppSpacing.s4),
                    AmountText(amount, style: AppTypography.moneyHero(theme)),
                    if (helper != null) ...[
                      const SizedBox(height: AppSpacing.s4),
                      Text(helper!, style: AppTypography.helper(theme)),
                    ],
                  ],
                ),
              ),
              if (drawing != null) ...[
                const SizedBox(height: AppSpacing.s16),
                drawing,
              ],
              if (pills.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.s16),
                Wrap(
                  spacing: AppSpacing.s8,
                  runSpacing: AppSpacing.s8,
                  children: [
                    for (final pill in pills)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: AppSpacing.s12,
                          vertical: AppSpacing.s4,
                        ),
                        decoration: BoxDecoration(
                          color: colors.surface,
                          borderRadius: BorderRadius.circular(AppRadii.circle),
                        ),
                        child: Text(
                          pill,
                          style: theme.textTheme.labelMedium?.copyWith(
                            color: colors.onSurfaceVariant,
                          ),
                        ),
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
        if (label != null) ...[
          const SizedBox(height: AppSpacing.s12),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: FilledButton.icon(
              // A tonal pill on the page: present, never competing with
              // the figure above it.
              style: FilledButton.styleFrom(
                minimumSize: const Size(
                  AppSizes.controlSmall,
                  AppSizes.controlSmall,
                ),
                backgroundColor: colors.surfaceContainerHigh,
                foregroundColor: colors.onSurface,
                disabledBackgroundColor: colors.surfaceContainer,
                disabledForegroundColor: colors.onSurfaceVariant,
              ),
              onPressed: busy ? null : onAction,
              icon: busy
                  ? SizedBox.square(
                      dimension: 18,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: colors.onSurfaceVariant,
                      ),
                    )
                  : Icon(actionIcon),
              label: Text(label),
            ),
          ),
          if (reason != null && (onAction == null || busy)) ...[
            const SizedBox(height: AppSpacing.s8),
            Text(reason, style: AppTypography.helper(theme)),
          ],
        ],
        ?message,
      ],
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary({
    required this.label,
    required this.child,
    this.announce = false,
  });

  final String? label;
  final bool announce;
  final Widget child;

  @override
  Widget build(BuildContext context) => label == null
      ? MergeSemantics(child: child)
      : Semantics(
          container: true,
          label: label,
          liveRegion: announce ? true : null,
          excludeSemantics: true,
          child: child,
        );
}
