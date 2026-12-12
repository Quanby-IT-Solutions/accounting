# BRAND-3 verification: a way to open the licence page

- **Ticket:** BRAND-3 (the owner's request: implement the "next action" of
  the BRAND-2 gap "No licence page in the app").
- **Scope:** `apps/mobile` only. No backend, contract or web change.
- **Branch:** `mobile-app`.

## What changed

- More has a row, **Open-source licences**, above Sign out
  (`lib/core/navigation/shell/app_shell.dart`). Every signed-in user sees
  it: it needs no page grant and makes no request.
- It opens Flutter's licence page (`showLicensePage`) over the shell,
  titled "invoices.ph". "Inter" and "Parkinsans" each open the fonts'
  notices and the full SIL OFL 1.1 text (`assets/fonts/OFL.txt`, BRAND-2).
- It is not a destination and has no route, so the route table, the
  gated-feature lists and the sweep's route list are unchanged. The row
  itself is on `/more`, which the sweep already audits.

## Decisions

| Decision                                                                                                                                        | Kind            |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Implement the entry point.                                                                                                                      | Asked: approved |
| **Console check:** logcat stands in for the browser console.                                                                                    | Standing        |
| **Branch:** pushed to `mobile-app`, no PR.                                                                                                      | Standing        |
| **One row, no "About" screen.** The gap is only that nobody can open the licence page; a screen with a version is not needed for that.          | Mine            |
| **Label "Open-source licences"**, with the scroll icon. The page's own title ("Licenses") is Flutter's text.                                    | Mine            |
| **No version or logo on the page.** The app reads no package version today, and the logo rules don't cover Flutter's page.                      | Mine            |
| **iOS and the accessibility sweep were not re-run.** One row on a screen both already cover; the unit test checks it at 360x640 and 200 % text. | Mine            |

## Runs

| Check                                             | Result                                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `dart format` (changed files) / `flutter analyze` | clean                                                                                |
| `flutter test test/licence_entry_test.dart`       | 3 of 3 (failed before the row existed)                                               |
| `flutter test` (whole suite)                      | 1589 passed, 1 failed: the known `offline_draft_test` (a fixed date that has passed) |
| Existing tests                                    | none modified                                                                        |

`dart format` also joined one three-line `.where(...)` call in
`app_shell.dart` (older drift in the same file).

## Device

Android emulator `emulator-5554` (API 37), debug build, fresh sandbox, the
firm administrator account.

| Check                | Result                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------ |
| More                 | "Open-source licences" above "Sign out"                                                                      |
| Licence page         | Opens over the shell, titled "invoices.ph"; Back returns to More                                             |
| Inter and Parkinsans | Both listed ("1 license." each)                                                                              |
| Text                 | Both copyright lines, the static-instance note, then the OFL through PERMISSION & CONDITIONS and TERMINATION |
| logcat               | 0 Flutter errors, 0 exceptions, 0 overflow                                                                   |

More, the licence page, the Inter entry, and its text (top, then
TERMINATION):

![Android licences](brand-3/android-licences.png)

## Gaps

- **iOS:** not checked on the simulator for this change.
- **VoiceOver on a physical iPhone:** still with the REL-5 release sign-off.
