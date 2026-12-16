# Accessibility and small-screen acceptance (REL-2)

The checklist every screen meets (guide §9 stage F and §10 "Native safety").
Check a new screen against it, and add its route to the device sweep
(`integration_test/accessibility_sweep_test.dart`) in the same change.

## Checklist

| # | Check | How it is proven |
| --- | --- | --- |
| 1 | Every control has a label TalkBack and VoiceOver read: text, a `tooltip` on every `IconButton`, or a `Semantics` label | Sweep: `labeledTapTargetGuideline` on every screen, at the top and at each scroll step. `test/accessibility_test.dart`: no `IconButton` without `tooltip:` |
| 2 | Every tap target is at least 48×48 | Sweep: `androidTapTargetGuideline`, as above |
| 3 | Focus order follows the visual order; Tab never reaches a hidden page | Sweep: Tab through each screen; within one scroll area, focus never moves up except along a row. No `sortKey`, `FocusTraversalOrder` or ordered policy in `lib/`. The shell's Tab skips routes covered by the page on view (`_ShellTraversal`, unit test) |
| 4 | At 360×640 with 200 % text nothing is clipped (no overflow), and every part of the page is reachable by scrolling | Sweep: every screen at 360×640 and 200 %, scrolled to the end in steps; any framework error fails it |
| 5 | With the keyboard up (300 of 640 points) nothing overflows; a focused field keeps its focus | Sweep: every screen with the keyboard inset. `ListFilterBar` and `CappedHeader` cap their header and scroll it (unit tests) |
| 6 | Denied camera or photos never block a task: a manual path stays | Sweep: the QR scanner with the camera denied, and its manual search, on the device. `test/accessibility_test.dart` (the same at 360×640, 200 %, keyboard up); `test/invoice_scan_test.dart` (QR camera denied → invoice number search, also at 320 px / 200 %); `test/invoice_scan_sheet_test.dart` (camera or photos denied → file upload and manual entry stay); `test/account_test.dart` (camera denied for the profile photo) |
| 7 | Share and print go through `pdfPlatformProvider` or `csvSharePlatformProvider`; a failure shows a fixed message and the content stays on screen | The INV-2, CRD-1, OFF-6 and OFF-7 screen tests |
| 8 | The official invoice PDF is shown as the server's pages (`PdfPages`, rasterised), never rebuilt as a phone receipt; only native cards adapt to text size (guide §6) | `test/accessibility_test.dart` AC4: the only PDF built on the phone is the printed list of manual records (OFF-5); the invoice, buyer and credit memo views render the server's bytes |
| 9 | Errors are visible text, read as a live region; destructive or financial steps confirm first | Each screen's own widget tests |

## The device sweep

`integration_test/accessibility_sweep_test.dart` opens every screen on a
360×640 view at 200 % text against a seeded sandbox. The seeds are
`documents_seed`, `refund_decision_seed`, `manual_history_seed` and
`offline_reconciliation_seed`, all sandbox only. It covers:

- **Signed out:** sign-in, registration, password recovery (request and
  reset) and the buyer view.
- **The business administrator:**
  - the workspace chooser;
  - in All branches: Dashboard and More, every setup screen, the Offline
    Queue and its preparation, Downtime Records with a paper record and its
    copy, Reconciliation, the Downtime Report and its paper form, and the
    Account with security and deletion.
- **Assigned-branch staff:**
  - invoices: the register, new and historical invoices, a draft (detail,
    edit, draft PDF), and an issued invoice with a saved document;
  - credits: Credit Memos, an invoice's credits, a memo and its PDF, the
    credit request, the refund request, and a refund;
  - offline: the Offline Queue, its preparation, a new offline draft, and an
    adjustment notice.

**On each screen it checks:**
- no framework error, at the top or at any scroll step;
- tap target size and labels, at each step;
- the Tab order;
- the layout with the keyboard up.

- **Startup:** the session check with no connection, which offers Retry.
- **Two-factor:** the code screen, using the sandbox's two-factor account.
- **Required password change:** the sandbox's flagged account.
- **The QR scanner:** with the camera denied, including a manual number
  search.

**On each screen it checks:**
- no framework error, at the top or at any scroll step;
- tap target size and labels, at each step;
- the Tab order;
- the layout with the keyboard up.

### Running it with TalkBack and on iOS

- **TalkBack (Android emulator):** before the run,
  `adb shell settings put secure enabled_accessibility_services com.google.android.marvin.talkback/com.google.android.marvin.talkback.TalkBackService`
  and `adb shell settings put secure accessibility_enabled 1`.
  - Answer TalkBack's own notification prompt once, or grant
    `POST_NOTIFICATIONS` to `com.google.android.marvin.talkback`.
  - Dump the accessibility tree during the run with
    `uiautomator dump --compressed`. That is what TalkBack reads. Every
    clickable node of the app must have text, a description or, for a text
    field, a hint.
  - Close any system dialog that covers the app (on 16 KB emulators,
    "App Compatibility").
  - Turn TalkBack off afterwards.
- **iOS simulator:** use `API_BASE_URL=http://localhost:3000/api`, and point
  `SANDBOX_CREDENTIALS` at the host path of `sandbox-accounts.json`.
  VoiceOver does not run in the Simulator: listen on a physical iPhone for
  the release sign-off.

## Shared layout helpers

- `ListFilterBar` (`shared/widgets/lists/list_filter_bar.dart`):
  - If less than 480 points are left above the keyboard, the bar takes at
    most 40 % of that height and scrolls inside it.
  - It reads the view's height through `ViewHeightBuilder`. A `Scaffold`
    body's `MediaQuery` has the keyboard inset removed and doesn't change
    when the keyboard opens.
  - It keeps its subtree's identity, so the focused search field keeps the
    keyboard.
- `CappedHeader` (`shared/widgets/layout/capped_header.dart`): facts and
  actions above an expanding body (a PDF) take at most 45 % of the height
  and scroll. The adjustment notice and the paper source copy use it.
- The QR scan page (`compactScanHeight`, 420 points) and the startup screen
  scroll when large text or the keyboard leaves little height. Keyed
  subtrees keep the focused field when the layout switches.

## Carried to the REL-5 release sign-off

Owner decision, 2026-12-12 (REL-2): the spoken screen-reader pass is a
release sign-off item. REL-2 passed on the semantics sweep (Android with
TalkBack running, and the iOS simulator) and on TalkBack's accessibility
tree.

- **VoiceOver on a physical iPhone, with larger text at maximum:** sign-in,
  the invoice list, an invoice and its PDF, a credit memo and its PDF, and
  Invoices → Downtime Report.
  - Swipe through every element.
  - Each is read with a clear name, in top-to-bottom order.
  - Double-tap works.
- **TalkBack on an Android phone:** the same screens and the same checks.
- **Recording:** the person, the device, the OS version, the app build, and
  "all good" or the issues found, in the REL-5 sign-off record.

## Upgrade, reinstall and device migration rehearsal (REL-3)

Run before each release (guide §11). How it works:
[`install-upgrade.md`](install-upgrade.md). The device tests are
`integration_test/install_rehearsal_capture_test.dart` (build N) and
`integration_test/install_rehearsal_test.dart` (`REL3_PHASE=upgrade` or
`reinstall`, build N+1).

1. **Capture (build N):** check out the released commit (for example in a
   git worktree), copy the capture test into it, and run it with
   `--no-uninstall`, so the app and its data stay on the device. It signs
   in as branch staff, caches the register and captures one offline draft.
   Note the printed `draft`, `env` and `user`.
2. **Upgrade (build N+1):** run `install_rehearsal_test.dart` with
   `--no-uninstall`, `REL3_PHASE=upgrade`, `REL3_DRAFT`, `REL3_ENV` and
   `REL3_USER`.
   - The install guard must say `upgraded`.
   - The draft must be intact (`captured`) and the cache rows present.
   - The file must still be SQLCipher, with no plaintext.
   - The app must start signed in.
3. **Reinstall:** on iOS, first run `REL3_PHASE=seed-keychain` (or a real
   sign-in), so the Keychain holds a session. Then uninstall the app (`adb uninstall`, or `xcrun simctl
   uninstall` on iOS), then run `REL3_PHASE=reinstall`.
   - The guard must say `fresh` and leave no secure storage and no local
     database.
   - Sign-in must show the server's register, with no drafts.
   - No terminal, branch or series write may appear in the network log.

`flutter test` uninstalls the app after an integration run by default; pass
`--no-uninstall` in steps 1 and 2, or the upgrade finds an empty install.

### Rehearsal record

| Date | Device | Build N → N+1 | Upgrade | Reinstall / new phone | By |
| --- | --- | --- | --- | --- | --- |
| 2026-12-12 | Android emulator (Pixel 8 Pro, Android 17) | `12c907e8` → REL-3 | PASS: guard `upgraded`; draft `OFF-REL3-mxk33vh5` intact (`captured`), schema 4, SQLCipher, no plaintext; started signed in | PASS: guard `fresh`, 0 leftover keys; sign-in showed the register (`0000770001`), 0 drafts; only GETs plus the sign-in, all 2xx; 0 Flutter errors | Claude (REL-3) |
| 2026-12-12 | iPhone 17 simulator (iOS) | REL-3 | — | PASS: seeded Keychain (3 keys), `simctl uninstall` (confirmed gone), reinstall: the Keychain still held 3 keys; guard `fresh` wiped them; no local database | Claude (REL-3) |

## Release matrix: access, session, workspace, native safety (REL-4)

Guide §10 rows of these four groups, run on 2026-12-12 against an FND-2
sandbox with synthetic accounts:

- **Android:** emulator (Pixel 8 Pro, Android 17).
- **iOS:** iPhone 17 simulator.

**Evidence:**
- **Device tests:** in `integration_test/`; the session, workspace and
  access rows without a test of their own are in `release_matrix_test.dart`,
  seeded by `support/release_matrix_seed.mjs`.
- **Verification record:** [`verification/rel-4.md`](verification/rel-4.md).
- **Earlier tickets:** each one's verification record holds its
  server-side SQL.

A row that fails links its bug in the last column and stays FAIL until the
fix is merged and the row is run again.

| Group | Row | Android | iOS | Evidence | Bug |
| --- | --- | --- | --- | --- | --- |
| Access | Business admin | PASS | PASS | `navigation_shell_test` (administrator keys), `workspace_switch_test` (business administrator switches branch, no seller), `release_matrix_test` (head office preselected) | — |
| Access | Firm admin | PASS | PASS | `workspace_switch_test` AC1-AC2 (switches seller from the header's workspace pill; server session and context generation move; 6 of 6 on Android and iOS on the merged code) | — |
| Access | Assigned staff | PASS | PASS | `navigation_shell_test` (staff can invoice, not manage users or branches), `workspace_switch_test` AC3+AC5 (no switcher; a forced switch is refused) | — |
| Access | Read-only | PASS | PASS | `navigation_shell_test` (a read-only workspace keeps views and loses every write) | — |
| Access | Revoked assignment | PASS | PASS | `release_matrix_test`: the admin moves the staff member's branch; the old branch is refused (403), the session ends, and signing in again lands in the new branch | Found and fixed in REL-4: BUG-REL4-1 |
| Access | Foreign company/branch IDs | PASS | PASS | `workspace_switch_test` (a forced seller switch is refused), `invoice_register_test` AC4 (another branch's invoice by an old link is refused, denied state; the whole file passes on Android and iOS on the merged code `c6866ef7`, with its sign that the register has opened updated to the new Filters button) | — |
| Access | Deep link without a page grant | PASS | PASS | `dashboard_test` AC5 (deep link without the grants shows denied; the server refuses with 403, audited) | — |
| Access | Stale permission refresh | PASS | PASS | `navigation_shell_test` (a grant removed on the server ends that session on the next refresh; the next session no longer has it), `resume_revalidation_test` (grants re-read on resume) | — |
| Session | Bad password | PASS | PASS | `release_matrix_test`: fixed "Incorrect email or password" message; no session; `failed_login` security events | — |
| Session | Locked/suspended | PASS | PASS | `release_matrix_test`: after 3 failures the account is locked (`account_locked`), and the right password is refused with the same message; a suspended account the same (`failed_login`, reason `suspended`) | — |
| Session | Requested 2FA | PASS | PASS | `second_factor_test` (the emailed code is asked for, then the workspace) | — |
| Session | Required change | PASS | PASS | `password_change_test` (a temporary password goes only to the change screen, then to the workspace) | — |
| Session | Reset expiry | PASS | PASS | `release_matrix_test`: an expired or used reset link is refused with the fixed "Invalid or expired reset link" message | — |
| Session | Server timeout | PASS | PASS | `session_transport_test` AC3 (no answer is temporarily unavailable, never signed out); the REL-2 sweep's offline start-up offers Retry | — |
| Session | Background/resume | PASS | PASS | `resume_revalidation_test` (back after more than 60 s: writes wait for revalidation; within 60 s only the grants; signed out elsewhere goes to sign-in; offline stays read-only) | — |
| Session | Logout with unsynced drafts and a second user | PASS | PASS | `offline_sign_out_test` ("Keep for me" keeps A's draft encrypted; B sees none; A signs back in and it syncs; "Discard" confirmed twice) | Found and fixed in REL-4: BUG-REL4-2 |
| Workspace | Sole/head-office default | PASS | PASS | `release_matrix_test` (the single head office is preselected for the administrator, never All branches); staff go straight to their branch (`workspace_switch_test` AC3) | — |
| Workspace | Saved All branches | PASS | PASS | `release_matrix_test` (after a relaunch the saved All branches is restored without the chooser) | — |
| Workspace | No valid branch | PASS | PASS | `workspace_switch_test` (a seller with no branch yet: the firm administrator is brought back to the workspace they had) | — |
| Workspace | Company switch with an open form/PDF/request | PASS | PASS | `workspace_switch_test` RF-2 (a switch cancels a request in flight, discards a late answer, and closes the screen and an unsaved form after asking) | — |
| Workspace | Late response | PASS | PASS | `workspace_switch_test` RF-2, `resume_revalidation_test` AC1+AC2 (a new generation discards the old answer) | — |
| Workspace | Two concurrent app views | PASS | PASS | `release_matrix_test` (a second session of the same account works in a branch while this view keeps All branches; each request answers for its own context) | — |
| Native safety | Protected storage | PASS | PASS | `workspace_cache_test` (re-run on the merged code `c6866ef7`: 4 of 4 on each platform) (SQLCipher cache, key in the Keystore/Keychain, cache directory not backed up); REL-3 rehearsal (encrypted across an upgrade; the Keychain wiped on reinstall) | — |
| Native safety | Log/token redaction | PASS | PASS | Logcat of every Android run: 0 session tokens, passwords, `Idempotency-Key`s or PDF bodies (the only "password" lines are the system keyboard's own input type); iOS: the app's simulator log (10,780 `Runner` lines: 0 tokens, passwords, keys or PDF bodies); unit `auth_log_redaction_test`, `redaction_test`, `sentry_scrub_test` | — |
| Native safety | Denied camera/file permissions | PASS | PASS | REL-2 sweep on both platforms: the QR scanner with the camera denied keeps the invoice number search, which opens the register; unit `invoice_scan_sheet_test` (camera or photos denied keeps file upload) | — |
| Native safety | Approved deep links | PASS | N/A | `buyer_app_links_test` (a buyer link on the approved host opens the public view with no session; a scan link asks for sign-in, then the server decides). iOS: universal links need an associated domain that the simulator build has no host for; the parser is the same Dart code (unit `buyer_app_links_test`) | — |
| Native safety | App background termination | PASS | PASS | `session_transport_test` AC4 (a killed and reopened app resumes without a password); REL-3 (drafts persist across an upgrade) | — |
| Native safety | Offline data cleanup | PASS | PASS | `workspace_cache_test` (user A signs out, user B signs in: no A data in the cache, PDFs or screens; a refused switch purges nothing), `offline_sign_out_test` | — |
| Native safety | Accessible labels/focus/text scaling | PASS | PASS | REL-2 sweep on the merged UI/UX code, after the REL-4 fixes: 51 screens at 360×640 and 200 % on Android and on iOS, 0 violations (6 of 6 tests each). Unit `release_matrix_a11y_test` (Tab reaches every row of a long list; the tab-root title stays compact with the keyboard up) | Found and fixed in REL-4: BUG-REL4-3, BUG-REL4-4; BUG-REL4-5 was a sweep artefact |

**Bugs found by the matrix**

| Bug | Row | Defect | Fix |
| --- | --- | --- | --- |
| BUG-REL4-1 | Access / Revoked assignment | `isWorkspaceRejection` read only a top-level `message`. `FreshActorGuard` answers `{error: {message}}`, so a revoked assignment's "This account is limited to its assigned branch." (and every guard workspace refusal) never reset the workspace | It reads the nested message too (`workspace_rules.dart`); `test/release_matrix_fixes_test.dart` |
| BUG-REL4-2 | Session / Logout with drafts | `AuthState.signOut` set `state` after its awaits. A provider disposed mid sign-out threw `UnmountedRefException` | The repository is read first, the backend sign-out always runs, and `state` is set only while mounted; `test/release_matrix_fixes_test.dart` |
| BUG-REL4-3 | Native safety / Accessible labels/focus/text scaling (Android) | The redesigned Invoices register (`c69fdf40`, UI/UX P1): Tab moves focus from y=1221 back up to y=506 within the page, which is not reading order. in PR #44's code | **Fixed (REL-4):** the cause was the shell's Tab action, which focused the next control without scrolling it into view, so a lazy list never built its later rows. It now moves focus through Flutter's traversal callback, which scrolls into view (`app_shell.dart`). Test: `release_matrix_a11y_test` (all 30 rows reached in order; red check fails) |
| BUG-REL4-4 | Native safety / Accessible labels/focus/text scaling (Android, iOS) | The redesigned Credit Memos list (`credit_memos_screen.dart:214`) overflows by 24 px with the keyboard up at 360×640 and 200 %: its new header does not use the REL-2 short-screen cap. in PR #44's code | **Fixed (REL-4):** the cause was the redesigned shell's large tab-root title, fixed above the page. With less than 480 points above the keyboard, `AppScreenTitle` now stays but is compact (one line, no date line). Test: `release_matrix_a11y_test` (no overflow with the keyboard up; red check fails) |
| BUG-REL4-5 | Native safety / Accessible labels/focus/text scaling (iOS) | `/more/branch-numbering`: a tappable branch-series card is reported 0.2 points tall at one scroll step (a node clipped at the viewport edge). It did not show before the merge.  | **Triaged: not an app defect.** The card was cut by the viewport edge at one scroll step (its visible rect was 0.2 points tall). Branch Numbering is a plain list whose end shows the last card whole. The sweep now scrolls on (at least 80 points) and judges a target that is cut at an edge again; any target still too small is reported. iOS sweep after that: 0 violations |
