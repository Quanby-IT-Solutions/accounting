# OFF-6 verification record

- **Ticket:** OFF-6 View offline numbers and reconciliation with branch scope
  (`docs/mobile/TICKETS.md`, item 58).
- **Dependency:** FND-4 (`0d5f406a`), done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-12.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a fresh
    FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../offline-reconciliation.md`](../offline-reconciliation.md).

## Decisions

- **Asked (owner, 2026-12-12):**
  - **Staff scope:** use a branch predicate (the recommended option), not
    403. Assigned-branch staff get only their branch's offline invoices and
    notices, on web and mobile. Administrators see exactly today's
    company-wide results.
- **Standing:**
  - **Grant mismatch:** DOMAIN-MODEL had `downtime.numbers.view` = grant
    `/accounting/offline-official-numbers` and `downtime.reconciliation.view`
    = grant `/accounting/offline-reconciliation`. The server's rules are:
    - `offlineBlocks`: `/accounting/sales-invoice`;
    - `offlineReconciliation`: `/accounting/sales-invoice` or
      `/accounting/offline-reconciliation`.

    `capabilities.dart` and both DOMAIN-MODEL rows now follow the server.
  - **Audit markers:** `offlineBlocks`, `offlineReconciliation` and
    `offlineSyncNoticePdf` (module `offline-reconciliation`), applied with
    `SetMetadata` and listed in `backend-rules.md`.
  - **No new endpoint:** the existing reads give every figure.
  - **Backend proof:** a new harness spec,
    `offline-reconciliation-scope.e2e-spec.ts`. Existing specs are
    unmodified.
  - **UI placement:** the FND-4 "Reconciliation" destination; a notice on its
    own detail screen. No write action and no confirmation dialog.
  - **Read-only:** no write register entry and no cache.
- **Schema (documented, not changed):**
  - `offline_sync_adjustment_notices` added to DOMAIN-MODEL with its columns.
  - The offline serial columns of `sales_invoice` that the reconciliation
    reads are added.
  - **No migration.**

## Product sign-off: web change for staff

**Signed off by the owner on 2026-12-12**, after the push of `c74213d0`.

- **Who:** assigned-branch staff who have the Offline Reconciliation page on
  the web.
- **Before:** they saw every branch's offline invoices and notices.
- **Now:** only their branch's. Another branch's notice PDF answers 404.
- **Unchanged:** administrators' results, and every response shape.
- **Web code:** none changed.

## Scope extracted from the ticket

- **User story:** a user with `downtime.reconciliation.view` sees how offline
  references mapped to server serials in their scope.
- **Risky flow:** none (read-only).
- **P-rules:**
  - P02: scope comes from the session actor, never the headers.
  - P03: reads are fresh and rebuilt on a workspace change.
  - P07: serials are shown unchanged.
  - P15: refusals are audited.
- **In scope:** the server branch predicates with tests; mobile read-only
  lists.
- **Out of scope:**
  - reservations (gated);
  - the downtime report (OFF-7).
- **Endpoints:**
  - `GET /einvoice/offline-blocks`;
  - `GET /einvoice/offline-reconciliation`;
  - `GET /einvoice/offline-sync-notices/{id}/pdf`.

  Response shapes are unchanged.
- **Tables:** `offline_number_blocks`, `offline_number_usage`,
  `sales_invoice` (offline columns) and `offline_sync_adjustment_notices`,
  read only.
- **Current → required:**
  - Before: "Reconciliation" was an FND-4 placeholder, and the server
    returned company-wide rows to everyone with the page.
  - Now: a read-only screen, with the staff branch predicate on the server.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | Staff get only their branch's reconciliation and notice rows; administrators as today | PASS | **Backend e2e:** staff see their branch's invoice and notice, not the other branch's; the other branch's notice PDF is 404, their own is 200. The administrator sees both in All branches and in a concrete branch (unchanged company-wide). **Widget:** both reads are fresh (`no-store`); the scope line reads "Your assigned branch only" or "Company-wide"; failed and offline states show no rows. **Device:** branch staff loaded only their row and notice (200); the forced other-branch notice was 404 and showed "Notice not found". The administrator in All branches loaded both rows. |
| 2 | Block history and mappings show original serials unchanged, with no reserve, finalize or renumber action | PASS | **Widget:** `OFF-20261210-0007` → `000123` (leading zeros kept), `OSAN-000005`, block `100–149` / `00001`. The list has no forbidden button; the notice's only buttons are "Share or save" and "Print", which hand on the server's bytes exactly. Non-PDF bytes are never shown. **Backend e2e:** the provisional and final serials come back as stored. **Device:** the button scan found no reserve, finalize or renumber; the notice PDF was 200 and shown. |
| 3 | A hidden reservation route stays gated on the server, and the app has no such route (REL-1) | PASS | **Backend e2e:** `POST /einvoice/offline-blocks` answers 409 for the administrator. **Widget:** a source scan finds no `reserveOfflineBlock` and no POST to `offlineBlocks` in `lib/`, and no destination or action mentions a reservation. |
| 4 | Without `downtime.numbers.view` or `downtime.reconciliation.view`: 403, audited | PASS | **Widget:** the keys are the server rules (the offline-official-numbers grant alone gives neither). With the reconciliation grant only, blocks are never asked for. With neither key, the server is asked and only denied is shown. **Backend e2e (harness):** staff without the grants get 403 on blocks, reconciliation and notice PDF, with exactly one audit row each (user, module, entity, path). **Device:** grants removed, staff got 403 from `offline-reconciliation` and the denied state; grants restored afterwards. |

### Read-only SELECT (the device run's sandbox)

```sql
SELECT module, entity_name, new_values->>'path' AS path,
       new_values->>'status' AS status, count(*)
FROM audit_logs WHERE new_values->>'outcome'='denied' AND module='offline-reconciliation'
GROUP BY 1,2,3,4;
```

| module | entity_name | path | status | count |
| --- | --- | --- | --- | --- |
| offline-reconciliation | Offline reconciliation | /api/v1/einvoice/offline-reconciliation | 403 | 1 |

That is one row for the single AC4 device attempt.

### Key / 403

| Who | Result |
| --- | --- |
| Administrator, All branches or a concrete branch | reconciliation 200 (company-wide), blocks 200 |
| Branch staff with the invoice grant | reconciliation 200 (own branch only), own notice 200, other notice 404 |
| Branch staff without the grants | 403 on blocks, reconciliation and notice PDF, one audit row each |
| Anyone | reservation 409 (gated) |

## Device run notes

| Run | Result | Cause | Fix |
| --- | --- | --- | --- |
| 0 | all skipped | **Harness:** zsh passed the seed's defines as one argument | Split them (`${=DEFINES}`) |
| 1 | AC1 admin and AC4 passed; staff test failed after its scope checks | **Test:** the notice screen shows the server serial twice, and the test expected one | Expect at least one |
| 2 (staff test only) | **passed** | | |

The device validation was not a single run. Run 0 never started a test. Run 1 passed AC1 (administrator) and AC4; its staff test failed on a test-side check after the staff branch-scope checks had passed. Only that test was re-run, to put the other-branch notice (404) on the device; the harness spec already proves it.

| **3 (final, validating)** | **3 of 3 passed in one run** on a fresh sandbox: staff branch-only rows and own notice 200, other-branch notice 404; administrator company-wide; AC4 403 | | |

Run 3 is the single validating run of the final test file. Logcat: 0
Flutter errors, 0 secrets. Network: non-2xx only the deliberate other-branch
notice 404, and AC4's `offline-reconciliation` 403 and dashboard
`invoice-reports` 403. Its sandbox SELECT found one denied row ("Offline
reconciliation", `/api/v1/einvoice/offline-reconciliation`).

The failure in run 1 was test-side. The app answered as expected on every read in
both runs.

## Accessibility (widget tests)

- **Layout:** no overflow at 320 px with 200 % text, on the list and the
  notice.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Labels:** facts read as "label, value" (for example "Server serial,
  000123").
- **Keyboard:** Tab then Enter opens the notice.
- **Errors:** visible, with Retry.

## Console and network (owner's standing rule)

- **Logcat (both runs):** 0 Flutter errors; 0 matches for `session_token`,
  `Idempotency-Key` or `pdfBase64`.
- **Network:** every request was 2xx except deliberate ones:
  - the other-branch notice (404);
  - in AC4, `offline-reconciliation` (403);
  - in AC4, the dashboard's `invoice-reports` (403), because the invoice
    grant was removed.

## Web

- **Change:** the reconciliation endpoint the web uses now applies the staff
  branch predicate. It is listed above for product sign-off.
- **Administrators:** unchanged.
- **Web code:** none changed.
- **Browser check:** none run, because no web code changed and the server
  behaviour is proven by the harness spec.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test` (whole suite) | 1253 passed, 0 failed |
| `flutter test test/offline_reconciliation_test.dart` | 17 passed |
| Red check (`downtime.numbers.view` back to the offline-official-numbers grant) | 3 failed (AC1 staff, AC2 serials, AC4 keys); restored, all passed |
| Device `integration_test/offline_reconciliation_test.dart` (fresh sandbox), final single run | 3 of 3 passed |
| Backend e2e `offline-reconciliation-scope.e2e-spec.ts` (harness) | 3 passed |
| Backend Jest `einvoice-functional` | 14 suites, 165 passed |
| Backend Prettier / ESLint (changed source files) | clean (ESLint's project service does not include `test/*.e2e-spec.ts`) |
| Backend typecheck | errors only in untouched SET-7 specs (below) |
| `scripts/ci-unit-tests.sh` | Jest all passed (216 suites, 3220 tests); pre-existing node failures below |

## Gaps

- **Platform administrator:** the staff predicate applies to every
  non-administrator account. A platform administrator acting in a client
  workspace (not `isAdmin`) is scoped to the selected branch, or company-wide
  in All branches.
- **Blocks:** this screen relies on the existing branch-code alias scope of
  `GET /einvoice/offline-blocks`, which OFF-6 did not change.

## Pre-existing failures (untouched code, noted once)

- **`pnpm typecheck` (backend):** `customers-dto.spec.ts:171,197` and
  `products-services-dto.spec.ts:194`, TS2571 (from `fc48e1e4`, SET-7).
- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`,
  `global-api-errors`, `invoice-pdf-export` (2), `password-reset-http`.
