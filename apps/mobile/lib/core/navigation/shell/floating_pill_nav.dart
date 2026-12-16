import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/page_tour/presentation/tour_target.dart';

/// One tab of the [FloatingPillBottomNav].
typedef PillNavItem = ({String path, String label, IconData icon});

/// The floating bottom navigation (UI/UX spec 2.1, C6; UIUX-P5 after the
/// capsules of Revolut Business, Wise and Maya): Flutter's own
/// [NavigationBar] (icons and labels always shown) inside a rounded pill
/// 16 dp from the sides and 22 dp above the safe area. The selected tab is
/// one tinted pill holding its icon and label, both in the accent and
/// bold; the others are muted. The pill is 80 % surface over a 22 px blur,
/// or opaque surfaceContainer when [frosted] is off, [AppLayout.frostedNav]
/// is off, or high contrast is on.
class FloatingPillBottomNav extends StatelessWidget {
  const FloatingPillBottomNav({
    super.key,
    required this.items,
    required this.selectedIndex,
    required this.onSelected,
    this.frosted,
  });

  final List<PillNavItem> items;
  final int selectedIndex;
  final ValueChanged<int> onSelected;

  /// Overrides [AppLayout.frostedNav] (tests, low-end devices).
  final bool? frosted;

  /// The gap between the pill's edge and the selected tab's tint.
  static const double _tabInset = 4;

  /// Whether this context gets the blur, or the opaque fallback.
  static bool useBlur(BuildContext context, {bool? frosted}) =>
      (frosted ?? AppLayout.frostedNav) &&
      !(MediaQuery.maybeHighContrastOf(context) ?? false);

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final media = MediaQuery.of(context);
    final blur = useBlur(context, frosted: frosted);
    final largeText = media.textScaler.scale(1) > 1.3;
    final height = largeText
        ? AppLayout.navHeightLargeText
        : AppLayout.navHeight;
    final theme = Theme.of(context);
    final navigation = theme.navigationBarTheme;
    // The theme's tint (a light wash of the accent), drawn here as one
    // pill behind the whole tab instead of a lozenge behind its icon.
    final tint =
        navigation.indicatorColor ?? colors.primary.withValues(alpha: 0.14);
    final labels = WidgetStateProperty.resolveWith((states) {
      final selected = states.contains(WidgetState.selected);
      // A narrow phone keeps "Credit Memos" on one line.
      return theme.textTheme.labelMedium?.copyWith(
        fontSize: media.size.width < 380 ? 11 : 12,
        letterSpacing: media.size.width < 380 ? -0.2 : null,
        fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
        color: selected ? colors.primary : colors.onSurfaceVariant,
      );
    });
    Widget bar = MediaQuery.removePadding(
      context: context,
      removeBottom: true,
      child: NavigationBarTheme(
        data: navigation.copyWith(labelTextStyle: labels),
        child: NavigationBar(
          height: height,
          backgroundColor: Colors.transparent,
          surfaceTintColor: Colors.transparent,
          indicatorColor: Colors.transparent,
          elevation: 0,
          labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
          animationDuration: AppMotion.of(context, AppMotion.durationStandard),
          selectedIndex: selectedIndex,
          onDestinationSelected: (index) {
            HapticFeedback.selectionClick();
            onSelected(index);
          },
          destinations: [
            for (final item in items)
              NavigationDestination(icon: Icon(item.icon), label: item.label),
          ],
        ),
      ),
    );
    bar = Stack(
      children: [
        Positioned.fill(
          child: IgnorePointer(
            child: ExcludeSemantics(
              child: LayoutBuilder(
                builder: (context, box) {
                  final cell = box.maxWidth / items.length;
                  return Stack(
                    children: [
                      // RON-370: where the page tour finds each tab.
                      for (final (index, item) in items.indexed)
                        PositionedDirectional(
                          start: cell * index + _tabInset,
                          top: _tabInset,
                          bottom: _tabInset,
                          width: cell - 2 * _tabInset,
                          child: TourTarget(
                            item.path,
                            child: const SizedBox.expand(),
                          ),
                        ),
                      AnimatedPositionedDirectional(
                        duration: AppMotion.of(
                          context,
                          AppMotion.durationStandard,
                        ),
                        curve: AppMotion.standard,
                        start: cell * selectedIndex + _tabInset,
                        top: _tabInset,
                        bottom: _tabInset,
                        width: cell - 2 * _tabInset,
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            color: tint,
                            borderRadius: BorderRadius.circular(
                              AppRadii.nav - _tabInset,
                            ),
                          ),
                        ),
                      ),
                    ],
                  );
                },
              ),
            ),
          ),
        ),
        bar,
      ],
    );
    bar = DecoratedBox(
      decoration: BoxDecoration(
        // The pill's own neutral fill; only the pill, never a bar behind it.
        color: !blur
            ? colors.surfaceContainer
            : colors.brightness == Brightness.dark
            ? colors.surfaceContainer.withValues(alpha: 0.88)
            : colors.surface.withValues(alpha: 0.8),
        borderRadius: AppRadii.navRadius,
        border: Border.all(color: colors.outlineVariant),
      ),
      child: bar,
    );
    if (blur) {
      bar = BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 22, sigmaY: 22),
        child: bar,
      );
    }
    return Padding(
      padding: EdgeInsets.fromLTRB(
        AppLayout.navSideMargin,
        0,
        AppLayout.navSideMargin,
        AppLayout.navBottomGap + media.padding.bottom,
      ),
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: AppRadii.navRadius,
          // A close, faint edge and a wide, soft lift: the pill floats
          // over the page without a hard line under it.
          boxShadow: [
            BoxShadow(
              offset: const Offset(0, 1),
              blurRadius: 3,
              color: colors.shadow.withValues(alpha: 0.05),
            ),
            BoxShadow(
              offset: const Offset(0, 10),
              blurRadius: 28,
              color: colors.shadow.withValues(alpha: 0.10),
            ),
          ],
        ),
        child: ClipRRect(borderRadius: AppRadii.navRadius, child: bar),
      ),
    );
  }
}
