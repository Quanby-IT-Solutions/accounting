# UIUX-P5 verification: every screen rebuilt from real-world inspiration

- **Ticket:** UIUX-P5 (the owner's request of 2026-12-13; the brief is
  `docs/uiux-p5-spec.md`).
- **Scope:** `apps/mobile` only. No backend, contract or web change.
- **Branch:** `mobile-app`. Base: `2b49e8cd`.
- **References:** `docs/design-inspiration.md` ("UIUX-P5"). **Rules:**
  `docs/brand.md` "The P5 look"; the P5 bullet in `.ruler/mobile-rules.md`.

UIUX-P4 kept every layout and the owner found the app unchanged. P5
rebuilds the theme's components, the shared widgets and every screen.

## Status

| Item | Result |
| --- | --- |
| Screens rebuilt | All eight areas of the spec |
| `flutter analyze` | No issues |
| `flutter test` (full) | 1852 passed, 1 failed: `offline_draft_test` "opening the Offline Queue online with a live lease…", the failure known before this ticket |
| New tests | `test/uiux_p5_*_test.dart`, seven files, 216 tests |
| Device: captures, accessibility sweep, logcat | **Not run after the rebuild** (see "Gaps") |

## Audit

The "before" pictures were taken on `emulator-5554` against a fresh sandbox
(the REL-2 seeds and `collection_history`): 184 pictures, 46 screens, light
and dark, 360x640 and the device's size. The capture's signed-out group
failed to start in time on a loaded machine, so sign-in, registration,
recovery and the buyer view were read from the code and from the app
running on the emulator. The problems found are the table "Audit of the P4
screens" in `docs/uiux-p5-spec.md`.

## What changed, by area

| Area | Before | After |
| --- | --- | --- |
| Foundations | Grey slab cards, radius 22; grey and outlined pills; 52 dp buttons, radius 16; upper-case kickers | Hairline cards, radius 16; six status tints (`BrandColors.status`); pill buttons, 56 dp primary; round avatars; `AppAvatar`, `AppGroupLabel`, `QuickAction`, `SummaryHeader`, `AppSurfaces`, `AppSizes` |
| Shell | Workspace in a grey capsule; small tab indicator; grey slab menu | The company as the header (avatar, name, branch, Switch); one tinted pill around the selected tab's icon and label; More opens on an identity card, then labelled hairline groups, Sign out alone |
| Dashboard | Search and filters, then a forest slab, then slab tiles | Period and Filters; the figure on a soft panel with a composition bar (drawn from the server's strings with integer arithmetic); Export as a quiet pill; a hairline 2x2 grid; counts; the search with the invoices it finds |
| Invoices | A slab per row, the number first, two buttons above the list | One hairline group: buyer avatar and name, number and date with the total at the right, pill and tag with the balance; a 52 dp search with Filters beside it; the filter sheet as radio rows with Reset and one Apply |
| Invoice detail | Tags, four facts and three paragraphs, one outlined button | `SummaryHeader` (status, Total due, balance and progress), quick actions (buyer link, email, PDF, receipts), one helper note, groups for PDFs, buyer, details, lines, totals, email history; one 56 dp action |
| QR scan | A plain camera box | A framed camera with a four-corner reticle and a persistent number-search panel |
| Editor | Locked branch field and a full-width Scan button first; slabs | Heading with a Scan pill; a quiet context block; buyer row with avatar and Change; a segmented sale type; lines as flat rows ending in the add rows; totals as fact rows; a bar with the amount due and Create & Post; a centred posted result; sheets with handle, title, Close and a pinned action |
| Credits | "Record refund" loudest; status only in the title | Buyer rows; an invoice header; rows with amount and pill; memo and refund open on `SummaryHeader` and a Requested → Approved → Posted track; decisions in the bottom bar (filled approve or post, outlined reject) |
| Collections | A facts slab and bare fields | Invoice strip with the balance due; the amount received as the large field; tender chips; a neutral unknown-outcome card; a centred recorded state; receipts with "Balance after" under each amount |
| Entry | Centred logo and a grey card | Left-aligned heading and sentence on every entry screen; the password checklist under its field, changing icon and word; one large code field for two-factor; a calm startup failure; the workspace chooser as avatar row, branch rows and "Reporting" apart |
| Account | A dozen fields under one label | Centred avatar, name and email; Name, Contact and Personal sections; Security as three sections; Delete last |
| Setup | A full-width button above every list; slab rows | Search, one filter line, count, one hairline group of rows with avatars and pills; the add action in a bottom bar (or in the empty state); forms in titled sections; the company logo as a header card; readiness as a checklist |
| Offline and downtime | Three buttons and three repeated reasons in a slab | One status card with one action; quick actions with the reason once; draft rows with a status pill and "Draft – not issued"; the report's exports as two tonal buttons, its totals as a hairline grid, the paper record as the one bottom action; the paper form in sections |

## Decisions

| Decision | Kind |
| --- | --- |
| Rebuild every screen from inspiration; apply the earlier package suggestions | Asked: the owner's request |
| Update existing test assertions that only pin the old look, each marked `UIUX-P5`; behaviour, access, money, offline and accessibility assertions stay | Asked: approved ("Yes, visual pins only") |
| Do not use Docker (disk full); finish without the sandbox | Asked: the owner's instruction |
| White page with hairline cards, not a grey page: the brand tests pin the white scaffold and the neutral palette of PR #48 | Mine |
| Status tints added to `brand_colors.dart` (six hues, light and dark) | Mine |
| Packages: none added (table in `docs/design-inspiration.md`) | Mine; `fl_chart` waits for a per-day report route |

## Existing test assertions changed (all marked `UIUX-P5`)

| File | Old → new |
| --- | --- |
| `uiux_phase0_components_test` | card colour `surfaceContainer` → `surface` (light), `surfaceContainerLow` (dark); `AppRadii.card` 22 → 16; `AppRadii.field` 16 → 14; Save height 52 → 56; `'ORIGINAL INVOICED'`, `'POSTED CREDITS'`, `'NET INVOICED'` → sentence case; `ChoiceChip` → `FilterOptionRow` |
| `uiux_phase1_dashboard_invoices_credits_test` | element order: search after the matching invoices; `ChoiceChip` → `FilterOptionRow` |
| `uiux_phase2_screens_test` | `'SETUP'` → `'Setup'` |
| `uiux_phase3_screens_polish_test` | dark section colour → `surfaceContainerLow`; the sign-in card's colour check → the heading "Welcome back"; `FilledButton` → `QuickAction` for "New offline draft"; `UnifiedKpiCard` → `OfflineMetricGrid`; company profile sections scrolled to: "Company logo", "Registration and tax", "Software and provider" |
| `uiux_p4_test` | the export action's contrast is checked on the page, not on the forest card |
| `mobile_list_pagination_ux_test` | `ChoiceChip` → `FilterOptionRow` |
| `credit_request_test`, `refund_request_test`, `collection_test` | "Try again" `OutlinedButton` → `FilledButton` |
| `offline_draft_test` | the OFF reference is the row's own title: `find.text(reference)` `findsNothing` → `findsOneWidget` (`textContaining` unchanged) |

One of these is a wording change, not only a look: the company profile
section "Registration & permits" is now "Registration and tax", with
permits in their own "Permits" section.

## Kept on purpose (a test or a rule pins it)

- Memo and refund rows keep "CM-… · Posted" as the title beside the pill.
- The editor's totals and tax lines show the server's plain decimals.
- Line quantity and price are edited on the row, not in a sheet.
- "Saved PDF versions" stays above the buyer and the lines.
- Staff access rows keep a checkbox; "Expires" keeps its label; reason
  dialogs stay dialogs; "Reset" stays in the filter sheet.

## Gaps and next action

- **Device checks after the rebuild were not run:** the "after" pictures,
  `integration_test/accessibility_sweep_test.dart` on Android and iOS, and
  logcat. Docker Desktop stopped when the disk filled, and the owner asked
  for it to stay off. The layouts were checked by widget tests at 360x640
  and 200 % text, and by off-screen renders. Next action: free disk space,
  start the sandbox, run the capture and the sweep, and add the pictures
  here.
- **Device tests that read the old layout** will need the same visual-pin
  updates when they run, for example
  `integration_test/collection_test.dart:236` (an `OutlinedButton`
  "Collect payment", already a `FilledButton` before P5).
- **The buyer view** shows only the invoice number and expiry: the link's
  data carries nothing else.
- **No trend chart:** the report has totals only.
- **Not grouped by date or status:** the register stays in the server's
  order.
- `dart format` still reports older drift in files this ticket did not
  write (for example `test/mobile_list_pagination_ux_test.dart`).
