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
    this.amount,
    this.status,
    this.statusTone,
    this.trailing,
    this.onTap,
    this.showChevron = false,
    this.semanticsLabel,
  });

  final String title;
  final String? subtitle;
  final String? thirdLine;
  final IconData? icon;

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

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final twoLine = subtitle != null || thirdLine != null;
    final money = amount;
    final state = status;
    Widget row = ConstrainedBox(
      constraints: BoxConstraints(minHeight: twoLine ? 76 : 56),
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s12,
        ),
        child: Row(
          children: [
            if (icon != null) ...[
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: colors.surface,
                  borderRadius: AppRadii.tileRadius,
                ),
                child: ExcludeSemantics(
                  child: Icon(icon, size: 20, color: colors.onSurfaceVariant),
                ),
              ),
              const SizedBox(width: AppSpacing.s16),
            ],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.rowTitle(theme),
                  ),
                  for (final line in [subtitle, thirdLine])
                    if (line != null)
                      Text(
                        line,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppTypography.helper(theme),
                      ),
                ],
              ),
            ),
            if (money != null || state != null) ...[
              const SizedBox(width: AppSpacing.s12),
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 140),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (money != null)
                      AmountText(
                        money,
                        alignment: AlignmentDirectional.centerEnd,
                      ),
                    if (money != null && state != null)
                      const SizedBox(height: AppSpacing.s4),
                    if (state != null) StatusPill(state, tone: statusTone),
                  ],
                ),
              ),
            ],
            ?trailing,
            if (showChevron)
              ExcludeSemantics(
                child: Icon(
                  Icons.chevron_right,
                  color: colors.onSurfaceVariant,
                ),
              ),
          ],
        ),
      ),
    );
    if (semanticsLabel != null) {
      row = Semantics(
        container: true,
        button: onTap != null,
        label: semanticsLabel,
        child: ExcludeSemantics(excluding: trailing == null, child: row),
      );
    }
    if (onTap == null) return row;
    return InkWell(onTap: onTap, child: row);
  }
}
