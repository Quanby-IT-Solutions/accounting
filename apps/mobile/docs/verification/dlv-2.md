# DLV-2 verification record

- **Ticket:** DLV-2 Email an invoice and show delivery history
  (`docs/mobile/TICKETS.md`, item 50).
- **Dependency:** DLV-1 (`ad99f514`, re-verified in `af2a64d3`), done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-11.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a
    fresh FND-2 sandbox, whose Mailpit accepts the email.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../buyer-email.md`](../buyer-email.md).

## Decisions

All are standing decisions (`.ruler/mobile-rules.md` "Ticket defaults"). The
owner was asked nothing for this ticket.

- **Grant:** `invoice.delivery.send` (write on `/accounting/sales-invoice`)
  already matches the server's rule for `sendToBuyer`. No capability
  change. The history read needs only the invoice grant
  (`invoice.register.view`), as the server checks.
- **Audit marker:** `sendToBuyer` ("Buyer invoice email") and
  `buyerDeliveryHistory` ("Buyer delivery history") carry the opt-in
  page-denial audit (`module sales-invoice`, `SetMetadata` form, as DLV-1).
- **Write safety:**
  - The `operation_record` is saved first, and its UUID is the
    `Idempotency-Key` (`invoice.email`).
  - Not replay-safe: the ticket forbids resending a mail timeout
    automatically.
  - A lost answer shows unknown with Check again (re-reads the history).
    Only after that finds nothing is Send again (same UUID and payload)
    offered.
- **Backend proof:** a new harness spec, `buyer-email.e2e-spec.ts`.
  `mobile-idempotency.e2e-spec.ts` is unmodified (existing tests stay
  unchanged).
- **Existing test:** `WriteOperation.invoiceEmail` was appended to the
  not-replay-safe list in `test/setup_readiness_test.dart`, marked DLV-2.
- **UI:**
  - On the invoice detail, for the same eligible invoices as the buyer link.
  - Sending is confirmed first.
  - The section sits under the saved PDFs, because `invoice_detail_test`
    requires them in reach on a long invoice.
  - Grant and context reasons are shown once, by the buyer link button
    above, which uses the same key; `buyer_link_test` requires the reason
    to appear once.
- **DOMAIN-MODEL:** the "Delivery event" row now says the server's wire value
  for SMTP accepted is `sent`. No column was added.

## Scope extracted from the ticket

- **User story:** a user with `invoice.delivery.send` emails an invoice to
  the buyer and sees what happened.
- **Risky flow:** RF-3 Write safety (a mail timeout is never resent
  automatically).
- **Out of scope:** push notifications.
- **Endpoints:**
  - `einvoiceFunctional.sendToBuyer` (`POST /einvoice/send`).
  - `einvoiceFunctional.buyerDeliveryHistory` (`GET
    /einvoice/buyer-delivery-history/{id}`).
  - No contract change.
- **Tables:**
  - `invoice_delivery_events`: `id`, `company_id`, `sales_invoice_id`,
    `status`, `occurred_at`.
  - `operation_record` (local).
- **Current → required:**
  - Before: the invoice detail had the buyer link only, with no email or
    history.
  - Now: Email to buyer, the delivery history, unknown and Check again, and
    audited 403s.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | `sendToBuyer` is called once, and `buyerDeliveryHistory` shows the new attempt | PASS | **Widget:** Cancel sends nothing. Confirm sends one `POST /einvoice/send` with `{id: 1}` and a key; the `operation_record` exists (`pending`, `invoice.email`, `{id: 1}`) when the request arrives, then is `confirmed`. The history is re-read and shows the new attempt as SMTP accepted. **Backend e2e:** one send adds exactly one attempt: two events (`pending`, then the outcome) with the same `attemptId`, channel `smtp`. A draft can't be emailed and adds none. **Device (run 2):** one `POST /einvoice/send` 200. The record is `confirmed` with payload `{id}`. The history holds one attempt (`pending`, `sent`), shown as "Email attempt, SMTP accepted". The sandbox has events 1 `pending` and 2 `sent` for invoice 1. |
| 2 | Each state has distinct wording, and "SMTP accepted" never reads "delivered" | PASS | **Unit:** the four states have four different labels (Pending, SMTP accepted, Failed, Unknown) and meanings. None, nor any failure message, contains "delivered". SMTP accepted says "not proof" it reached the inbox. Server values map one to one, and anything else (for example `delivered`) is refused. **Widget:** a history with all four states shows each label once, with the failure reason, and no "delivered". **Backend e2e:** the history's statuses are only `pending`, `sent`, `failed` or `unknown`; neither the answer nor the history contains "delivered". **Device:** no "delivered" on screen. |
| 3 | A timeout shows unknown, offering "check again", not an automatic resend | PASS | **Widget:** a lost answer gives 1 POST; the record is `unknown`; the screen shows the unknown message and Check again, with no Email or Send again button. Check again re-reads the history; a newer attempt settles the record `confirmed` with no second POST. When Check again finds nothing, it stays unknown, and only then is Send again offered: it sends the same key and body (2 POSTs, 1 key, 1 body). **Red check:** marking `invoice.email` replay-safe (an automatic resend) fails both AC3 tests (2 failed, 9 passed); restored, all pass. |
| 4 | Without `invoice.delivery.send`, a forced send gets 403 (audited) | PASS | **Widget:** without the invoice grant there is no send button; read-only shows it disabled with the reason; a server 403 shows denied, and the record is `refused`. **Backend e2e:** a forced send and a forced history read each get 403, with no attempt added and one audit row each ("Buyer invoice email" POST, "Buyer delivery history" GET). **Device (run 1):** with the invoice grants removed, a forced send gets 403. The SELECT is below. |

### Read-only SELECTs (sandbox Postgres)

```sql
SELECT a.module, a.entity_name, a.company_id = u.company_id AS own_company,
       u.email = 'branch-1@north.demo.quanby.example' AS staff,
       a.new_values->>'outcome' AS outcome, a.new_values->>'status' AS status,
       a.new_values->>'method' AS method, a.new_values->>'path' AS path,
       a.new_values->'requiredPages' AS pages
FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
WHERE a.module = 'sales-invoice' AND a.new_values->>'outcome' = 'denied' ORDER BY a.id;
```

| module | entity_name | own_company | staff | outcome | status | method | path | pages |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| sales-invoice | Buyer invoice email | t | t | denied | 403 | POST | /api/v1/einvoice/send | ["/accounting/sales-invoice"] |

`invoice_delivery_events` after the runs: event 1 `pending` and event 2
`sent`, both for invoice 1 (one attempt).

## Device run notes

| Run | Seed | Result | Cause | Fix |
| --- | --- | --- | --- | --- |
| 1 | Invoice 1 | AC4 passed; AC1-AC2 failed before sending (no `POST /einvoice/send` reached the server) | **Test:** the email section sits below the saved PDFs in a lazy list, and the test waited for its text without scrolling | Test only: scroll to "Email history" first |
| 2 (AC1-AC2 only) | Invoice 1 (never emailed in run 1) | Passed | | |

## Accessibility (widget tests)

- **Labels:** each attempt is read as "Email attempt, SMTP accepted. The mail
  server accepted the email… To buyer@… <time>". The history title is a
  header.
- **Keyboard:** Tab reaches "Email to buyer".
- **Layout:** no overflow at 320 px with 200 % text, including the
  confirmation dialog.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Errors:** visible and announced (live region).
- **Confirmation:** sending is confirmed in a dialog.

## Console and network (owner's standing rule)

- **Logcat (both runs):** 0 Flutter errors; 0 matches for `buyer-invoice/`,
  `Idempotency-Key`, `session_token` or the buyer's address.
- **Network:** run 2 all 2xx. Run 1, deliberate only: `POST /einvoice/send`
  403 (AC4, forced) and `GET /invoice-reports` 403 (the dashboard without the
  invoice grants).

## Web

- The web calls `sendToBuyer` and `buyerDeliveryHistory`. Only the denial
  audit is new; allowed behaviour is unchanged, and `apps/web` is unchanged.
- The existing Playwright spec `tests/issue-invoice.spec.ts`: 2 passed, 1
  skipped, 1 failed. The failure is untouched code: the web create-invoice
  form showed "TIN is required." and never sent the create request, so the
  test timed out before any buyer link or email step. Noted once; not re-run.

## Pre-existing failures (untouched code, noted once)

- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`,
  `global-api-errors`, `invoice-pdf-export` (2), `password-reset-http`. Jest
  passed: 216 suites, 3220 tests.
- **`flutter test`:** `password_recovery_test.dart` › "a disallowed launch
  link falls back to the usual start".
- **Backend typecheck:** TS2571 in `customers-dto.spec.ts` and
  `products-services-dto.spec.ts`.
- **Playwright `issue-invoice.spec.ts`:** the create step ("TIN is
  required."), above.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test` (whole suite) | all passed except `password_recovery` (pre-existing) and `invoice_detail_test` › "a long invoice…", a defect this ticket caused (the email section pushed the PDFs below the fold). Fixed by moving the section under the PDFs; `invoice_detail_test`, `buyer_email_test` and `buyer_link_test` then 56 passed |
| After merging `origin/mobile-app` (PR #37, R2-UX fixes) before the push | `flutter analyze` no issues; `flutter test` 1051 passed, 1 pre-existing failure (`password_recovery`) |
| `flutter test test/buyer_email_test.dart` | 11 passed |
| Red check (AC3 automatic resend) | 2 failed while broken; all passed restored |
| Device `integration_test/buyer_email_test.dart` | AC4 passed (run 1); AC1-AC2 passed (run 2, after a test-only scroll fix) |
| Backend e2e `buyer-email.e2e-spec.ts` (harness) | 3 passed (one run) |
| Backend eslint, prettier, typecheck | clean (pre-existing typecheck issues only) |
| Contracts `node --test` | not run: no contract change |
| Web Playwright `issue-invoice.spec.ts` | 2 passed, 1 pre-existing failure (above) |
| `scripts/ci-unit-tests.sh` | Jest all passed; pre-existing node failures above |
| Sandbox SELECTs | 1 audit row for the forced send; 1 attempt (`pending`, `sent`) |
