# BRAND-2 verification: close the brand kit gaps in the mobile app

- **Ticket:** BRAND-2 (the owner's goal text; it closes the "Gaps" of
  `brand-1.md`).
- **Source:** invoices.ph brand kit v1.0. The kit folder stays untracked.
- **Scope:** `apps/mobile` only. No backend, contract or web change.
- **Branch:** `mobile-app`.
- **How it works:** `apps/mobile/docs/brand.md`.

## Verdict per item

| #   | Item                    | Verdict       | Evidence                                                                                                                                                                                                                                                                                                                                                  |
| --- | ----------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Licence                 | PASS, one gap | `assets/fonts/OFL.txt`: both copyright lines, the static-instance note, then the SIL OFL 1.1 text. It was compared byte for byte with a fresh download of `openfontlicense.org/documents/OFL.txt`, and the test pins its SHA-256. The test reads the entry back from `LicenseRegistry` (Inter and Parkinsans). **Gap:** no screen opens the licence page. |
| 2   | Android label           | PASS          | Home-screen icon outside the dock with "invoices.ph" under it (screenshot).                                                                                                                                                                                                                                                                               |
| 3   | Android 12+ splash      | PASS          | `values-v31` and `values-night-v31` `LaunchTheme`: background `#FFFFFF` / `#0A1F19`, icon `@drawable/splash_icon`. Cold-start frames: forest receipt on white; mint receipt on near-black, no forest disc. `values/` and `values-night/` are unchanged (test).                                                                                            |
| 4   | Themed icon             | PASS          | `<monochrome>` layer in `mipmap-anydpi-v26/ic_launcher.xml`; one colour, the peso transparent, inside the 66 dp safe zone (test). Screenshot with the launcher's "Minimal" icon style on.                                                                                                                                                                 |
| 5   | iOS dark launch         | PASS          | Named colour `LaunchBackground` and a dark variant of `LaunchImage`. Simulator screenshots: full icon on white, reversed icon on `#0A1F19`.                                                                                                                                                                                                               |
| 6   | iOS sweep               | PASS          | `accessibility_sweep_test.dart` on the iPhone 17 simulator: 6 of 6, 51 routes, 78 requests, all 2xx. Nothing to fix.                                                                                                                                                                                                                                      |
| 7   | Release build           | PASS          | Built with `--release --obfuscate --split-debug-info=<outside the repo>`; `scripts/check-apk-assets.sh` clean; the five TTFs are in the APK and no font in it has an `fvar` table.                                                                                                                                                                        |
| 8   | Script and checks       | PASS          | `tool/brand_assets.sh` re-run: every file came out with the same bytes. See "Runs".                                                                                                                                                                                                                                                                       |
| 9   | Docs                    | PASS          | `docs/brand.md` updated; this record. No rule changed, so `.ruler/mobile-rules.md` is untouched and `ruler apply` was not run.                                                                                                                                                                                                                            |
| 10  | Churn, commit, clean-up | PASS          | `pubspec.lock`, `Podfile.lock`, `project.pbxproj` and the two `Package.resolved` files reverted. Sandbox stopped, `qe-*` containers removed, simulator shut down.                                                                                                                                                                                         |

## Decisions

| Decision                                                                                                                                                                                                                                                                               | Kind            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Download the SIL OFL 1.1 text from `openfontlicense.org`, and only that.                                                                                                                                                                                                               | Asked: approved |
| Add a dark iOS launch screen.                                                                                                                                                                                                                                                          | Asked: approved |
| Add a monochrome Android icon layer drawn from the kit's `favicon.svg` shapes.                                                                                                                                                                                                         | Asked: approved |
| A local release APK build for checking only. It was never uploaded or committed, and was deleted afterwards.                                                                                                                                                                           | Asked: approved |
| **Console check:** logcat and the device test's network log stand in for the browser console.                                                                                                                                                                                          | Standing        |
| **Branch:** pushed to `mobile-app`, no PR.                                                                                                                                                                                                                                             | Standing        |
| **One BRAND-1 assertion replaced.** Test (f) pinned a literal white background in `LaunchScreen.storyboard`. Item 5 asks for a named colour, so the line now expects `name="LaunchBackground"` and checks that its light value is white. Marked BRAND-2. **For the owner to confirm.** | Mine (item 5)   |
| **Throwaway signing key.** The release build needs a keystore. Like the CI `android-release` job, it used a one-day key made for this build, passed through `ANDROID_KEYSTORE_*`, kept outside the repo and deleted. The signing config is untouched.                                  | Mine (CI's way) |
| **Splash icon is its own drawable** (`splash_icon`, the receipt alone on the 288 dp canvas), not the adaptive icon. That is what removes the forest disc at night.                                                                                                                     | Mine            |
| **One colour by alpha.** CairoSVG can't apply the kit's mask, so the monochrome layer and splash icon are rendered in two colours and each pixel's alpha is set from how mint it is.                                                                                                   | Mine            |
| **Hairline fix.** The peso's bowl starts half a unit inside its stem in the mask-free SVGs. The BRAND-1 launcher and iOS icons were regenerated with it (a few bytes each).                                                                                                            | Mine            |
| **Same bytes every run.** `SOURCE_DATE_EPOCH` is fixed in the script, so the five fonts were regenerated once (only the "modified" date inside them changed).                                                                                                                          | Mine            |

## Runs

| Check                                             | Result                                                                                                    |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `dart format` (changed files) / `flutter analyze` | clean                                                                                                     |
| `flutter test test/brand_theme_test.dart`         | 43 of 43 (33 from BRAND-1, 10 new)                                                                        |
| `flutter test` (whole suite)                      | 1586 passed, 1 failed: the known `offline_draft_test` (a fixed date that has passed)                      |
| `bash tool/brand_assets.sh <kit>`                 | SHA-1 of every file under `res/`, `Assets.xcassets/` and `assets/` equal before and after                 |
| Licence text against the source                   | Equal to `openfontlicense.org/documents/OFL.txt` from its title line to the end                           |
| Release APK                                       | Built (104.8 MB); `check-apk-assets.sh`: "no env file, key material or debug symbols among 525 entries"   |
| Fonts in the release APK                          | Inter Regular, Medium, SemiBold, Bold and Parkinsans Bold, with `OFL.txt`; 0 of 14 font files have `fvar` |
| Existing tests                                    | One assertion replaced (see "Decisions"); nothing else modified                                           |

`dart format` reports nine other files in `lib/` and `test/` that it would
change. They are not part of this ticket and were left alone.

## Device

Fresh sandbox (`pnpm --filter @repo/e2e-web sandbox`), the four BRAND-1
seeds (`documents`, `refund_decision`, `manual_history`,
`offline_reconciliation`).

| Check                                    | Result                                                                                                                                                     |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android (`emulator-5554`, API 37): label | "invoices.ph" under the home-screen icon                                                                                                                   |
| Android: cold start, light               | Forest receipt on white, then the startup logo, then sign-in                                                                                               |
| Android: cold start, dark                | Mint receipt on `#0A1F19` with no disc, then the startup logo, then sign-in                                                                                |
| Android: themed icon                     | With the launcher's Icons style set to "Minimal": a one-colour receipt, the peso cut out, tinted like the other icons. The style was set back to "Default" |
| Android: logcat                          | 0 Flutter errors, 0 exceptions, 0 overflow                                                                                                                 |
| iOS (iPhone 17 simulator, iOS 26.5)      | Launch screen in light and dark as in item 5                                                                                                               |
| iOS: accessibility sweep                 | 6 of 6, 51 routes audited, 78 requests all 2xx                                                                                                             |

The sweep was started twice. The first start never launched the app:
`xcodebuild` failed (error 74) while an Android build ran at the same time.
Started alone, it built and ran once.

The Android device checks ran on the debug build (`.dev`); it has the same
resource files as the release APK, which was only inspected.

### Screenshots

Android cold start (home screen, system splash, startup screen, sign-in):

![Android launch, light](brand-2/android-launch-light.png)

![Android launch, dark](brand-2/android-launch-dark.png)

Android label (left) and themed icon (right):

![Android label and themed icon](brand-2/android-label-and-themed-icon.png)

iOS launch screen:

| Light                                              | Dark                                             |
| -------------------------------------------------- | ------------------------------------------------ |
| ![iOS launch, light](brand-2/ios-launch-light.png) | ![iOS launch, dark](brand-2/ios-launch-dark.png) |

## Gaps

- **No licence page in the app (closed by BRAND-3, `brand-3.md`).** No screen calls `showLicensePage` or
  `showAboutDialog`, so the licence was not seen on a device; the test reads
  it from `LicenseRegistry` instead. Next action: a ticket that adds an
  "About" entry. No UI was added here (ticket).
- **VoiceOver on a physical iPhone:** not attempted (ticket). It stays with
  the REL-5 release sign-off.
- **Release signing:** the checked APK was signed with a throwaway key. A
  store build needs the owner's keystore.
- **CI:** `mobile.yml` runs on `electronic-invoicing` only, so this push to
  `mobile-app` starts no CI run.
