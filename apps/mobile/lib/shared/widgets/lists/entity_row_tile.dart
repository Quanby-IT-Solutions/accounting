import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

/// A list row (spec 2.5): icon tile, title and subtitle, amount and status
/// on the right, an optional trailing action. The whole row is one tap
/// target. [semanticsLabel] keeps each screen's own row sentence.
class EntityRowTile extends StatelessWidget {
  const EntityRowTile({
    super.key,
    required this.title,
    this.subtitle,
    this.thirdLine,
    this.icon,
    this.initials,
    this.amount,
    this.status,
    this.statusTone,
    this.trailing,
    this.onTap,
    this.showChevron = false,
    this.semanticsLabel,
    this.amountPrefix = '',
    this.footer = const [],
    this.foreground,
    this.figure,
    this.identifier = false,
    this.subtitleLines = 1,
    this.tags = const [],
    this.amountNotes = const [],
  });

  /// Lines the subtitle may take, for a long email (UX-017).
  final int subtitleLines;

  /// The title is a number that tells rows apart (UX-002): it gets the full
  /// line, scaled down rather than cut, and the status and amount move to a
  /// row under the text.
  final bool identifier;

  /// With [identifier]: pills beside the status.
  final List<Widget> tags;

  /// With [identifier]: lines under the amount, such as the balance.
  final List<Widget> amountNotes;

  final String title;
  final String? subtitle;
  final String? thirdLine;
  final IconData? icon;

  /// Letters in the tile instead of [icon] (a person's row).
  final String? initials;

  /// A decimal amount string from the server.
  final String? amount;
  final String? status;
  final StatusTone? statusTone;

  /// A secondary action, such as a `⋯` menu (keep its tooltip).
  final Widget? trailing;
  final VoidCallback? onTap;

  /// Navigation rows (More) show a chevron.
  final bool showChevron;
  final String? semanticsLabel;

  /// Words before the amount ("Net ", "Total ").
  final String amountPrefix;

  /// Extra lines under the row: tags, balances.
  final List<Widget> footer;

  /// Colours the icon and title of an action row ("Sign out" in error).
  final Color? foreground;

  /// A right-column figure that is not money (a tax rate).
  final String? figure;

  static bool _large(BuildContext context) =>
      MediaQuery.textScalerOf(context).scale(1) > 1.2;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final twoLine = identifier || subtitle != null || thirdLine != null;
    final money = amount;
    final state = status;
    // Large text: amount and status go under the title, and the icon goes.
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final figures = [
      if (money != null)
        AmountText(
          money,
          prefix: amountPrefix,
          alignment: stacked && !identifier
              ? AlignmentDirectional.centerStart
              : AlignmentDirectional.centerEnd,
        ),
      if (figure != null) Text(figure!, style: AppTypography.moneyRow(theme)),
      if ((money != null || figure != null) && state != null)
        const SizedBox(height: AppSpacing.s4),
      if (state != null) StatusPill(state, tone: statusTone),
    ];
    Widget content = ConstrainedBox(
      constraints: BoxConstraints(minHeight: twoLine ? 76 : 56),
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s12,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                if ((icon != null || initials != null) && !stacked) ...[
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: colors.surface,
                      borderRadius: AppRadii.tileRadius,
                    ),
                    alignment: Alignment.center,
                    child: ExcludeSemantics(
                      child: initials != null
                          ? Text(
                              initials!,
                              textScaler: TextScaler.noScaling,
                              style: theme.textTheme.titleSmall?.copyWith(
                                color: foreground ?? colors.onSurfaceVariant,
                              ),
                            )
                          : Icon(
                              icon,
                              size: 20,
                              color: foreground ?? colors.onSurfaceVariant,
                            ),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.s16),
                ],
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (identifier)
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: AlignmentDirectional.centerStart,
                          child: Text(
                            title,
                            maxLines: 1,
                            softWrap: false,
                            style: AppTypography.rowTitle(theme).copyWith(
                              color: foreground,
                              fontWeight: FontWeight.w700,
                              fontFeatures: const [
                                FontFeature.tabularFigures(),
                              ],
                            ),
                          ),
                        )
                      else
                        Text(
                          title,
                          maxLines: stacked ? 3 : 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppTypography.rowTitle(
                            theme,
                          ).copyWith(color: foreground),
                        ),
                      for (final (index, line) in [subtitle, thirdLine].indexed)
                        if (line != null)
                          Text(
                            line,
                            // An identifier row's last line holds the date
                            // and branch, which are never cut short.
                            maxLines: stacked
                                ? 3
                                : identifier && (index == 1 || _large(context))
                                ? 2
                                : index == 0
                                ? subtitleLines
                                : 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppTypography.helper(theme),
                          ),
                      if (stacked && !identifier) ...figures,
                    ],
                  ),
                ),
                if (!identifier && !stacked && figures.isNotEmpty) ...[
                  const SizedBox(width: AppSpacing.s12),
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 140),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      mainAxisSize: MainAxisSize.min,
                      children: figures,
                    ),
                  ),
                ],
                if (showChevron)
                  ExcludeSemantics(
                    child: Icon(
                      Icons.chevron_right,
                      color: colors.onSurfaceVariant,
                    ),
                  ),
              ],
            ),
            if (identifier) ...[
              const SizedBox(height: AppSpacing.s8),
              // Wraps the amount under the pills when both can't share a line.
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.end,
                spacing: AppSpacing.s12,
                runSpacing: AppSpacing.s8,
                children: [
                  Wrap(
                    spacing: AppSpacing.s8,
                    runSpacing: AppSpacing.s8,
                    children: [
                      if (state != null) StatusPill(state, tone: statusTone),
                      ...tags,
                    ],
                  ),
                  Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      if (money != null) figures.first,
                      ...amountNotes,
                    ],
                  ),
                ],
              ),
            ],
            ...footer,
          ],
        ),
      ),
    );
    if (onTap != null) content = InkWell(onTap: onTap, child: content);
    if (semanticsLabel != null) {
      content = Semantics(
        container: true,
        button: onTap != null,
        label: semanticsLabel,
        excludeSemantics: true,
        onTap: onTap,
        child: content,
      );
    }
    if (trailing == null) return content;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(child: content),
        trailing!,
      ],
    );
  }
}
