# OFF-7 verification record

- **Ticket:** OFF-7 View and export the downtime report with branch scope
  (`docs/mobile/TICKETS.md`, item 59).
- **Dependency:** FND-4, done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-12.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a fresh
    FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../downtime-report.md`](../downtime-report.md).

## Decisions

- **Asked (owner, 2026-12-12):**
  - **Staff scope and web sign-off:** "Branch predicate + sign-off" (the
    recommended option). Assigned-branch staff get only their branch's
    offline and legacy manual rows in the report and its export, on web and
    mobile; the paper register (no branch column) is not shown to them.
    Administrators see exactly today's company-wide result. The staff change
    on the web is signed off with this answer.
- **Standing:**
  - **Grant mismatch:** DOMAIN-MODEL had `downtime.report.view` = grant
    `/accounting/reports/invoices-issued-during-downtime`. The server's rule
    (`REPORT_PAGES`) also accepts `/accounting/sales-invoice` and
    `/accounting/manual-invoices`. `capabilities.dart` and the DOMAIN-MODEL
    row now follow the server.
  - **Audit marker:** the report was already audited (OFF-5, "Downtime
    invoice report"). OFF-7 marks the export,
    `einvoiceFunctional.downtimeInvoiceExport` (module `manual-invoices`,
    "Downtime report export", `SetMetadata(AUDIT_PAGE_DENIAL, …)`), and lists
    it in `backend-rules.md`.
  - **No new endpoint:** the existing report and export give every figure.
  - **Backend proof:** a new harness spec,
    `downtime-report-scope.e2e-spec.ts`. Existing specs are unmodified.
  - **UI placement:** the FND-4 "Downtime Report" destination, also linked
    from Downtime Records (OFF-5). Export and share on the report itself. No
    write action and no confirmation dialog.
  - **Read-only:** no write register entry and no cache.
- **Schema:** none changed and no migration. No column outside
  DOMAIN-MODEL is read; the `downtime_paper_invoices` row now notes that
  branch-scoped callers do not get it.

## Product sign-off: web change for staff

**Signed off by the owner on 2026-12-12** (the answer above).

- **Who:** assigned-branch staff (not administrators, with a branch) who
  can open the downtime report on the web.
- **Before:** they saw every branch's offline and legacy manual invoices and
  the paper register, in the report and its export.
- **Now:** only their branch's offline and legacy manual invoices; no paper
  register rows.
- **Unchanged:** administrators' results, accounts with no branch
  assignment, and every response shape.
- **Web code:** none changed.

## Scope extracted from the ticket

- **User story:** a user with `downtime.report.view` views and exports what
  was issued during downtime in their scope.
- **Risky flow:** none (read-only); the export is shared only after checks.
- **P-rules:**
  - P02: scope comes from the session actor, never the headers.
  - P03: reads are fresh and rebuilt on a workspace change; an export is
    dropped if the workspace changed while it loaded.
  - P05: money stays the server's decimal strings; a numeric amount is
    refused.
  - P06: periods are Manila dates; date-only evidence stays date-only.
  - P14: no file content, token or URL is logged.
  - P15: refusals are audited.
- **In scope:** the server branch predicate for report and export, with
  tests; the mobile report screen, export and share.
- **Out of scope:** recording paper evidence (OFF-8).
- **Endpoints:** `GET /einvoice/downtime-invoices` and
  `GET /einvoice/downtime-invoices/export`. Response shapes are unchanged.
- **Tables (read only):** `sales_invoice` (offline and manual serial
  columns), `downtime_paper_invoices`.
- **Current → required:**
  - Before: "Downtime Report" was an FND-4 placeholder, and the server
    returned company-wide rows to everyone with the page.
  - Now: a report screen with export, and the staff branch predicate on the
    server.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | Staff get only their branch's rows in report and export; administrators as today | PASS | **Backend e2e:** staff see their branch's offline and legacy rows, none of the other branch's and no paper row; the CSV's data rows equal the report rows; the PDF starts with `%PDF-`. The administrator sees every row in All branches and in a concrete branch (unchanged). **Widget:** the scope line per role; the app never filters. **Device:** branch staff loaded only their branch's rows (no other-branch tag); CSV and PDF exports were 200 and shared, and the shared CSV had no other-branch row. The administrator loaded the company, paper row included. |
| 2 | Totals and rows come from the server; date-only stays date-only | PASS | **Widget:** the month in Manila is asked fresh (`no-store`); every server row is shown; totals are the server's strings digit for digit; a numeric amount is refused; a date-only row shows only its date, an instant its Manila time; an invalid period is never sent; failed or offline shows its state, never earlier rows. **Backend e2e:** totals count equals the rows; the paper row is date-only. **Device:** the administrator's paper row was date-only. |
| 3 | A paper record and its source copy are not counted twice; export uses the same filters | PASS | **Backend e2e:** the paper row appears once, and its source copy answers 200 (a separate read, not a report row). **Widget:** a paper record with its copy is one row and counted once; CSV and PDF exports are asked with the report's filters; a CSV with a different row count or a formula cell is not shared; a refused export shares nothing. **Device:** the paper tag appeared exactly once in the administrator's report. |
| 4 | Without `downtime.report.view`: 403, audited | PASS | **Widget:** the key is the server rule (any of the three grants). Without it, the server is still asked and only denied is shown. **Backend e2e (harness):** without the grants, report and export are 403 with one audit row each ("Downtime invoice report", "Downtime report export"). **Device:** grants removed, staff got 403 from `downtime-invoices` and the denied state; grants restored afterwards. |

### Read-only SELECT (the device run's sandbox)

```sql
SELECT module, entity_name, count(*) FROM audit_logs
WHERE entity_name IN ('Downtime invoice report','Downtime report export')
GROUP BY 1,2;
```

| module | entity_name | count |
| --- | --- | --- |
| manual-invoices | Downtime invoice report | 1 |

That is one row for the single AC4 device attempt. The app never asks for an
export while denied; the export's audit row is proven by the harness spec.

### Key / 403

| Who | Result |
| --- | --- |
| Administrator, All branches or a concrete branch | report and export 200, company-wide with the paper register |
| Branch staff with an invoice grant | report and export 200, own branch only, no paper register |
| Branch staff without the grants | report 403 and export 403, one audit row each |

## Device run

One validating run of `integration_test/downtime_report_test.dart` on a
fresh sandbox, after the seed (`downtime_report_seed.mjs`): **3 of 3
passed**.

- **Logcat:** 0 Flutter errors; 0 matches for `session_token`, `bodyBase64`
  or a buyer link.
- **Network (28 requests):** every request was 2xx except:
  - one `POST /auth/sign-in/email` 429, the sandbox's sign-in rate limit,
    which the test waits out and retries (as in OFF-6);
  - in AC4, `downtime-invoices` (403) and the dashboard's `invoice-reports`
    (403), because the invoice grants were removed.

Before this run, earlier attempts during development had passed the staff
scope and AC4, while the device CSV share failed because the integration
harness did not override `workspaceCacheStoreProvider` (the app's
`main.dart` does). The harness was fixed; no app code changed for it.

## Accessibility (widget tests)

- **Layout:** no overflow at 320 px with 200 % text.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Labels:** the period reads "Report period, <from> – <to>. Change"; the
  export message is a live region.
- **Keyboard:** Tab moves focus through the period, filter and export
  controls.
- **Errors:** visible, with Retry.

## Web

- **Change:** the report and export endpoints the web uses now apply the
  staff branch predicate (signed off above).
- **Administrators:** unchanged.
- **Web code:** none changed.
- **Browser check:** none run, because no web code changed and the server
  behaviour is proven by the harness spec.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test` (whole suite) | 1274 passed, 0 failed |
| `flutter test test/downtime_report_test.dart` | 21 passed |
| Red check (the CSV row-count guard removed) | 1 failed ("CSV with a different row count is not shared"); restored, all passed |
| Device `integration_test/downtime_report_test.dart` (fresh sandbox), single run | 3 of 3 passed |
| Backend e2e `downtime-report-scope.e2e-spec.ts` (harness) | 3 passed |
| Backend Jest `einvoice-functional` | 165 passed |
| Backend Prettier / ESLint (changed files) | clean |
| Backend typecheck | errors only in untouched SET-7 specs (below) |
| `scripts/ci-unit-tests.sh` | Jest all passed (216 suites, 3220 tests); pre-existing node failures below |

## Gaps

- **Unassigned non-administrators:** an account that is not an
  administrator and has no assigned branch keeps the company-wide result.
  This keeps an existing spec's fixture actor (no branch, no admin flag)
  passing unmodified.
- **Paper register for staff:** `downtime_paper_invoices` has no branch
  column, so staff see none of it. Showing a branch's paper records would
  need a branch on the record (a schema change, out of scope).

## Pre-existing failures (untouched code, noted once)

- **`pnpm typecheck` (backend):** `customers-dto.spec.ts:171,197` and
  `products-services-dto.spec.ts:194`, TS2571 (SET-7).
- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`,
  `global-api-errors`, `invoice-pdf-export` (2), `password-reset-http`.
- **`paper-invoice-recovery.spec.ts`:** fails when run alone, with and
  without this change.
