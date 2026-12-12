import 'package:flex_color_scheme/flex_color_scheme.dart';
import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Available color scheme choices for the app theme.
enum AppColorScheme { blue, green, purple, red, orange, indigo }

/// Helper that maps [AppColorScheme] to [FlexScheme] values and builds
/// [ThemeData] instances via `flex_color_scheme`.
class FlexThemeConfig {
  FlexThemeConfig._();

  static const ThemeMode defaultThemeMode = ThemeMode.system;
  static const AppColorScheme defaultColorScheme = AppColorScheme.blue;

  static FlexScheme _toFlex(AppColorScheme scheme) {
    return switch (scheme) {
      AppColorScheme.blue => FlexScheme.blue,
      AppColorScheme.green => FlexScheme.green,
      AppColorScheme.purple => FlexScheme.purpleBrown,
      AppColorScheme.red => FlexScheme.red,
      AppColorScheme.orange => FlexScheme.mango,
      AppColorScheme.indigo => FlexScheme.indigo,
    };
  }

  /// Builds a light [ThemeData] for the given colour scheme.
  static ThemeData light(AppColorScheme scheme) {
    return withComponentThemes(
      FlexThemeData.light(
        scheme: _toFlex(scheme),
        useMaterial3: true,
        appBarStyle: FlexAppBarStyle.surface,
      ),
    );
  }

  /// Builds a dark [ThemeData] for the given colour scheme.
  static ThemeData dark(AppColorScheme scheme) {
    return withComponentThemes(
      FlexThemeData.dark(
        scheme: _toFlex(scheme),
        useMaterial3: true,
        appBarStyle: FlexAppBarStyle.surface,
      ),
    );
  }

  /// The shared component look (UI/UX spec 1.3) on top of [base]. Colours
  /// are untouched: everything reads [ThemeData.colorScheme] roles, so the
  /// FlexScheme palette (and dark mode) stays exactly as it is.
  static ThemeData withComponentThemes(ThemeData base) {
    final colors = base.colorScheme;
    final fieldShape = RoundedRectangleBorder(
      borderRadius: AppRadii.fieldRadius,
    );
    OutlineInputBorder outline(Color color, [double width = 1]) =>
        OutlineInputBorder(
          borderRadius: AppRadii.fieldRadius,
          borderSide: BorderSide(color: color, width: width),
        );
    return base.copyWith(
      cardTheme: CardThemeData(
        elevation: 0,
        color: colors.surfaceContainer,
        surfaceTintColor: Colors.transparent,
        shadowColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: AppRadii.cardRadius),
      ),
      // Outlined fields; the border is `outline` (>= 3:1), never lighter.
      inputDecorationTheme: InputDecorationTheme(
        border: outline(colors.outline),
        enabledBorder: outline(colors.outline),
        focusedBorder: outline(colors.primary, 2),
        errorBorder: outline(colors.error),
        focusedErrorBorder: outline(colors.error, 2),
        disabledBorder: outline(colors.outline.withValues(alpha: 0.38)),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size(48, 48),
          shape: fieldShape,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(48, 48),
          shape: fieldShape,
        ),
      ),
      chipTheme: base.chipTheme.copyWith(shape: const StadiumBorder()),
      bottomSheetTheme: base.bottomSheetTheme.copyWith(
        shape: const RoundedRectangleBorder(borderRadius: AppRadii.sheetRadius),
        backgroundColor: colors.surface,
        surfaceTintColor: Colors.transparent,
      ),
      dialogTheme: base.dialogTheme.copyWith(
        shape: RoundedRectangleBorder(borderRadius: AppRadii.heroRadius),
      ),
      snackBarTheme: base.snackBarTheme.copyWith(
        behavior: SnackBarBehavior.floating,
      ),
      // No scroll-under tint (UIUX P13).
      appBarTheme: base.appBarTheme.copyWith(
        backgroundColor: colors.surface,
        surfaceTintColor: Colors.transparent,
        scrolledUnderElevation: 0,
        elevation: 0,
      ),
      navigationBarTheme: base.navigationBarTheme.copyWith(
        backgroundColor: Colors.transparent,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        height: AppLayout.navHeight,
        indicatorColor: colors.secondaryContainer,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        iconTheme: WidgetStateProperty.resolveWith(
          (states) => IconThemeData(
            size: 22,
            color: states.contains(WidgetState.selected)
                ? colors.onSecondaryContainer
                : colors.onSurfaceVariant,
          ),
        ),
        labelTextStyle: WidgetStateProperty.resolveWith(
          (states) => TextStyle(
            fontSize: 10.5,
            fontWeight: states.contains(WidgetState.selected)
                ? FontWeight.w700
                : FontWeight.w600,
            color: states.contains(WidgetState.selected)
                ? colors.onSurface
                : colors.onSurfaceVariant,
          ),
        ),
      ),
    );
  }
}
