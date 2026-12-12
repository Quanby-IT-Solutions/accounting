# Brand (BRAND-1)

The app carries the invoices.ph brand kit v1.0 (December 2026): palette,
typefaces, logo, launcher icon and launch screen. The kit's guidelines PDF
is the source. `test/brand_theme_test.dart` enforces what this page says.

## Name

- The app is **invoices.ph**: lower case, always with the "s".
- It appears in `MaterialApp.title` (`lib/app.dart`), the Android label
  (`AndroidManifest.xml`), iOS `CFBundleDisplayName` (`Info.plist`) and as
  the logo on the sign-in screen.
- **Not renamed:** the server's `softwareName` and `PRODUCT_NAME`
  ("Quanby E-Invoicing"). That is the registered software name printed on
  invoices. The app shows it as the server sends it.
- **Not renamed:** the application ID, the bundle ID, `CFBundleName` and
  the session cookie name.

## Colour

- The palette is in `lib/core/theme/brand_colors.dart`. It is the only
  file in `lib/` that names a colour value. Everything else reads a
  `ColorScheme` role.
- `AppColorScheme.brand` is the default and the fallback for an unknown
  stored value. The older schemes (`blue`, `green`, …) are still there.
- `FlexThemeConfig` passes the brand `ColorScheme` to `FlexThemeData`
  whole (`colorScheme:`), so flex blending changes none of it.

| Token          | Value     | Use                                  |
| -------------- | --------- | ------------------------------------ |
| Forest         | `#0B3C2F` | Primary on light; containers on dark |
| Verified green | `#0FAA68` | Accent: graphics and large text only |
| Mint tint      | `#EAFBF1` | Containers on light; text on dark    |
| Near-black     | `#0A1F19` | Text on light; surface on dark       |
| Signal mint    | `#3EDC99` | Primary on dark only                 |
| White          | `#FFFFFF` | Surface on light                     |

| Role                                           | Light                 | Dark                  |
| ---------------------------------------------- | --------------------- | --------------------- |
| `primary` / `onPrimary`                        | `#0B3C2F` / `#FFFFFF` | `#3EDC99` / `#0A1F19` |
| `primaryContainer` / on                        | `#EAFBF1` / `#0B3C2F` | `#0B3C2F` / `#EAFBF1` |
| `secondary`, `tertiary` / on                   | `#0FAA68` / `#0A1F19` | `#3EDC99` / `#0A1F19` |
| `secondaryContainer`, `tertiaryContainer` / on | `#EAFBF1` / `#0B3C2F` | `#0B3C2F` / `#EAFBF1` |
| `surface` / `onSurface`                        | `#FFFFFF` / `#0A1F19` | `#0A1F19` / `#EAFBF1` |
| `surfaceContainerLowest`                       | `#FFFFFF`             | `#07160F`             |
| `surfaceContainerLow`                          | `#F8FEFA`             | `#0D261F`             |
| `surfaceContainer`                             | `#F3FCF7`             | `#0F2D24`             |
| `surfaceContainerHigh`                         | `#EAFBF1`             | `#12362B`             |
| `surfaceContainerHighest`                      | `#E1F6E9`             | `#173F33`             |
| `surfaceDim` / `surfaceBright`                 | `#D7EDE0` / `#FFFFFF` | `#0A1F19` / `#1E4A3C` |
| `onSurfaceVariant`                             | `#3F5A50`             | `#A9C7B9`             |
| `outline` / `outlineVariant`                   | `#647D72` / `#C6DDD0` | `#7C9A8C` / `#2A4A3E` |
| `error` / `onError`                            | `#BA1A1A` / `#FFFFFF` | `#FFB4AB` / `#690005` |
| `errorContainer` / on                          | `#FFDAD6` / `#410002` | `#93000A` / `#FFDAD6` |
| `inverseSurface` / on                          | `#0A1F19` / `#EAFBF1` | `#EAFBF1` / `#0A1F19` |

Rules:

- The surface steps and the green-greys are neutrals derived from mint and
  forest. The error colours are Material's. Nothing else is outside the
  palette.
- Every text pair is at least 4.5:1, on every surface step. The outline is
  at least 3:1 on every surface step. The test computes the ratios.
- Verified green is 3.0:1 on white. Never put white text on it
  (`onSecondary` is near-black, 5.7:1). Never use `secondary` or
  `tertiary` as a text or icon colour; the app has no such use.
- `outlineVariant` is decoration only (dividers). It carries no meaning.

## Typography

- **Inter** for everything; **Parkinsans Bold** for headings only.
- Headings are in sentence case.
- The fonts are static TTFs in `assets/fonts/`, declared in `pubspec.yaml`
  with their exact weights: Inter 400, 500, 600, 700 and Parkinsans 700.
  They are instances of the kit's variable fonts. A variable font is never
  declared: `FontWeight` doesn't drive the `wght` axis.
- Parkinsans falls back to Inter (the guidelines' fallback).

| Brand style | Size / line | Material role    | Font           |
| ----------- | ----------- | ---------------- | -------------- |
| Heading 1   | 40 / 48     | `displaySmall`   | Parkinsans 700 |
| Heading 2   | 28 / 36     | `headlineMedium` | Parkinsans 700 |
| Heading 3   | 20 / 28     | `titleLarge`     | Parkinsans 700 |
| Body        | 16 / 24     | `bodyLarge`      | Inter 400      |
| Small       | 13 / 20     | `bodySmall`      | Inter 400      |
| Caption     | 11 / 16     | `labelSmall`     | Inter          |

- The other display and headline roles are Parkinsans 700 at their
  Material size. The other title, body and label roles are Inter at their
  Material size (`bodyMedium` stays 14 / 20: the dense screens are laid out
  on it for 200 % text).
- `AppTypography` (`lib/core/theme/app_styles.dart`):
  - `screenTitle` 28, `sectionTitle` 19 and `subScreenTitle` 20 are
    Parkinsans 700. The whole screen title is bold; the old light-plus-bold
    split is gone (`screenTitleEmphasis` is kept for callers and equals the
    title's weight).
  - `moneyHero`, `moneyKpi` and `moneyRow` are Inter 700 with tabular
    figures, never the heading face.
- Licence: both fonts are under the SIL Open Font License 1.1.
  `BrandFonts.registerLicence()` (called in `main.dart`) adds
  `assets/fonts/OFL.txt` to Flutter's licence page.

## Logo

Use `BrandLogo` (`lib/shared/widgets/brand_logo.dart`). Never write the
name in a typeface as a logo.

- **Layouts:** `horizontal` (icon and wordmark; the first choice) and
  `icon`.
- **Treatment:** full colour on a light theme, reversed on a dark theme,
  chosen from the theme's brightness.
- **Size:** `width` is the artwork's width, without clear space.
  - Horizontal: at least 120 px (default 200).
  - Icon: at least 16 px (default 56). Under 24 px it is the simplified
    drawing from the favicon set.
- **Clear space:** the widget pads itself so the artwork has ½ R on every
  side (R = the receipt's width). Put nothing inside the widget's box.
- **Never** stretched (the box has the file's aspect ratio), tinted,
  shadowed or tilted.
- **Errors:** no red message next to the logo. On sign-in the errors are
  inside the form card, below the subtitle.
- **Screen readers:** one node, "invoices.ph". Pass `header: true` where
  the logo is the screen's title.
- **Used on:** the sign-in screen (horizontal, as the heading) and the
  startup screen (icon).

## Launcher and launch screen

- **Icon:** the kit's `favicons/favicon.svg`, a forest tile with the mint
  receipt.
  - **Android 8+:** adaptive icon (`mipmap-anydpi-v26/ic_launcher.xml`).
    The background is `#0B3C2F`; the foreground is the receipt, 52 dp high
    on the 108 dp canvas, inside the 66 dp safe zone.
  - **Older Android:** the rounded tile, in `mipmap-*dpi/ic_launcher.png`.
  - **iOS:** the square tile at every `AppIcon.appiconset` size, with no
    alpha channel.
- **Launch screen:** the receipt icon, centred.
  - Android: on white (`drawable/` and `drawable-v21/launch_background.xml`)
    and, in dark mode, the reversed icon on `#0A1F19` (`drawable-night/`).
  - iOS: on white (`LaunchScreen.storyboard`, `LaunchImage.imageset`).
  - Android 12 and later show the system splash first: the adaptive icon
    on the system's light or dark background.
- Untouched: `data_extraction_rules.xml`, the cleartext settings,
  `PrivacyInfo.xcprivacy` and `scripts/check-apk-assets.sh`.

## Assets and how to regenerate them

```bash
bash apps/mobile/tool/brand_assets.sh /path/to/invoices-ph-brand-kit
```

It needs `uvx`, `sips` and Homebrew's `cairo`. The kit folder is not
committed. After a run, look at the pictures and run
`flutter test test/brand_theme_test.dart`.

| Files                                                                                | Made from                                                                     | With                             |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | -------------------------------- |
| `assets/fonts/Inter-{Regular,Medium,SemiBold,Bold}.ttf`                              | `fonts/Inter-VariableFont_opsz,wght.ttf` at `wght` 400/500/600/700, `opsz` 14 | fontTools `varLib.instancer`     |
| `assets/fonts/Parkinsans-Bold.ttf`                                                   | `fonts/Parkinsans-VariableFont_wght.ttf` at `wght` 700                        | fontTools `varLib.instancer`     |
| `assets/fonts/OFL.txt`                                                               | The fonts' copyright and licence notices                                      | By hand                          |
| `assets/brand/{,2.0x/,3.0x/}logo_horizontal_{full,reversed}.png` (240 px wide at 1x) | `logos/png-transparent/invoices-ph-horizontal-*.png`                          | `sips`                           |
| `assets/brand/{,2.0x/,3.0x/}logo_icon_{full,reversed}.png` (96 px wide at 1x)        | `logos/png-transparent/invoices-ph-icon-*.png`                                | `sips`                           |
| `assets/brand/{,2.0x/,3.0x/}logo_icon_small.png` (24 px at 1x)                       | `favicons/favicon-16.svg`                                                     | CairoSVG                         |
| `assets/brand/launcher/*.svg` (not bundled in the app)                               | `favicons/favicon.svg`                                                        | The script                       |
| `android/…/res/mipmap-*dpi/ic_launcher.png`, `ic_launcher_foreground.png`            | `assets/brand/launcher/tile-rounded.svg`, `foreground.svg`                    | CairoSVG                         |
| `android/…/res/drawable-*dpi/launch_icon.png`, `drawable-night-*dpi/launch_icon.png` | `logos/png-transparent/invoices-ph-icon-{full,reversed}.png`                  | `sips`                           |
| `ios/…/AppIcon.appiconset/*.png`                                                     | `assets/brand/launcher/tile-square.svg` at 1024 px                            | CairoSVG, Pillow (alpha removed) |
| `ios/…/LaunchImage.imageset/*.png`                                                   | `logos/png-transparent/invoices-ph-icon-full.png`                             | `sips`                           |

Two things to know:

- **The mask.** `favicon.svg` cuts the peso out of the receipt with an SVG
  `<mask>`. CairoSVG ignores it, and the receipt comes out blank. The
  script writes mask-free copies (`assets/brand/launcher/`) that draw the
  same shapes in forest over the mint receipt. The picture is the same.
- **`icon-512.png` differs.** The kit's `icon-512.png` and
  `apple-touch-icon-180.png` are a lighter drawing (smaller receipt,
  thinner peso) than `favicon.svg`. The app uses `favicon.svg`, as the
  ticket says.

## Known gaps

- **Full licence text:** the kit has only a short OFL notice
  (`fonts/FONT-LICENSES.txt`) and the notices inside the fonts.
  `assets/fonts/OFL.txt` carries those. The full SIL OFL 1.1 text has to be
  added to that file before a store release.
