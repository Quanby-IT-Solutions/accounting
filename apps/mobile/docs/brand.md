# Brand (BRAND-1, BRAND-2, BRAND-3, UIUX-P4)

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
- **About this app** (Setup, REL-7) shows that registered name and version
  under "Registered software", read from the server (`GET /mobile/app-info`);
  it is never written in `lib/`. "This app" there is invoices.ph.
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
- Where a user reads it (BRAND-3): Setup → "Open-source licences", above
  Sign out. The page is Flutter's own (`showLicensePage`), titled
  "invoices.ph"; "Inter" and "Parkinsans" each open the notices and the
  full OFL text.

## Layout, status and motion (UIUX-P4)

The tokens are in `lib/core/theme/app_styles.dart`; a screen names a token,
never a number. `test/uiux_p4_test.dart` enforces this section. The design
principles behind it (P1 to P6) are in `docs/uiux-p4-spec.md`, and the
references in `docs/design-inspiration.md`.

- **Spacing:** 4, 8, 12, 16, 24 and 32 (`AppSpacing`). New layout uses only
  those. 20 and 28 remain for the tiles built on them; 48 is the smallest
  tap target.
- **Corner radius:** one per component size (`AppRadii`): 8 small, 12 tile,
  16 field and button, 22 card, 24 hero and dialog, 28 sheet, 34 navigation
  pill.
- **Elevation:** none. Depth is a step of the surface colour, never a shadow
  (the navigation pill's soft shadow is the one exception).
- **Money and facts:** a label and its value are a `FactRow`
  (`lib/shared/widgets/lists/fact_row.dart`). The value ends at the right
  edge in tabular figures, so a column of amounts lines up. The figure a
  card is about is the largest thing on it.
- **Status:** always a `StatusPill`: a word and an icon, never colour alone.
  Each tone has its own icon (waiting, done, paid, part paid, stopped,
  refunded). A tag such as "Electronic" is a label, not a status, and has no
  icon.
- **List rows:** `EntityRowTile`. A name that would be cut by the amount
  beside it (a long invoice number) takes the row's whole width, and the
  amount and status move under it, at the right edge.
- **One main action:** at the bottom, within thumb reach. Two ready actions
  on a tab share one row, the main one first. Forms hide the navigation
  pill.
- **States:** loading, empty, denied, failed, offline and unconfirmed are
  `StateView` (full screen) or `AppEmptyState` (inside a card). An empty
  state says what it is and what to do next.
- **Result messages:** the floating `SnackBar`, on the inverse surface (it
  reads in both themes), above the navigation pill. Dialog titles are the
  heading face; their buttons name the outcome.

### Motion

Motion explains where something came from. It never decorates.

| Token                        | Value                        | Use                                                      |
| ---------------------------- | ---------------------------- | -------------------------------------------------------- |
| `AppMotion.durationFast`     | 150 ms                       | A control changing state                                 |
| `AppMotion.durationStandard` | 250 ms                       | Something appearing in place                             |
| `AppMotion.durationPage`     | 300 ms                       | One screen replacing another: the longest motion allowed |
| `AppMotion.standard`         | `cubic-bezier(0.2, 0, 0, 1)` | Anything that moves on screen                            |
| `AppMotion.decelerate`       | `cubic-bezier(0, 0, 0, 1)`   | Entering                                                 |
| `AppMotion.accelerate`       | `cubic-bezier(0.3, 0, 1, 1)` | Leaving                                                  |

- **Into a screen** (from a list or a hub): the shared axis, forward going
  in and back coming out (`AppPageTransitions`, the `animations` package).
  iOS keeps its own push, so the swipe back still works.
- **Tab to tab:** a fade through. Tabs are unrelated destinations.
- **A new state** (empty, failed, offline): its icon settles in once.
- **Reduced motion:** when the system asks for it, nothing animates: screens
  and states are simply there (`AppMotion.reduced`, `AppMotion.of`).
- Nothing loops, bounces or plays for its own sake, and nothing runs longer
  than 300 ms. One exception (owner, 2026-12-16): the loading screen
  (`StartupScreen`) shows the reversed logo on black with the web loader's
  letter wave (`BrandLogo(wave: true)`, 1.65 s loop). The wait after sign-in
  (`ProfileCheckView`) is the same loader with its words under the logo. Use
  it nowhere else. The phone's bars take the page's colour (`systemBarsOn`).

## The P5 look (UIUX-P5)

UIUX-P5 rebuilt every screen (`docs/uiux-p5-spec.md`). Where this section
and "Layout, status and motion" differ, this one wins.

- **Cards:** the page's colour inside a hairline (`AppSurfaces.card`,
  `AppSurfaces.cardShape`), radius 16. In dark the card is one tonal step
  above the page (`surfaceContainerLow`). No grey slab on white, no shadow
  except on floating things.
- **Lists:** flat rows split by hairlines inside one card
  (`GroupedListCard`), each led by a round tinted avatar or icon
  (`AppAvatar`, 40 dp; `BrandColors.avatar`).
- **Status tints:** `BrandColors.status(colorScheme, StatusHue)` gives the
  wash and the ink of one hue: neutral (draft), info (posted, approved,
  active), positive (paid, synced), caution (partially paid, pending,
  unconfirmed, syncing), danger (voided, cancelled, rejected, failed),
  accent (refunded). Each pair is at least 4.5:1 in light and dark. The
  word and its icon still say the status; the tint never does alone.
  These are the only colours in the app besides the forest and the
  neutrals, and they live in `brand_colors.dart`.
- **Buttons:** pills (`StadiumBorder`). The screen's primary action is
  56 dp (`AppSizes.control`) at the bottom, in a `StickyActionBar` or
  `StickyFormFooter`; every other button is at least 48 dp.
- **Fields:** outlined, radius 14, 56 dp.
- **Figures:** 44 on the dashboard hero, 36 on a record
  (`SummaryHeader`), 34 on a centred receipt or result; cents at 62 %.
- **Headings:** entry and task screens open on a left-aligned
  `AuthHeading` (30, Parkinsans Bold) with one sentence under it. Group
  labels are sentence case, 14 / 600, muted (`AppGroupLabel`); upper-case
  kickers are gone.
- **Dashboard hero** (RON-376, mockup 03): the one gradient in the app, from
  forest to a lighter forest (`BrandColors.heroGradient`). Its text, lines and
  chart read `BrandColors.onHero`; the bars are sage and today's bar is white.
  Its button is a pill in the page's colours. Don't put a gradient elsewhere.
- **Sign-in and workspace** (RON-375, mockups 01 and 02): the sign-in
  heading, fields and both ways to sign in share one hairline card
  (`AuthCard(framed: true)`) under the centred logo. The workspace steps
  open on `StepProgressBar`; the firm stands apart from its client
  companies. A row opens its company; "Continue with" opens the one the
  session is already in.
- **Record screens:** `SummaryHeader` (status, the figure, a caption, a
  progress line when part is settled), then round quick actions
  (`QuickActionRow`), then facts, lines and documents as hairline groups.
- **Messages:** a refusal or form error is an icon and words on the danger
  wash; an unknown outcome is neutral, never red.
- **Spacing:** 16 inside a group, 24 between groups.

- **Header controls** (tab roots, top right): the connection indicator,
  then the theme button.
  - `ConnectionIndicator`: "Online" (a wifi icon on the positive wash) or
    "Offline" (a crossed wifi icon on the caution wash); the word goes at
    large text. It shows what the app's last request found
    (`ConnectionMonitor`, fed by `ConnectionMonitorInterceptor`): any
    answer from the server is online, a timeout or no connection is
    offline. It starts no request and runs no timer; a tap rechecks access
    (`ResumeRevalidation.revalidate`). Nothing shows before the first
    answer.
  - `ThemeModeIconButton`: light or dark only. Until it is tapped the app
    follows the phone; the icon says the look on screen (sun or moon) and
    a tap gives the other. There is no "System" step.

`test/uiux_p5_*_test.dart` cover each area's layouts at 360x640 with
200 % text, in light and dark.

### The invoice screens (RON-377)

Pieces other screens may use:

- **`SummaryHeader(hero: true)`**: the record's card in the brand's deep
  forest (`BrandColors.hero`) with light ink; the pills keep their own
  tints. `progressNote` ("Paid ₱400.00") and `caption` share the line under
  the bar. Without `hero` the card keeps the status's wash.
- **`QuickFilterRow`**: one sideways row of quick choices above a list. The
  chosen one is filled and has a check. Give a chip a count only when the
  server sends it for the whole filtered list, never from a loaded page.
- **The round "+"** over a list: only while the action can be used. When it
  can't, the labelled button stays in the page with its reason.
- **The open row** beside its record has a bar at its start as well as the
  tint and the `selected` semantics.

### The new invoice steps (RON-378)

`/invoices/new` shows the editor's sections as Buyer, Items and Review
(`InvoiceDraftScreen(steps: true)`). Editing a saved draft keeps the one page.

- The steps only arrange: one controller, one preview, one send. Every step
  can be opened at any time, and all three stay built, so nothing typed is
  lost. A step the server refused something on is marked with "!" and says
  "needs a correction".
- `InvoiceStepHeader` numbers the steps because they can be opened again;
  a task that only goes forward uses `StepProgressBar`.
- The bar's figure is the server's preview and is gone while the entries are
  ahead of it. Only Review has Create & Post.
- Expanded: the buyer and the totals stand at the right, at
  `AppLayout.listPaneWidth`, and the shell gives the page
  `AppLayout.formWithPanelWidth`.

## Tablets and wide windows (RON-382)

Only the window's width counts, never the device, so split screen and
rotation need nothing extra. `test/ron_382_tablet_layout_test.dart` covers
this section at 360x640, 600x960, 800x1280 and 1280x800.

| `AppWidthClass` | Width      | Navigation                      | Page                                  |
| --------------- | ---------- | ------------------------------- | ------------------------------------- |
| `compact`       | under 600  | `FloatingPillBottomNav`         | One screen, full width                |
| `medium`        | 600 to 839 | `AppNavigationRail` at the side | One screen, centred                   |
| `expanded`      | 840 and up | `AppNavigationRail` at the side | A list beside its open record, or one centred screen |

How a screen adopts it:

1. **Most screens: nothing to do.** The shell centres every page at
   `AppLayout.contentWidth` (720). Write the phone layout from the shared
   widgets.
2. **A full-screen route outside the shell:** wrap the screen in
   `CentredPage` in `app_router.dart`, not inside the screen. A PDF, the
   camera and the loading screen keep the whole window.
3. **A pinned action** goes in `StickyActionBar`, `StickyFormFooter` or
   `ActionFooterLayout`: its content lines up with the page. For any other
   bar or row, use `ContentWidth.bar`.
4. **A form in its own route** uses `SectionedFormLayout`, which centres
   itself and still scrolls from its margins.
5. **A list and its record** (`lib/shared/widgets/layout/list_detail.dart`):
   - the list's `GoRoute` returns a `ListPanePage` from `pageBuilder`, with
     the words for the empty right pane;
   - the record's `GoRoute`, a child of the list's, returns a
     `DetailPanePage` with `location: state.matchedLocation` and a child
     keyed by the record's ID. Both pages take `key: state.pageKey`;
   - add the two paths to `listPaneRoot`;
   - rows open the record with `context.go`, and mark the open one with
     `isOpenBeside(context, path)` (a bar, a tint and `selected` semantics);
   - the record's title is a `ShellHeading`: the bar shows it on a phone,
     the pane itself beside the list.
   - a record that is a form with its own app bar (a customer, an item) has no
     route: open it with `openFormPane` (`form_pane.dart`, RON-379). It covers
     the right pane on an expanded window and is a full screen otherwise, and
     it asks before a second record replaces unsaved input;
   - a list under Setup passes `tabRoot: false` to `ListPanePage`.

   The paths, redirects and Back stay as they are. Invoices are the example.
6. **A layout that differs by width** asks `AppWidthClass.of(context)`;
   never compare a width with a number. Inside a pane it answers for the
   pane, so a list in the left pane is `compact`.
7. **Keep the State when the layout switches:** build the same widgets at
   every width and change only their sizes. Where a subtree has to move, give
   it a `GlobalKey` (REL-2), or typed text, focus and scroll are lost.

**Steps of a task:** `StepProgressBar(step: 1, total: 2)`
(`lib/shared/widgets/display/step_progress_bar.dart`), above the heading;
`label` adds the step's name. It is the one place with an upper-case line
(mockup 02); screen readers hear "Step 1 of 2".

## Offline Queue, Setup and Search (RON-380, RON-416, RON-417)

- **Waiting to sync** (`WaitingToSyncGroup`): the group above the invoice
  list, shown only while something waits. "Sync now" is the 56 dp bar, then
  the drafts as `OfflineDraftTile`s in one card.
- **Offline Queue:** only for a user without the Invoices tab. The status card (on the positive wash while ready, with
  "Details" to the preparation), `OfflineCountCards` (Waiting, Failed,
  Synced), "Sync now" as the 56 dp bar, then the drafts. "New offline draft"
  floats over the page's end; above 130 % text it sits in the page instead.
  `QuickAction.shape` draws both.
- **Setup** (`MoreScreen`): the groups come from `destinations.dart`, and
  there are no shortcuts (RON-416). The setup items come first with no label,
  because the page's title says it. An expanded window puts them in one
  column, labelled, and the other groups in the next.
- **Search:** the field is the header, with the back button beside it. Results
  are grouped by kind, each row with its type as a `StatusTone.tag` pill. The
  Invoices group opens the register searched for the same words: the search
  itself reads no invoices.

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
- **Used on:** the sign-in screen (horizontal, as the heading), the
  startup screen, and the bar of the workspace steps (horizontal at its
  smallest, 120 px; left out above 150 % text).

## Launcher and launch screen

- **Icon:** the kit's `favicons/favicon.svg`, a forest tile with the mint
  receipt.
  - **Android 8+:** adaptive icon (`mipmap-anydpi-v26/ic_launcher.xml`).
    The background is `#0B3C2F`; the foreground is the receipt, 52 dp high
    on the 108 dp canvas, inside the 66 dp safe zone.
  - **Android 13+ themed icons (BRAND-2):** the `<monochrome>` layer is the
    same receipt in one colour with the peso cut out as transparency. The
    launcher tints it.
  - **Older Android:** the rounded tile, in `mipmap-*dpi/ic_launcher.png`.
  - **iOS:** the square tile at every `AppIcon.appiconset` size, with no
    alpha channel.
- **Launch screen:** the receipt icon, centred. Android: mint on black in
  light and dark, so it runs into the black loading screen (owner,
  2026-12-16). iOS: full colour on white, and mint on near-black `#0A1F19`
  in dark mode.
  - **Android 12+ (BRAND-2):** the system splash. `values-v31/styles.xml`
    and `values-night-v31/styles.xml` set `windowSplashScreenBackground`
    and `windowSplashScreenAnimatedIcon` (`@drawable/splash_icon`). The
    icon is the receipt alone, 140 dp high on the 288 dp canvas, inside the
    192 dp circle: mint in `drawable-*dpi` and `drawable-night-*dpi`.
    There is no forest disc.
  - **Android 11 and older:** `drawable/` and `drawable-v21/`
    `launch_background.xml` and `drawable-night/`, all black,
    through `values/` and `values-night/styles.xml`, as in BRAND-1.
  - **iOS (BRAND-2):** `LaunchScreen.storyboard` uses the named colour
    `LaunchBackground` (white; dark `#0A1F19`) and `LaunchImage`, which has
    a dark variant (`LaunchImageDark*.png`, the reversed icon).
- Untouched: `data_extraction_rules.xml`, the cleartext settings,
  `PrivacyInfo.xcprivacy`, the signing config and
  `scripts/check-apk-assets.sh`.

## Assets and how to regenerate them

```bash
bash apps/mobile/tool/brand_assets.sh /path/to/invoices-ph-brand-kit
```

It needs `uvx`, `sips` and Homebrew's `cairo`. The kit folder is not
committed. After a run, look at the pictures and run
`flutter test test/brand_theme_test.dart`.

| Files                                                                                | Made from                                                                                                                                       | With                             |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `assets/fonts/Inter-{Regular,Medium,SemiBold,Bold}.ttf`                              | `fonts/Inter-VariableFont_opsz,wght.ttf` at `wght` 400/500/600/700, `opsz` 14                                                                   | fontTools `varLib.instancer`     |
| `assets/fonts/Parkinsans-Bold.ttf`                                                   | `fonts/Parkinsans-VariableFont_wght.ttf` at `wght` 700                                                                                          | fontTools `varLib.instancer`     |
| `assets/fonts/OFL.txt`                                                               | The fonts' copyright notices, then the full SIL OFL 1.1 text from `openfontlicense.org/documents/OFL.txt`, unedited (the test pins its SHA-256) | By hand                          |
| `assets/brand/{,2.0x/,3.0x/}logo_horizontal_{full,reversed}.png` (240 px wide at 1x) | `logos/png-transparent/invoices-ph-horizontal-*.png`                                                                                            | `sips`                           |
| `assets/brand/{,2.0x/,3.0x/}logo_icon_{full,reversed}.png` (96 px wide at 1x)        | `logos/png-transparent/invoices-ph-icon-*.png`                                                                                                  | `sips`                           |
| `assets/brand/{,2.0x/,3.0x/}logo_icon_small.png` (24 px at 1x)                       | `favicons/favicon-16.svg`                                                                                                                       | CairoSVG                         |
| `assets/brand/launcher/*.svg` (not bundled in the app)                               | `favicons/favicon.svg`                                                                                                                          | The script                       |
| `android/…/res/mipmap-*dpi/ic_launcher.png`, `ic_launcher_foreground.png`            | `assets/brand/launcher/tile-rounded.svg`, `foreground.svg`                                                                                      | CairoSVG                         |
| `android/…/res/drawable-*dpi/launch_icon.png`, `drawable-night-*dpi/launch_icon.png` | `logos/png-transparent/invoices-ph-icon-{full,reversed}.png`                                                                                    | `sips`                           |
| `android/…/res/mipmap-*dpi/ic_launcher_monochrome.png`                               | `assets/brand/launcher/foreground.svg`, made one colour                                                                                         | CairoSVG, Pillow                 |
| `android/…/res/drawable-*dpi/splash_icon.png`, `drawable-night-*dpi/splash_icon.png` | `assets/brand/launcher/splash.svg`, made one colour (mint)                                                                                      | CairoSVG, Pillow                 |
| `ios/…/AppIcon.appiconset/*.png`                                                     | `assets/brand/launcher/tile-square.svg` at 1024 px                                                                                              | CairoSVG, Pillow (alpha removed) |
| `ios/…/LaunchImage.imageset/LaunchImage*.png`, `LaunchImageDark*.png`                | `logos/png-transparent/invoices-ph-icon-{full,reversed}.png`                                                                                    | `sips`                           |

Things to know:

- **Same bytes every run.** The script sets `SOURCE_DATE_EPOCH`, so the
  fonts' "modified" date is fixed and a re-run changes no file.
- **One colour from two.** CairoSVG can't cut the peso out (next point), so
  the monochrome layer and the splash icon are rendered in two colours, and
  then each pixel's alpha is set from how mint it is. Forest becomes
  transparent.
- **No hairline.** In `favicon.svg` the peso's bowl starts exactly where
  its stem ends, and two antialiased edges on one line leave a hairline.
  The mask-free copies start the bowl half a unit inside the stem.
- **The mask.** `favicon.svg` cuts the peso out of the receipt with an SVG
  `<mask>`. CairoSVG ignores it, and the receipt comes out blank. The
  script writes mask-free copies (`assets/brand/launcher/`) that draw the
  same shapes in forest over the mint receipt. The picture is the same.
- **`icon-512.png` differs.** The kit's `icon-512.png` and
  `apple-touch-icon-180.png` are a lighter drawing (smaller receipt,
  thinner peso) than `favicon.svg`. The app uses `favicon.svg`, as the
  ticket says.

## Lists with figures and segments (RON-379)

- `CountCardRow` (`lib/shared/widgets/cards/count_card_row.dart`) is the row of
  summary figures above a list. Give it a figure only when the server sent it
  for the whole list, or the app loads the whole list; never total one loaded
  page. Money is added in exact cents.
- `CountedSegments` switches between views of one list, and `ChoiceFilterChips`
  is a one-of-several filter whose choices stay in view.
- `EntityRowTile(selected: isOpenBeside(context, path))` marks the row whose
  record is open beside the list.
- RON-415: Credit Memos has no figures, segments or chips. Its one list is the
  web's register, with "New credit memo" in the bottom bar.
- RON-406: the new credit memo form uses menus for the type and the item, as
  on the web, and ends with `CreditMemoPaper`, a preview drawn in theme
  colours. A memo has no step track: its status is Not posted, Posted or
  Rejected. Refunds keep theirs.
- RON-407: a memo opens as its document: the number and where it stands, then
  the issued PDF or the draft `CreditMemoPaper`.

## Collect payment and Account (RON-381)

- **Collect payment**: the form is two blocks, what was received and "How it is
  applied". They stack on compact and medium windows and sit side by side on an
  expanded one. Each block has a `GlobalKey`, so turning the window keeps the
  typed text, the focus and the keyboard, and sends nothing.
- "Pay full balance" fills the server's balance, less the withholding typed, in
  exact cents. The button names the amount **applied to the invoice**, never the
  cash handed over.
- Tenders are `ChoiceChip` tiles with an icon and a word: five on a line, two on
  a line above 1.3x text. The chosen one has a `primary` outline.
- **Account**: the badge on the avatar leads to the photo's controls. A saved
  signature keeps the ways to replace it behind "Update".
- The Security row reads `twoFactorStateProvider`: the session's answer, then
  the Security screen's checks. It calls nothing itself, and shows no pill when
  the state is not known.
