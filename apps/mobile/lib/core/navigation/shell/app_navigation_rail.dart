import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/navigation/shell/floating_pill_nav.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/page_tour/presentation/tour_target.dart';

/// The shell's navigation on medium and expanded widths (RON-382): the same
/// tabs as [FloatingPillBottomNav], down the left side. It scrolls when the
/// window is short (a phone on its side).
class AppNavigationRail extends StatelessWidget {
  const AppNavigationRail({
    super.key,
    required this.items,
    required this.selectedIndex,
    required this.onSelected,
  });

  final List<PillNavItem> items;
  final int selectedIndex;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    TextStyle? label({required bool selected}) =>
        theme.textTheme.labelMedium?.copyWith(
          fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
          color: selected ? colors.primary : colors.onSurfaceVariant,
        );
    return Material(
      color: colors.surface,
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: BorderDirectional(end: AppSurfaces.hairline(colors)),
        ),
        child: SafeArea(
          right: false,
          child: SizedBox(
            width: AppLayout.navRailWidth,
            // As Flutter's own NavigationBar: labels grow to 1.3x at most.
            child: MediaQuery.withClampedTextScaling(
              maxScaleFactor: 1.3,
              child: NavigationRail(
                scrollable: true,
                minWidth: AppLayout.navRailWidth,
                backgroundColor: Colors.transparent,
                labelType: NavigationRailLabelType.all,
                indicatorColor:
                    theme.navigationBarTheme.indicatorColor ??
                    colors.primary.withValues(alpha: 0.14),
                selectedIconTheme: IconThemeData(color: colors.primary),
                unselectedIconTheme: IconThemeData(
                  color: colors.onSurfaceVariant,
                ),
                selectedLabelTextStyle: label(selected: true),
                unselectedLabelTextStyle: label(selected: false),
                selectedIndex: selectedIndex,
                onDestinationSelected: (index) {
                  HapticFeedback.selectionClick();
                  onSelected(index);
                },
                destinations: [
                  for (final item in items)
                    NavigationRailDestination(
                      icon: TourTarget(item.path, child: Icon(item.icon)),
                      padding: const EdgeInsets.symmetric(
                        vertical: AppSpacing.s4,
                      ),
                      label: SizedBox(
                        width: AppLayout.navRailWidth - AppSpacing.s8,
                        child: TourTarget(
                          item.path,
                          child: Text(item.label, textAlign: TextAlign.center),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
