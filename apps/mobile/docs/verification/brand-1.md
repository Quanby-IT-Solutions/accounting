# BRAND-1 verification: apply the invoices.ph brand kit to the mobile app

- **Ticket:** BRAND-1 (not in `docs/mobile/TICKETS.md`; the spec is the
  owner's `BRAND-1-GOAL.md` in the brand kit).
- **Source:** invoices.ph brand kit v1.0 (guidelines PDF, December 2026).
- **Scope:** `apps/mobile` only. No backend, contract or web change.
- **Branch:** `mobile-app`.
- **How it works:** `apps/mobile/docs/brand.md`.

## Verdict per item

| #   | Item                                                                    | Verdict | Evidence                                                                                                                                                                                                                                                                       |
| --- | ----------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Colour: an explicit brand `ColorScheme`, default `AppColorScheme.brand` | PASS    | **Test (a):** exact light and dark roles on the built theme; default and storage fallback are brand; `blue` still there. **Test (b):** every text pair at least 4.5:1 and the outline at least 3:1 on every surface step, computed in the test. **Device:** screenshots below. |
| 2   | Typography: static Inter 400/500/600/700 and Parkinsans 700             | PASS    | **Test (c):** heading roles are Parkinsans 700, the rest Inter, money Inter tabular; pubspec lists only TTFs that exist, have no `fvar` table and carry the declared weight. **Device:** the REL-2 sweep at 200 % text passed with the real fonts.                             |
| 3   | Logo: `BrandLogo` on sign-in and startup                                | PASS    | **Test (d), (g):** one "invoices.ph" heading node, no "Quanby E-Invoicing", no overflow at 320 px and 200 % in light and dark; reversed in dark; aspect kept; ½ R clear space; minimum sizes; no effect widgets; errors in the form card.                                      |
| 4   | Launcher and launch screen                                              | PASS    | **Test (f):** adaptive icon on `#0B3C2F`, receipt inside the 66 dp safe zone, legacy icon per density, launch drawables (white, night `#0A1F19`), every iOS icon at its size with no alpha. **Device:** launch frames and the launcher icon below, Android and iOS.            |
| 5   | Tests and red check                                                     | PASS    | See "Runs".                                                                                                                                                                                                                                                                    |
| 6   | Device                                                                  | PASS    | See "Device".                                                                                                                                                                                                                                                                  |
| 7   | Docs and rule                                                           | PASS    | `docs/brand.md`, this record, the "Brand (BRAND-1)" bullet in `.ruler/mobile-rules.md`, `ruler apply` run (root `AGENTS.md` regenerated).                                                                                                                                      |

## Decisions

| Decision                                                                                                                                                                                                      | Kind                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| **Name:** "invoices.ph" in `MaterialApp.title`, the Android label, `CFBundleDisplayName` and the sign-in header. Server `softwareName` and `PRODUCT_NAME` untouched.                                          | Asked: approved           |
| **Tools:** fontTools `varLib.instancer` and CairoSVG through `uvx`, for assets only. No new runtime package.                                                                                                  | Asked: approved           |
| **Existing tests unmodified:** `AppColorScheme.brand` added as the default; `blue` kept (`uiux_phase0_components_test` pins it).                                                                              | Asked: approved           |
| **Console check:** logcat and the device test's network log stand in for the browser console.                                                                                                                 | Standing                  |
| **Branch:** pushed to `mobile-app`, no PR.                                                                                                                                                                    | Standing                  |
| **`flutter_launcher_icons` not added.** The icons come from `tool/brand_assets.sh`, so `pubspec.yaml` gains no dependency and `pubspec.lock` is unchanged.                                                    | Mine                      |
| **Mask-free launcher SVGs.** CairoSVG drops `favicon.svg`'s `<mask>` (the receipt renders blank). The script redraws the same shapes without it.                                                              | Mine                      |
| **`favicon.svg`, not `icon-512.png`.** The two drawings in the kit differ; the spec names `favicon.svg`.                                                                                                      | Mine (spec)               |
| **Launch image:** the receipt icon (full on white, reversed on near-black), not the favicon tile, so the launch screen and the startup screen show the same mark.                                             | Mine                      |
| **Scale mapping:** H1 `displaySmall`, H2 `headlineMedium`, H3 `titleLarge`, body `bodyLarge`, small `bodySmall`, caption `labelSmall`. `bodyMedium` stays 14 / 20 so the dense REL-2 layouts keep their size. | Mine                      |
| **`subScreenTitle`** (app bar titles) is Parkinsans 700 too: it derives from `titleLarge`, and no 600 weight of Parkinsans is shipped.                                                                        | Mine                      |
| **Dark scaffold** is pinned to `surface` (`#0A1F19`); flex would use `surfaceContainerLowest`.                                                                                                                | Mine (spec: dark surface) |
| **Colour rule widened:** the test bans every `Color(0x…)` and `Colors.*` (except `transparent`) in `lib/` outside `brand_colors.dart`. `lib/` already had none.                                               | Mine                      |

## Runs

| Check                                                              | Result                                                                                                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `dart format` (changed files) / `flutter analyze`                  | clean                                                                                                               |
| `flutter test test/brand_theme_test.dart`                          | 33 of 33                                                                                                            |
| `flutter test` (whole suite)                                       | 1577 passed, 1 failed: the known `offline_draft_test` (a fixed date that has passed)                                |
| Red check: brand `primary` set to blue `#1565C0` in light and dark | (a) light and (a) dark fail on the exact roles; (b) dark fails on contrast (blue on near-black). Restored: 33 of 33 |
| Existing tests                                                     | none modified                                                                                                       |

## Device

Android emulator `emulator-5554` (API 37), fresh sandbox (`pnpm --filter
@repo/e2e-web sandbox`), four seeds.

| Check                                                      | Result                                                                                                                                                        |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `integration_test/accessibility_sweep_test.dart`, run once | 6 of 6. 78 requests, all 2xx                                                                                                                                  |
| Cold start, light                                          | Adaptive icon on white, then the startup logo, then the sign-in logo                                                                                          |
| Cold start, dark                                           | Reversed icon on near-black, then the startup logo, then the sign-in logo                                                                                     |
| Launcher icon                                              | Forest disc with the mint receipt (the home-screen dock shows no label; the name was seen on the iOS home screen and is asserted in the manifest by test (e)) |
| logcat (sweep and manual pass)                             | 0 Flutter errors, 0 exceptions, 0 overflow                                                                                                                    |
| iOS simulator (iPhone 17, iOS 26.5)                        | Debug build ran. Launch screen (icon on white), sign-in in light and dark, home-screen icon and name checked. The sweep was not run on iOS                    |

The emulator shows its "Android App Compatibility" (16 KB page size)
dialog on debug builds. It is the emulator's, not the app's, and was
dismissed before the screenshots.

### Screenshots

Sign-in, dashboard, invoice register, invoice detail, More:

![Android, light](brand-1/android-light.png)

![Android, dark](brand-1/android-dark.png)

Cold start, frame by frame (home screen, launch screen, startup screen):

![Android launch, light](brand-1/android-launch-light.png)

![Android launch, dark](brand-1/android-launch-dark.png)

Launcher icon:

![Android launcher icon](brand-1/android-launcher-icon.png)

iOS simulator:

| Launch                                | Sign-in, light                                     | Sign-in, dark                                    | Home screen                       |
| ------------------------------------- | -------------------------------------------------- | ------------------------------------------------ | --------------------------------- |
| ![iOS launch](brand-1/ios-launch.png) | ![iOS sign-in, light](brand-1/ios-login-light.png) | ![iOS sign-in, dark](brand-1/ios-login-dark.png) | ![iOS home](brand-1/ios-home.png) |

## Gaps

- **Full OFL text:** the kit has only a short licence notice. The licence
  page shows that notice and the fonts' copyright lines. The full SIL OFL
  1.1 text was not downloaded (ticket). Next action: the owner adds the
  full text to `assets/fonts/OFL.txt` before a store release.
- **Android 12+ splash in dark:** the system splash shows the adaptive
  icon, whose forest disc is close to the near-black background; the mint
  receipt carries it. The reversed launch icon follows.
- **iOS:** simulator only, and no accessibility sweep there. No dark
  launch screen on iOS (the ticket asks for white).
- **Themed (monochrome) Android icon:** not added; the kit has no
  single-colour launcher drawing.
- **Release build:** not built here; `scripts/check-apk-assets.sh` is
  unchanged.
