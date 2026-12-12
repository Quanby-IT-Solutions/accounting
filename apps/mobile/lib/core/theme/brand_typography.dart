import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// The two brand typefaces (BRAND-1, brand guidelines 05), bundled as
/// static TTFs: Inter 400/500/600/700 and Parkinsans 700.
class BrandFonts {
  BrandFonts._();

  /// Everything that is not a heading; money, with tabular figures.
  static const String body = 'Inter';

  /// Headings only, always [headingWeight]. No other weight is bundled.
  static const String heading = 'Parkinsans';
  static const FontWeight headingWeight = FontWeight.w700;

  /// Guidelines: Parkinsans falls back to Inter Bold.
  static const List<String> headingFallback = [body];

  static const String licenceAsset = 'assets/fonts/OFL.txt';

  /// A heading style on [base]: Parkinsans Bold.
  static TextStyle headingStyle(TextStyle? base) =>
      (base ?? const TextStyle()).copyWith(
        fontFamily: heading,
        fontFamilyFallback: headingFallback,
        fontWeight: headingWeight,
      );

  /// The brand scale on the Material roles:
  ///
  /// | Brand | Size / line | Role |
  /// | --- | --- | --- |
  /// | Heading 1 | 40 / 48 | displaySmall |
  /// | Heading 2 | 28 / 36 | headlineMedium |
  /// | Heading 3 | 20 / 28 | titleLarge |
  /// | Body | 16 / 24 | bodyLarge |
  /// | Small | 13 / 20 | bodySmall |
  /// | Caption | 11 / 16 | labelSmall |
  ///
  /// Every display, headline and titleLarge role is Parkinsans Bold; the
  /// other roles keep their Material size in Inter.
  static TextTheme textTheme(TextTheme base) {
    TextStyle? sized(TextStyle? style, double size, double line) =>
        style?.copyWith(fontSize: size, height: line / size);
    return base.copyWith(
      displayLarge: headingStyle(base.displayLarge),
      displayMedium: headingStyle(base.displayMedium),
      displaySmall: sized(headingStyle(base.displaySmall), 40, 48),
      headlineLarge: headingStyle(base.headlineLarge),
      headlineMedium: sized(headingStyle(base.headlineMedium), 28, 36),
      headlineSmall: headingStyle(base.headlineSmall),
      titleLarge: sized(headingStyle(base.titleLarge), 20, 28),
      bodyLarge: sized(base.bodyLarge, 16, 24),
      bodySmall: sized(base.bodySmall, 13, 20),
      labelSmall: sized(base.labelSmall, 11, 16),
    );
  }

  /// Shows the fonts' SIL Open Font License notice on the licences page.
  static void registerLicence() {
    LicenseRegistry.addLicense(() async* {
      final text = await rootBundle.loadString(licenceAsset);
      yield LicenseEntryWithLineBreaks(const [body, heading], text);
    });
  }
}
