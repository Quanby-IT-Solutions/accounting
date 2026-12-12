import 'package:flutter/material.dart';

/// The invoices.ph palette (BRAND-1, brand guidelines 04). This is the only
/// file in `lib/` that names a colour value: everything else reads a
/// [ColorScheme] role from the theme.
class BrandColors {
  BrandColors._();

  /// Primary. Logo, headlines, dark backgrounds.
  static const Color forest = Color(0xFF0B3C2F);

  /// The dark theme's accent: a toned sage, 7:1 on [charcoal].
  static const Color sage = Color(0xFF5BAE8A);

  /// The dark theme's canvas.
  static const Color charcoal = Color(0xFF0F1115);

  static const Color white = Color(0xFFFFFFFF);

  /// The explicit light scheme: crisp neutral greys on white, no green
  /// bias. Forest is the only accent (hero, primary buttons, tab indicator);
  /// the error colours are Material's.
  static const ColorScheme light = ColorScheme(
    brightness: Brightness.light,
    primary: forest,
    onPrimary: white,
    primaryContainer: Color(0xFFE5E7EB),
    onPrimaryContainer: Color(0xFF111827),
    secondary: Color(0xFF374151),
    onSecondary: white,
    secondaryContainer: Color(0xFFE5E7EB),
    onSecondaryContainer: Color(0xFF111827),
    tertiary: Color(0xFF374151),
    onTertiary: white,
    tertiaryContainer: Color(0xFFE5E7EB),
    onTertiaryContainer: Color(0xFF111827),
    error: Color(0xFFBA1A1A),
    onError: white,
    errorContainer: Color(0xFFFFDAD6),
    onErrorContainer: Color(0xFF410002),
    surface: white,
    onSurface: Color(0xFF111827),
    surfaceDim: Color(0xFFE1E3E7),
    surfaceBright: white,
    surfaceContainerLowest: white,
    surfaceContainerLow: Color(0xFFF9FAFB),
    surfaceContainer: Color(0xFFF4F5F7),
    surfaceContainerHigh: Color(0xFFECEEF1),
    surfaceContainerHighest: Color(0xFFE5E7EB),
    // 4.5:1 on every surface step (#6B7280 is only 4.4:1 on the cards).
    onSurfaceVariant: Color(0xFF4B5563),
    // Input borders: 3:1 on every surface (#9CA3AF is only 2.5:1 on white).
    outline: Color(0xFF6B7280),
    outlineVariant: Color(0xFFE5E7EB),
    shadow: Color(0xFF000000),
    scrim: Color(0xFF000000),
    inverseSurface: Color(0xFF1F2937),
    onInverseSurface: Color(0xFFF3F4F6),
    inversePrimary: Color(0xFFA7D3BC),
    surfaceTint: Color(0x00000000),
  );

  /// The explicit dark scheme: neutral charcoal, no green wash, a toned
  /// sage accent (never the signal mint).
  static const ColorScheme dark = ColorScheme(
    brightness: Brightness.dark,
    primary: sage,
    onPrimary: charcoal,
    primaryContainer: Color(0xFF2A2F38),
    onPrimaryContainer: Color(0xFFF3F4F6),
    secondary: Color(0xFFC4C9D0),
    onSecondary: Color(0xFF111827),
    secondaryContainer: Color(0xFF2A2F38),
    onSecondaryContainer: Color(0xFFF3F4F6),
    tertiary: Color(0xFFC4C9D0),
    onTertiary: Color(0xFF111827),
    tertiaryContainer: Color(0xFF2A2F38),
    onTertiaryContainer: Color(0xFFF3F4F6),
    error: Color(0xFFFFB4AB),
    onError: Color(0xFF690005),
    errorContainer: Color(0xFF93000A),
    onErrorContainer: Color(0xFFFFDAD6),
    surface: charcoal,
    onSurface: Color(0xFFF3F4F6),
    surfaceDim: charcoal,
    surfaceBright: Color(0xFF2A2F38),
    surfaceContainerLowest: Color(0xFF0B0D10),
    surfaceContainerLow: Color(0xFF14171B),
    surfaceContainer: Color(0xFF181B20),
    surfaceContainerHigh: Color(0xFF22262E),
    surfaceContainerHighest: Color(0xFF2A2F38),
    onSurfaceVariant: Color(0xFF9CA3AF),
    // Input borders: 3:1 on every surface (#3F4652 is under 2:1).
    outline: Color(0xFF747B89),
    outlineVariant: Color(0xFF2C313A),
    shadow: Color(0xFF000000),
    scrim: Color(0xFF000000),
    inverseSurface: Color(0xFFE5E7EB),
    onInverseSurface: Color(0xFF111827),
    inversePrimary: forest,
    surfaceTint: Color(0x00000000),
  );

  static bool isBrand(ColorScheme s) => s == light || s == dark;

  /// The colour of small accents (links, checks, focus rings): neutral ink
  /// in the brand schemes, where green is kept for the hero, the primary
  /// buttons and the active tab. The other schemes keep their primary.
  static Color accentInk(ColorScheme s) => isBrand(s) ? s.onSurface : s.primary;

  /// The hero card's fill and ink. Dark uses the deep forest: the sage
  /// primary glares on a card that large.
  static (Color fill, Color ink) hero(ColorScheme s) =>
      s == dark ? (s.inversePrimary, s.onSurface) : (s.primary, s.onPrimary);
}
