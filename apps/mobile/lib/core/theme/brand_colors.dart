import 'package:flutter/material.dart';

/// The hue of a status tint ([BrandColors.status]).
enum StatusHue { neutral, positive, info, caution, danger, accent }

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

  /// The launch screen's canvas: pure black behind the reversed logo, as on the
  /// web's loading screen.
  static const Color launchBlack = Color(0xFF000000);

  /// A QR code's modules: black on [white] in both themes, so any scanner
  /// reads it.
  static const Color qrInk = Color(0xFF000000);

  /// The printed invoice drawn in the template preview: black on [white] in
  /// both themes, the item table's heading and the draft watermark.
  static const Color paperInk = Color(0xFF000000);
  static const Color paperShade = Color(0xFFE5E5E5);
  static const Color paperMark = Color(0x2464748B);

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

  /// The night scheme of the entry screens (sign-in, account, help,
  /// onboarding, workspace and setup): a deep forest canvas and card,
  /// a solid green action (white on it is 5:1) and mint links
  /// ([ColorScheme.primaryFixedDim]).
  static final ColorScheme night = dark.copyWith(
    primary: const Color(0xFF167A52),
    onPrimary: white,
    primaryFixedDim: const Color(0xFF34D399),
    primaryContainer: const Color(0xFF113527),
    onPrimaryContainer: const Color(0xFFF2F7F5),
    secondaryContainer: const Color(0xFF113527),
    onSecondaryContainer: const Color(0xFFF2F7F5),
    inversePrimary: forest,
    surface: const Color(0xFF07130F),
    onSurface: const Color(0xFFF2F7F5),
    onSurfaceVariant: const Color(0xFFA3B8AF),
    surfaceContainerLowest: const Color(0xFF07130F),
    surfaceContainerLow: const Color(0xFF0E1C17),
    surfaceContainer: const Color(0xFF12231C),
    surfaceContainerHigh: const Color(0xFF172B23),
    surfaceContainerHighest: const Color(0xFF1E342B),
    outline: const Color(0xFF4F7A66),
    outlineVariant: const Color(0xFF1F3A2F),
  );

  /// The glow at the top of a night screen.
  static const Color nightGlow = Color(0xFF0D3B2B);

  static bool isBrand(ColorScheme s) => s == light || s == dark || s == night;

  /// The tinted fill and ink of a status (UIUX-P5): a soft wash and a dark
  /// ink of the same hue, each pair at least 4.5:1. The word and its icon
  /// still say the status; the tint only helps the eye find it.
  static (Color fill, Color ink) status(ColorScheme s, StatusHue hue) {
    final dark = s.brightness == Brightness.dark;
    return switch (hue) {
      StatusHue.neutral =>
        dark
            ? (const Color(0xFF22262E), const Color(0xFFC4C9D0))
            : (const Color(0xFFF1F2F4), const Color(0xFF374151)),
      StatusHue.positive =>
        dark
            ? (const Color(0xFF12301F), const Color(0xFF86EFAC))
            : (const Color(0xFFDCFCE7), const Color(0xFF14532D)),
      StatusHue.info =>
        dark
            ? (const Color(0xFF14294A), const Color(0xFF93C5FD))
            : (const Color(0xFFDBEAFE), const Color(0xFF1E3A8A)),
      StatusHue.caution =>
        dark
            ? (const Color(0xFF3A2A0B), const Color(0xFFFCD34D))
            : (const Color(0xFFFEF3C7), const Color(0xFF78350F)),
      StatusHue.danger =>
        dark
            ? (const Color(0xFF3B1414), const Color(0xFFFCA5A5))
            : (const Color(0xFFFEE2E2), const Color(0xFF7F1D1D)),
      StatusHue.accent =>
        dark
            ? (const Color(0xFF2A1F47), const Color(0xFFC4B5FD))
            : (const Color(0xFFEDE9FE), const Color(0xFF4C1D95)),
    };
  }

  /// The soft tile behind a leading icon or initials: the forest at a low
  /// alpha on the page, so rows carry a hint of the brand without a wash.
  static (Color fill, Color ink) avatar(ColorScheme s) => s == night
      ? (const Color(0xFF103528), s.primaryFixedDim)
      : s.brightness == Brightness.dark
      ? (const Color(0xFF1B2A25), sage)
      : (const Color(0xFFE8F1EE), forest);

  /// The colour of small accents (links, checks, focus rings): neutral ink
  /// in the brand schemes, where green is kept for the hero, the primary
  /// buttons and the active tab. The other schemes keep their primary.
  static Color accentInk(ColorScheme s) => isBrand(s) ? s.onSurface : s.primary;

  /// The hero card's fill and ink. Dark uses the deep forest: the sage
  /// primary glares on a card that large.
  static (Color fill, Color ink) hero(ColorScheme s) =>
      s == dark ? (s.inversePrimary, s.onSurface) : (s.primary, s.onPrimary);

  /// The hero card's fill from its top left to its bottom right (RON-376).
  /// The other schemes keep one colour.
  static List<Color> heroGradient(ColorScheme s) {
    final fill = hero(s).$1;
    return [fill, isBrand(s) ? const Color(0xFF14573F) : fill];
  }

  /// The scheme of everything drawn on the hero card, so a chart or a label
  /// reads its usual roles there: the ink, and quieter steps of it.
  static ColorScheme onHero(ColorScheme s) {
    final (fill, ink) = hero(s);
    return s.copyWith(
      primary: ink,
      onSurface: ink,
      onSurfaceVariant: ink.withValues(alpha: 0.82),
      outline: ink.withValues(alpha: 0.5),
      outlineVariant: ink.withValues(alpha: 0.24),
      surface: fill,
    );
  }

  /// The bars on the hero card: the sage, at least 3:1 on the gradient.
  static Color heroBar(ColorScheme s) =>
      isBrand(s) ? sage : hero(s).$2.withValues(alpha: 0.6);
}
