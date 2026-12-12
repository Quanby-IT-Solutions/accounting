import 'package:flutter/material.dart';

/// The invoices.ph palette (BRAND-1, brand guidelines 04). This is the only
/// file in `lib/` that names a colour value: everything else reads a
/// [ColorScheme] role from the theme.
class BrandColors {
  BrandColors._();

  /// Primary. Logo, headlines, dark backgrounds.
  static const Color forest = Color(0xFF0B3C2F);

  /// Accent, for graphics and large text only: 3.0:1 on white. Never put
  /// white text on it, and never use it for small text.
  static const Color verifiedGreen = Color(0xFF0FAA68);

  /// Soft backgrounds and panels; the icon on dark.
  static const Color mint = Color(0xFFEAFBF1);

  /// Body text and dark backgrounds.
  static const Color nearBlack = Color(0xFF0A1F19);

  /// Dark backgrounds only.
  static const Color signalMint = Color(0xFF3EDC99);

  static const Color white = Color(0xFFFFFFFF);

  /// The explicit light scheme. Neutrals are mint tints (surfaces) and
  /// green-greys (outline, muted text); the error colours are Material's.
  static const ColorScheme light = ColorScheme(
    brightness: Brightness.light,
    primary: forest,
    onPrimary: white,
    primaryContainer: mint,
    onPrimaryContainer: forest,
    secondary: verifiedGreen,
    onSecondary: nearBlack,
    secondaryContainer: mint,
    onSecondaryContainer: forest,
    tertiary: verifiedGreen,
    onTertiary: nearBlack,
    tertiaryContainer: mint,
    onTertiaryContainer: forest,
    error: Color(0xFFBA1A1A),
    onError: white,
    errorContainer: Color(0xFFFFDAD6),
    onErrorContainer: Color(0xFF410002),
    surface: white,
    onSurface: nearBlack,
    surfaceDim: Color(0xFFD7EDE0),
    surfaceBright: white,
    surfaceContainerLowest: white,
    surfaceContainerLow: Color(0xFFF8FEFA),
    surfaceContainer: Color(0xFFF3FCF7),
    surfaceContainerHigh: mint,
    surfaceContainerHighest: Color(0xFFE1F6E9),
    onSurfaceVariant: Color(0xFF3F5A50),
    outline: Color(0xFF647D72),
    outlineVariant: Color(0xFFC6DDD0),
    shadow: Color(0xFF000000),
    scrim: Color(0xFF000000),
    inverseSurface: nearBlack,
    onInverseSurface: mint,
    inversePrimary: signalMint,
    surfaceTint: forest,
  );

  /// The explicit dark scheme: near-black surface, stepped forest tones.
  static const ColorScheme dark = ColorScheme(
    brightness: Brightness.dark,
    primary: signalMint,
    onPrimary: nearBlack,
    primaryContainer: forest,
    onPrimaryContainer: mint,
    secondary: signalMint,
    onSecondary: nearBlack,
    secondaryContainer: forest,
    onSecondaryContainer: mint,
    tertiary: signalMint,
    onTertiary: nearBlack,
    tertiaryContainer: forest,
    onTertiaryContainer: mint,
    error: Color(0xFFFFB4AB),
    onError: Color(0xFF690005),
    errorContainer: Color(0xFF93000A),
    onErrorContainer: Color(0xFFFFDAD6),
    surface: nearBlack,
    onSurface: mint,
    surfaceDim: nearBlack,
    surfaceBright: Color(0xFF1E4A3C),
    surfaceContainerLowest: Color(0xFF07160F),
    surfaceContainerLow: Color(0xFF0D261F),
    surfaceContainer: Color(0xFF0F2D24),
    surfaceContainerHigh: Color(0xFF12362B),
    surfaceContainerHighest: Color(0xFF173F33),
    onSurfaceVariant: Color(0xFFA9C7B9),
    outline: Color(0xFF7C9A8C),
    outlineVariant: Color(0xFF2A4A3E),
    shadow: Color(0xFF000000),
    scrim: Color(0xFF000000),
    inverseSurface: mint,
    onInverseSurface: nearBlack,
    inversePrimary: forest,
    surfaceTint: signalMint,
  );
}
