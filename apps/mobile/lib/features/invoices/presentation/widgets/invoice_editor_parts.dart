import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

/// UIUX-P5: the pieces the invoice editor's sections and sheets share. They
/// only lay things out; no invoice state lives here.

/// One group of the editor: a muted label, then its content in one hairline
/// card. [flush] drops the card's padding, for rows that reach its edges.
class EditorGroup extends StatelessWidget {
  const EditorGroup({
    super.key,
    required this.title,
    required this.children,
    this.trailing,
    this.flush = false,
  });

  final String title;
  final List<Widget> children;

  /// A quiet action beside the label.
  final Widget? trailing;
  final bool flush;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        AppGroupLabel(title, trailing: trailing),
        // Material, not a plain box: rows inside paint their ink on it.
        Material(
          color: AppSurfaces.cardFill(colors),
          shape: AppSurfaces.cardShape(colors),
          clipBehavior: Clip.antiAlias,
          child: Padding(
            padding: flush
                ? EdgeInsets.zero
                : const EdgeInsets.all(AppSpacing.s16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: children,
            ),
          ),
        ),
      ],
    );
  }
}

/// The hairline between two rows of a flush [EditorGroup].
class EditorDivider extends StatelessWidget {
  const EditorDivider({super.key, this.indent = AppSpacing.s16});

  final double indent;

  @override
  Widget build(BuildContext context) => Divider(
    height: 1,
    thickness: 1,
    indent: indent,
    color: Theme.of(context).colorScheme.outlineVariant,
  );
}

/// A tappable row at the end of a group ("Add item"): a tinted round icon
/// and the words, 56 dp, the whole row one target.
class EditorActionRow extends StatelessWidget {
  const EditorActionRow({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    this.caption,
  });

  final IconData icon;
  final String label;
  final String? caption;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final note = caption;
    return Semantics(
      button: true,
      enabled: onTap != null,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: AppSizes.control),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s16,
              vertical: AppSpacing.s8,
            ),
            child: Row(
              children: [
                AppAvatar(icon: icon, size: 32),
                const SizedBox(width: AppSpacing.s12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(label, style: AppTypography.rowTitle(theme)),
                      if (note != null)
                        Text(note, style: AppTypography.helper(theme)),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Reasons from the server about one entry: an alert icon and the words in
/// the error colour, announced as they appear.
class EditorReasons extends StatelessWidget {
  const EditorReasons(this.reasons, {super.key});

  final List<String> reasons;

  @override
  Widget build(BuildContext context) {
    if (reasons.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Semantics(
      liveRegion: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final reason in reasons)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.s4),
              child: Text(
                reason,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.error,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// A note on a status wash: an icon and the words (never colour alone).
/// [hue] is danger for a problem, caution for something to check, neutral
/// for an outcome that is not known.
class EditorCallout extends StatelessWidget {
  const EditorCallout({
    super.key,
    required this.children,
    this.hue = StatusHue.danger,
    this.icon = Icons.error_outline,
  });

  final List<Widget> children;
  final StatusHue hue;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (wash, ink) = BrandColors.status(theme.colorScheme, hue);
    return Container(
      padding: const EdgeInsets.all(AppSpacing.s12),
      decoration: BoxDecoration(
        color: wash,
        borderRadius: AppRadii.fieldRadius,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(child: Icon(icon, size: 20, color: ink)),
          const SizedBox(width: AppSpacing.s12),
          Expanded(
            child: DefaultTextStyle.merge(
              style: theme.textTheme.bodyMedium?.copyWith(color: ink),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: children,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// A small tag with an icon and a word ("Check", "Free text").
class EditorTag extends StatelessWidget {
  const EditorTag(
    this.label, {
    super.key,
    required this.icon,
    this.hue = StatusHue.caution,
  });

  final String label;
  final IconData icon;
  final StatusHue hue;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (wash, ink) = BrandColors.status(theme.colorScheme, hue);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: wash,
        borderRadius: AppRadii.smallRadius,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          ExcludeSemantics(child: Icon(icon, size: 13, color: ink)),
          const SizedBox(width: AppSpacing.s4),
          Flexible(
            child: Text(
              label,
              style: theme.textTheme.labelMedium?.copyWith(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: ink,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The top of a bottom sheet, under its drag handle: the title, a line
/// about it, and Close.
class SheetHeader extends StatelessWidget {
  const SheetHeader({super.key, required this.title, this.subtitle});

  final String title;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final note = subtitle;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          children: [
            Expanded(
              child: Semantics(
                header: true,
                child: Text(title, style: AppTypography.subScreenTitle(theme)),
              ),
            ),
            IconButton(
              tooltip: 'Close',
              icon: const Icon(Icons.close),
              onPressed: () => Navigator.of(context).maybePop(),
            ),
          ],
        ),
        if (note != null) Text(note, style: AppTypography.helper(theme)),
      ],
    );
  }
}

/// A sheet's form: the header and [children] scroll, [actions] stay above
/// the keyboard in a pinned bar (or end the list at large text, REL-2).
class SheetForm extends StatelessWidget {
  const SheetForm({
    super.key,
    required this.title,
    required this.children,
    required this.actions,
    this.subtitle,
  });

  final String title;
  final String? subtitle;
  final List<Widget> children;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
    child: ActionFooterLayout(
      actions: actions,
      builder: (context, inline) => ListView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.s16,
          0,
          AppSpacing.s16,
          AppSpacing.s16,
        ),
        children: [
          SheetHeader(title: title, subtitle: subtitle),
          const SizedBox(height: AppSpacing.s16),
          ...children,
          ...inline,
        ],
      ),
    ),
  );
}

/// The style of a sheet's or the screen's primary button: 56 dp, full width.
final ButtonStyle primaryActionStyle = FilledButton.styleFrom(
  minimumSize: const Size.fromHeight(AppSizes.control),
);

/// [amount] as money, or as it is while it is not an amount yet (a price
/// being typed).
String moneyOrTyped(String amount) =>
    isDecimalString(amount.trim()) ? formatMoney(amount) : amount;

/// What the footer calls the figure beside its button: the server's
/// preview of the amount due, never a figure worked out on the phone.
const footerTotalCaption = 'Amount due \u00b7 preview';

/// The server's amount due in the pinned footer, read as one node.
/// [inline] puts the caption and the figure on one line (above stacked
/// buttons); otherwise the caption sits over the figure (beside a button).
class EditorFooterTotal extends StatelessWidget {
  const EditorFooterTotal(this.amount, {super.key, this.inline = false});

  /// The server's decimal string.
  final String amount;
  final bool inline;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final caption = Text(
      footerTotalCaption,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: AppTypography.helper(theme),
    );
    return Semantics(
      container: true,
      label: 'Amount due ${formatMoney(amount)}',
      excludeSemantics: true,
      child: inline
          ? Row(
              children: [
                Expanded(child: caption),
                const SizedBox(width: AppSpacing.s12),
                Flexible(
                  child: AmountText(
                    amount,
                    alignment: AlignmentDirectional.centerEnd,
                  ),
                ),
              ],
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                caption,
                AmountText(amount, style: AppTypography.moneyKpi(theme)),
              ],
            ),
    );
  }
}
