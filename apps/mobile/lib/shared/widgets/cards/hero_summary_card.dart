import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/shared/widgets/amount_text.dart';

/// The figure a tab root is about (UIUX-P5, RON-376 mockup 03): a
/// sentence-case label with its [period], the server amount at 44, one
/// caption, an optional [chart] and up to two pills, on the deep brand
/// green. Its one action closes the card, small, so the amount stays the
/// loudest thing on the screen.
class HeroSummaryCard extends StatelessWidget {
  const HeroSummaryCard({
    super.key,
    required this.kicker,
    required this.amount,
    this.period,
    this.helper,
    this.footnote,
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

  /// Which days the figure covers, beside the [kicker] ("Dec 1 – 15").
  final String? period;
  final String? helper;

  /// A quiet line beside the action ("Generated 7:47 AM").
  final String? footnote;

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
    final page = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: BrandColors.heroGradient(page.colorScheme),
            ),
            borderRadius: AppRadii.heroRadius,
          ),
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.s16),
            // Everything on the card, the chart included, reads the roles of
            // the card's own scheme.
            child: Theme(
              data: page.copyWith(
                colorScheme: BrandColors.onHero(page.colorScheme),
              ),
              child: Builder(builder: (context) => _content(context, page)),
            ),
          ),
        ),
        ?message,
      ],
    );
  }

  Widget _content(BuildContext context, ThemeData page) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final label = actionLabel;
    final reason = disabledReason;
    final drawing = chart;
    final days = period;
    final note = footnote;
    return Column(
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
              Wrap(
                children: [
                  Text(kicker, style: AppTypography.groupLabel(theme)),
                  if (days != null)
                    Text(' · $days', style: AppTypography.groupLabel(theme)),
                ],
              ),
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
                    color: colors.onSurface.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(AppRadii.circle),
                  ),
                  child: Text(
                    pill,
                    style: theme.textTheme.labelMedium?.copyWith(
                      color: colors.onSurface,
                    ),
                  ),
                ),
            ],
          ),
        ],
        if (label != null || note != null) ...[
          const SizedBox(height: AppSpacing.s12),
          Divider(height: 1, color: colors.outlineVariant),
          const SizedBox(height: AppSpacing.s12),
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: AppSpacing.s12,
            runSpacing: AppSpacing.s8,
            children: [
              if (note != null) Text(note, style: AppTypography.helper(theme)),
              if (label != null) _action(page, label),
            ],
          ),
          if (label != null &&
              reason != null &&
              (onAction == null || busy)) ...[
            const SizedBox(height: AppSpacing.s8),
            Text(reason, style: AppTypography.helper(theme)),
          ],
        ],
      ],
    );
  }

  /// A pill in the page's own colours on the green: white in light.
  Widget _action(ThemeData page, String label) {
    final colors = page.colorScheme;
    final fill = colors.brightness == Brightness.dark
        ? colors.surfaceContainerHigh
        : colors.surface;
    return FilledButton.icon(
      style: FilledButton.styleFrom(
        minimumSize: const Size(AppSizes.controlSmall, AppSizes.controlSmall),
        backgroundColor: fill,
        foregroundColor: colors.onSurface,
        disabledBackgroundColor: colors.surfaceContainerHighest,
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
