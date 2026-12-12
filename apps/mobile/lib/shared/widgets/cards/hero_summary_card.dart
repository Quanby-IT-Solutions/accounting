import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// The one `primary` card on a tab root (spec 2.4): kicker, a big server
/// amount, a helper, up to two translucent pills and a full-width CTA.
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
  });

  final String kicker;

  /// A decimal amount string from the server.
  final String amount;
  final String? helper;

  /// At most two translucent pills.
  final List<String> pills;
  final String? actionLabel;
  final IconData? actionIcon;

  /// Null disables the action (it stays visible).
  final VoidCallback? onAction;
  final bool busy;

  /// Why the action is disabled, shown under it.
  final String? disabledReason;

  /// Reads the kicker and amount as one node with this label.
  final String? semanticsLabel;

  /// Shown under the action, such as an export result.
  final Widget? message;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final (fill, onHero) = BrandColors.hero(colors);
    // Light: a white button on the forest. Dark brand: the sage button on
    // the deep forest card.
    final darkHero = colors == BrandColors.dark;
    final label = actionLabel;
    final reason = disabledReason;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.s20),
      decoration: BoxDecoration(color: fill, borderRadius: AppRadii.heroRadius),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          _Summary(
            label: semanticsLabel,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  kicker.toUpperCase(),
                  semanticsLabel: kicker,
                  style: AppTypography.kicker(theme)
                      .copyWith(color: onHero.withValues(alpha: 0.88)),
                ),
                const SizedBox(height: AppSpacing.s8),
                AmountText(
                  amount,
                  style: AppTypography.moneyHero(theme).copyWith(color: onHero),
                ),
                if (helper != null) ...[
                  const SizedBox(height: AppSpacing.s4),
                  Text(
                    helper!,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: onHero.withValues(alpha: 0.88),
                    ),
                  ),
                ],
              ],
            ),
          ),
          if (pills.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.s12),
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
                      color: onHero.withValues(alpha: 0.16),
                      borderRadius: BorderRadius.circular(AppRadii.circle),
                    ),
                    child: Text(
                      pill,
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: onHero,
                      ),
                    ),
                  ),
              ],
            ),
          ],
          if (label != null) ...[
            const SizedBox(height: AppSpacing.s16),
            FilledButton.icon(
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
                backgroundColor: darkHero ? colors.primary : colors.surface,
                foregroundColor: darkHero ? colors.onPrimary : colors.primary,
                disabledBackgroundColor: onHero.withValues(alpha: 0.16),
                disabledForegroundColor: onHero.withValues(alpha: 0.82),
              ),
              onPressed: busy ? null : onAction,
              icon: busy
                  ? SizedBox.square(
                      dimension: 18,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: onHero.withValues(alpha: 0.82),
                      ),
                    )
                  : Icon(actionIcon),
              label: Text(label),
            ),
            if (reason != null && (onAction == null || busy)) ...[
              const SizedBox(height: AppSpacing.s8),
              Text(
                reason,
                style: theme.textTheme.bodySmall?.copyWith(color: onHero),
              ),
            ],
          ],
          ?message,
        ],
      ),
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary({required this.label, required this.child});

  final String? label;
  final Widget child;

  @override
  Widget build(BuildContext context) => label == null
      ? MergeSemantics(child: child)
      : Semantics(
          container: true,
          label: label,
          excludeSemantics: true,
          child: child,
        );
}
