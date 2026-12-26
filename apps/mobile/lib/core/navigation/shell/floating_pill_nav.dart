import 'dart:math' as math;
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
/// bold; the others are muted. A two-word label takes two lines and a label
/// too wide for its tab is set smaller, so five tabs stay whole on a narrow
/// phone at large text (RON-416). The pill is opaque surfaceContainer
/// (RON-459); only with [frosted] or [AppLayout.frostedNav] on, and no high
/// contrast, is it 80 % surface over a 22 px blur.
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

  /// The least room at each side of a label.
  static const double _labelInset = 4;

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
    final narrow = media.size.width < 380;
    TextStyle labelStyle({required bool selected, double? size}) =>
        (theme.textTheme.labelMedium ?? const TextStyle()).copyWith(
          fontSize: size ?? (narrow ? 11 : 12),
          letterSpacing: narrow ? -0.2 : null,
          height: 1.2,
          fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
          color: selected ? colors.primary : colors.onSurfaceVariant,
        );
    final fit = _LabelFit.of(
      context,
      labels: [for (final item in items) item.label],
      width:
          (media.size.width - 2 * AppLayout.navSideMargin) / items.length -
          2 * _labelInset,
      selectedIndex: selectedIndex,
      style: labelStyle,
    );
    final labels = WidgetStateProperty.resolveWith(
      (states) => labelStyle(
        selected: states.contains(WidgetState.selected),
        size: fit.fontSize,
      ),
    );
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
            for (final (index, item) in items.indexed)
              // Flutter centres each icon and label as one block. The room a
              // shorter label leaves goes under it, so the icons line up.
              NavigationBarTheme(
                data: navigation.copyWith(
                  labelTextStyle: labels,
                  labelPadding: EdgeInsets.fromLTRB(
                    _labelInset,
                    2,
                    _labelInset,
                    fit.roomUnder(index),
                  ),
                ),
                child: DefaultTextStyle.merge(
                  textAlign: TextAlign.center,
                  child: NavigationDestination(
                    icon: Icon(item.icon),
                    label: item.label,
                  ),
                ),
              ),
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

/// How the tabs' labels fit their width (RON-416): one size for all, small
/// enough for the longest word, and the room to leave under each label.
class _LabelFit {
  const _LabelFit._(this.fontSize, this._room);

  factory _LabelFit.of(
    BuildContext context, {
    required List<String> labels,
    required double width,
    required int selectedIndex,
    required TextStyle Function({required bool selected, double? size}) style,
  }) {
    // NavigationDestination's own limit for its label.
    final scaler = MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.3);
    Size measure(String text, TextStyle style, double maxWidth) {
      final painter = TextPainter(
        text: TextSpan(text: text, style: style),
        textDirection: Directionality.of(context),
        textScaler: scaler,
      )..layout(maxWidth: maxWidth);
      final size = painter.size;
      painter.dispose();
      return size;
    }

    // Bold is the widest, so the size and the tallest label never depend on
    // which tab is selected.
    final bold = style(selected: true);
    final longest = [
      for (final word in labels.expand((label) => label.split(' ')))
        measure(word, bold, double.infinity).width,
    ].reduce(math.max);
    final size = longest > width
        ? (bold.fontSize! * width / longest * 10).floorToDouble() / 10
        : bold.fontSize!;
    double heightOf(String label, {required bool selected}) =>
        measure(label, style(selected: selected, size: size), width).height;
    final tallest = [
      for (final label in labels) heightOf(label, selected: true),
    ].reduce(math.max);
    return _LabelFit._(size, [
      for (final (index, label) in labels.indexed)
        math.max(
          0,
          tallest - heightOf(label, selected: index == selectedIndex),
        ),
    ]);
  }

  final double fontSize;
  final List<double> _room;

  double roomUnder(int index) => _room[index];
}
