import 'package:flex_color_scheme/flex_color_scheme.dart';
import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_page_transitions.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/core/theme/brand_typography.dart';

/// Available color scheme choices for the app theme.
/// [brand] is the invoices.ph palette (BRAND-1) and the default.
enum AppColorScheme { brand, blue, green, purple, red, orange, indigo }

/// Helper that maps [AppColorScheme] to [FlexScheme] values and builds
/// [ThemeData] instances via `flex_color_scheme`.
class FlexThemeConfig {
  FlexThemeConfig._();

  static const ThemeMode defaultThemeMode = ThemeMode.dark;
  static const AppColorScheme defaultColorScheme = AppColorScheme.brand;

  static FlexScheme _toFlex(AppColorScheme scheme) {
    return switch (scheme) {
      // Never asked for: brand passes its own ColorScheme.
      AppColorScheme.brand => FlexScheme.green,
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
    final theme = withComponentThemes(
      _withBrandType(
        FlexThemeData.light(
          scheme: scheme == AppColorScheme.brand ? null : _toFlex(scheme),
          // Explicit, so no flex blending shifts a brand value.
          colorScheme: scheme == AppColorScheme.brand
              ? BrandColors.light
              : null,
          useMaterial3: true,
          appBarStyle: FlexAppBarStyle.surface,
          fontFamily: BrandFonts.body,
        ),
      ),
    );
    return scheme == AppColorScheme.brand ? _brandAccents(theme) : theme;
  }

  /// Builds a dark [ThemeData] for the given colour scheme.
  static ThemeData dark(AppColorScheme scheme) {
    final theme = withComponentThemes(
      _withBrandType(
        FlexThemeData.dark(
          scheme: scheme == AppColorScheme.brand ? null : _toFlex(scheme),
          colorScheme: scheme == AppColorScheme.brand ? BrandColors.dark : null,
          // Flex's dark scaffold is surfaceContainerLowest; the brand's is
          // its surface (near-black).
          scaffoldBackground: scheme == AppColorScheme.brand
              ? BrandColors.dark.surface
              : null,
          useMaterial3: true,
          appBarStyle: FlexAppBarStyle.surface,
          fontFamily: BrandFonts.body,
        ),
      ),
    );
    return scheme == AppColorScheme.brand ? _brandAccents(theme) : theme;
  }

  /// The entry screens' theme: the brand's dark theme on
  /// [BrandColors.night], with green toggles, mint links and see-through
  /// pages, so the glow behind them shows.
  static ThemeData night() {
    final colors = BrandColors.night;
    final mint = colors.primaryFixedDim;
    final base = _brandAccents(
      withComponentThemes(
        _withBrandType(
          FlexThemeData.dark(
            colorScheme: colors,
            scaffoldBackground: colors.surface,
            useMaterial3: true,
            appBarStyle: FlexAppBarStyle.surface,
            fontFamily: BrandFonts.body,
          ),
        ),
      ),
    );
    WidgetStateProperty<Color?> selected(Color color) =>
        WidgetStateProperty.resolveWith(
          (states) =>
              states.contains(WidgetState.selected) &&
                  !states.contains(WidgetState.disabled)
              ? color
              : null,
        );
    return base.copyWith(
      scaffoldBackgroundColor: Colors.transparent,
      appBarTheme: base.appBarTheme.copyWith(
        backgroundColor: Colors.transparent,
      ),
      checkboxTheme: base.checkboxTheme.copyWith(
        fillColor: selected(colors.primary),
        checkColor: WidgetStatePropertyAll(colors.onPrimary),
      ),
      radioTheme: base.radioTheme.copyWith(fillColor: selected(mint)),
      progressIndicatorTheme: base.progressIndicatorTheme.copyWith(color: mint),
      chipTheme: base.chipTheme.copyWith(
        selectedColor: colors.primaryContainer,
        checkmarkColor: mint,
      ),
      textButtonTheme: TextButtonThemeData(
        style: ButtonStyle(
          foregroundColor: WidgetStateProperty.resolveWith(
            (states) => states.contains(WidgetState.disabled)
                ? colors.onSurfaceVariant
                : mint,
          ),
        ).merge(base.textButtonTheme.style),
      ),
      switchTheme: base.switchTheme.copyWith(
        trackColor: WidgetStateProperty.resolveWith(
          (states) =>
              states.contains(WidgetState.selected) ? colors.primary : null,
        ),
        thumbColor: WidgetStateProperty.resolveWith(
          (states) =>
              states.contains(WidgetState.selected) ? colors.onPrimary : null,
        ),
      ),
      inputDecorationTheme: base.inputDecorationTheme.copyWith(
        focusedBorder: OutlineInputBorder(
          borderRadius: AppRadii.fieldRadius,
          borderSide: BorderSide(color: mint, width: 2),
        ),
        floatingLabelBehavior: FloatingLabelBehavior.always,
        // 48 dp boxes, so the whole screen fits a phone.
        contentPadding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: 13,
        ),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: colors.primary,
        foregroundColor: colors.onPrimary,
        shape: const CircleBorder(),
      ),
    );
  }

  /// The brand keeps green for the hero, the primary (filled) buttons and
  /// the active tab. Everything Material would paint with `primary` besides
  /// those reads neutral ink here; the other schemes are untouched.
  static ThemeData _brandAccents(ThemeData base) {
    final colors = base.colorScheme;
    final ink = colors.onSurface;
    final muted = colors.onSurfaceVariant;
    final dark = colors.brightness == Brightness.dark;
    Color? selected(Set<WidgetState> states, Color color) =>
        states.contains(WidgetState.selected) &&
            !states.contains(WidgetState.disabled)
        ? color
        : null;
    final toggleFill = WidgetStateProperty.resolveWith(
      (states) => selected(states, ink),
    );
    final buttonInk = ButtonStyle(
      foregroundColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.disabled) ? muted : ink,
      ),
      iconColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.disabled) ? muted : ink,
      ),
    );
    final navigation = base.navigationBarTheme;
    return base.copyWith(
      textButtonTheme: TextButtonThemeData(
        style: buttonInk.merge(base.textButtonTheme.style),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: buttonInk.merge(base.outlinedButtonTheme.style),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(style: buttonInk),
      inputDecorationTheme: base.inputDecorationTheme.copyWith(
        focusedBorder: OutlineInputBorder(
          borderRadius: AppRadii.fieldRadius,
          borderSide: BorderSide(color: ink, width: 2),
        ),
        floatingLabelStyle: WidgetStateTextStyle.resolveWith(
          (states) => TextStyle(
            color: states.contains(WidgetState.error)
                ? colors.error
                : states.contains(WidgetState.focused)
                ? ink
                : muted,
          ),
        ),
      ),
      textSelectionTheme: TextSelectionThemeData(
        cursorColor: ink,
        selectionColor: ink.withValues(alpha: 0.2),
        selectionHandleColor: ink,
      ),
      listTileTheme: base.listTileTheme.copyWith(selectedColor: ink),
      expansionTileTheme: base.expansionTileTheme.copyWith(
        textColor: ink,
        iconColor: ink,
      ),
      progressIndicatorTheme: base.progressIndicatorTheme.copyWith(
        color: muted,
        linearTrackColor: colors.surfaceContainerHigh,
      ),
      checkboxTheme: base.checkboxTheme.copyWith(
        fillColor: toggleFill,
        checkColor: WidgetStatePropertyAll(colors.surface),
      ),
      radioTheme: base.radioTheme.copyWith(fillColor: toggleFill),
      switchTheme: base.switchTheme.copyWith(
        trackColor: toggleFill,
        thumbColor: WidgetStateProperty.resolveWith(
          (states) => selected(states, colors.surface),
        ),
      ),
      datePickerTheme: base.datePickerTheme.copyWith(
        dayBackgroundColor: toggleFill,
        dayForegroundColor: WidgetStateProperty.resolveWith(
          (states) => selected(states, colors.surface),
        ),
        yearBackgroundColor: toggleFill,
        yearForegroundColor: WidgetStateProperty.resolveWith(
          (states) => selected(states, colors.surface),
        ),
        todayBackgroundColor: WidgetStateProperty.resolveWith(
          (states) => selected(states, ink) ?? Colors.transparent,
        ),
        todayForegroundColor: WidgetStateProperty.resolveWith(
          (states) => selected(states, colors.surface) ?? ink,
        ),
        todayBorder: BorderSide(color: ink),
        rangeSelectionBackgroundColor: colors.surfaceContainerHighest,
      ),
      navigationBarTheme: navigation.copyWith(
        // A light tint of the accent: enough to mark the tab, never a wash.
        indicatorColor: colors.primary.withValues(alpha: dark ? 0.18 : 0.14),
        iconTheme: WidgetStateProperty.resolveWith(
          (states) => IconThemeData(
            size: 22,
            color: states.contains(WidgetState.selected)
                ? colors.primary
                : muted,
          ),
        ),
      ),
    );
  }

  /// Inter everywhere, Parkinsans Bold headings, on the brand scale.
  static ThemeData _withBrandType(ThemeData base) => base.copyWith(
    textTheme: BrandFonts.textTheme(base.textTheme),
    primaryTextTheme: BrandFonts.textTheme(base.primaryTextTheme),
  );

  /// The shared component look (UI/UX spec 1.3) on top of [base]. Colours
  /// are untouched: everything reads [ThemeData.colorScheme] roles, so the
  /// FlexScheme palette (and dark mode) stays exactly as it is.
  static ThemeData withComponentThemes(ThemeData base) {
    final colors = base.colorScheme;
    // UIUX-P5: every button is a pill (Wise, Cash App, Square).
    const buttonShape = StadiumBorder();
    final buttonText = base.textTheme.labelLarge?.copyWith(
      fontSize: 15,
      fontWeight: FontWeight.w600,
    );
    OutlineInputBorder outline(Color color, [double width = 1]) =>
        OutlineInputBorder(
          borderRadius: AppRadii.fieldRadius,
          borderSide: BorderSide(color: color, width: width),
        );
    return base.copyWith(
      // UIUX-P4 (P6): shared axis into a screen, none with reduced motion.
      pageTransitionsTheme: AppPageTransitions.theme,
      // UIUX-P5: the page's colour inside a hairline, never a grey slab.
      cardTheme: CardThemeData(
        elevation: 0,
        margin: EdgeInsets.zero,
        color: AppSurfaces.cardFill(colors),
        surfaceTintColor: Colors.transparent,
        shadowColor: Colors.transparent,
        shape: AppSurfaces.cardShape(colors),
      ),
      // Outlined fields; the border is `outline` (>= 3:1), never lighter.
      inputDecorationTheme: InputDecorationTheme(
        border: outline(colors.outline),
        enabledBorder: outline(colors.outline),
        focusedBorder: outline(colors.primary, 2),
        errorBorder: outline(colors.error),
        focusedErrorBorder: outline(colors.error, 2),
        disabledBorder: outline(colors.outline.withValues(alpha: 0.38)),
        // Solid, so helper text stays readable in Dark (UX-026, UX-014).
        helperStyle: TextStyle(color: colors.onSurfaceVariant, fontSize: 13),
        helperMaxLines: 3,
        // UIUX-P5: 56 dp fields with room around the text.
        contentPadding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: 17,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          minimumSize: const Size(48, 48),
          shape: buttonShape,
          textStyle: buttonText,
        ),
      ),
      dividerTheme: DividerThemeData(
        color: colors.outlineVariant,
        thickness: 1,
        space: 1,
      ),
      listTileTheme: base.listTileTheme.copyWith(
        iconColor: colors.onSurfaceVariant,
        minVerticalPadding: 10,
      ),
      filledButtonTheme: FilledButtonThemeData(
        // A disabled action stays readable: neutral grey, solid ink
        // (UX-026).
        style: FilledButton.styleFrom(
          minimumSize: const Size(48, 48),
          shape: buttonShape,
          textStyle: buttonText,
          disabledBackgroundColor: colors.surfaceContainerHighest,
          disabledForegroundColor: colors.onSurfaceVariant,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style:
            OutlinedButton.styleFrom(
              minimumSize: const Size(48, 48),
              shape: buttonShape,
              textStyle: buttonText,
              disabledForegroundColor: colors.onSurfaceVariant,
            ).copyWith(
              side: WidgetStateProperty.resolveWith(
                (states) => states.contains(WidgetState.disabled)
                    ? BorderSide(color: colors.outline)
                    : null,
              ),
            ),
      ),
      chipTheme: base.chipTheme.copyWith(shape: const StadiumBorder()),
      // Rounded and bordered, so a menu stands off the card under it
      // (UX-022).
      popupMenuTheme: base.popupMenuTheme.copyWith(
        shape: RoundedRectangleBorder(
          borderRadius: AppRadii.fieldRadius,
          side: BorderSide(color: colors.outlineVariant),
        ),
        color: colors.brightness == Brightness.dark
            ? colors.surfaceContainerHigh
            : colors.surface,
        surfaceTintColor: Colors.transparent,
        elevation: colors.brightness == Brightness.dark ? 6 : 3,
        menuPadding: const EdgeInsets.symmetric(vertical: 8),
      ),
      bottomSheetTheme: base.bottomSheetTheme.copyWith(
        shape: const RoundedRectangleBorder(borderRadius: AppRadii.sheetRadius),
        // UX-004: in Dark a sheet is one step above the page.
        backgroundColor: colors.brightness == Brightness.dark
            ? colors.surfaceContainerLow
            : colors.surface,
        surfaceTintColor: Colors.transparent,
      ),
      dialogTheme: base.dialogTheme.copyWith(
        shape: RoundedRectangleBorder(borderRadius: AppRadii.heroRadius),
        // UX-audit: in Dark a dialog is lifted off the page it covers.
        backgroundColor: colors.brightness == Brightness.dark
            ? colors.surfaceContainerHigh
            : colors.surface,
        surfaceTintColor: Colors.transparent,
        // UIUX-P4 (P5): the question in the heading face, the facts in body.
        titleTextStyle: AppTypography.subScreenTitle(
          base,
        ).copyWith(color: colors.onSurface),
        contentTextStyle: base.textTheme.bodyMedium?.copyWith(
          color: colors.onSurfaceVariant,
        ),
        actionsPadding: const EdgeInsets.fromLTRB(
          AppSpacing.s16,
          0,
          AppSpacing.s16,
          AppSpacing.s16,
        ),
      ),
      // UIUX-P4 (P5): one result message everywhere, floating above the
      // navigation pill, on the inverse surface so it reads in both themes.
      snackBarTheme: base.snackBarTheme.copyWith(
        behavior: SnackBarBehavior.floating,
        elevation: 0,
        backgroundColor: colors.inverseSurface,
        contentTextStyle: base.textTheme.bodyMedium?.copyWith(
          color: colors.onInverseSurface,
        ),
        actionTextColor: colors.inversePrimary,
        closeIconColor: colors.onInverseSurface,
        insetPadding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s8,
        ),
        shape: RoundedRectangleBorder(borderRadius: AppRadii.fieldRadius),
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
