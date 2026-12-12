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
  });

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

  /// The most the amount and status column takes.
  static const double _figuresWidth = 140;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final twoLine = subtitle != null || thirdLine != null;
    final money = amount;
    final state = status;
    // Large text: amount and status go under the title, and the icon goes.
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final figures = [
      if (money != null)
        AmountText(
          money,
          prefix: amountPrefix,
          alignment: stacked
              ? AlignmentDirectional.centerStart
              : AlignmentDirectional.centerEnd,
        ),
      if (figure != null) Text(figure!, style: AppTypography.moneyRow(theme)),
      if ((money != null || figure != null) && state != null)
        const SizedBox(height: AppSpacing.s4),
      if (state != null) StatusPill(state, tone: statusTone),
    ];
    final titleText = Text(
      title,
      maxLines: stacked ? 3 : 1,
      overflow: TextOverflow.ellipsis,
      style: AppTypography.rowTitle(theme).copyWith(color: foreground),
    );
    final lines = [
      for (final line in [subtitle, thirdLine])
        if (line != null)
          Text(
            line,
            maxLines: stacked ? 3 : 1,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.helper(theme),
          ),
    ];
    final figureColumn = ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: _figuresWidth),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        mainAxisSize: MainAxisSize.min,
        children: figures,
      ),
    );
    // Whether the title, beside the figures, would be cut: then it takes the
    // row's whole width and the figures share the lines under it.
    bool cut(double width) {
      if (stacked || figures.isEmpty || lines.isEmpty) return false;
      final painter = TextPainter(
        text: TextSpan(text: title, style: titleText.style),
        textDirection: Directionality.of(context),
        textScaler: MediaQuery.textScalerOf(context),
        maxLines: 1,
      )..layout();
      final wide = painter.width > width - _figuresWidth - AppSpacing.s12;
      painter.dispose();
      return wide;
    }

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
                  child: LayoutBuilder(
                    builder: (context, box) {
                      // UIUX-P4 (P1): a long name (an invoice number) is
                      // never cut by the amount beside it.
                      final titleFirst = cut(box.maxWidth);
                      final text = Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          titleText,
                          if (titleFirst)
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    mainAxisSize: MainAxisSize.min,
                                    children: lines,
                                  ),
                                ),
                                const SizedBox(width: AppSpacing.s12),
                                figureColumn,
                              ],
                            )
                          else ...[
                            ...lines,
                            if (stacked) ...figures,
                          ],
                        ],
                      );
                      if (stacked || titleFirst || figures.isEmpty) {
                        return text;
                      }
                      return Row(
                        children: [
                          Expanded(child: text),
                          const SizedBox(width: AppSpacing.s12),
                          figureColumn,
                        ],
                      );
                    },
                  ),
                ),
                if (showChevron)
                  ExcludeSemantics(
                    child: Icon(
                      Icons.chevron_right,
                      color: colors.onSurfaceVariant,
                    ),
                  ),
              ],
            ),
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
