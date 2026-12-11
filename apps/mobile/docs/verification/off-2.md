# OFF-2 verification record

- **Ticket:** OFF-2 Capture an offline draft (`docs/mobile/TICKETS.md`, item
  54).
- **Dependency:** OFF-1 (`e3a97649`), done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-11.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a
    fresh FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../offline-draft-capture.md`](../offline-draft-capture.md).

## Decisions

- **Asked (owner, 2026-12-11): "Update the 3 pins to 4".** Drift migration 4
  (`offline_draft`) moves the schema from 3 to 4. The three version pins
  (`operation_record_migration_test.dart` `schemaVersion` and `user_version`,
  `workspace_cache_test.dart` `schemaVersion`) now read 4, marked "OFF-1 and
  OFF-2". The owner made future drift version-pin bumps standing; they are
  recorded in `.ruler/mobile-rules.md` "Ticket defaults".
- **Standing:**
  - **Audit marker:** `POST /offline/sync` now audits its 403s ("Offline
    draft sync"), with the new reason `other_workspace` for another company
    workspace. The answer is unchanged, so the web keeps working.
  - **Grant:** `invoice.draft.write` already matches the server. Capture
    uses OFF-1's capture gate.
  - **Placement:** "New offline draft" was added to More → Offline Queue
    (`DestinationActions`). The Offline Queue page now lists the drafts
    (OFF-3 adds sync).
  - **Customers:** the server requires a customer on a system-issued draft,
    and the prepared snapshot carries none. So the pickable customers are
    saved through the WSP-2 cache when the Offline Queue opens with a live
    lease, expiring with the lease.
  - **No write register row:** capture sends nothing (OFF-3 registers the
    sync).
- **DOMAIN-MODEL:** no column was added. `captured_at_device` is documented
  as UTC epoch milliseconds, because drift's date column keeps seconds and
  the OFF reference and the sync's `createdAt` need milliseconds.

## Scope extracted from the ticket

- **User story:** a user with `invoice.draft.write` captures invoice drafts
  in airplane mode, so sales aren't lost during an outage.
- **Risky flow:** RF-5 Offline draft (capture with UUID and OFF reference;
  another user or context isn't sent; lease expired disables capture).
- **Out of scope:** payments or collections offline (never, P12); sync
  (OFF-3).
- **Endpoints:**
  - none during capture;
  - `GET /workspace-data/customers` while online (to save customers);
  - `POST /offline/sync` (server side: the payload is accepted, refusals are
    audited).
- **Tables:** `offline_draft` (all DOMAIN-MODEL columns), local, drift
  migration 4. The `cache_entry` resource `offline.customers`.
- **Current → required:**
  - Before: the Offline Queue was a placeholder; nothing could be captured.
  - Now: offline capture with the reference and hash, the queue listing
    "Draft – not issued", the limits, local refusals and audited sync
    refusals.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | With a valid lease, saving offline writes an `offline_draft` row with UUID, OFF reference, payload hash and capture time to the encrypted database before the screen confirms | PASS | **Unit:** the OFF reference equals `formatOfflineInvoiceReference`'s output for two fixed inputs (one across Manila midnight); the UUID is v4; the payload is the sync body; keys are canonical (sorted). **Migration:** a new database has `offline_draft` with exactly the DOMAIN-MODEL columns; migration 4 adds it to a version 3 database and keeps its rows. **Widget:** saving writes one row (`captured`, this user, company and branch, reference rebuilt from `createdAt` and UUID, `payload_hash` = SHA-256 of `payload_json`, the customer) and only then shows "Saved offline" with that reference; no request is made. **Backend e2e:** that exact payload (with a customer read as the app saves it) syncs as a draft (status `draft`, no number), and the same operation returns the same draft. **Device (final run):** prepared online, then with every request blocked: one `captured` row whose reference matches its UUID and capture time; the screen confirmed it; 0 requests attempted. |
| 2 | In airplane mode, after an app restart, the draft is still there with the same OFF reference | PASS | **Widget:** after the database is closed and reopened from its file, the Offline Queue lists the draft with the same reference. **Device (final run):** with requests still blocked, the app was opened again (secure storage and files kept); the reopened encrypted database lists exactly that reference. With the network back, the Offline Queue shows it, "Draft – not issued". *Limit outside OFF-2:* a cold start with no network stops at the session check (P01: Retry), so the list itself shows once the session answers. |
| 3 | 200 unsynced rows or a payload over 128 KiB: refused with the reason | PASS | **Widget:** at 200 unsynced drafts, saving shows "This phone already holds 200 unsynced offline drafts…" and nothing is written (still 200). A 130 KiB description shows "larger than 128 KiB…" and nothing is written. **Red check:** making the limit `> 200` instead of `>= 200` fails the 200 test (1 failed); restored, all pass. |
| 4 | Every offline draft reads "Draft – not issued" and never shows an official number | PASS | **Widget:** the saved draft and the queue rows read "Draft – not issued" (and are read out that way), with no invoice number. **Device:** the confirmation and the queue after restart both read "Draft – not issued". |
| 5 | Without `invoice.draft.write`, or with a lease of another user or context, capture is refused locally, and the server rejects the operation at sync with 403 (audited) | PASS | **Widget:** without the key, and with a lease for branch 1 while the workspace is branch 2, the screen refuses ("Offline capture is off…"); no save button, nothing written, no request. **Backend e2e:** a draft from another company workspace answers 403, audited (`Offline draft sync`, reason `other_workspace`); without the invoice grant, 403, audited (page grant). **Device (final run):** without the invoice grants, capture is refused locally; a forced sync of a captured-shape draft answers 403. The SELECT is below. |

### Read-only SELECT (final run's fresh sandbox)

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

The same sandbox has 0 invoices from offline sync: capture never reaches the
server.

## Defects found in this ticket's code (fixed)

- **Milliseconds lost:** drift stored `captured_at_device` in whole seconds,
  so the reference no longer matched the stored time (widget AC1 failed).
  It's now epoch milliseconds, with `createdAt` and `capturedAt` read from
  it.
- **Customers never saved on the device (device run 1):** the refresh read
  the auto-disposed capture-gate provider while its lease was still loading,
  and was itself disposed mid-run. It now checks the lease from the store and
  holds a keep-alive link while it runs; a unit test covers it.

## Device run notes

The emulator's airplane mode can't be switched from inside a test. The test
blocks every request in the app (it counts attempts) while capturing and
across the restart.

| Run | Result | Cause | Fix |
| --- | --- | --- | --- |
| 1 (fresh sandbox) | AC5 passed; AC1 failed: no customers saved | **App defect** (above): no `GET /workspace-data/customers` was made | App: lease read from the store, keep-alive while refreshing; regression unit test |
| 2 (fresh sandbox) | AC5 passed; AC1 failed: one more network entry during capture | **Test:** the queue page's own `GET /setup/state` (200, sent before blocking) was logged when it answered | Test only: let the queue's requests finish before blocking |
| **Final (fresh sandbox, whole file once)** | **2 of 2 passed** | | |

## Accessibility (widget tests)

- **Labels:** every field is labelled ("Customer", "Description, line 1",
  "Quantity, line 1", "Unit price, line 1"); the title is a header; each
  draft is read as "Draft – not issued. OFF-… Captured … (device time). N
  lines.".
- **Keyboard:** Tab reaches "Save offline draft".
- **Layout:** no overflow at 320 px with 200 % text.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Errors:** visible and announced (live region).
- **No destructive action:** capture only adds a local draft.

## Console and network (owner's standing rule)

- **Logcat (final run):** 0 Flutter errors; 0 matches for `Idempotency-Key`
  or `session_token`.
- **Network (final run):**
  - capture: 0 requests attempted;
  - otherwise every request was 2xx except the deliberate ones: AC5 `POST
    /offline/sync` 403, `GET /invoice-reports` 403 (the dashboard without
    the grants), and one sign-in 429 (the sign-in limit; the test waits and
    retries).

## Web

- The web calls `POST /offline/sync`. Only the audit of its 403s is new; its
  answers are unchanged.
- The existing Playwright spec `tests/offline-worker.authenticated.spec.ts`:
  3 passed, 1 skipped.
- `apps/web` is unchanged.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test` (whole suite, final code) | 1123 passed, 0 failed |
| After merging `origin/mobile-app` (PR #39) before the push | `flutter analyze` no issues; `flutter test` 1154 passed, 0 failed |
| `flutter test test/offline_draft_test.dart` | 14 passed |
| Red check (AC3: `> 200` instead of `>= 200`) | 1 failed while broken; all passed restored |
| Device `integration_test/offline_draft_test.dart`, final full run (fresh sandbox, whole file once) | 2 of 2 passed |
| Backend e2e `offline-draft-sync.e2e-spec.ts` (harness) | 3 passed. The first two runs failed on the fixture: the server requires a customer, then the harness company has no protected walk-in, so the spec uses the first active customer, as the app does |
| Backend ESLint, Prettier, typecheck | clean (pre-existing typecheck issues only) |
| Contracts | unchanged (plain Nest controller), so not run |
| Web Playwright `offline-worker.authenticated.spec.ts` | 3 passed, 1 skipped |
| `scripts/ci-unit-tests.sh` | Jest all passed (216 suites, 3220 tests); pre-existing node failures below |
| Sandbox SELECT | exactly 1 audit row for the forced sync; 0 invoices from capture |

## Pre-existing failures (untouched code, noted once)

- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`,
  `global-api-errors`, `invoice-pdf-export` (2), `password-reset-http`.
- **Backend typecheck:** TS2571 in `customers-dto.spec.ts` and
  `products-services-dto.spec.ts`.
