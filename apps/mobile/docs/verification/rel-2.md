# REL-2 verification record

- **Ticket:** REL-2 Make every screen accessible and small-screen safe
  (`docs/mobile/TICKETS.md`, item 62).
- **Dependencies:** OFF-8, CRD-6 and DLV-3, done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-12.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a fresh
    FND-2 sandbox.
- **Checklist:** [`../acceptance.md`](../acceptance.md).

## Decisions

- **Asked:** none.
- **Standing:**
  - **No backend or contract change.** No capability key: the ticket covers
    every screen.
  - **Shared fixes, not per-screen patches:**
    - the label fixes are on `IconButton.tooltip`;
    - the keyboard fix is in `ListFilterBar`, which serves four lists;
    - the header cap is the new `CappedHeader`;
    - the focus fix is in the shell's Tab action.
  - **Proof is a device sweep plus unit tests:** the sweep runs every
    reachable screen against real sandbox data. The ticket's "golden tests
    at large text scale" are met by layout checks (no overflow, guidelines)
    rather than pixel goldens, which would break on every copy change.
  - **Existing tests unchanged:** no assertion was edited or removed.

## Scope extracted from the ticket

- **User story:** a user who relies on a screen reader or large text can
  use every screen.
- **Capability:** none.
- **Risky flow:** none. The PDF rule (guide §6) is checked.
- **In scope:** fixes across screens and the checklist
  (`apps/mobile/docs/acceptance.md`).
- **Out of scope:** new features.
- **Current → required:**
  - Before: checks were per screen in 21 test files, with no sweep of every
    screen at 360×640.
  - Found by the sweep:
    - two unlabelled buttons on every screen and on sign-in;
    - four overflows with the keyboard or at 200 %;
    - a hardware-keyboard Tab that could reach a covered page.
  - Now: all fixed, and the sweep runs clean.

## Defects found and fixed

| Defect | Where | Fix |
| --- | --- | --- |
| The theme button, on every signed-in screen, had no label: the wrapping `Tooltip` widget does not label the button's own node | `shared/widgets/theme_mode_toggle.dart` | `IconButton.tooltip` ("Theme: …. Tap to change"), or a `Semantics` label when the tooltip is off |
| The password show/hide button on sign-in had no label | `features/auth/presentation/screens/login_screen.dart` | Tooltip "Show password" / "Hide password" |
| The register, Customers and Products & Services overflowed (10, 40 and 96 px) with the keyboard up: the pinned filter bar was taller than the space left | `shared/widgets/lists/list_filter_bar.dart` | Under 480 points left above the keyboard, the bar caps at 40 % and scrolls. It reads the view's height and rebuilds on metric changes (`ViewHeightBuilder`), because a `Scaffold` body's `MediaQuery` never sees the keyboard. A `GlobalKey` keeps the search field's focus when the wrapper changes |
| The adjustment notice overflowed by 204 px at 200 %, and the paper source copy by 116 px with the keyboard up | `offline_reconciliation_screen.dart`, `manual_invoice_history_screen.dart` | Facts and actions in `CappedHeader` (at most 45 %, scrolls), with the PDF below |
| Tab with a hardware keyboard could move focus into a page covered by the one on view (a list under its detail). That page isn't laid out: an assertion in debug, an invisible focus in release | `core/navigation/shell/app_shell.dart` (`_ShellTraversal`) | Only focus nodes whose route is current take part (`ModalRoute.isCurrentOf`) |

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | With TalkBack and VoiceOver, every control has a label and focus follows the visual order | PASS | **Device:** on all 47 screens, `labeledTapTargetGuideline` and `androidTapTargetGuideline` pass at the top and at every scroll step. Tab order never moves up within a scroll area, except along a row. **Unit:** every `IconButton` in `lib/` has a tooltip; nothing reorders focus or semantics; the theme button reads its label; Tab never reaches a covered page. **Red check:** without the shell fix, that test fails. |
| 2 | At 360×640 with 200 % text, forms aren't clipped and every action stays reachable | PASS | **Device:** every screen at 360×640 and 200 %, scrolled to the end in steps, then with the keyboard up: no overflow or other framework error, and the guidelines pass at each step. **Unit:** a filter bar with the keyboard up is capped at 136 points, scrolls to "Clear filters", and the focused search keeps the keyboard. A tall header over a PDF scrolls to its last action ("Print"), with the PDF keeping the rest. |
| 3 | With camera or file permission denied, a manual alternative works | PASS | Existing tests, which passed in this suite: `invoice_scan_test.dart` (QR camera denied → invoice number search opens the register searched, also at 320 px and 200 %), `invoice_scan_sheet_test.dart` (camera or photos denied → file upload and manual entry stay), `account_test.dart` (camera denied for the profile photo). |
| 4 | The official PDF is never redesigned as a phone receipt; only native cards adapt | PASS | **Unit:** the only PDF built on the phone is the printed list of manual records (OFF-5). The invoice document, the buyer view and the credit memo show the server's bytes as rasterised pages (`PdfPages`), and no receipt layout exists. **Device:** the document, draft PDF, memo PDF, paper copy and notice screens passed the sweep at 200 %, with only their native cards and headers adapting. |

### Key / 403

No capability key and no server change, so there is no allow/deny case.

## Device runs

| Run | Result | Cause | Fix |
| --- | --- | --- | --- |
| 1 (discovery) | Signed out: two unlabelled buttons. Both signed-in walks stopped early (13 screens audited) | **App:** the theme and password buttons had no label; the register overflowed with the keyboard up. **Test:** the workspace choice was made at small size; full-screen routes have no NavigationBar to find the router by | Labels fixed; the choice is made at normal size; the router is found through the root Navigator |
| 2 (discovery) | 47 screens audited. Labels and tap targets passed. Overflows on 5 screens; Tab assertions on 4 | **App:** the overflows above; `_ShellTraversal` sorted covered pages. **Test:** focus started from the root scope | Filter bar and `CappedHeader` fixes; focus starts in the top route's scope, as the Navigator does |
| 3 (discovery) | 47 audited. Keyboard overflows left on 3 lists; Tab assertions with their stack | **App:** the bar never saw the keyboard (body `MediaQuery`); the stack pointed to `_ShellTraversal` | `ViewHeightBuilder` with a `GlobalKey`; the shell's Tab skips routes that are not current |
| **4 (final, validating)** | **3 of 3 passed in one run** on a fresh sandbox, freshly seeded: 47 screens, 0 violations | | |

- **Runs 1–3:** discovery runs on one seeded sandbox, used to find the
  defects. Each run's app change is listed above.
- **Run 4:** the single validating run. Logcat: 0 Flutter errors; 0 matches
  for `session_token`, `Idempotency-Key` or `bodyBase64`. Network: 73
  requests, all 2xx.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test test/accessibility_test.dart` | 8 passed |
| `flutter test` (whole suite) | 1308 passed, 1 failed (pre-existing, below) |
| Red check (the shell's current-route filter removed) | 1 failed ("Tab never reaches a page covered by the one on view"); restored, all passed |
| Device `integration_test/accessibility_sweep_test.dart` (fresh sandbox, four seeds), final single run | 3 of 3 passed; 47 screens, 0 violations |
| Backend, contracts, `ci-unit-tests.sh` | not run: nothing outside `apps/mobile` changed |

## Gaps

- **Not swept on the device:** two-factor, the required password change,
  startup and the QR scanner. They need a live sign-in challenge, a flagged
  account or the camera. Their own widget tests cover small sizes.
- **Physical screen readers:** the sweep checks what TalkBack and VoiceOver
  read (labels, order) through Flutter semantics. A walk-through with
  TalkBack on, and with VoiceOver on an iPhone, is a manual release check
  (REL-5 sign-off).
- **Sweep data:** one record of each kind from the seeds. Very long lists
  and names are covered by the screens' own widget tests.

## Pre-existing failures (untouched code, noted once)

- **`test/offline_draft_test.dart`:** "opening the Offline Queue online with
  a live lease saves the customers…". It uses a fixed lease date that has
  passed (noted in OFF-8).
