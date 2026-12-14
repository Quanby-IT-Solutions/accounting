# CRD-2 verification record

- **Ticket:** CRD-2 Request a credit memo from an issued invoice line
  (`docs/mobile/TICKETS.md`, item 44).
- **Dependencies:** CRD-1 (`2fc2f68d`) and INV-6 (`ab57b454`), both already
  done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-11.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a
    fresh FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../credit-request.md`](../credit-request.md).

## Owner decisions (2026-12-11)

- **Capability: "Align with server".** `credit.memo.request` is now write on
  either invoice grant, the server's rule for `requestCreditMemo`. It was
  write on `/accounting/credit-memo`.
  - `docs/DOMAIN-MODEL.md` row updated.
  - Two existing test assertions changed, each approved and marked in the
    test:
    - `test/credit_history_test.dart` (the hidden case is now a user without
      an invoice grant).
    - `test/invoice_register_test.dart` › "keys still decide": a
      sales-invoice-only user now gets "Request credit memo". A check that a
      user without an invoice grant gets none was added, and the read-only
      half is unchanged.
- **Audit: "Mark requestCreditMemo only".**
  `SetMetadata(AUDIT_PAGE_DENIAL, {module invoice-credits, entityName "Credit
  memo"})` on that handler, as in CRD-1. Approve, reject, post and refund
  stay unmarked. No contract or schema change.
- **Replay: "New spec, replay-safe".**
  - Proof: `apps/backend/test/credit-request.e2e-spec.ts`.
    `mobile-idempotency.e2e-spec.ts` is unmodified.
  - `WriteOperation.creditMemoRequest` is replay-safe: a lost answer is
    resent once with the same key, and a second loss shows "Outcome unknown".
- **Entry point: "Credits screen + register".** The CRD-1 button and the
  INV-1 register item open `/credit-memos/invoices/:id/request`.
- **My choices within those decisions** (no new behaviour on the server):
  - A restock is offered only for a return of an item in good condition,
    matching the server's default (`restock ?? condition === "good"`).
  - The app sends no `outputVatAmount`: the server allocates VAT from the
    saved line, as the web does.
  - The over-credit check uses the line's caps only. The server also checks
    the invoice-wide caps.

## Scope extracted from the ticket

- **User story:** a user with `credit.memo.request` requests a credit memo
  for a returned or repriced line.
- **Risky flows:**
  - **RF-3 Write safety:** persist → dispatch once → confirmed. A lost answer
    is `unknown`, and a retry reuses the same UUID.
  - **RF-7 Credit and refund caps:** fresh source and histories; writes
    paused while either refreshes; a stale or modified replay is rejected.
- **Endpoints:**
  - `invoiceCredits.requestCreditMemo` (`POST /invoice-credits`).
  - Reads: `salesInvoices.get`, `invoiceCredits.listCreditMemos` and
    `listRefunds`.
- **Tables:** `sales_returns`, `sales_invoice_line` and `operation_record`
  (local, INV-6). No column was added; the line's `id`, `quantity`,
  `net_amount`, `output_vat_amount` and `vat_inclusive` are all listed in
  DOMAIN-MODEL.
- **Current → required:**
  - Before: "Request credit memo" only said it would arrive with CRD-2, and a
    refused request was not audited.
  - Now: the form, the persisted keyed request, and the audited 403.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | Remaining quantity, value and VAT come fresh from the server, net of pending and approved credits | PASS | **Unit:** `remainingFor` nets posted, pending and approved memos on the line; a rejected memo and other lines don't count. Integer cents, the server's half-up rounding, no `double`. **Widget:** the form reads `salesInvoices.get/7`, `listCreditMemos` and `listRefunds`, all `no-store`, and shows "Remaining quantity 1", "₱448.00" and "VAT ₱48.00". Line 2 shows its own value. **Device:** branch staff open the seeded invoice. Quantity 2, value ₱1,064.00 and VAT ₱114.00: the line less the seeded pending ₱56.00. **Backend e2e:** the history lists the pending memo with its line, kind, amount and VAT. |
| 2 | A price reduction has zero returned quantity and offers no restock | PASS | **Unit:** the payload has `quantityReturned: 0` and `restock: false` even with "5" typed. Restock is offered only for good-condition returns. **Widget:** "Reduce price" removes the quantity field and the restock switch, and sends 0 and false. **Device:** the same on screen. **Backend e2e:** a price reduction with a quantity, or with a restock, is refused. |
| 3 | An `operation_record` stores the UUID and exact payload first, and `requestCreditMemo` uses that key | PASS | **Widget:** when the stub server receives the POST, the record already exists: `pending`, kind `credit.request`, `payload_json` equal to the body sent, and its hash. `Idempotency-Key` = `requestId` = record UUID. Afterwards it is `confirmed` with the memo ID. **Device:** one `POST /invoice-credits` 200. The record is `confirmed`, its payload's `requestId` equals the key, and the server lists the new pending ₱100.00 memo with that ID. |
| 4 | Over-credit, incompatible quantity/restock, modified replay or stale history are rejected, with no second request | PASS | **Backend e2e:** same key and body give the same memo, with one row for the `requestId`. A changed body with the same key gets 409; the same `requestId` under a new key gets a 4xx. In both cases the row count is unchanged. Over-credit, too much quantity, price reduction with quantity or restock, and a request built from a stale history (the line's whole value) all get a 4xx with nothing written. **Widget:** a 400 shows the fixed message, re-reads both histories, sends nothing more and leaves the record `refused`. A lost answer is resent once with the same key and body; a second loss locks the form and Try again sends the same key and body (3 POSTs, 1 key, 1 body). A failed history disables the request with the reason. **Device:** a modified replay (same key, another amount) gets 409 and an over-credit gets 400, through the app's own client. The memo count is unchanged. **Red check:** counting rejected memos makes 8 tests fail (9 pass); restored, all 17 pass. |
| 5 | Without `credit.memo.request`, a forced request gets 403 (audited) | PASS | **Unit:** the key holds with either invoice grant; the credit-memo grant alone, or a read-only workspace, has none. **Widget:** without the key the form shows denied and asks nothing. A server 403 shows denied, once. **Backend e2e:** staff without the invoice grants get 403, no row, and exactly one audit row. **Device:** with the invoice grants removed (credit-memo kept), the form shows denied with no credit request. A forced POST through the app's client gets 403. Grants restored afterwards. The SELECT is below. |

### Audit rows (read-only SELECT, sandbox Postgres)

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
| update | invoice-credits | Credit memo | t | t | denied | 403 | POST | /api/v1/invoice-credits | ["/accounting/sales-invoice"] |
| update | invoice-credits | Credit memo | t | t | denied | 403 | POST | /api/v1/invoice-credits | ["/accounting/sales-invoice"] |

- **Two rows:** the AC5 device test ran twice (run 1 and run 3, below), and
  each forced request was audited exactly once.
- **Refused requests wrote nothing:** `sales_returns` for the run-3 invoice
  holds 2 rows (the seed's pending memo and the device request), and none for
  the refused request IDs.

## Device run notes

| Run | Result | Cause | Fix |
| --- | --- | --- | --- |
| 1 | AC5 passed; AC1–AC4 failed | AC1 and AC2 passed, then the test couldn't find the request button: the form is a lazy list, and on the device's screen the button was not built yet | Test only: `scrollUntilVisible` |
| 2 (AC1–AC4 only) | Failed | **App defect:** the restock `SwitchListTile` raised Flutter's "ink may be invisible" assertion under the shell's `ColoredBox`. **Test defect:** the key was read from the headers before `IdempotencyInterceptor` added it | **App:** the switch now has its own transparent `Material`; a widget regression test with a shell background fails without the fix and passes with it. **Test:** the key is read from the request's extras |
| 3 (re-seeded) | Both passed | | |

## Accessibility (widget tests)

- **Labels:**
  - Each field is labelled: "Invoice line", "Returned quantity", "Credit
    amount (VAT included)", "Item condition", "Reason".
  - The remaining values are read as "Remaining value ₱448.00" and so on.
  - The title is a header.
- **Keyboard:** Tab reaches the Reason field and the request button.
- **Layout:** no overflow at 320 px wide with 200 % text. A real overflow in
  the condition dropdown was found here and fixed with `isExpanded`.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Errors:** visible under each field and announced (live region). There is
  no destructive action.

## Console and network (owner's standing rule)

- **Logcat (run 3):**
  - 0 Flutter errors or exceptions.
  - 0 matches for `requestId`, `Idempotency-Key` or `session_token`.
- **Network, deliberate non-2xx only:**
  - `POST /invoice-credits` 409: modified replay.
  - `POST /invoice-credits` 400: over-credit.
  - `POST /invoice-credits` 403: AC5, forced.
  - `GET /invoice-reports` 403: the dashboard without the invoice grants.
  - Everything else is 200.

## Web

- `requestCreditMemo` is used by the web's invoice credit panel.
- The only server change is the opt-in audit marker, which writes a row on a
  refusal. The answers are unchanged; the e2e confirms the same 403 and 200
  answers.
- `apps/web` and the contracts are unchanged, so no web page check was run.

## Pre-existing failures (untouched code, noted once)

- **`scripts/ci-unit-tests.sh` (node tests):**
  - `global-api-errors.test.mjs`: the `orpc-idempotent-response` import
    (INV-6).
  - `invoice-pdf-export.test.mjs` (2 tests).
  - `auth-registration.test.mjs`: an unknown `@/common/security/self-profile`
    import (ACC-6).
  - `password-reset-http.test.mjs`.
  - Jest passed: 216 suites, 3220 tests.
- **`flutter test`:** `password_recovery_test.dart` › "a disallowed launch
  link falls back to the usual start". It also fails on the base commit.
- **Backend typecheck:** TS2571 in `customers-dto.spec.ts` and
  `products-services-dto.spec.ts`.
- **ESLint:** "not found by the project service" on e2e specs.
- **`dart format`:** `lib/core/constants/api_constants.dart` arrives
  unformatted (not changed here).

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | 0 changed |
| `flutter test` (whole suite) | 977 passed, 1 pre-existing failure (above) |
| `flutter test test/credit_request_test.dart` | 18 passed |
| Red check (AC1, rejected memos counted) | 8 failed while broken; all passed restored |
| Device `integration_test/credit_request_test.dart` | 2 passed (run 3; notes above) |
| Backend jest (invoice-credits, page-access metadata) | 17 passed (existing specs unmodified) |
| Backend prettier, eslint (controller), typecheck | clean (only the pre-existing issues above) |
| Backend e2e `credit-request.e2e-spec.ts` (harness) | 5 passed |
| `scripts/ci-unit-tests.sh` | Jest all passed; pre-existing node failures above |
| Sandbox audit SELECT | 1 row per forced request; nothing written by refusals |
