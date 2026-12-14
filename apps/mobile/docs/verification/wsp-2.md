# WSP-2 verification record

Ticket: **WSP-2 Namespace, encrypt and purge cached workspace data**
(`docs/mobile/TICKETS.md`). Dependency WSP-1 was done first. Branch
`mobile-app`. Recorded 2026-12-10 on the Android emulator (`Pixel_8_Pro`)
against the FND-2 sandbox (harness Postgres, never the shared database).

## Verdict per acceptance criterion

| #   | Criterion                                                                                                                                                                         | Verdict | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Read screens cache in `cache_entry` rows of the SQLCipher database, keyed by env, user, company and branch; the key is in Keychain/Keystore; the file is excluded from OS backups | PASS    | Unit: the schema matches the DOMAIN-MODEL columns exactly (migration 1, `schemaVersion` 1); the key is 64 hex characters in secure storage; reads are only for the exact context (another branch, company, user or environment reads nothing); one database file per user. Device: `PRAGMA cipher_version` answers; the file has no plain `SQLite format 3` header and no readable cached value; a wrong key cannot open it; the file is in the app cache directory (not backed up on iOS; Android sets `allowBackup="false"`). |
| 2   | On a workspace switch, sign-out or server access loss, that context's rows and cached PDFs are deleted before the next screen renders                                             | PASS    | Unit, through the real controller and auth state: a seller switch, a branch switch, leaving to choose again and a workspace 403 each remove the context's rows and PDF directory before the next workspace step is built; sign-out and a revoked session remove the user's database, key and PDFs before the signed-out state. A refused switch keeps the cache of the context the app stays in. Red check: without the purge in `switchTo`, the switch tests fail.                                                             |
| 3   | User A signs out and user B signs in on the same phone: no A data from the cache, the PDF cache or in-memory providers (automated test)                                           | PASS    | Unit: A caches rows and a PDF, then signs out. A's database and PDFs are gone, `currentWorkspaceProvider` and `currentUserProvider` are null, and B, in the same company and branch, reads nothing. Device, real app: the firm administrator caches and signs out through More, and the database, PDF and key are gone. Branch staff then sign in, and no A company is on screen, no A row is readable and B's PDF cache is empty.                                                                                              |
| 4   | An interrupted sign-out (app killed) completes its purge before any screen renders on reopening, and the app never claims unsynced work reached the server                        | PASS    | Each purge is recorded in Keychain/Keystore before it runs. `main.dart` runs `completePending()` before `runApp`, and sign-in runs it again (a test checks the order in `main.dart`). Unit and device: a recorded, unfinished purge is finished at the next start. The purge touches cached data only: offline drafts belong to OFF-4, and nothing reports on or claims to sync them.                                                                                                                                           |

## Checks that do not apply

- **Browser console and network:** WSP-2 changes nothing under `apps/web`,
  `apps/backend` or `packages/`; the cache is on the device only. The
  Playwright suite ran on commit `65948c16`: 17 passed (plus the 4 existing
  skips). The Claude in Chrome check is recorded below.
- **Audit spine:** WSP-2 writes no audit of its own; the denial row below
  comes from WSP-1's `recordWorkspaceAudit`.

## Claude in Chrome: web console and network

Run in real Chrome (Claude in Chrome extension) on commit `0c9d375f`, against a
fresh sandbox backend (`SANDBOX_EXTRA_ORIGINS=http://localhost:3001`) and the
built web app on `localhost:3001`, which proxies `/api` to it. The owner signed
in as the firm administrator; Claude never handled the password.

| Step                                                 | Console    | Network                                                                                                                                                        |
| ---------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/login` (reloaded with tracking on)                 | 0 messages | 58 requests, all 200 (includes `auth/get-session`)                                                                                                             |
| Signed in, dashboard                                 | 0 messages | every `/api/v1/*` call 200 (`get-session`, `einvoice/branches`, `offline/context`, `setup/state`, `invoice-reports?branchId=1`)                                |
| Seller switch to North Trading Demo (confirm dialog) | 0 messages | `POST client-workspaces/switch` 201, then `branch-workspaces`, `client-workspaces` and `invoice-reports?branchId=2` all 200                                    |
| Log out                                              | 0 messages | `POST auth/sign-out` 200, then `/login` loaded. One `get-session` shows `pending`: the request cancelled by WSP-1's hard navigation to `/login`, not a failure |

Backend log (sandbox) and web log over the session: 0 ERROR/WARN lines.

## Permission branch: refused switch (deny + audit), keeps the cache

WSP-2 adds no capability key, but its purge must not fire on a switch the
server refuses. Device test `deny branch: a seller switch the server refuses
(403, audited) purges nothing` (`integration_test/workspace_cache_test.dart`),
on a fresh sandbox:

- **Allow:** branch staff sign in through the screen and reach the shell; a
  row and a PDF are cached for their context.
- **Deny:** a seller switch to a company they have no grant for, sent
  outside the UI, gets **403**. The app's own `switchTo` returns
  `SwitchOutcome.denied` without a request. The workspace is unchanged.
- **Cache kept:** the row still reads back, the PDF still exists, and no
  purge is pending.
- **`audit_logs` (sandbox Postgres, read-only SELECT):** the run added rows
  14-16 (`login`, one per sign-in) and **row 17**: `update` on
  `Client workspace`, `{"status": 403, "outcome": "denied", "actorRole":
"accountant", "requestedCompanyId": …}`. That is exactly one denial row for
  the one refused request, and the session ID is masked.
- Device suite 4/4, 0 Flutter E/W lines in logcat; backend log 0 ERROR/WARN.

## Re-run on the pushed commit, with Postgres

On commit `85e915cd`, after the last change:

- **Device:** the WSP-2 device suite passed 3/3, with 0 Flutter
  errors or warnings in logcat.
- **`audit_logs`:** the run added exactly two rows (ids 14 and 15), the
  backend's existing `login` / `authentication` entries for the two users who
  signed in. It added 0 rows mentioning the cache or a purge. WSP-2 writes
  nothing to the server, so there is no permission branch or denial audit to
  confirm, and none was written.
- **Backend log:** no ERROR or WARN lines for the whole sandbox session.

## Final run (on this code)

One fresh sandbox, every device suite once:

| Suite                         | Result                                        |
| ----------------------------- | --------------------------------------------- |
| workspace_cache (WSP-2)       | 3/3                                           |
| workspace_switch (WSP-1)      | 6/6                                           |
| navigation_shell (FND-4)      | 4/4                                           |
| second_factor (ACC-1)         | 6/6                                           |
| password_change (ACC-2)       | 1/1                                           |
| sandbox_reachability (FND-2)  | 1/1                                           |
| session_transport (FND-3)     | 4/4                                           |
| App log (logcat) over the run | 0 Flutter E/W, 0 crashes, 0 widget exceptions |
| Backend log over the run      | 0 ERROR/WARN, start-up included               |

| Other check                     | Result                                           |
| ------------------------------- | ------------------------------------------------ |
| `flutter test`                  | 231 passed (WSP-2: 17), format and analyze clean |
| `bash scripts/ci-unit-tests.sh` | exit 0                                           |

Harness fix on the way: three navigation-shell device tests had the default
30-second timeout, shorter than the 61-second sign-in rate-limit wait their
helper already makes. Each test now has a 3-minute timeout.

## Notes

- `sqlcipher_flutter_libs` is used on `sqlite3` 2.x, as the ticket names it.
  From 0.7, on `sqlite3` 3.x, it does nothing. Moving to `sqlite3` 3.x would
  need `drift_dev` and `riverpod_generator` on a newer analyzer.
- No read screen caches data yet: they arrive with DSH-1, INV-1 and later.
  The rule in `.ruler/mobile-rules.md` says they must cache through
  `WorkspaceCacheStore`.
- The iOS privacy manifest already declares the file-timestamp API (C617.1,
  files in the app container), which covers SQLite. iOS wasn't built here:
  the `Podfile` has been broken since MOB-1 (recorded under FND-3).
