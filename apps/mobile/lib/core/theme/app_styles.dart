import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:mobile/core/theme/brand_typography.dart';

/// The spacing scale (UI/UX spec 1.3, 1.5; UIUX-P4 P5): 4, 8, 12, 16, 24
/// and 32. New layout uses only those; 20 and 28 remain for the tiles that
/// were built on them, and 48 is the minimum tap target.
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

  /// Form fields and the search field (UIUX-P5: 14).
  static const double field = 14.0;

  /// Icon tiles and inner callouts (same as [medium]).
  static const double tile = 12.0;

  /// Cards: KPI, grouped lists, form sections (UIUX-P5: 16, hairline).
  static const double card = 16.0;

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

/// The one card surface (UIUX-P5): the page's own colour inside a hairline,
/// like the flat lists of Stripe, Square and Mercury. Dark lifts the card
/// one tonal step instead, where a hairline alone is too faint.
class AppSurfaces {
  AppSurfaces._();

  static Color cardFill(ColorScheme colors) =>
      colors.brightness == Brightness.dark
      ? colors.surfaceContainerLow
      : colors.surface;

  static BorderSide hairline(ColorScheme colors) =>
      BorderSide(color: colors.outlineVariant);

  static BoxDecoration card(ColorScheme colors, {bool pressed = false}) =>
      BoxDecoration(
        color: pressed ? colors.surfaceContainer : cardFill(colors),
        borderRadius: AppRadii.cardRadius,
        border: Border.fromBorderSide(hairline(colors)),
      );

  static ShapeBorder cardShape(ColorScheme colors) => RoundedRectangleBorder(
    borderRadius: AppRadii.cardRadius,
    side: hairline(colors),
  );
}

/// Control heights (UIUX-P5): one primary button and one field height.
class AppSizes {
  AppSizes._();

  /// The primary action and every form field.
  static const double control = 56.0;

  /// Secondary buttons, chips rows and search.
  static const double controlSmall = 48.0;

  /// The leading avatar or icon tile of a row.
  static const double avatar = 40.0;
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

/// Motion (spec 1.5, C4; UIUX-P4 P6): motion explains where something came
/// from, it never decorates. Nothing animates longer than 300 ms, and
/// nothing animates when the platform asks for reduced motion.
class AppMotion {
  AppMotion._();
  static const Duration durationFast = Duration(milliseconds: 150);
  static const Duration durationStandard = Duration(milliseconds: 250);

  /// Page and container transitions (UIUX-P4): the longest motion allowed.
  static const Duration durationPage = Duration(milliseconds: 300);

  static const Curve enterCurve = Curves.easeOutCubic;
  static const Curve transitionCurve = Curves.easeInOutQuart;

  /// Material's standard easing, for anything that moves on screen.
  static const Curve standard = Cubic(0.2, 0, 0, 1);

  /// Entering the screen: fast at first, then settling.
  static const Curve decelerate = Cubic(0, 0, 0, 1);

  /// Leaving the screen: slow at first, then gone.
  static const Curve accelerate = Cubic(0.3, 0, 1, 1);

  /// Whether the platform asked for reduced motion.
  static bool reduced(BuildContext context) =>
      MediaQuery.maybeDisableAnimationsOf(context) ?? false;

  /// [duration], or zero when animations are disabled (reduce motion).
  static Duration of(BuildContext context, Duration duration) =>
      reduced(context) ? Duration.zero : duration;
}

/// How wide the window is (RON-382). Only the width counts, never the
/// device: a tablet in split screen can be compact, a phone on its side
/// medium. Inside a pane of a list and its record it is the pane's width.
enum AppWidthClass {
  /// Under 600: a phone. One screen at a time over the bottom bar.
  compact,

  /// 600 to 839: the side rail, one centred screen at a time.
  medium,

  /// 840 and up: the side rail, and a list beside its open record.
  expanded;

  static const double mediumFrom = 600;
  static const double expandedFrom = 840;

  static AppWidthClass forWidth(double width) => width >= expandedFrom
      ? expanded
      : width >= mediumFrom
      ? medium
      : compact;

  static AppWidthClass of(BuildContext context) =>
      forWidth(MediaQuery.sizeOf(context).width);
}

/// Layout constants of the shell (spec 2.1).
class AppLayout {
  AppLayout._();

  /// The widest a form or a reading page gets (RON-382).
  static const double contentWidth = 720.0;

  /// The list beside its open record, and the side rail (RON-382).
  static const double listPaneWidth = 360.0;
  static const double navRailWidth = 96.0;

  /// A form with its summary beside it in an expanded window (RON-378).
  static const double formWithPanelWidth = contentWidth + listPaneWidth;

  /// The floating navigation pill's height, and at large text (> 1.3x).
  static const double navHeight = 68.0;
  static const double navHeightLargeText = 76.0;

  /// Side margin and the gap under the pill (plus the safe-area inset).
  static const double navSideMargin = 16.0;
  static const double navBottomGap = 22.0;

  /// Bottom padding a scroll view needs so its last row clears the pill
  /// when the body runs under it.
  static const double navClearance = 118.0;

  /// [base] plus what the floating pill covers. The shell's body runs under
  /// the pill and reports that height as bottom padding; elsewhere it is 0.
  static EdgeInsets scrollPadding(BuildContext context, EdgeInsets base) =>
      base.copyWith(bottom: base.bottom + MediaQuery.paddingOf(context).bottom);

  /// [navClearance], or more when the pill plus the safe area is taller.
  static double clearance(BuildContext context) => math.max(
    navClearance,
    MediaQuery.paddingOf(context).bottom + AppSpacing.s16,
  );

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

  /// One per tab root: 28, Parkinsans Bold, sentence case (BRAND-1).
  static TextStyle screenTitle(ThemeData theme) =>
      BrandFonts.headingStyle(theme.textTheme.headlineMedium).copyWith(
        fontSize: 28,
        letterSpacing: -0.56,
        height: 1.15,
        color: theme.colorScheme.onSurface,
      );

  /// Kept for callers: the whole title is bold since BRAND-1, so the
  /// emphasised word no longer differs.
  static const FontWeight screenTitleEmphasis = FontWeight.w700;

  /// The app bar title on sub-screens: 20, Parkinsans Bold (Heading 3).
  static TextStyle subScreenTitle(ThemeData theme) => BrandFonts.headingStyle(
    theme.textTheme.titleLarge,
  ).copyWith(fontSize: 20);

  /// Above a card group: 19, Parkinsans Bold.
  static TextStyle sectionTitle(ThemeData theme) => BrandFonts.headingStyle(
    theme.textTheme.titleLarge,
  ).copyWith(fontSize: 19);

  /// List row titles: 16 / 600.
  static TextStyle rowTitle(ThemeData theme) =>
      (theme.textTheme.titleMedium ?? const TextStyle()).copyWith(
        fontSize: 16,
        fontWeight: FontWeight.w600,
      );

  /// The heading of a signed-out or task screen (UIUX-P5): 30, Parkinsans
  /// Bold, left-aligned, one line of subtitle under it.
  static TextStyle pageHeading(ThemeData theme) =>
      BrandFonts.headingStyle(theme.textTheme.headlineMedium).copyWith(
        fontSize: 30,
        letterSpacing: -0.6,
        height: 1.15,
        color: theme.colorScheme.onSurface,
      );

  /// A group label above a card (UIUX-P5): 14 / 600, muted, sentence case.
  static TextStyle groupLabel(ThemeData theme) =>
      (theme.textTheme.titleSmall ?? const TextStyle()).copyWith(
        fontSize: 14,
        fontWeight: FontWeight.w600,
        color: theme.colorScheme.onSurfaceVariant,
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

  /// Money: hero 44 / 700 (UIUX-P5), KPI 22 / 700, row 16 / 700, all Inter with
  /// tabular figures (never the heading face).
  static TextStyle moneyHero(ThemeData theme) => _money(theme, 44);
  static TextStyle moneyKpi(ThemeData theme) => _money(theme, 22);
  static TextStyle moneyRow(ThemeData theme) => _money(theme, 16);

  static TextStyle _money(ThemeData theme, double size) =>
      (theme.textTheme.titleLarge ?? const TextStyle()).copyWith(
        fontFamily: BrandFonts.body,
        fontFamilyFallback: const [],
        fontSize: size,
        fontWeight: FontWeight.w700,
        fontFeatures: _tabular,
        color: theme.colorScheme.onSurface,
      );
}
