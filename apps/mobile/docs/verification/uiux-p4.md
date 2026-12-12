# UIUX-P4 verification: polish against real-world inspiration

- **Ticket:** UIUX-P4 (the owner's goal; the full brief is
  `docs/uiux-p4-spec.md`).
- **Scope:** `apps/mobile` only. No backend, contract or web change.
- **Branch:** `mobile-app`. Base: `e042a550`. Theme: the brand theme on
  `mobile-app` (PR #48 was still open and is not part of this).
- **References:** `docs/design-inspiration.md`. **Rules:** `docs/brand.md`,
  "Layout, status and motion".

This is a refinement of UIUX-P0 to P3, not a rebuild: the audit found the
screens consistent, with a few problems that repeated across them. Each was
fixed once, in a shared widget or the theme.

## Audit: ranked issues

Found on the "before" pictures (item 1). Principle = the one it breaks
(`docs/uiux-p4-spec.md`).

| #   | Severity | Area    | Screen                                             | What was wrong                                                                          | Impact                                             | Principle | Result |
| --- | -------- | ------- | -------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------- | --------- | ------ |
| 1   | High     | B       | Invoices, Credit Memos                             | The invoice number was cut ("SI-B001-000000…") because the total sat beside it          | The row's identity could not be read               | P1        | Fixed  |
| 2   | High     | C, E, I | Invoice detail, credit memo, refund, offline facts | A fact's value started mid-row, left-aligned; amounts did not line up                   | Money was hard to scan and compare                 | P1, P5    | Fixed  |
| 3   | High     | all     | Every status                                       | Status was a word on a tint, or plain text ("Status: Posted", "draft")                  | Tone carried by colour; easy to miss               | P1        | Fixed  |
| 4   | High     | J       | Every screen change                                | The platform's default zoom for every change, tabs included; nothing for reduced motion | Motion said nothing about where a screen came from | P6        | Fixed  |
| 5   | Medium   | A       | Dashboard                                          | Export CSV was a white full-width button, louder than the net figure                    | The eye went to the action, not the amount         | P1, P2    | Fixed  |
| 6   | Medium   | B, E    | Invoices, Credit Memos tabs                        | Two stacked full-width buttons pushed the list down (one row visible at 360x640)        | Less of the list on screen                         | P2        | Fixed  |
| 7   | Medium   | C       | Invoice detail                                     | Total due had the same weight as the date                                               | The figure the user came for did not stand out     | P1        | Fixed  |
| 8   | Medium   | J       | Result messages, dialogs                           | Default snackbar and dialog styling, off the brand                                      | Inconsistent look                                  | P5        | Fixed  |
| 9   | Medium   | J       | Empty, failed, offline states                      | A bare grey outline icon; the state appeared with no cue                                | A new state was easy to miss                       | P4, P6    | Fixed  |
| 10  | Medium   | F       | Collect payment                                    | The form kept the navigation pill, unlike every other form                              | A stray tab tap could leave a half-filled form     | P2        | Fixed  |
| 11  | Medium   | F       | Payments and receipts                              | Rows gave no sign that they open a receipt                                              | Hidden detail                                      | P3        | Fixed  |
| 12  | Medium   | H       | Tax settings and other setup lists                 | "Active" read as a waiting status                                                       | Wrong signal                                       | P1        | Fixed  |
| 13  | Medium   | I       | Offline Queue                                      | The empty list had a message but no title                                               | Weak empty state                                   | P4        | Fixed  |
| 14  | Low      | C       | Invoice detail                                     | Collect payment is outlined, under a tonal Create buyer link                            | The main action is not the loudest                 | P2        | Gap    |
| 15  | Low      | E       | Credit history rows                                | Status is part of the title ("RET-… · Posted")                                          | No pill in the list                                | P1        | Gap    |
| 16  | Low      | E       | Refund detail                                      | Approve and Reject are in the body, not at the bottom                                   | Action placement differs                           | P2        | Gap    |
| 17  | Low      | A       | Dashboard                                          | No trend                                                                                | No sense of direction over the period              | P3        | Gap    |
| 18  | Low      | I       | Downtime Report                                    | Four actions in three button styles                                                     | Unclear main action                                | P2        | Gap    |

D (editor), G (sign-in, startup, workspace) and H (More, Account) had no
issue of their own above low; they changed only through the shared pieces
(transitions, status pills, dialogs, result messages).

## What changed

| Area | Change                                                                                                                                  | Principle | Where                                                                                      |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------ |
| J    | Motion tokens: a 300 ms page step and Material's standard, decelerate and accelerate curves; `AppMotion.reduced`                        | P6        | `lib/core/theme/app_styles.dart`                                                           |
| J    | Screens open along the shared axis (Android; iOS keeps its push); tabs fade through; no transition with reduced motion; no fill painted | P6        | `lib/core/theme/app_page_transitions.dart`, `flex_theme_config.dart`, `app_router.dart`    |
| J    | Status pill: an icon per tone beside the word; tags have none; "Active" is a done status                                                | P1        | `lib/shared/widgets/lists/status_pill.dart`                                                |
| J    | `FactRow`: value at the right edge, tabular figures, one semantics node, optional status pill                                           | P1, P5    | `lib/shared/widgets/lists/fact_row.dart`                                                   |
| J    | Result message on the inverse surface, floating; dialog title in the heading face                                                       | P5        | `flex_theme_config.dart`                                                                   |
| J    | State icon on a soft tile that settles in once (not with reduced motion)                                                                | P4, P6    | `lib/shared/widgets/states/view_state.dart`                                                |
| A    | Export CSV is a quiet wash on the hero card                                                                                             | P1, P2    | `lib/shared/widgets/cards/hero_summary_card.dart`                                          |
| B    | A name that would be cut takes the row's width; the amount and status move under it                                                     | P1        | `lib/shared/widgets/lists/entity_row_tile.dart`                                            |
| B    | Two ready tab actions share one row                                                                                                     | P2        | `lib/core/navigation/shell/app_shell.dart`                                                 |
| C    | Total due is the largest figure; facts are `FactRow`s                                                                                   | P1        | `invoice_detail_screen.dart`                                                               |
| E    | Status as a pill in memo and refund facts; values right-aligned                                                                         | P1        | `invoice_credits_screen.dart`                                                              |
| F    | The collection form hides the navigation pill; receipt rows show a chevron                                                              | P2, P3    | `app_shell.dart`, `collection_history_screen.dart`                                         |
| H    | "Active" reads as done (a check)                                                                                                        | P1        | `status_pill.dart`                                                                         |
| I    | Offline facts are `FactRow`s; a mapping's status is a pill; the empty queue has a title                                                 | P1, P4    | `offline_widgets.dart`, `offline_reconciliation_screen.dart`, `offline_draft_screens.dart` |

No route, grant, capability key, network call, write flow or offline rule
changed (item 4). Money is still a decimal string everywhere; nothing is
computed on the phone that was not before.

## Decisions

| Decision                                                                                                                                                                                                                                                                                                                                                                                          | Kind                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Browse public inspiration pages; no sign-in, sign-up or purchase; pictures stay out of the repo                                                                                                                                                                                                                                                                                                   | Asked: approved       |
| Packages `flutter_animate`, `animations`, and `fl_chart` only with a server series                                                                                                                                                                                                                                                                                                                | Asked: approved       |
| Microcopy for clarity (one change: the empty Offline Queue's title)                                                                                                                                                                                                                                                                                                                               | Asked: approved       |
| Console check: logcat and the device tests' network log                                                                                                                                                                                                                                                                                                                                           | Standing              |
| Branch: pushed to `mobile-app`, no PR                                                                                                                                                                                                                                                                                                                                                             | Standing              |
| **`flutter_animate` not added.** Its widget starts a timer when it is built, which fails every test that shows a screen for one frame (found on `navigation_shell_test`). The one entrance uses a built-in tween instead                                                                                                                                                                          | Mine                  |
| **`fl_chart` not added.** The dashboard report has totals only, no series                                                                                                                                                                                                                                                                                                                         | Mine (goal)           |
| **Transitions paint no fill.** The package's default filled a box in a non-brand colour between a screen's rows and the shell's surface, which also hid their ink (caught on the device, then pinned by a test with a red check)                                                                                                                                                                  | Mine                  |
| **Rows change layout only when the title would be cut,** so the standard two-line row keeps its 76 px (an existing test)                                                                                                                                                                                                                                                                          | Mine                  |
| **Research: two reading passes, then a browsing pass in Chrome.** The Claude browser extension was not connected, so the installed Chrome was driven by the repo's Playwright with a fresh, empty profile (no sign-in). That pass read m3.material.io and Apple's HIG and looked at real screens in Mobbin's public galleries; what was seen is in `docs/design-inspiration.md`, "Seen in Chrome" | Mine                  |
| **A capture tool was added** (`integration_test/screen_capture_test.dart`): every screen, light and dark, 360x640 and the device's size, sent to a receiver on the developer's machine. It asserts nothing and is skipped without `CAPTURE_URL`                                                                                                                                                   | Mine                  |
| **`.ruler/mobile-rules.md` gained a rule bullet** (layout, status and motion), so `ruler apply` was run                                                                                                                                                                                                                                                                                           | Mine (a rule changed) |

### Packages

| Package                 | Result          | Why                                                                      |
| ----------------------- | --------------- | ------------------------------------------------------------------------ |
| `animations` 3.0.0      | **Added**       | Shared axis into a screen, fade through between tabs                     |
| `flutter_animate`       | Declined        | Starts a timer on build; breaks one-frame tests                          |
| `fl_chart`              | Declined        | No series from the dashboard endpoint                                    |
| `flutter_slidable`      | Declined (spec) | The register has a row menu; swipe-only actions hurt screen-reader users |
| `wolt_modal_sheet`      | Declined (spec) | Material sheets kept                                                     |
| `toastification`        | Declined (spec) | The SnackBar is restyled instead                                         |
| `lottie`, `rive`        | Declined (spec) | No brand animation assets                                                |
| `shimmer`               | Declined (spec) | `skeletonizer` already used                                              |
| `smooth_page_indicator` | Declined (spec) | No carousel                                                              |

## Runs

| Check                                                                                                   | Result                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dart format` (changed files) / `flutter analyze`                                                       | clean                                                                                                                                                                                                                                                                           |
| `flutter test test/uiux_p4_test.dart test/uiux_p4_actions_test.dart test/uiux_p4_collections_test.dart` | 28 of 28, new: motion tokens and reduced motion, page transitions (shared axis, none with reduced motion, no fill), status pill icons, fact row alignment and semantics, row layout, state view, hero action and result-message contrast, tab actions, the collection form rule |
| Red check                                                                                               | With the transition's fill put back, "the transition paints no fill" fails on Flutter's own ink assertion; restored, it passes                                                                                                                                                  |
| `flutter test` (whole suite)                                                                            | 1618 passed, 1 failed: the known `offline_draft_test` (a fixed date that has passed)                                                                                                                                                                                            |
| Existing tests                                                                                          | none modified                                                                                                                                                                                                                                                                   |
| Release build                                                                                           | `flutter build apk --release --obfuscate --split-debug-info=<outside the repo>` with a throwaway key: built (105.1 MB); `scripts/check-apk-assets.sh`: "no env file, key material or debug symbols among 526 entries". APK and key deleted                                      |

The full suite was run again on the last commit, after the docs-only
commits (no file under `lib`, `test` or `integration_test` changed since
the device runs): 1618 passed, the same one known failure.

One of the earlier full runs on the final code also failed
`downtime_report_test` "CSV: same filters, checked, shared, then deleted"
(the shared-file list was empty). It ran while commits were being made on
the same machine; the file passed three times alone and in the full run
after it. It is listed here as a flake, not fixed.

`dart format` still reports seven files in `lib/` and `test/` with older
drift. They are not part of this ticket and were left alone.

### Device

Fresh sandbox, the four REL-2 seeds (`documents`, `refund_decision`,
`manual_history`, `offline_reconciliation`) and `collection_history` for the
collection screens.

| Check                                                                        | Android (`emulator-5554`, API 37)                               | iOS (iPhone 17 simulator, iOS 26.5)                   |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------- |
| "Before" pictures, on `e042a550`                                             | 204 (51 screens, light and dark, 360x640 and the device's size) | 204                                                   |
| "After" pictures, on the final code                                          | 204, 0 framework errors                                         | 204, 0 framework errors                               |
| `integration_test/accessibility_sweep_test.dart`, run once on the final code | 6 of 6; 51 routes; 78 requests, all 2xx; 0 violations           | 6 of 6; 51 routes; 78 requests, all 2xx; 0 violations |
| logcat over the capture and sweep                                            | 0 Flutter errors, 0 exceptions, 0 overflow                      | (the test log: 0 framework errors)                    |

An earlier capture, before the last fix, did report a framework error on
Android: the transition's fill between list rows and their surface. That is
the fix and the test in "Decisions"; the final capture and both sweeps ran
after it.

The full sets of pictures stay outside the repository; the ten composites
below are the record. The sweep covers 360x640 at 200 % text, with and
without the keyboard, on every route.

## Before and after

Android, the same screens before (top row) and after (bottom row). Each
area's four pictures are named under it.

**A. Dashboard** (staff light, dark, 360x640; administrator, All branches)

![Dashboard](uiux-p4/a-dashboard.png)

**B. Invoices register** (light, dark, 360x640; Credit Memos tab)

![Register](uiux-p4/b-register.png)

**C. Invoice detail** (issued light, dark; charge invoice; draft)

![Invoice detail](uiux-p4/c-detail.png)

**D. Invoice editor** (new light, dark; historical record; a draft the
phone can't edit)

![Editor](uiux-p4/d-editor.png)

**E. Credit memos and refunds** (an invoice's credits; a memo light, dark;
a refund)

![Credits](uiux-p4/e-credits.png)

**F. Collections and receipts** (collect; payments and receipts light,
dark; a receipt)

![Collections](uiux-p4/f-collections.png)

**G. Sign-in, startup, workspace** (sign-in light, dark; startup offline;
workspace)

![Sign-in](uiux-p4/g-signin.png)

**H. More, Setup, Account** (More; Tax Settings; Customers; Account)

![Setup](uiux-p4/h-setup.png)

**I. Offline and downtime** (Offline Queue; Reconciliation light, dark;
Downtime Report)

![Offline](uiux-p4/i-offline.png)

**iOS simulator** (register, invoice detail, credit memo, dashboard dark)

![iOS](uiux-p4/ios.png)

## Gaps

- **Low issues left** (audit 14 to 18):
  - Collect payment stays outlined on the invoice (14):
    `integration_test/collection_test.dart` finds it as an `OutlinedButton`.
  - Credit history rows keep the status in the title (15):
    `test/credit_history_test.dart` reads that text.
  - Refund Approve and Reject stay in the body (16), and the Downtime
    Report keeps its four buttons (18): moving them changes screens that
    several tests walk; left for a ticket that may update those tests.
  - No dashboard trend (17): needs a series from the server.
- **Inspiration:** every area has three or more shipped-product
  references, and real screens were looked at in Chrome: Mobbin's public
  galleries, and the Google Play listing screenshots of GCash, Maya, Xero,
  QuickBooks and Zoho Invoice. Those are the screens each vendor chose to
  show, not whole flows; Mobbin shows only its first rows without an
  account.
- **Ideas seen and not taken** (each is a new feature or needs the server,
  so outside this pass):
  - Outstanding invoices as a second large figure on the dashboard (Xero,
    QuickBooks, Zoho Invoice all lead with it), with a current and overdue
    split.
  - The register grouped by status (Xero).
  - A "needs attention" card on the dashboard (QuickBooks).
- **Motion on a real phone:** the transitions were seen only through the
  tests and the emulator; nobody judged their feel on a device in the hand.
- **VoiceOver on a physical iPhone:** not attempted (goal). It stays with
  the REL-5 release sign-off.
- **PR #48** (neutral grey theme) is still open. It changes the same theme
  files; whoever merges it should re-run `test/uiux_p4_test.dart` and the
  sweep.
