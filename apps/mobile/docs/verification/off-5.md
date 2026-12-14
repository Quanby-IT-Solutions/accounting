# OFF-5 verification record

- **Ticket:** OFF-5 View manual invoice history (`docs/mobile/TICKETS.md`,
  item 57).
- **Dependency:** FND-4 (`0d5f406a`), done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-12.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a fresh
    FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../manual-invoice-history.md`](../manual-invoice-history.md).

## Decisions

- **Asked:** none.
- **Standing:**
  - **Grant mismatch:** DOMAIN-MODEL had `downtime.manual.view` = grant
    `/accounting/manual-invoices`. The server (`@RequireAnyPage` on
    `manualInvoices`) also accepts `/accounting/sales-invoice`.
    `capabilities.dart` and the DOMAIN-MODEL row now follow the server.
  - **Audit markers:** added to each handler the screens call:
    - `manualInvoices` ("Manual invoice history");
    - `downtimeInvoices` ("Downtime invoice report");
    - the paper copy controller ("Paper source record copy").

    All use module `manual-invoices`, applied with `SetMetadata`, and are
    listed in `backend-rules.md`.
  - **No new endpoint:** the existing reads give every figure. Paper
    register rows are the downtime report's rows with `paperRecordId`, read
    only in All branches.
  - **Backend proof:** a new harness spec,
    `manual-invoice-history.e2e-spec.ts`. Existing specs are unmodified.
  - **UI placement:**
    - history on the FND-4 "Downtime Records" destination;
    - facts on the record's detail screen;
    - the copy on the paper record's detail screen;
    - a link to the Downtime Report.

    No write action and no confirmation dialog.
  - **Read-only:** no write register entry and no cache.
- **Schema (documented, not changed):**
  - **Ticket note vs server:** the ticket names `looseleaf_source_documents`,
    but the M25 paper register the server reads and copies is
    `downtime_paper_invoices` (`looseleaf_source_documents` holds journal
    source documents).
  - **DOMAIN-MODEL:** `downtime_paper_invoices` is now listed with its
    columns, and the existing `sales_invoice` `downtime_reason?`,
    `downtime_from?` and `downtime_to?`.
  - **No migration.**
- **Dependency:** `pdf` (already locked through `printing`) is now a direct
  dependency, for print.

## Scope extracted from the ticket

- **User story:** a user with `downtime.manual.view` reviews manual invoices
  recorded during downtime.
- **Risky flow:** none (read-only). P03 is covered: reads are fresh and
  rebuilt on a workspace change. P05 is covered: amounts are strings. P14 is
  covered: the copy is never cached.
- **In scope:** history list, detail, print.
- **Out of scope:** recording paper (OFF-8).
- **Endpoints:** `GET /einvoice/manual-invoices`,
  `GET /einvoice/downtime-invoices`,
  `GET /einvoice/downtime-paper-invoices/{id}/copy`. Responses unchanged.
- **Tables:** `sales_invoice` (`manual_serial`, `downtime_*`) and
  `downtime_paper_invoices`, read only.
- **Current → required:**
  - Before: "Downtime Records" was an FND-4 placeholder.
  - Now: a read-only history with a period filter, refresh and its states,
    detail, a labelled copy and print.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | A period shows records with their paper-register identity distinct from legacy rows | PASS | **Widget:** All branches asks both reads for Dec 1–10 (Manila), `no-store`; "Paper register (1)" and "Legacy manual invoices (1)" each list their row with its own label; the report's `manual-paper:` and offline rows never appear as register rows. A concrete branch asks only `manual-invoices`. An invalid period is refused and not sent; a new period is sent. Parsing keeps `paper-7` / `legacy-9` and refuses a numeric amount. Empty, 403, 500 and offline states. **Backend e2e:** legacy row by `manual-invoices` (branch); register row `paper:<id>` with `paperRecordId` in the report; the report's legacy row has no `paperRecordId`. **Device:** All branches showed `PB-OFF5-…` as "Paper register record #1" and `MS-OFF5-…` as "Legacy manual invoice, INV-OFF5-…" (both 200). Branch staff saw only the legacy row, and `downtime-invoices` was never requested. |
| 2 | An opened record has no issue, post, credit or buyer-link action | PASS | **Widget:** the legacy detail has no button at all; the paper detail's only button is "Open source-record copy"; the list's buttons are only "Print" and "Open the Downtime Report". **Device:** the legacy detail had no button; the paper detail had only "Open source-record copy". |
| 3 | The source-record copy is labelled as a copy, not an original scan, and only in All branches; a concrete branch is rejected by the server | PASS | **Widget:** "COPY – NOT AN ORIGINAL SCAN" with the server's bytes, and print and share get exactly them; in a concrete branch the record isn't shown, so no copy is offered; a forced copy gets 403 → "available only from All branches", nothing rendered; non-PDF bytes are never shown. **Backend e2e:** copy 200 in All branches, 403 in a concrete branch. **Device:** All branches copy 200 with the label; branch staff forcing `/paper-1/copy` got 403 and the denied text. |
| 4 | A user without `downtime.manual.view` gets 403 (audited) | PASS | **Widget:** without the key the screen asks `manual-invoices` and shows only denied (no rows, no Print); the key follows the server rule. **Backend e2e (harness, 3 passed):** branch staff without the grants get 403 on the history, the report and the copy, with exactly one audit row each (user ID, `manual-invoices`, entity, path), and nothing is leaked. **Device:** with the grants removed, branch staff opened the history: 403 from `manual-invoices`, denied state; grants restored afterwards. |

### Read-only SELECT (the device run's sandbox)

```sql
SELECT module, entity_name, new_values->>'path' AS path,
       new_values->>'status' AS status, count(*)
FROM audit_logs WHERE new_values->>'outcome'='denied' AND module='manual-invoices'
GROUP BY 1,2,3,4;
```

| module | entity_name | path | status | count |
| --- | --- | --- | --- | --- |
| manual-invoices | Manual invoice history | /api/v1/einvoice/manual-invoices | 403 | 5 |

That is one row per AC4 attempt: the AC4 test ran in each of the 5 device
runs below.

### Key / 403

| Who | Result |
| --- | --- |
| Administrator, All branches | history 200, report 200, copy 200 |
| Administrator, concrete branch | copy 403 (no verified branch), as designed |
| Branch staff without the grants | 403 on all three reads, one audit row each |

## Device run notes

| Run | Result | Cause | Fix |
| --- | --- | --- | --- |
| 1 | AC1 lists, AC3 concrete branch passed; 2 failed | **Test:** the legacy tile was below the fold, so the tap hit the navigation bar. **Test:** the dashboard staff land on also returns a deliberate 403 once the grant is removed | Open records by route; allow that 403 |
| 2 | Same as run 1 | **Test:** the fix script didn't apply (text reflowed by the formatter) | Re-applied |
| 3 | AC3, AC4 passed; AC1-AC3 test failed | **Test:** after scrolling, the tile wasn't found to tap | Open the record by its route key from the loaded history |
| 4 | AC1 lists passed; failed on button scan | **Test:** the shell's workspace "Switch" button was counted | Scan only the record screen |
| **5 (final)** | **3 of 3 passed** | | |

All four failures were test-side. The app answered 200 on every read in each
run.

## Accessibility (widget tests)

- **Layout:** no overflow at 320 px with 200 % text on the list, both
  details and the copy.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass on the list and the paper detail.
- **Labels:** the period field reads "History period, Dec 1, 2026 – Dec 10,
  2026. Change"; detail rows read "label, value"; the copy banner reads
  "Copy, not an original scan…".
- **Keyboard:** Tab moves focus through the list's controls.
- **Errors:** visible, with Retry where it helps.

## Console and network (owner's standing rule)

- **Logcat (final run):** 0 Flutter errors; 0 matches for `session_token` or
  `Idempotency-Key`. 0 ListTile warnings.
- **Network (final run):** every request was 2xx except three deliberate
  403s:
  - the concrete-branch copy;
  - in AC4, `manual-invoices`;
  - in AC4, the dashboard's `invoice-reports`, because the invoice grant was
    removed.

## Web

The only change on endpoints the web uses (`manualInvoices`,
`downtimeInvoices`) is the opt-in audit of page-grant refusals: same 403,
same responses. No web code changed, so no browser check was needed.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test` (whole suite) | 1236 passed, 0 failed |
| `flutter test test/manual_invoice_history_test.dart` | 25 passed |
| Red check (paper register read in any branch) | 2 failed (AC1 concrete branch, AC3 concrete branch); restored, all passed |
| Device `integration_test/manual_invoice_history_test.dart` (fresh sandbox), final run | 3 of 3 passed |
| Backend e2e `manual-invoice-history.e2e-spec.ts` (harness) | 3 passed |
| Backend Jest `einvoice-functional` | 14 suites, 165 passed |
| Backend Prettier / ESLint (changed files) | clean |
| Backend typecheck | errors only in untouched SET-7 specs (below) |
| `scripts/ci-unit-tests.sh` | Jest all passed (216 suites, 3220 tests); pre-existing node failures below |

## Gaps

- **Company-wide report:** the downtime report has no branch predicate
  (OFF-7). The app reads it only in All branches, so branch staff never see
  it here.
- **Print on the device:** print opens the system dialog, so it is proven by
  widget tests only.

## Pre-existing failures (untouched code, noted once)

- **`pnpm typecheck` (backend):** `customers-dto.spec.ts:197` and
  `products-services-dto.spec.ts:194`, TS2571 (from `fc48e1e4`, SET-7).
- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`,
  `global-api-errors`, `invoice-pdf-export` (2), `password-reset-http`.
