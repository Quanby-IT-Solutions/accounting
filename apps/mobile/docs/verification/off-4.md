# OFF-4 verification record

- **Ticket:** OFF-4 Handle unsynced drafts at sign-out and user change
  (`docs/mobile/TICKETS.md`, item 56).
- **Dependency:** OFF-3 (`4b7d04c1`), done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-12.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a
    fresh FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../offline-sign-out.md`](../offline-sign-out.md).

## Decisions

- **Asked:** none.
- **Standing:**
  - **Grant:** `invoice.draft.write` (write on `/accounting/sales-invoice`)
    matches the server, which refuses and audits the sync (OFF-2). No
    capability change.
  - **Audit marker:** already on `POST /offline/sync` (OFF-2). No new
    handler.
  - **Backend proof:** a new harness spec,
    `offline-draft-user-change.e2e-spec.ts`. Existing specs are unmodified.
  - **UI placement:** the dialog is on every "Sign out" button: More, the
    workspace chooser and the password-change screen.
    - "Keep for me" is the default, as the ticket says.
    - "Discard" gets a second confirmation, as the ticket says.
    - Cancel keeps the session.
  - **No schema change:** no new column (`offline_draft.status` already
    allows `discarded`; DOMAIN-MODEL's `offline_draft` note now describes
    sign-out). No drift migration.
  - **No existing test changed:**
    - `auth_repository_test` "secure storage is empty after sign-out" still
      holds: no database key exists there.
    - The WSP-2 device test "A's database and key are gone after sign-out"
      still holds: A has no unsynced draft there, so it is the full purge.
- **Root-cause fixes in touched code:**
  - **Database keys were wiped at sign-out:** sign-out used
    `SecureStorageService.clearAll()`, which also deleted every local
    database key. A kept database would have been unreadable. Sign-out now
    uses `clearSessionData()`, which keeps `local_db_key.*` and the
    unfinished-purge record.
  - **A revoked session purged everything:** it ran the full user purge,
    although RF-1 and the code's own comment say drafts stay. It now keeps
    them.
  - **Interrupted sync stuck:** a draft left `syncing` by an interrupted run
    was never sent again. The next sync now includes it.

## Scope extracted from the ticket

- **User story:** a user with `invoice.draft.write` is warned about unsynced
  drafts at sign-out, so they never lose work or expose it to the next
  person.
- **Risky flow:** RF-5 Offline draft (another user or context: not sent),
  and RF-1 (revoked session keeps drafts).
- **In scope:** the sign-out dialog and per-user draft visibility.
- **Out of scope:** exporting drafts.
- **Endpoint:** `POST /offline/sync` (unchanged).
- **Tables:**
  - `offline_draft`: rows kept or deleted, `syncing` set to `unconfirmed`;
    no column added.
  - `cache_entry`, `operation_record`, `prepared_snapshot`: purged at
    sign-out as before.
- **Current → required:**
  - Before: sign-out deleted the user's whole database, unsynced drafts
    included, with no warning, and wiped every database key.
  - Now: it asks with the count, keeps the drafts by default (encrypted,
    with their key) and discards only after two confirmations.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | With unsynced drafts, sign-out shows the count and offers "Keep for me" (default) or "Discard", which needs a second confirmation | PASS | **Widget:** no drafts means no question; the count is shown; "Keep for me" is autofocused and Enter keeps; "Discard…" opens "Discard 1 offline draft?", where "Go back" cancels and "Discard drafts" discards; Cancel keeps the session. **Unit (real `AuthState.signOut`, store and purge):** keep leaves only the drafts (with their payload and UUID) and the key, and removes the cache, write records, lease and PDF; discard removes the database and key; with only synced drafts it is the full purge; clearing the session keeps only the keys and the pending purge. **Device:** the dialog showed "1 offline draft" with "Keep for me" autofocused; after keeping, A's database file and key exist. Later "Discard…" → "Discard drafts" removed A's database and key. |
| 2 | With "Keep for me", user B can't see or sync A's drafts (automated test) | PASS | **Unit:** B's list, `toSync` and count are empty; B's sync sends nothing; a forged context naming A while B is signed in sends nothing. **Device:** B (the business administrator, same company, who does hold the grant) opened the Offline Queue: "No offline drafts for this workspace.", no draft, no `POST /offline/sync`, and an empty count in B's database. B's sign-out asked nothing and removed B's database; only A's key was left. |
| 3 | When A signs back in, A's drafts reappear and can sync after preparation checks | PASS | **Unit:** after B, A's two kept drafts are listed and sync in capture order, all `synced`. **Device:** A signed back in; opening the queue synced the kept draft (`POST /offline/sync` 200 with its UUID) and showed "Synced: server draft #…". A new capture needed a new preparation, which succeeded. |
| 4 | An interrupted sign-out, when reopened, never reports that unsynced work reached the server | PASS | **Unit:** the keep job is recorded and the app "dies" before it runs; at the next start `completePending` finishes it. A captured draft stays `captured`; a draft cut off mid-sync becomes `unconfirmed` (label "Unconfirmed") and is in the next `toSync`. No draft is `synced` or has a server record. Also, a draft a killed sync left `syncing` is sent again on the next sync. |
| 5 | User B without `invoice.draft.write` in A's company who forces a sync of A's draft IDs gets 403 (audited), and nothing is created | PASS | **Backend e2e (harness, 2 passed):** `head-office@north` (A's company, invoice grants removed) sends A's exact operation (A's `mutationId`, reference and payload, with A's UUID as `Idempotency-Key`): 403, no `sales_invoice`, exactly one audit row (B's user ID, `sales-invoice`, "Offline draft sync", `/api/v1/offline/sync`, 403, POST). A then syncs the same operation: 200 and one draft, so B's attempt didn't consume or lock it. B replaying it: 403 each time, two audit rows, no record. The phone never sends A's drafts as B (AC2). |

### Read-only SELECT (final device run's fresh sandbox)

```sql
SELECT status, offline_reference IS NOT NULL AS has_ref, count(*) AS rows,
       count(DISTINCT transaction_no) AS operations
FROM sales_invoice WHERE transaction_no LIKE 'OFFLINE-%' GROUP BY 1,2;
```

| status | has_ref | rows | operations |
| --- | --- | --- | --- |
| draft | t | 1 | 1 |

There is one server draft, the kept one A synced after signing back in. The
discarded draft never left the phone.

### Key / 403 (AC5)

| Who | Result |
| --- | --- |
| A, with the grant | 200, one draft |
| B, without the grant, sending A's operation | 403, one audit row per attempt (asserted with a read-only SELECT in the harness spec), no record |

## Defects found in this ticket's work (fixed)

| Defect | Found by | Fix |
| --- | --- | --- |
| Sign-out deleted every local database key (`clearAll`) | reading the purge path | `clearSessionData` keeps `local_db_key.*` and the pending purge |
| A revoked session deleted the drafts | review against RF-1 | it now runs the keep purge |
| A draft left `syncing` was never sent again | AC4 analysis | `toSync` includes `syncing`; the keep purge sets it to `unconfirmed` |
| `clearSessionData` deleted while iterating the storage map | unit (`auth_repository_test`) | iterate over a copy |
| The dialog didn't appear while the session was still loading | widget | read the session's future |
| The dialog overflowed at 320 px with 200 % text | accessibility widget test | both dialogs scrollable |
| The More list's tiles raised "ListTile … wrapped in a ColoredBox" (the page transition's `ColoredBox`); seen earlier in a CRD-2 device log | device | a transparent `Material` around the More list |

## Device run notes

| Run | Result | Cause | Fix |
| --- | --- | --- | --- |
| 1 | Failed at B's sign-in | **Test:** right after sign-out the button shows its spinner | Wait for "Sign in" |
| 2 | AC1, AC2 passed; failed after A signed back in | **Test:** A returns to More, not the dashboard | Wait for the shell |
| 3 | AC1-AC3 passed (kept draft synced 200); failed at re-prepare | **Test:** tapped the button while readiness was still loading | Wait until enabled |
| 4 | Failed at re-prepare | **Test:** two "Prepare for offline" buttons (the queue below) | Tap the visible one |
| 5 | Failed after re-prepare | **Test:** expected an empty queue | Wait for the queue screen |
| 6 | Every check in the test passed; failed on 14 framework assertions | **App:** the More list's ListTile warning | Transparent `Material` around the More list |
| **Final (fresh sandbox, whole file once)** | **1 of 1 passed** | | |

## Accessibility (widget tests)

- **Labels:** "Cancel", "Discard…", "Keep for me", "Go back" and "Discard
  drafts" are text buttons with their own labels.
- **Keyboard:** "Keep for me" is autofocused (Enter keeps); in the
  confirmation, "Go back" is autofocused.
- **Layout:** no overflow at 320 px with 200 % text; both dialogs scroll.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass on both dialogs.
- **Confirmation:** the destructive step states that the drafts can't be
  recovered, and its button is in the error colour.

## Console and network (owner's standing rule)

- **Logcat (final run):** 0 Flutter errors; 0 matches for `Idempotency-Key`
  or `session_token`.
- **Test log:** 0 ListTile warnings.
- **Network (final run):** every request was 2xx except one sign-in 429,
  the server's sign-in limit, retried by the test helper.

## Web

No backend or web change. `POST /offline/sync` is unchanged. No web check
was needed.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test` (whole suite, final code) | 1211 passed, 0 failed |
| `flutter test test/offline_sign_out_test.dart` | 13 passed |
| Red check (keep purge also deletes the drafts) | 4 failed (AC1 keep, revoked session, AC2/AC3, AC4); restored, all passed |
| Device `integration_test/offline_sign_out_test.dart`, final run (fresh sandbox, whole file once) | 1 of 1 passed |
| Backend e2e `offline-draft-user-change.e2e-spec.ts` (harness) | 2 passed |
| Backend Prettier (spec) | clean; no backend source change |
| Backend ESLint (spec) | "not found by the project service": e2e specs sit outside ESLint's tsconfig project (same for OFF-3's spec); ts-jest type-checks it in the harness run |
| Contracts | unchanged, so not run |
| `scripts/ci-unit-tests.sh` | Jest all passed (216 suites, 3220 tests); pre-existing node failures below |
| Sandbox SELECT | 1 server draft for 1 operation (the kept one) |

## Gaps

- **Cache directory:** the user's database lives in the app's cache
  directory (WSP-2's choice: not backed up). Android may clear that
  directory under storage pressure, which would also remove kept drafts.
  Moving drafts out of the cache directory would be a WSP-2/OFF-2 storage
  change.

## Pre-existing failures (untouched code, noted once)

- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`,
  `global-api-errors`, `invoice-pdf-export` (2), `password-reset-http`.
