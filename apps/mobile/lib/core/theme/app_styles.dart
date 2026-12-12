import 'package:flutter/material.dart';

/// The 8-point spacing scale (UI/UX spec 1.3, 1.5). 12 and 20 are half
/// steps for tile padding only.
class AppSpacing {
  AppSpacing._();
  static const double s4 = 4.0;
  static const double s8 = 8.0;
  static const double s12 = 12.0;
  static const double s16 = 16.0;
  static const double s20 = 20.0;
  static const double s24 = 24.0;
  static const double s28 = 28.0;
  static const double s32 = 32.0;
  static const double s48 = 48.0;
}

class AppRadii {
  AppRadii._();
  static const double small = 8.0;
  static const double medium = 12.0;
  static const double pill = 24.0;
  static const double circle = 999.0;

  /// Form fields and the search field.
  static const double field = 16.0;

  /// Icon tiles and inner callouts (same as [medium]).
  static const double tile = 12.0;

  /// Soft cards: KPI, grouped lists, form sections.
  static const double card = 22.0;

  /// The one hero card on a tab root.
  static const double hero = 24.0;

  /// Bottom sheets (top corners).
  static const double sheet = 28.0;

  /// The floating bottom navigation pill.
  static const double nav = 34.0;

  static final BorderRadius smallRadius = BorderRadius.circular(small);
  static final BorderRadius mediumRadius = BorderRadius.circular(medium);
  static final BorderRadius pillRadius = BorderRadius.circular(pill);
  static final BorderRadius fieldRadius = BorderRadius.circular(field);
  static final BorderRadius tileRadius = BorderRadius.circular(tile);
  static final BorderRadius cardRadius = BorderRadius.circular(card);
  static final BorderRadius heroRadius = BorderRadius.circular(hero);
  static final BorderRadius navRadius = BorderRadius.circular(nav);
  static const BorderRadius sheetRadius = BorderRadius.vertical(
    top: Radius.circular(sheet),
  );
}

class AppShadows {
  AppShadows._();

  static BoxShadow subtle(ColorScheme colorScheme) {
    return BoxShadow(
      offset: const Offset(0, 2),
      blurRadius: 20,
      color: colorScheme.shadow.withValues(alpha: 0.06),
    );
  }
}

/// Motion (spec 1.5, C4): nothing new animates longer than 250 ms, and
/// nothing animates when the platform asks for reduced motion.
class AppMotion {
  AppMotion._();
  static const Duration durationFast = Duration(milliseconds: 150);
  static const Duration durationStandard = Duration(milliseconds: 250);
  static const Curve enterCurve = Curves.easeOutCubic;
  static const Curve transitionCurve = Curves.easeInOutQuart;

  /// [duration], or zero when animations are disabled (reduce motion).
  static Duration of(BuildContext context, Duration duration) =>
      MediaQuery.maybeDisableAnimationsOf(context) ?? false
      ? Duration.zero
      : duration;
}

/// Layout constants of the shell (spec 2.1).
class AppLayout {
  AppLayout._();

  /// The floating navigation pill's height, and at large text (> 1.3x).
  static const double navHeight = 68.0;
  static const double navHeightLargeText = 76.0;

  /// Side margin and the gap under the pill (plus the safe-area inset).
  static const double navSideMargin = 16.0;
  static const double navBottomGap = 22.0;

  /// Bottom padding a scroll view needs so its last row clears the pill
  /// when the body runs under it.
  static const double navClearance = 118.0;

  /// The single switch for the frosted (blurred, translucent) pill. Off
  /// gives the opaque surfaceContainer fallback everywhere; high contrast
  /// always gets the fallback.
  static const bool frostedNav = true;
}

/// The type scale (spec 1.4). Sizes and weights only; colours come from
/// the theme's ColorScheme roles.
class AppTypography {
  AppTypography._();

  static const _tabular = [FontFeature.tabularFigures()];

  /// One per tab root: 28 / 400, tight tracking.
  static TextStyle screenTitle(ThemeData theme) =>
      (theme.textTheme.headlineMedium ?? const TextStyle()).copyWith(
        fontSize: 28,
        fontWeight: FontWeight.w400,
        letterSpacing: -0.56,
        height: 1.15,
        color: theme.colorScheme.onSurface,
      );

  /// The emphasised word of a screen title ("Invoice **dashboard**").
  static const FontWeight screenTitleEmphasis = FontWeight.w700;

  /// The app bar title on sub-screens: 20 / 600.
  static TextStyle subScreenTitle(ThemeData theme) =>
      (theme.textTheme.titleLarge ?? const TextStyle()).copyWith(
        fontSize: 20,
        fontWeight: FontWeight.w600,
      );

  /// Above a card group: 19 / 700.
  static TextStyle sectionTitle(ThemeData theme) =>
      (theme.textTheme.titleLarge ?? const TextStyle()).copyWith(
        fontSize: 19,
        fontWeight: FontWeight.w700,
      );

  /// List row titles: 16 / 600.
  static TextStyle rowTitle(ThemeData theme) =>
      (theme.textTheme.titleMedium ?? const TextStyle()).copyWith(
        fontSize: 16,
        fontWeight: FontWeight.w600,
      );

  /// Helper and muted lines: 13 / 400, onSurfaceVariant.
  static TextStyle helper(ThemeData theme) =>
      (theme.textTheme.bodySmall ?? const TextStyle()).copyWith(
        fontSize: 13,
        color: theme.colorScheme.onSurfaceVariant,
      );

  /// Kickers ("NET INVOICED"): 11 / 650, +0.06 em. Callers upper-case.
  static TextStyle kicker(ThemeData theme) =>
      (theme.textTheme.labelSmall ?? const TextStyle()).copyWith(
        fontSize: 11,
        fontWeight: FontWeight.w600,
        letterSpacing: 0.66,
        color: theme.colorScheme.onSurfaceVariant,
      );

  /// Money: hero 38 / 700, KPI 22 / 700, row 16 / 700, all tabular.
  static TextStyle moneyHero(ThemeData theme) => _money(theme, 38);
  static TextStyle moneyKpi(ThemeData theme) => _money(theme, 22);
  static TextStyle moneyRow(ThemeData theme) => _money(theme, 16);

  static TextStyle _money(ThemeData theme, double size) =>
      (theme.textTheme.titleLarge ?? const TextStyle()).copyWith(
        fontSize: size,
        fontWeight: FontWeight.w700,
        fontFeatures: _tabular,
        color: theme.colorScheme.onSurface,
      );
}
