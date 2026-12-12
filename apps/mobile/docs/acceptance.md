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
  More → Downtime Report.
  - Swipe through every element.
  - Each is read with a clear name, in top-to-bottom order.
  - Double-tap works.
- **TalkBack on an Android phone:** the same screens and the same checks.
- **Recording:** the person, the device, the OS version, the app build, and
  "all good" or the issues found, in the REL-5 sign-off record.
