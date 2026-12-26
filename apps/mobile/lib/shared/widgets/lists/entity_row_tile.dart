import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/display/identifier_text.dart';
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
    this.leading,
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
    this.titleLines = 1,
    this.tags = const [],
    this.amountNotes = const [],
    this.wholeSubtitle = false,
    this.wholeThirdLine = false,
    this.selected = false,
  });

  /// The record open beside this list (RON-379): a tint, and "selected" for
  /// screen readers.
  final bool selected;

  /// The subtitle holds a number (a pair of serials): it stays on one
  /// line, scaled down instead of broken in the middle of the number or
  /// cut (UIUX-P5).
  final bool wholeSubtitle;

  /// The same for the third line (a source invoice).
  final bool wholeThirdLine;

  bool get _wholeLines => wholeSubtitle || wholeThirdLine;

  /// Lines the title may take, for a sentence (RON-461).
  final int titleLines;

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

  /// Shown instead of the avatar, such as a date.
  final Widget? leading;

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

  /// The most the amount and status column takes.
  static const double _figuresWidth = 140;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final twoLine = identifier || subtitle != null || thirdLine != null;
    final (avatarFill, avatarInk) = BrandColors.avatar(colors);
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
    final Widget titleText = identifier
        ? FittedBox(
            fit: BoxFit.scaleDown,
            alignment: AlignmentDirectional.centerStart,
            child: Text(
              title,
              maxLines: 1,
              softWrap: false,
              style: AppTypography.rowTitle(theme).copyWith(
                color: foreground,
                fontWeight: FontWeight.w700,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          )
        : Text(
            title,
            maxLines: stacked ? 3 : titleLines,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.rowTitle(theme).copyWith(color: foreground),
          );
    final lines = [
      for (final (index, line) in [subtitle, thirdLine].indexed)
        if (line != null && (index == 0 ? wholeSubtitle : wholeThirdLine))
          IdentifierText(line, style: AppTypography.helper(theme))
        else if (line != null)
          Text(
            line,
            // An identifier row's last line holds the date and branch,
            // which are never cut short.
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
        text: TextSpan(text: title, style: AppTypography.rowTitle(theme)),
        textDirection: Directionality.of(context),
        textScaler: MediaQuery.textScalerOf(context),
        maxLines: 1,
      )..layout();
      final wide = painter.width > width - _figuresWidth - AppSpacing.s12;
      painter.dispose();
      return wide;
    }

    Widget content = ConstrainedBox(
      constraints: BoxConstraints(minHeight: twoLine ? 76 : 60),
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
                if (leading != null && !stacked) ...[
                  ExcludeSemantics(child: leading!),
                  const SizedBox(width: AppSpacing.s12),
                ] else if ((icon != null || initials != null) && !stacked) ...[
                  // UIUX-P5: a round, softly tinted avatar (Revolut, Wise,
                  // Stripe rows), in the error wash for a destructive row.
                  Container(
                    width: AppSizes.avatar,
                    height: AppSizes.avatar,
                    decoration: BoxDecoration(
                      color: foreground == null
                          ? avatarFill
                          : foreground!.withValues(alpha: 0.1),
                      shape: BoxShape.circle,
                    ),
                    alignment: Alignment.center,
                    child: ExcludeSemantics(
                      child: initials != null
                          ? Text(
                              initials!,
                              textScaler: TextScaler.noScaling,
                              style: theme.textTheme.titleSmall?.copyWith(
                                fontWeight: FontWeight.w700,
                                color: foreground ?? avatarInk,
                              ),
                            )
                          : Icon(
                              icon,
                              size: 20,
                              color: foreground ?? avatarInk,
                            ),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.s12),
                ],
                Expanded(
                  child: LayoutBuilder(
                    builder: (context, box) {
                      // UIUX-P4 (P1): a long name is never cut by the amount
                      // beside it. Identifier rows (UX-002) already give the
                      // title the whole line.
                      final titleFirst = !identifier && cut(box.maxWidth);
                      final text = Column(
                        crossAxisAlignment: identifier || _wholeLines
                            ? CrossAxisAlignment.stretch
                            : CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          titleText,
                          if (titleFirst)
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: _wholeLines
                                        ? CrossAxisAlignment.stretch
                                        : CrossAxisAlignment.start,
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
                            if (stacked && !identifier) ...figures,
                          ],
                        ],
                      );
                      if (identifier ||
                          stacked ||
                          titleFirst ||
                          figures.isEmpty) {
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
                      size: 20,
                      color: colors.outline,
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
        selected: selected ? true : null,
        excludeSemantics: true,
        onTap: onTap,
        child: content,
      );
    }
    if (selected) {
      content = Ink(color: colors.surfaceContainerHigh, child: content);
      if (semanticsLabel == null) {
        content = MergeSemantics(
          child: Semantics(selected: true, child: content),
        );
      }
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
