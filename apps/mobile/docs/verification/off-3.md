# OFF-3 verification record

- **Ticket:** OFF-3 Sync queued drafts and review outcomes
  (`docs/mobile/TICKETS.md`, item 55).
- **Dependency:** OFF-2 (`4d1b6bc9`), done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-12.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a
    fresh FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../offline-sync.md`](../offline-sync.md).

## Decisions

- **Asked (owner, 2026-12-12): "Link to draft detail".**
  - AC4 says the synced draft "links to INV-8 for review and post". INV-8's
    editor refuses offline drafts: an explicit rule pinned by
    `invoice_draft_edit_test.dart:106`, and it edits only catalog lines.
  - So "Review draft" opens the server draft's detail (INV-2), which shows
    the draft and INV-8's entry; posting an offline draft is done on the web
    for now.
  - No existing test changed. Posting on the phone is a gap for a later
    INV-8 widening.
- **Standing:**
  - **Write safety:** `WriteOperation.offlineSync`, replay-safe, proven by a
    new harness spec (`offline-sync-replay.e2e-spec.ts`; the existing
    `mobile-idempotency.e2e-spec.ts` is unmodified). The draft UUID is the
    `Idempotency-Key`, as well as the protocol's `mutationId`.
  - **Grant:** `invoice.draft.write` matches the server, which rechecks at
    sync (audited since OFF-2). The sync itself isn't key-gated on the
    phone, so the server decides (AC6).
  - **Placement:** "Sync now" and the outcomes are on More → Offline Queue.
    The `Sync now` placeholder action from FND-4 was replaced by the real
    button (an approved placeholder edit). The Offline Queue is now
    reachable in any workspace, so failed drafts stay visible after the
    grant is removed.
  - **No backend change** (OFF-2 already audits sync 403s); no schema change.

## Scope extracted from the ticket

- **User story:** a user with `invoice.draft.write` has their offline drafts
  sync once back online, each becoming exactly one server draft to review and
  post.
- **Risky flow:** RF-5 Offline draft (sync the exact operation; a lost ack is
  unconfirmed and replays the same operation; another user or context is not
  sent).
- **Out of scope:** OS background sync.
- **Endpoint:** `POST /offline/sync`.
- **Tables:**
  - `offline_draft`: `status`, `server_record_id`, `server_serial` and
    `last_error` written; UUID, reference and payload never.
  - `sales_invoice` (server): read through `salesInvoices.get` for review.
- **Current → required:**
  - Before: drafts waited with a placeholder "Sync now".
  - Now: foreground sync in capture order, outcomes per draft, server
    mapping, a review link, edit-as-new, and a 403 that leaves the draft
    failed and visible.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | With connectivity and the same user, company and branch, sync (manual or on open) sends each draft via `POST /offline/sync` with its original UUID and payload, in capture order | PASS | **Unit:** three drafts saved out of order are sent in capture order, each body exactly `{companyId, mutationId, kind, createdAt, offlineReference, payload}` from the row, keyed by its UUID; a second run sends nothing. **Widget:** opening the queue syncs. **Red check:** sending newest-first fails AC1 (1 failed); restored, all pass. **Device (final run):** two drafts captured offline; back online, "Sync now (2)" sent `POST /offline/sync` 200, 200, in capture order, with their UUIDs. The AC6 test then shows sync on open. |
| 2 | The same operation replayed after a lost acknowledgement gives at most one server record (API test) | PASS | **Backend e2e:** a replay after a "lost" answer gives the same `recordId` and `referenceNo` and one `sales_invoice` row (`OFFLINE-<uuid>`, draft); two copies at once still one row; a changed payload under the same `mutationId` gets 409 with nothing more. **Unit:** a lost answer is resent once with the same key and body; twice lost stays `unconfirmed`, and the next sync sends the same operation, settling it with one server record. **Device SELECT:** 2 rows for 2 operations, one each. |
| 3 | With a different signed-in user or company, drafts of other contexts are not sent | PASS | **Unit:** drafts of another branch, company or user on the device are never sent; with the session user different from the workspace user, nothing is sent and the draft stays captured. |
| 4 | An accepted sync shows its server record and serial mapping, still as a draft, and links to review and post | PASS (owner decision on the link) | **Unit:** `synced` with `server_record_id` and `server_serial` from the answer; UUID, reference and payload unchanged. **Widget:** the row reads "Draft – not issued … Synced: server draft #id, reference R-id"; "Review draft" opens the server draft. **Device (final run):** each synced draft shows "Synced: server draft #id, reference …"; the server says each is `draft`; "Review draft" opened the detail ("Invoice: Draft"). Posting on the phone isn't possible for offline drafts (INV-8), so it's done on the web: an owner-decided gap. |
| 5 | Failed and unconfirmed outcomes each have their own state; editing a failed draft creates a new operation and the old one stays recorded | PASS | **Unit:** a 400 is `failed` with its reason, a timeout `unconfirmed`; every status reads differently; a workspace rejection or no connection leaves drafts waiting and stops. **Widget:** "Edit as new draft" opens a new capture from the failed draft's payload, and the failed row stays `failed`. |
| 6 | When `invoice.draft.write` was removed while offline, sync gets 403 (audited) and the drafts stay `failed` and visible | PASS | **Unit:** a 403 leaves each draft `failed` with "can't create invoices…", and nothing is resent on its own. **Widget:** without the key, the queue still shows the failed draft with its reason. **Backend e2e:** after an administrator removes the grants, the stale workspace is refused first ("Workspace changed…", not a grant refusal, not audited); after signing in again the sync gets the page-grant 403, audited once. **Device (final run):** a draft was captured, then the grants were removed by the administrator; the app reopened, the user signed in again, the queue synced on open: `POST /offline/sync` 403. The draft is `failed`, shown with its reason, "Draft – not issued" and "Edit as new draft". The SELECT is below. |

### Read-only SELECTs (final run's fresh sandbox)

```sql
SELECT a.module, a.entity_name, a.company_id = u.company_id AS own_company,
       u.email = 'branch-1@north.demo.quanby.example' AS staff,
       a.new_values->>'outcome' AS outcome, a.new_values->>'status' AS status,
       a.new_values->>'method' AS method, a.new_values->>'path' AS path,
       a.new_values->'requiredPages' AS pages
FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
WHERE a.new_values->>'path' = '/api/v1/offline/sync' AND a.new_values->>'outcome' = 'denied' ORDER BY a.id;
```

| module | entity_name | own_company | staff | outcome | status | method | path | pages |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| sales-invoice | Offline draft sync | t | t | denied | 403 | POST | /api/v1/offline/sync | ["/accounting/sales-invoice"] |

| status | has offline reference | rows | operations |
| --- | --- | --- | --- |
| draft | yes | 2 | 2 |

## Defects found in this ticket's code (fixed)

| Defect | Found by | Fix |
| --- | --- | --- |
| The run stopped after its first draft (the auto-disposed sync provider was disposed mid-run) | unit | Tests keep it alive as the screen does |
| The session read could be still loading, so nothing synced | widget | `run()` awaits the session |
| No connection marked drafts unconfirmed | review | A connection error before sending leaves them waiting and stops |
| The queue page under the preparation screen never saved customers after preparing | device | The page refreshes customers when the lease's revision changes |
| A grant change's "Workspace changed…" marked the draft failed, unaudited | device SELECT (0 rows) | A workspace rejection leaves the draft waiting; the next sync after the workspace is resolved gets the audited 403 |

## Device run notes

The test blocks every request in the app while capturing (airplane mode
can't be switched from a test).

| Run | Result | Cause | Fix |
| --- | --- | --- | --- |
| 1 | Both failed | **Test:** the second capture navigated to its own location; test 2 met test 1's leftover database without its key | Test: go via the queue; test 1 signs out at the end |
| 2 | Both failed | **Test:** returning to the queue reused the page, so no sync on open; AC6 hit the leftover database | Test: "Sync now" in test 1; reopen the queue in AC6 |
| 3 | Test 1 synced, then failed at review | **Test:** expected INV-8 "Save & Post" | Owner decision: review opens the draft detail |
| 4-5 | Customers not saved; leftover database | **App defect** (customer refresh after prepare); **test** (stale cache files) | App: refresh on lease change. Test: a wipe deletes the cache folder |
| 6 | Test 1 passed; AC6's 403 not audited (SELECT 0 rows) | **App defect:** the guard's "Workspace changed…" was treated as a verdict | App: a workspace rejection leaves drafts waiting; test: reopen and sign in again |
| 7 | AC6 stopped at the sign-in screen | **Test:** the grant change ended the session | Test: sign in again |
| **Final (fresh sandbox, whole file once)** | **2 of 2 passed** | | |

## Accessibility (widget tests)

- **Labels:** each draft is read as "Draft – not issued. OFF-… <state> …
  Captured … N lines. <reason>"; the buttons are labelled ("Sync now (N)",
  "Review draft", "Edit as new draft").
- **Layout:** no overflow at 320 px with 200 % text.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Results:** the last sync's counts are a live region.
- **No destructive action:** nothing is deleted or discarded.

## Console and network (owner's standing rule)

- **Logcat (final run):** 0 Flutter errors; 0 matches for `Idempotency-Key`
  or `session_token`.
- **Network (final run):** every request was 2xx except the deliberate AC6
  ones: `POST /offline/sync` 403, and `GET /invoice-reports` 403 (the
  dashboard without the grants).

## Web

No backend or web change in OFF-3. `POST /offline/sync` is unchanged since
OFF-2. No web check was needed.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test` (whole suite, final code) | 1164 passed, 0 failed |
| After merging `origin/mobile-app` (PRs #40, #41) before the push | `flutter analyze` no issues; `flutter test` 1198 passed, 0 failed |
| `flutter test test/offline_sync_test.dart` | 10 passed |
| Red check (AC1: newest first) | 1 failed while broken; all passed restored |
| Device `integration_test/offline_sync_test.dart`, final full run (fresh sandbox, whole file once) | 2 of 2 passed |
| Backend e2e `offline-sync-replay.e2e-spec.ts` (harness) | 5 passed (the last two cases were added while tracing the AC6 audit) |
| Backend Prettier (spec) | clean; no backend source change |
| Contracts | unchanged, so not run |
| `scripts/ci-unit-tests.sh` | Jest all passed (216 suites, 3220 tests); pre-existing node failures below |
| Sandbox SELECTs | exactly 1 audit row for the refused sync; 2 server drafts for 2 operations |

## Findings outside this ticket (not changed)

- **WSP-1:** `isWorkspaceRejection` reads the top-level `message`, but the
  server's 403 nests it (`{"error":{"message":"Workspace changed…"}}`), so
  `WorkspaceInterceptor` never resets the workspace on it. OFF-3 reads the
  nested message itself.
- **OFF-4:** sign-out purges the user's whole local database, unsynced
  offline drafts included; PRD D3 asks to show the count and ask. That is
  OFF-4's ticket.

## Pre-existing failures (untouched code, noted once)

- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`,
  `global-api-errors`, `invoice-pdf-export` (2), `password-reset-http`.
