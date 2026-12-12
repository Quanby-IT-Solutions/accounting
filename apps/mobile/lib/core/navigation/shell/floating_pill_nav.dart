import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// One tab of the [FloatingPillBottomNav].
typedef PillNavItem = ({String path, String label, IconData icon});

/// The floating, frosted bottom navigation (UI/UX spec 2.1, C6): Flutter's
/// own [NavigationBar] (icons and labels always shown) inside a rounded
/// pill 16 dp from the sides and 22 dp above the safe area. The pill is
/// 80 % surface over a 22 px blur, or opaque surfaceContainer when
/// [frosted] is off, [AppLayout.frostedNav] is off, or high contrast is on.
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
    Widget bar = MediaQuery.removePadding(
      context: context,
      removeBottom: true,
      child: NavigationBar(
        height: height,
        backgroundColor: Colors.transparent,
        surfaceTintColor: Colors.transparent,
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
          boxShadow: [AppShadows.subtle(colors)],
        ),
        child: ClipRRect(borderRadius: AppRadii.navRadius, child: bar),
      ),
    );
  }
}
