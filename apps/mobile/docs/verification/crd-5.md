# CRD-5 verification record

- **Ticket:** CRD-5 Request a linked refund (`docs/mobile/TICKETS.md`,
  item 47).
- **Dependency:** CRD-4 (`3c6fc9a3`), already done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-11.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a
    fresh FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../credit-refund.md`](../credit-refund.md).

## Owner decisions (2026-12-11, all asked before any code was written)

- **Refund maximum: "Add a read endpoint".**
  - New additive contract route `invoiceCredits.refundableBalance` (`GET
    /invoice-credits/refunds/refundable`), returning `{maximum,
    creditRemaining, refundableTender}`.
  - It uses the server's existing calculation, extracted unchanged into
    `linkedRefundCaps` and still used by `getRefundableBalance`.
  - Read-only, the same page grant, audited like the CRD-1 reads. The web
    doesn't use it.
- **Access and audit: "Align and mark requestRefund".**
  - `credit.refund.manage` is now write on either invoice grant (the server's
    rule). It was write on `/accounting/credit-memo`.
  - Opt-in page-denial audit on `requestRefund`.
  - No existing test changed. The DOMAIN-MODEL row was updated.
- **Write safety: "Like CRD-2: replay-safe if proven".**
  - The `operation_record` is saved first, and its UUID is `requestId` and
    `Idempotency-Key`.
  - Proof: the new `refund-request.e2e-spec.ts`. `mobile-idempotency.e2e-spec.ts`
    is unmodified.
  - The proof held, so `credit.refundRequest` is replay-safe.
- **UI: "Posted memo + credit screen".** A posted memo's "Request refund" and
  CRD-1's "Record refund" open the same form.

## Scope extracted from the ticket

- **User story:** a user with `credit.refund.manage` requests a refund linked
  to a posted memo, so returned tender is recorded.
- **Risky flows:** RF-3 Write safety and RF-7 Credit and refund caps.
- **Out of scope:** approval and posting (CRD-6), and moving money (never).
- **Endpoints:**
  - `invoiceCredits.requestRefund`.
  - `invoiceCredits.refundableBalance` (new, read).
  - Reads: `listCreditMemos`, `listRefunds`, `salesInvoices.get`.
- **Tables:**
  - `refund_transactions`: `id`, `sales_invoice_id`, `refund_no`,
    `refund_method`, `reason`, `refund_amount`, `refunded_at`,
    `approved_by_id`.
  - `operation_record` (local).
  - No column was added.
- **Current → required:**
  - Before: "Record refund" only said it would arrive with CRD-5, and no cap
    was readable before a refund existed.
  - Now: the form, the server's cap, the saved and keyed request, and the
    audited 403.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | For a posted memo, the maximum shown comes from the server (credit cap and refundable tender, CWT excluded) | PASS | **Widget:** the form asks `refundable?salesInvoiceId=7&linkedReturnRef=SR-000001` with `no-store`, and shows the maximum, credit remaining, tender and invoice outstanding exactly as answered. More than the maximum is caught, with nothing sent. **Backend e2e:** for the paid invoice, the cap equals the expected value worked out from the fixture's facts (`creditRemaining` 112.00; tender = recorded tender minus the charge left after the credit, no withholding; maximum = the lesser of the two). **Device:** the seed computes the expected maximum (₱112.00) and outstanding (₱0.00) from the server's invoice facts, and the form shows exactly those. |
| 2 | A rejected or unposted memo has no refund action | PASS | **Unit:** `canRefund` is false for pending, approved and rejected memos, and for a memo with an active refund. It is true for a posted memo, or one whose refund was rejected. **Widget:** the memo detail shows "Request refund" only for the posted memo with no refund, and the form lists only that memo. **Red check:** dropping the posted condition makes AC2 fail (1 failed, 8 passed); restored, all pass. **Backend e2e:** for an approved and a rejected memo, both the cap read and a forced request get 400, with no refund written. |
| 3 | The request uses an `operation_record` (UUID and payload persisted first) | PASS | **Widget:** when the stub server receives the POST, the record already exists: `pending`, kind `credit.refundRequest`, payload equal to the body. `requestId` = key = UUID, and the record is then `confirmed` with ID 60. A lost answer is resent once with the same key; a second loss locks the form, and Try again sends the same key and body (3 POSTs, 1 key, 1 body). **Backend e2e:** the same key and body give one refund; a changed body gets 409; one row. **Device:** one POST (200). The record is `confirmed`, its `requestId` equals the key, and the server lists the refund (112.00, unposted) with that ID. |
| 4 | Paid and unpaid source invoices (fixtures): outstanding and tender totals match the server's expected values | PASS | **Backend e2e:** the paid cash sale has tender and maximum as expected and `balanceDue` 0.00. The unpaid charge sale has tender 0.00 and maximum 0.00, with `balanceDue` = net − 112.00 (the credit reduces what is owed), and a refund is refused with nothing written. **Widget:** both fixtures show the server's figures verbatim; the unpaid one shows "Nothing can be refunded" and sends nothing. **Device:** paid: maximum ₱112.00 and outstanding ₱0.00. Unpaid: maximum ₱0.00 and outstanding ₱1,008.00. These match the seed's values from the server's facts. |
| 5 | Without `credit.refund.manage`, a forced request gets 403 (audited) | PASS | **Unit:** the key holds with either invoice grant; the credit-memo grant alone, or a read-only workspace, has none. **Widget:** without the key the form shows denied and asks nothing. A server 403 shows denied and the record is `refused`. **Backend e2e:** a forced request and a forced cap read each get 403, with no refund and one audit row each (POST and GET). **Device:** with the invoice grants removed, the form shows denied, and a forced request gets 403. The SELECT is below. |

### Read-only SELECTs (sandbox Postgres)

```sql
SELECT a.action, a.module, a.entity_name, a.company_id = u.company_id AS own_company,
       u.email = 'branch-1@north.demo.quanby.example' AS staff,
       a.new_values->>'outcome' AS outcome, a.new_values->>'status' AS status,
       a.new_values->>'method' AS method, a.new_values->>'path' AS path,
       a.new_values->'requiredPages' AS pages
FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
WHERE a.module = 'invoice-credits' AND a.new_values->>'outcome' = 'denied' ORDER BY a.id;
```

| action | module | entity_name | own_company | staff | outcome | status | method | path | pages |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| update | invoice-credits | Credit memo | t | t | denied | 403 | POST | /api/v1/invoice-credits/refunds | ["/accounting/sales-invoice"] |

`refund_transactions` after the runs:

| Invoice | Run | Refund | Posted |
| --- | --- | --- | --- |
| 3 | 2 | 112.00 cash | No |
| 5 | 3 | 112.00 cash | No |

The unpaid invoices have no refunds.

## Device run notes

| Run | Seed | Result | Cause | Fix |
| --- | --- | --- | --- | --- |
| 1 | Invoices 1–2 | AC5 passed; AC1–AC4 failed | **Test race:** the test navigated before the post-sign-in landing finished, and the landing replaced the route (the screen showed the dashboard) | Test only: wait for the dashboard, then navigate |
| 2 (AC1–AC4 only) | Invoices 3–4 | Every functional check passed, but the clean-network check found `GET /refunds/refundable` 400 | **App defect:** after a successful request, the form re-read the cap for the memo it had just refunded, which the server rightly refuses (one refund per memo) | **App:** no cap re-read on success (still re-read on a refusal). The AC3 widget test now asserts no cap read after the POST, and fails on the old code |
| 3 (AC1–AC4 only) | Invoices 5–6 | Passed, every request 2xx | | |

## Accessibility (widget tests)

- **Labels:**
  - Every field is labelled: "Posted credit memo", "Refund method", "Refund
    amount", "Reason".
  - The server figures are read as "Maximum refund ₱112.00" and so on.
  - The title is a header.
- **Keyboard:** Tab reaches "Request refund".
- **Layout:** no overflow at 320 px with 200 % text.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Errors:** visible under each field and announced.
- **Destructive action:** none. The request is a record that CRD-6 approves
  or rejects.

## Console and network (owner's standing rule)

- **Logcat (runs 1 and 3):** 0 Flutter errors or exceptions, and 0 matches
  for `Idempotency-Key` or `session_token`.
- **Network:**
  - Run 3: every request 2xx.
  - Run 1, deliberate only: `POST /invoice-credits/refunds` 403 (AC5, forced)
    and `GET /invoice-reports` 403 (the dashboard without the invoice
    grants).

## Web

- The web calls `requestRefund` and the other refund endpoints, which share
  the refactored cap calculation.
- The existing Playwright spec `tests/credit-memo-list.spec.ts`: 2 passed.
- Its first attempt failed at sign-in because the sandbox backend still held
  port 3000. After the sandbox was stopped, it passed.
- `apps/web` is unchanged. The new route is additive and unused by the web.

## Pre-existing failures (untouched code, noted once)

- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`
  (ACC-6 `self-profile` import), `global-api-errors` (INV-6),
  `invoice-pdf-export` (2), `password-reset-http`. Jest passed: 216 suites,
  3220 tests.
- **`flutter test`:** `password_recovery_test.dart` › "a disallowed launch
  link falls back to the usual start".
- **Backend typecheck:** TS2571 in `customers-dto.spec.ts` and
  `products-services-dto.spec.ts`.
- **Backend jest:** `refund-transactions-security.spec.ts` skips its 39
  tests; the count is the same on the base commit.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | 0 changed (an accidental reformat of the untouched `api_constants.dart` was reverted) |
| `flutter test` (whole suite) | 1004 passed, 1 pre-existing failure |
| `flutter test test/refund_request_test.dart` | 9 passed |
| Red check (AC2 posted-only) | 1 failed while broken; all passed restored |
| Device `integration_test/credit_refund_test.dart` | AC5 passed (run 1); AC1–AC4 passed (run 3, notes above) |
| Backend jest (invoice-credits, refund-transactions, page-access metadata) | 23 passed, 39 pre-existing skips (existing specs unmodified) |
| Backend and contracts prettier, eslint, typecheck | clean (pre-existing typecheck issues only) |
| Contracts `node --test` | 182 passed |
| Backend e2e `refund-request.e2e-spec.ts` (harness) | 4 passed. The first run failed on one assertion: the spec expected `pending`, but the server marks a linked refund below its approval threshold as approved at request time. The spec now asserts `unposted`, and the second run passed all 4 |
| Web Playwright `credit-memo-list.spec.ts` | 2 passed |
| `scripts/ci-unit-tests.sh` | Jest all passed; pre-existing node failures above |
| Sandbox SELECTs | 1 audit row for the forced request; refunds only on the paid invoices |
