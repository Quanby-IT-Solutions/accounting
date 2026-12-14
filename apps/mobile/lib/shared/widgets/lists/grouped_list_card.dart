import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Rows in one soft card, split by inset hairlines (spec 2.5), with an
/// optional section title (and trailing action) above it and a footer
/// line under it.
class GroupedListCard extends StatelessWidget {
  const GroupedListCard({
    super.key,
    required this.children,
    this.title,
    this.trailing,
    this.footer,
    this.dividerIndent = AppSpacing.s16,
  });

  final List<Widget> children;

  /// Section title (19 / 700), announced as a header.
  final String? title;
  final Widget? trailing;
  final String? footer;

  /// 16 for plain rows; 72 when rows lead with an icon tile.
  final double dividerIndent;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final heading = title;
    final note = footer;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (heading != null || trailing != null)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.s12),
            child: Row(
              children: [
                Expanded(
                  child: heading == null
                      ? const SizedBox.shrink()
                      : Semantics(
                          header: true,
                          child: Text(
                            heading,
                            style: AppTypography.sectionTitle(theme),
                          ),
                        ),
                ),
                ?trailing,
              ],
            ),
          ),
        Material(
          color: AppSurfaces.cardFill(theme.colorScheme),
          shape: AppSurfaces.cardShape(theme.colorScheme),
          clipBehavior: Clip.antiAlias,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              for (var i = 0; i < children.length; i++) ...[
                if (i > 0)
                  Divider(
                    height: 1,
                    thickness: 1,
                    indent: dividerIndent,
                    color: theme.colorScheme.outlineVariant,
                  ),
                children[i],
              ],
            ],
          ),
        ),
        if (note != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s16,
              AppSpacing.s8,
              AppSpacing.s16,
              0,
            ),
            child: Text(note, style: AppTypography.helper(theme)),
          ),
      ],
    );
  }
}
