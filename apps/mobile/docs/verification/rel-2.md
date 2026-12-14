# REL-2 verification record

- **Ticket:** REL-2 Make every screen accessible and small-screen safe
  (`docs/mobile/TICKETS.md`, item 62).
- **Dependencies:** OFF-8, CRD-6 and DLV-3, done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-12.
  - Android emulator (`Pixel_8_Pro`, `emulator-5554`) with **TalkBack
    running**.
  - iPhone 17 simulator (iOS).
  - Both against an FND-2 sandbox seeded for the sweep.
- **Checklist:** [`../acceptance.md`](../acceptance.md).

## Decisions

- **Asked (owner, 2026-12-12):**
  - **VoiceOver evidence:** "I'll do a VoiceOver pass" (the recommended
    option). The owner listens with VoiceOver on a physical iPhone, through
    sign-in, the invoice list, an invoice, a credit memo and the Downtime
    Report. Anything reported is fixed, and the result is recorded here.
  - **VoiceOver, closed (owner, 2026-12-12):** "Defer to REL-5 sign-off"
    (the recommended option).
    - REL-2 passes on two pieces of evidence:
      - the iOS simulator sweep of the semantics tree VoiceOver reads
        (labels, order and tap targets on 51 screens, 0 violations);
      - the real TalkBack run (447 of 447 controls labelled in TalkBack's
        tree).
    - The spoken listening pass, with VoiceOver on a physical iPhone and
      TalkBack on a phone, is a REL-5 release sign-off item.
  - **Spoken VoiceOver test waived (owner, 2026-12-12):** "no need for
    voiceover test just pass it". REL-2 is PASS on the evidence above.
    A spoken TalkBack pass was also tried on the Android 17 emulator. It
    could not run, because `adb`-injected swipes, keyboard shortcuts and
    touches don't reach TalkBack there.
- **Standing:**
  - **No backend or contract change.** No capability key: the ticket covers
    every screen.
  - **Shared fixes, not per-screen patches:**
    - the label fixes are on `IconButton.tooltip`;
    - the keyboard fix is in `ListFilterBar`, which serves four lists;
    - the header cap is the new `CappedHeader`;
    - the focus fix is in the shell's Tab action;
    - the scan page switches to one scrolling list when short of height.
  - **Proof:**
    - a device sweep of every screen, run on Android with TalkBack on and on
      the iOS simulator;
    - Android's real accessibility tree (what TalkBack reads), captured
      during the TalkBack run;
    - unit tests.
  - **Layout checks instead of pixel goldens:** the ticket's "golden tests
    at large text scale" are met by layout checks (no overflow, platform
    guidelines), which don't break on every copy change.
  - **iOS build fix:** `ios/Podfile` still required
    `awesome_notifications`' pod script, and that plugin is no longer a
    dependency. So `pod install` failed, and iOS had not built since MOB-1.
    The two stale blocks were removed; nothing else in the iOS project was
    committed. The generated `Podfile.lock`, `project.pbxproj` and
    `Package.resolved` changes from the local build were reverted and are
    left to REL-6.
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
    screen and no screen-reader run.
  - Found by the sweep:
    - two unlabelled buttons;
    - six overflows (with the keyboard or at 200 %);
    - a hardware-keyboard Tab that could reach a covered page.
  - Now: all fixed. The sweep is clean on Android with TalkBack and on iOS.

## Defects found and fixed

| Defect | Where | Fix |
| --- | --- | --- |
| The theme button, on every signed-in screen, had no label: the wrapping `Tooltip` widget does not label the button's own node | `shared/widgets/theme_mode_toggle.dart` | `IconButton.tooltip` ("Theme: …. Tap to change"), or a `Semantics` label when the tooltip is off |
| The password show/hide button on sign-in had no label | `features/auth/presentation/screens/login_screen.dart` | Tooltip "Show password" / "Hide password" |
| The register, Customers and Products & Services overflowed (10, 40 and 96 px) with the keyboard up | `shared/widgets/lists/list_filter_bar.dart` | Under 480 points left above the keyboard, the bar caps at 40 % and scrolls. It reads the view's height and rebuilds on metric changes (`ViewHeightBuilder`), because a `Scaffold` body's `MediaQuery` never sees the keyboard. A `GlobalKey` keeps the focused search field, and so the keyboard |
| The adjustment notice overflowed by 204 px at 200 %, and the paper source copy by 116 px with the keyboard up | `offline_reconciliation_screen.dart`, `manual_invoice_history_screen.dart` | Facts and actions in `CappedHeader` (at most 45 %, scrolls), with the PDF below |
| The QR scan page with the camera denied overflowed by 56 px with the keyboard up, while the user typed the invoice number (the manual path, AC3) | `features/delivery/presentation/invoice_scan_screen.dart` | Under 420 points the page scrolls, with the camera or its message at a fixed height. `GlobalKey`s keep the number field (and its focus) and the camera across the switch |
| The startup "Could not check your session" screen overflowed by 92 px with little height | `core/widgets/startup_screen.dart` | It scrolls |
| Tab with a hardware keyboard could move focus into a page covered by the one on view. That page isn't laid out: an assertion in debug, an invisible focus in release | `core/navigation/shell/app_shell.dart` (`_ShellTraversal`) | Only focus nodes whose route is current take part (`ModalRoute.isCurrentOf`) |

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | With TalkBack and VoiceOver, every control has a label and focus follows the visual order | PASS (owner waived the spoken VoiceOver test) | **TalkBack on the emulator:** the TalkBack service was bound for the whole run. Android's accessibility tree (what TalkBack reads) was dumped every 4 s: 69 dumps of the app across the run, 447 actionable nodes, **447 labelled** (text or description; every text field by its label). **Sweep (Android with TalkBack, and iOS):** on all 51 screens, `labeledTapTargetGuideline` and `androidTapTargetGuideline` pass at the top and at every scroll step. Tab order never moves up within a scroll area, except along a row. **Unit:** every `IconButton` has a tooltip; nothing reorders focus or semantics; the theme button reads its label; Tab never reaches a covered page. **Red check:** without the shell fix, that test fails. |
| 2 | At 360×640 with 200 % text, forms aren't clipped and every action stays reachable | PASS | **Sweep (Android and iOS):** every screen at 360×640 and 200 %, scrolled to the end in steps, then with the keyboard up: no overflow or other framework error. **Unit:** a filter bar with the keyboard up is capped at 136 points, scrolls to "Clear filters", and the focused search keeps the keyboard. A tall header over a PDF scrolls to its last action. |
| 3 | With camera or file permission denied, a manual alternative works | PASS | **Device (Android and iOS):** the QR scanner with the camera denied shows the reason. In the manual search it typed an invoice number, which opened the register filtered by it: Android run 7 (TalkBack on) and iOS run 9. **Unit:** the same at 360×640, 200 %, with the keyboard up. **Existing tests:** `invoice_scan_test.dart` (camera denied → number search), `invoice_scan_sheet_test.dart` (camera or photos denied → file upload and manual entry), `account_test.dart` (camera denied for the profile photo). |
| 4 | The official PDF is never redesigned as a phone receipt; only native cards adapt | PASS | **Unit:** the only PDF built on the phone is the printed list of manual records (OFF-5). The invoice document, the buyer view and the credit memo show the server's bytes as rasterised pages (`PdfPages`), and no receipt layout exists. **Sweep:** the document, draft PDF, memo PDF, paper copy and notice screens are clean at 200 %; only their native cards and headers adapt. |

### Screens covered (51)

- **Signed out:** sign-in, registration, password recovery (request and
  reset), the buyer view.
- **Startup:** the session check with no connection, which offers Retry.
- **Two-factor:** the code screen, using the sandbox's two-factor account.
  Nothing is submitted.
- **Required password change:** the sandbox's flagged account. Nothing is
  submitted.
- **The business administrator:**
  - the workspace chooser;
  - in All branches: every setup screen, the Offline Queue and its
    preparation, Downtime Records with a paper record and its copy,
    Reconciliation, the Downtime Report and its paper form, and the Account
    with security and deletion.
- **Branch staff:**
  - invoices: the register, new and historical invoices, a draft (detail,
    edit, draft PDF), and an issued invoice with its saved document;
  - credits: Credit Memos, an invoice's credits, a memo and its PDF, the
    credit and refund requests, and a refund;
  - offline: the Offline Queue, its preparation, a new offline draft, and an
    adjustment notice;
  - the QR scanner with the camera denied.

### Key / 403

No capability key and no server change, so there is no allow/deny case.

## Device runs

| Run | Where | Result | Cause | Fix |
| --- | --- | --- | --- | --- |
| 1–3 (discovery) | Android | Found the label, overflow and Tab defects; 13, then 47 screens audited | **App:** the defects above. **Test:** the workspace choice was made at small size; the router was found through the NavigationBar; focus started outside the route | App fixes; test fixes |
| 4 | Android | 3 of 3 passed, 47 screens | | (the four screens below were added after this) |
| 5 (discovery, TalkBack on) | Android | 51 screens. New: startup and QR scan overflows. The violation list was shared across tests | **App:** startup and scan overflows. **Test:** a shared list; a wrap-around flagged as a jump; the search check expected text the register does not show. Android's "App Compatibility" dialog covered every tree dump | App fixes; per-test lists; the start of the Tab walk counts as seen; the register's filter is checked; the dump loop closes the dialog |
| 6 (TalkBack on) | Android | 51 screens, 0 violations; the staff search check failed (test) | TalkBack's own "send notifications" prompt covered the dumps | Prompt closed and TalkBack's notification permission granted |
| **7 (validating, TalkBack on)** | Android, fresh sandbox, four seeds | **50 screens, 0 violations.** The two-factor test failed in the shared sign-in helper (a 2 s timing race that retried "Sign in" on the code screen) | **Test** | The sweep signs the two special accounts in directly |
| **8** | Android, TalkBack on | The two-factor test alone: **passed**, `/two-factor` clean | | |
| **9 (validating, iOS)** | iPhone 17 simulator | **6 of 6 passed: 51 screens, 0 violations** | | |

- **App code:** unchanged after run 5. Runs 6–9 changed only the test and
  the dump tooling.
- **Logcat (Android, runs 7–8):** 0 Flutter errors; 0 matches for
  `session_token`, `Idempotency-Key` or `bodyBase64`.
- **Network:** Android run 7 had 79 requests, iOS run 9 had 80. Every one
  was 2xx except Android's two `connectionError`s, from the deliberate
  offline startup test.
- **TalkBack:** turned off again after the runs.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test test/accessibility_test.dart` | 9 passed |
| `flutter test test/invoice_scan_test.dart` (scan layout change) | 10 passed |
| `flutter test` (whole suite) | 1309 passed, 1 failed (pre-existing, below) |
| Red check (the shell's current-route filter removed) | 1 failed ("Tab never reaches a page covered by the one on view"); restored, all passed |
| Device sweep, Android with TalkBack (run 7, plus run 8 for two-factor) | 51 screens, 0 violations; 447 of 447 actionable nodes labelled in TalkBack's tree |
| Device sweep, iOS simulator (run 9) | 6 of 6 passed; 51 screens, 0 violations |
| Backend, contracts, `ci-unit-tests.sh` | not run: nothing outside `apps/mobile` changed |

## Gaps

- **Spoken VoiceOver and TalkBack:** deferred to the REL-5 release sign-off
  (owner decision above). VoiceOver does not run in the iOS Simulator. The
  sweep proved the semantics tree that Flutter hands to UIAccessibility and
  that VoiceOver reads.
- **TalkBack's announcements:** the run checked what TalkBack reads (the
  accessibility tree), not its spoken output.
- **The live camera view:** swept only in its denied state. A granted
  camera opens the system preview.

## Pre-existing failures (untouched code, noted once)

- **`test/offline_draft_test.dart`:** "opening the Offline Queue online with
  a live lease saves the customers…". It uses a fixed lease date that has
  passed (noted in OFF-8).
- **The iOS build:** the stale `awesome_notifications` hooks in
  `ios/Podfile` (since MOB-1) are fixed here.
