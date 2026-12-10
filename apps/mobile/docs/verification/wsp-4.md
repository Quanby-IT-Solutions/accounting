# WSP-4 verification record

Ticket: **WSP-4 Revalidate session and workspace on resume**
(`docs/mobile/TICKETS.md`). Dependency WSP-2 was done first (and through it
WSP-1, FND-3, FND-4). Branch `mobile-app`. Recorded 2026-12-10 on the Android
emulator (`Pixel_8_Pro`) against the FND-2 sandbox (harness Postgres, never the
shared database). How it works: [`../resume-revalidation.md`](../resume-revalidation.md).

## What was missing

FND-4 already re-read the grants on every resume. Missing were:

- the 60-second rule;
- the session check, and its revocation path, on resume;
- the workspace check;
- a new context generation;
- any pause of writes while access was unconfirmed.

After a failed refresh offline, actions stayed enabled on the old grants.

## Verdict per acceptance criterion

| #   | Criterion                                                                                                  | Verdict | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | ---------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Back after more than 60 s: `get-session` and `route-access` before any mutation; screens show "refreshing" | PASS    | **Unit:** the order is session, then `/branch-workspaces`, then `route-access` with the session facts. While the check runs, a write is refused on the device (`WritesPaused`) and the server sees no write. Writes are allowed again afterwards. 60 s or less only re-reads grants and keeps the generation. While checking, the shell shows the progress bar (announced "Refreshing") and actions are disabled with the reason. **Device:** the real lifecycle events, with the time away moved on the app's clock. The wire log (requests actually sent) has `GET /auth/get-session` first, then `/branch-workspaces`, then `/workspace-data/route-access`. "Refreshing" is in the semantics tree. The paused write never reached the wire. |
| 2   | Grants or workspace changed while away: the context generation increases and stale views reload or close   | PASS    | **Unit:** the generation increases and the workspace is bound under it (the views keyed by it rebuild). Changed grants are applied: Credit Memos goes and the shell leaves it (FND-4). A read in flight for the old context is cancelled. If the branch is gone, or the session is in another company, the workspace is closed and chosen again (purged, WSP-2). **Device:** the generation increases, and an answer held across the resume never reaches the app (cancelled when the context moved on).                                                                                                                                                                                                                                       |
| 3   | Session revoked: the FND-3 revocation path runs                                                            | PASS    | **Unit:** an empty `get-session` runs `handleRevoked`: `clearRevokedSession`, no user, no workspace, no workspace call afterwards, and writes unpaused for the next sign-in. **Device:** a second device calls `revoke-other-sessions` while the app is away. On resume the first request is `get-session` and the app goes to the sign-in screen. The session is signed out, the cookie jar is empty, and no `/branch-workspaces` call is made.                                                                                                                                                                                                                                                                                               |
| 4   | Resume offline: views stay read-only with the offline state, nothing replayed                              | PASS    | **Unit:** the user stays signed in, with the same workspace object and the same grants. The phase is `unconfirmed` / offline, writes stay paused, and a write tried meanwhile never reaches the server. Retry when online allows writes, and only the new write is sent. A server failure shows "failed" and is equally read-only. The next resume retries even after a short absence. **Device:** with the network off, the offline notice and Retry show. The user is still signed in, in the same workspace, on the same tab bar. A write is refused on the device. Back online, nothing is sent until Retry, which sends only GETs, starting with `get-session`, and every answer is 2xx.                                                  |

**Red checks:**

- With the full check disabled in `resumed()`, 9 unit tests fail.
- With the write pause removed from the interceptor, 2 unit tests fail (AC1, AC4).

Both were restored, and all 15 pass.

## Permission branch

WSP-4 has no capability key ("No capability key: this applies to every
authenticated user"), so there is no allow/deny pair or denial audit of its
own. The server-side guarantee it relies on was checked on the device: a write
sent during the check is refused on the device and never reaches the server,
and the same write sent after it is answered by the server (here 403, audited
by WSP-1 as `audit_logs` row 19, `outcome: denied`). WSP-4 writes no audit.

## Console, network and accessibility (owner decision)

WSP-4's UI is mobile-only. `apps/mobile` has no web target, and its session
cookie jar (Keychain/Keystore) and SQLCipher cache are native, so the
screens cannot run in Chrome. **Owner decision (2026-12-10): the device
checks count** as WSP-4's console and network validation:

- **Console:** the emulator's logcat over the whole run: 0 Flutter errors or
  warnings, 0 crashes, 0 widget exceptions.
- **Network:** the device tests log every request and how it ended, plus a
  wire log of what was actually sent. The only non-2xx answer is the
  deliberate refused write. The only cancellations are the paused write and
  the stale read, both asserted.
- **Accessibility** (unit tests):
  - the "Refreshing" bar is in the semantics tree;
  - disabled actions show their reason as text;
  - the offline notice is a live region, so it is announced;
  - Retry is a labelled, focusable, enabled button that Tab reaches;
  - the shell renders without overflow.

## Checks that do not apply

- **Web:** WSP-4 changes nothing under `apps/web`, `apps/backend` or
  `packages/`. The last Chrome check of the web app is in `wsp-2.md` (commit
  `0c9d375f`).
- **Risky flows RF-1 and RF-2:**
  - RF-1: a timeout never signs out; a revocation takes the FND-3 path.
  - RF-2: the generation increases and old answers are dropped.
  - Both are proven above.
- **Idempotency:** nothing is retried or replayed; a refused write is never queued.

## Final run (on this code)

| Check                                  | Result                                                                                                                                                                            |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flutter analyze` / `dart format`      | No issues / clean                                                                                                                                                                 |
| `flutter test` (all unit tests)        | 247 passed (231 before + 16 new); no existing test changed                                                                                                                        |
| Device, one fresh sandbox, every suite | resume_revalidation 4/4, workspace_cache 4/4, workspace_switch 6/6, navigation_shell 4/4, second_factor 6/6, password_change 1/1, sandbox_reachability 1/1, session_transport 4/4 |
| App log (logcat) over the run          | 0 Flutter E/W, 0 crashes, 0 widget exceptions                                                                                                                                     |
| Backend log over the run               | "backend logged no ERROR or WARN lines while running"                                                                                                                             |
