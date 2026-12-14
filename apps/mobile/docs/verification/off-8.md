# OFF-8 verification record

- **Ticket:** OFF-8 Record a paper original in the downtime register
  (`docs/mobile/TICKETS.md`, item 60).
- **Dependency:** OFF-7 (`f972196b`), done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-12.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a fresh
    FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../downtime-paper-record.md`](../downtime-paper-record.md).

## Decisions

- **Asked:** none.
- **Standing:**
  - **Grant mismatch:** DOMAIN-MODEL had `downtime.paper.record` = write on
    `/accounting/reports/invoices-issued-during-downtime`. The server's rule
    (`REPORT_PAGES` plus write authority) also accepts
    `/accounting/sales-invoice` and `/accounting/manual-invoices`.
    `capabilities.dart` and the DOMAIN-MODEL row now follow the server.
  - **Audit marker:** `einvoiceFunctional.recordDowntimePaperInvoice`
    (module `manual-invoices`, "Downtime paper record",
    `SetMetadata(AUDIT_PAGE_DENIAL, …)`), listed in `backend-rules.md`.
  - **No new endpoint:** the existing `POST /einvoice/downtime-paper-invoices`
    already does what the ticket asks.
  - **Write safety:**
    - The `operation_record` is saved first, and its UUID is the
      `Idempotency-Key`.
    - The write is replay-safe, proven by the new harness spec: the same key
      and body give one record, and a changed body is a 409.
    - Registered in `write-operations.md` and as
      `WriteOperation.downtimePaperRecord`. The replay-safety allowlist test
      is unchanged, because the new operation is replay-safe.
  - **Backend proof:** a new harness spec,
    `downtime-paper-record.e2e-spec.ts`, not an edit to
    `mobile-idempotency.e2e-spec.ts` (existing specs stay unmodified).
  - **UI placement:** the ticket's screen (Downtime Report), with a
    confirmation that says the record is report-only evidence. The record has
    no detail screen of its own; it appears in the report.
  - **Table naming:** the ticket's note names `looseleaf_source_documents`.
    The server's paper register, which this endpoint writes, is
    `downtime_paper_invoices` (OFF-5 already documented it in DOMAIN-MODEL).
    The glossary's "Paper record" row now names it. No schema change; no
    column outside DOMAIN-MODEL is used.
- **Web:** no web-used endpoint changed behaviour. The new marker only adds
  an audit row to a 403 that was already returned.

## Scope extracted from the ticket

- **User story:** a user with `downtime.paper.record` records a paper invoice
  issued during downtime, so the report has the evidence without a second
  sale.
- **Capability:** `downtime.paper.record`.
- **Risky flow:** a financial-looking write, replayed after a lost answer
  (P08, P09).
- **P-rules:**
  - P05: amounts are exact decimal strings, checked in cents.
  - P06: the printed date is a Manila date; date-only stays date-only.
  - P07: no electronic serial is created.
  - P08, P09: one intent, one key; lost answers are handled.
  - P15: refusals are audited.
- **In scope:** the paper register form.
- **Out of scope:** electronic replacement of paper originals (gated).
- **Endpoint:** `POST /einvoice/downtime-paper-invoices`. Response shape
  unchanged.
- **Table:** `downtime_paper_invoices`, written by the server only.
- **Current → required:**
  - Before: no way to record paper evidence on mobile, and the server's
    refusals were not audited.
  - Now: a form with a keyed, replay-safe write, and audited 403s.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | Saving records report-only evidence: no sale, VAT, payment or buyer token (API test) | PASS | **Backend e2e:** the record returns `{id, bookletSerial, total: "112.00"}`, and the row counts of `sales_invoice`, `sales_payments`, `gl_journal_entries`, `journal_entries`, `buyer_invoice_links` and `product_inventory_counts` are unchanged. The report shows it as one row. **Widget:** a confirmation first (Cancel sends nothing); the `operation_record` with the exact payload exists before the request leaves, and its UUID is the key; the body is exactly the entered facts. **Device:** the administrator recorded `PB8-…` (200), and the report showed it once, total ₱112.00. |
| 2 | An unknown original time is never filled in with "now"; date-only precision is kept | PASS | **Widget:** no time → `issuedDate` only, no `issuedAt`; a printed 14:30 → `issuedAt` `…T06:30:00.000Z` only; no date picked → refused with its reason, nothing sent; a future date or time is refused. **Backend e2e:** the report row's date is the bare date. **Device:** the recorded row was `dateOnly`. The sandbox row is stored with precision `date`. |
| 3 | An identical retry returns the same record; changed facts conflict; a legacy serial blocks duplicates | PASS | **Backend e2e:** same key and body give the same answer and one row; a changed body with that key is 409 and the row is unchanged. Under a new key, identical facts return the same `id`, changed facts are 409 (total still 112.00), and a serial with a legacy manual invoice is 409 with no row. **Widget:** a lost answer is resent once with the same key and body; a second loss locks the form, and Try again sends the same key and payload (3 POSTs, 1 key, 1 body); a 409 shows the conflict and is never resent. **Device:** the same serial with different amounts got 409 and the conflict message. |
| 4 | Without `downtime.paper.record`, saving gets 403 (audited) | PASS | **Unit:** the key holds with write on any of the three grants, never in a read-only workspace or with another grant only. **Widget:** without the key the form shows denied; read-only shows the button disabled; a server 403 shows denied once. **Backend e2e:** without the grants, 403, one audit row (user, module, entity, path), nothing recorded. **Device:** staff without the grants saw denied; a save forced through the app's own repository got 403, and nothing was recorded. |

### Read-only SELECT (the final device run's sandbox)

```sql
SELECT module, entity_name, new_values->>'path', new_values->>'status', count(*)
FROM audit_logs WHERE new_values->>'outcome'='denied' AND module='manual-invoices'
GROUP BY 1,2,3,4;
```

| module | entity_name | path | status | count |
| --- | --- | --- | --- | --- |
| manual-invoices | Downtime paper record | /api/v1/einvoice/downtime-paper-invoices | 403 | 1 |
| manual-invoices | Downtime invoice report | /api/v1/einvoice/downtime-invoices | 403 | 1 |

- **Downtime paper record:** the forced save in AC4.
- **Downtime invoice report:** the report under the form, which still asks
  the server without its key (OFF-7).

The paper register held only the administrator's record, with precision
`date`.

### Key / 403

| Who | Result |
| --- | --- |
| Administrator (All branches) | record 200; the same serial with other facts 409 |
| Branch staff (accountant) with an invoice grant | record 200 (direct probe against the sandbox) |
| Branch staff without the report grants | form denied; forced save 403, audited |
| Read-only workspace | button disabled with the reason; the server refuses writes (403) |

## Device runs

| Run | Result | Cause | Fix |
| --- | --- | --- | --- |
| 1 | AC4 passed; AC1 failed before saving | **Test:** it tapped "Record paper invoice" while the page transition was still running, so the tap was absorbed | `until` waits 600 ms after finding a widget |
| 2 | 2 of 2 passed, but the AC4 403 was the wrong refusal | **Test:** grants were removed through `PATCH /users` mid-session. The server answers the next request "Workspace changed" (403, not audited), not a page-grant refusal; reproduced against the sandbox | Remove the grants before sign-in and force the save, as CRD-3 does |
| 3 | AC1 passed; AC4's app checks and the audited 403 passed; its network check failed | **Test:** the allowlist missed the report's own deliberate denied read | Allow it |
| **4 (final, validating)** | **2 of 2 passed in one run** on a fresh sandbox | | |

- **Run 4:** the single validating run of the final test file. Logcat: 0
  Flutter errors; 0 matches for `session_token`, `Idempotency-Key` or
  `bodyBase64`.
- **Network (22 requests):** every request was 2xx except deliberate ones:
  - the conflict (409);
  - in AC4, the forced save (403), the report's denied read (403) and the
    dashboard (403);
  - one sign-in 429, the sandbox's rate limit, which the test waits out.
- **App code:** unchanged between runs. Every failure was test-side.

## Accessibility (widget tests)

- **Layout:** no overflow at 320 px with 200 % text.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Labels:** the date field reads "Printed date, Not picked yet. Change".
- **Keyboard:** Tab moves focus through the fields.
- **Errors:** visible text in a live region, for both phone-side checks and
  server refusals.
- **Confirmation:** a dialog before the write.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test test/downtime_paper_record_test.dart` | 20 passed |
| `flutter test` (whole suite) | 1 failure, pre-existing (below); all others passed |
| Red check (the 409 → conflict mapping removed) | 1 failed ("409 show the conflict and are never resent"); restored, all passed |
| Device `integration_test/downtime_paper_record_test.dart` (fresh sandbox), final single run | 2 of 2 passed |
| Backend e2e `downtime-paper-record.e2e-spec.ts` (harness) | 4 passed |
| Backend Prettier / ESLint (changed files) | clean |
| Backend typecheck | errors only in untouched SET-7 specs (below) |
| `scripts/ci-unit-tests.sh` | Jest all passed (216 suites, 3220 tests); pre-existing node failures below |

## Gaps

- **Workspace-changed refusal:** a 403 "Workspace changed" (for example,
  grants edited mid-session) shows as denied. The shared
  `WorkspaceInterceptor` then resets the workspace and the form starts again,
  and nothing was recorded. The server does not audit that refusal.
- **Concurrent same-key 409:** a 409 under the same key while the first
  request is still running would show the conflict message, though the
  record may exist. An identical save later returns it (the server's facts
  hash).
- **No record detail screen:** the record is reviewed in the downtime report.
  Staff (branch-scoped) don't see paper rows there (OFF-7).

## Pre-existing failures (untouched code, noted once)

- **`test/offline_draft_test.dart`:** "opening the Offline Queue online with
  a live lease saves the customers…". It fails with and without this change;
  the test uses a fixed lease date that has passed.
- **`pnpm typecheck` (backend):** `customers-dto.spec.ts:171,197` and
  `products-services-dto.spec.ts:194`, TS2571 (SET-7).
- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`,
  `global-api-errors`, `invoice-pdf-export` (2), `password-reset-http`.
