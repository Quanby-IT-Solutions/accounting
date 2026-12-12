# REL-4 verification record

- **Ticket:** REL-4 Run the access, session, workspace and native-safety
  matrix rows (`docs/mobile/TICKETS.md`, item 64).
- **Dependencies:** REL-1, REL-2 and REL-3, done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-12.
- **Devices:** an Android emulator (Pixel 8 Pro, Android 17) and an iPhone 17
  simulator (iOS), against FND-2 sandboxes with synthetic accounts.
- **The matrix:** 29 rows, each with its Android and iOS result, evidence
  and bug link, in
  [`../acceptance.md`](../acceptance.md#release-matrix-access-session-workspace-native-safety-rel-4).

## Decisions

- **Asked (owner, 2026-12-12):**
  - **Disk space for iOS:** "Erase the iPhone 17 sim" (recommended). The
    disk filled during the iOS run; the simulator used for the runs was
    erased to finish it.
- **Standing:**
  - **Existing tests where they prove a row:** most rows already had a
    device test from their ticket, and those tests ran again here on both
    platforms. Rows without one run in the new `release_matrix_test.dart`:
    - bad password, locked or suspended, reset expiry;
    - head-office default, saved All branches, two concurrent views;
    - revoked assignment.
  - **Synthetic accounts:** `support/release_matrix_seed.mjs` creates them
    through the admin API, in the sandbox only. The sandbox flags
    (suspended, first-sign-in password change) are set in the sandbox
    database, never a configured one.
  - **Fix the defects the matrix found** (step 6: a failure in touched code
    is a defect), each with a unit test and a red check: BUG-REL4-1 and
    BUG-REL4-2 below.
  - **Test-side fixes for the iPhone's smaller screen and real keyboard:**
    - `password_change_test`: bring Save into view before tapping;
    - `offline_sign_out_test`: close the keyboard, scroll to Save, tap it
      by its label;
    - `second_factor_test`: the inbox is on `localhost` on iOS.

    No assertion is removed or weakened. Android was rerun after the
    edits: `offline_sign_out` and `second_factor` passed. `password_change`
    could not be rerun on that sandbox, and its edit only adds the scroll.
  - **No backend or contract change; no capability key.**

## Bugs found and fixed

| Bug | Row | Defect | Fix | Proof |
| --- | --- | --- | --- | --- |
| BUG-REL4-1 | Access / Revoked assignment | `isWorkspaceRejection` read only a top-level `message`. `FreshActorGuard` answers in the Nest envelope `{success, error: {code, message}}`, so "This account is limited to its assigned branch." (and every guard workspace refusal, such as "Workspace changed") never reset the workspace. Offline sync had worked around it locally (OFF-3) | `workspace_rules.dart` reads the message at the top level or under `error` | `release_matrix_fixes_test.dart`, 2 tests. **Red check:** without the nested read, the nested test fails. **Device:** `release_matrix_test` (the revoked branch is refused, the session ends, and signing in again lands in the new branch) on Android and iOS |
| BUG-REL4-2 | Session / Logout with drafts and a second user | `AuthState.signOut` set `state` after its awaits. A provider disposed while signing out threw `UnmountedRefException` (the device test failed after it completed) | The repository is read before the first await, the backend sign-out always runs, and `state` is set only while mounted | `release_matrix_fixes_test.dart`. **Red check:** without the mounted check, it fails. **Device:** `offline_sign_out_test` passes on Android and iOS |

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | The Access rows, each with a result and an evidence link in `acceptance.md` | PASS | **Rows:** business admin, firm admin, staff, read-only, revoked assignment, foreign IDs, deep link without a grant, stale permission refresh. **Results:** all 8 PASS on Android and iOS. `release_matrix_doc_test` checks that every row is there, with both results and its evidence. |
| 2 | The Session rows, each with a result and evidence | PASS | **Rows:** bad password, locked or suspended, 2FA, required change, reset expiry, timeout, background/resume, logout with drafts and a second user. **Results:** all 8 PASS on both platforms. **Server SQL (read-only):** the lockout account has 3 `failed_login`, then `account_locked`, then a `failed_login` with reason `locked`; the suspended account has a `failed_login` with reason `suspended`. |
| 3 | The Workspace and Native safety rows, each with a result and evidence, including log/token redaction and denied permissions | PASS | **Workspace:** 6 rows, PASS on both. **Native safety:** 7 rows, PASS on Android; on iOS, 6 PASS and approved deep links N/A (universal links need an associated domain that the simulator build has no host for; the parser is shared Dart). **Redaction:** Android logcat of every run, and the iOS simulator log of the app (10,780 lines), had 0 session tokens, passwords, `Idempotency-Key` values or PDF bodies. The only "password" lines in logcat are the system keyboard's own. **Denied permissions:** the camera-denied QR path ran in the REL-2 sweep on both platforms. |
| 4 | A failing row links its bug and stays failed until fixed | PASS | Two rows failed on the first run. Each got a bug (BUG-REL4-1, BUG-REL4-2), was fixed, and passed when run again; the table keeps the bug link. `release_matrix_doc_test` fails any FAIL row without a bug link. |

### Key / 403

No capability key. The 403s in the matrix are server refusals the rows
expect:
- a deep link without a grant (`dashboard_test` AC5, audited);
- a forced switch (`workspace_switch_test`);
- the revoked branch (`release_matrix_test`).

## Device runs

| Run | Platform | Files | Result | Note |
| --- | --- | --- | --- | --- |
| 1 | Android, fresh sandbox, seeded | 12 | 10 passed; `release_matrix` and `offline_sign_out` failed | **App:** BUG-REL4-1 and BUG-REL4-2. **Test:** sign-in waits on the previous message; the second view's request needed a period |
| 2 | Android, the same sandbox, after the fixes | 5 (the 2 failed and 3 affected by BUG-REL4-1) | `offline_sign_out`, `navigation_shell`, `resume_revalidation` passed. `release_matrix`: 5 rows passed, 2 test-side failures (a sign-in rate limit; the server ends a revoked session, which the test did not expect). `workspace_switch`: the keyboard test showed the offline state once, then passed when run alone | Test fixes |
| 3 | Android | `release_matrix` | **4 of 4 passed, 7 rows** | Only deliberate non-2xx: 5 sign-in 401s, the reset 400, the revoked branch's 403, the ended session's 401, and 1 cancelled request |
| 4 | iOS simulator | 11 | 5 passed (`release_matrix` 7 rows, `workspace_switch`, `navigation_shell`, `session_transport`, `resume_revalidation`); 6 could not build | Disk full; the owner approved erasing the simulator |
| 5 | iOS, after erasing | the 6 left | `workspace_cache`, `dashboard` passed; `invoice_register` AC4 and AC5 passed (its INV-1 browsing case expects a row the shorter screen had not built); `second_factor`, `password_change`, `offline_sign_out` failed | **Test:** inbox host; Save behind the real keyboard; the sandbox's password-change account already used |
| 6 | iOS, fresh sandbox | `second_factor`, `password_change`, `offline_sign_out` | **All passed**, after the test fixes above (`offline_sign_out` needed the keyboard closed first; one diagnostic run showed the lazy list unbuilding Save) | |
| 7 | Android | `offline_sign_out`, `second_factor` (edited tests) | **Passed** | |
| 8 | Android and iOS, fresh sandbox | `invoice_register` with a scroll fix (INV-1 case) | Android 3 of 3 passed; iOS timed out in AC1–AC3, with AC4 and AC5 failing after it | Fix reverted; see Gaps |

**Logs:** 0 Flutter errors in Android logcat and in the iOS app log, and no
secret values.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test test/release_matrix_fixes_test.dart test/release_matrix_doc_test.dart` | 6 passed |
| `flutter test` (whole suite) | 1331 passed, 1 failed (pre-existing, below) |
| Red checks | Nested message removed: 1 failed. Mounted check removed: 1 failed. Both restored and passing |
| Device matrix, Android | all 29 rows PASS (12 files; final runs above) |
| Device matrix, iOS | 28 PASS, 1 N/A (approved deep links) |
| Backend, contracts, `ci-unit-tests.sh` | not run: nothing outside `apps/mobile` changed |

## Gaps

- **Approved deep links on iOS:** N/A on the simulator. They need an
  associated domain served for a real host; it is a store-release check
  (REL-6).
- **`invoice_register_test` AC1–AC3 on iOS** (INV-1's browsing case, not a
  REL-4 row):
  - **The failure:** on the iPhone simulator the test expects invoice
    `0000770001` built without scrolling, but the register's header pushes
    it below the fold.
  - **A fix attempt** (scroll to the row; scroll back before the actions
    check) passed on Android, 3 of 3, but timed out on iOS at 4 minutes, and
    AC4 and AC5 failed after that timeout. It was reverted, so the test is
    unchanged.
  - **The REL-4 row is still evidenced:** "Foreign company/branch IDs" rests
    on AC4 and AC5, which passed on iOS in run 5 (the file ended with 2
    passed, 1 failed), and on `workspace_switch_test`'s refused forced
    switch (iOS run 4).
  - **Next action:** debug the browsing case on iOS under INV-1, with at
    least 6 GB of free disk for the iOS build.
- **Disk space:** the machine ran out of disk twice during the iOS builds.
  The build output and this project's DerivedData were removed after the
  runs.

## Pre-existing failures (untouched code, noted once)

- **`test/offline_draft_test.dart`:** "opening the Offline Queue online with
  a live lease saves the customers…". It uses a fixed lease date that has
  passed (noted in OFF-8).

## Cleanup

- **Sandbox and containers:** the sandbox is stopped. Docker hung again
  after the runs; it was restarted with the owner's approval, and then 0
  `qe-*` containers remained.
- **Build output:** the build output and this project's DerivedData were
  removed, the simulator was shut down, and the generated iOS project files
  were reverted (`bbeead0f`).
- **Seed files:** removed from the Mac. The emulator copy of
  `rel4-accounts.json` holds only the synthetic accounts of the deleted
  sandbox.
