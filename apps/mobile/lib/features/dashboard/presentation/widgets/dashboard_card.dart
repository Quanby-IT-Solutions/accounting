import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// One of the web dashboard's cards: an icon and a heading, an optional
/// action beside it, and the content under them.
class DashboardCard extends StatelessWidget {
  const DashboardCard({
    super.key,
    required this.icon,
    required this.title,
    required this.children,
    this.count,
    this.trailing,
  });

  final IconData icon;
  final String title;

  /// Shown in a small badge after the title.
  final String? count;
  final Widget? trailing;

  /// Full width, split by hairlines.
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final badge = count;
    return Material(
      color: AppSurfaces.cardFill(colors),
      shape: AppSurfaces.cardShape(colors),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s16,
              AppSpacing.s8,
              AppSpacing.s8,
              AppSpacing.s4,
            ),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Row(
                children: [
                  ExcludeSemantics(child: Icon(icon, size: 18)),
                  const SizedBox(width: AppSpacing.s8),
                  Expanded(
                    child: Semantics(
                      header: true,
                      child: Text(
                        badge == null ? title : '$title ($badge)',
                        style: AppTypography.sectionTitle(
                          theme,
                        ).copyWith(fontSize: 17),
                      ),
                    ),
                  ),
                  ?trailing,
                ],
              ),
            ),
          ),
          for (var i = 0; i < children.length; i++) ...[
            if (i > 0)
              Divider(
                height: 1,
                indent: AppSpacing.s16,
                endIndent: AppSpacing.s16,
                color: colors.outlineVariant,
              ),
            children[i],
          ],
          const SizedBox(height: AppSpacing.s4),
        ],
      ),
    );
  }
}
