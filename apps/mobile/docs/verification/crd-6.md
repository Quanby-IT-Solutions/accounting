# CRD-6 verification record

- **Ticket:** CRD-6 Approve, reject and post a linked refund
  (`docs/mobile/TICKETS.md`, item 48).
- **Dependency:** CRD-5 (`318711b1`), already done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-11.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a
    fresh FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../credit-refund-decision.md`](../credit-refund-decision.md).

## Decisions

All are standing decisions (`.ruler/mobile-rules.md` "Ticket defaults"). The
owner was asked nothing for this ticket.

- **Grant:** `credit.refund.manage` already matched the server's rule for
  approve, reject and post (write on either invoice grant). No capability
  change. The DOMAIN-MODEL row now names the three endpoints.
- **Audit marker:** `approveRefund`, `rejectRefund` and `postRefund` carry the
  opt-in page-denial audit (`SetMetadata(AUDIT_PAGE_DENIAL, …)`, module
  `invoice-credits`).
- **Write safety:**
  - Approve and reject are proven replay-safe by the new
    `refund-decision.e2e-spec.ts` (the same key and body give the same
    answer; a changed body is a 409). They are `credit.refundApprove` and
    `credit.refundReject`, with one key per intent.
  - Post is not replay-safe (`credit.refundPost`), because the ticket asks
    for a retry after a refresh. The `operation_record` is saved first, with
    its UUID as the key. A lost answer re-reads the history first, then Try
    again sends the same UUID.
- **Backend proof:** a new harness spec. The ticket's note names
  `mobile-idempotency.e2e-spec.ts`; that spec is unmodified (existing tests
  stay unchanged), and the proof is in the new spec, as for CRD-2 to CRD-5.
- **Existing test:** `WriteOperation.creditRefundPost` was appended to the
  not-replay-safe list in `test/setup_readiness_test.dart`, marked CRD-6.
- **UI:**
  - The refund row on the invoice's credit screen opens a new refund detail
    screen, where the actions live.
  - Approve and reject need a reason in a dialog.
  - Post is confirmed first.
  - Reject is also offered on an approved refund (the server allows it, and
    it is the only way to stop a refund the threshold auto-approved).

## Scope extracted from the ticket

- **User story:** a user with `credit.refund.manage` approves, rejects and
  posts refunds, so the refund record is complete and correct.
- **Risky flows:** RF-3 Write safety and RF-7 Credit and refund caps.
- **Out of scope:** payment-provider transfers (never).
- **Endpoints:**
  - `invoiceCredits.approveRefund`, `rejectRefund` and `postRefund` (no
    contract change).
  - Reads: `listRefunds` and `listCreditMemos`.
- **Tables:**
  - `refund_transactions`: `approved_by_id`, `reason`, `refunded_at` and
    `reversal_journal_entry_id`.
  - `sales_returns.linked_refund_id`.
  - `operation_record` (local).
  - No column was added.
- **Current → required:**
  - Before: refunds were list rows only, with no action.
  - Now: a refund detail screen with approve, reject and post; audited 403s.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | Approved and then posted: `posted`, with sales and VAT totals not reduced again (API test) | PASS | **Backend e2e:** a pending 6000.00 refund is approved (replay: same answer; changed body: 409), then posted: `approvalStatus posted`. One refund, one reversal journal, whose lines are exactly `1100` debit 6000.00 and `1010` credit 6000.00 (no revenue or VAT account), and one adjustment document. The invoice facts (gross, discount, output VAT, net, withholding, total due, lines) and the saved line rows are identical before and after. The memo's sales-return journal count is unchanged. **Widget:** approve sends `{id, notes}` with a key; post is confirmed, and its `operation_record` exists (`pending`, `credit.refundPost`, `{id: 5}`) when the POST arrives; then `confirmed`, ID 5, with the screen showing Posted. Only those two writes are sent. **Device:** approve 200, then post 200. The record is `confirmed` with ID = the refund, and the server lists it `posted`. |
| 2 | Rejection with a reason, once confirmed, gives `rejected` | PASS | **Backend e2e:** reject with a reason gives `rejected`, with the reason in the answer. The memo is freed (`linked_refund_id` null). Replay gives the same answer; a changed body gets 409. A rejected refund can't then be approved or posted (400), and has no journal. **Widget:** an empty reason is blocked with "Enter a reason."; the reject sends `{id, reason}`, and the screen shows Rejected with no actions. **Device:** reject 200; Rejected shown with no Approve. |
| 3 | A repeated post after a lost response, retried after refresh, writes no second refund | PASS | **Backend e2e:** re-posting with the same key returns the identical answer; after a list refresh, a new key returns the same posted refund. Still 1 refund, 1 journal, 1 document. **Widget:** a lost post is not resent. The history is read first and, showing it posted, settles the record. When still not posted, Check and try again reads the history *before* resending; 2 POSTs, 1 key, 1 body. **Red check:** removing the history re-read from Try again fails this test (1 failed, 10 passed); restored, all pass. |
| 4 | Without `credit.refund.manage`, a forced action gets 403 (audited) | PASS | **Unit:** the key holds with either invoice grant; the credit-memo grant alone, or a read-only workspace, has none. **Widget:** without the key the refund shows denied; read-only shows the actions disabled with the reason; a server 403 shows denied and the record is `refused`. **Backend e2e:** forced approve, reject and post each get 403, with nothing written and one audit row each. **Device:** with the invoice grants removed, the refund shows denied; a forced approve gets 403. The SELECT is below. |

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
| update | invoice-credits | Credit memo | t | t | denied | 403 | POST | /api/v1/invoice-credits/refunds/2/approve | ["/accounting/sales-invoice"] |

`refund_transactions` after the run:

| Refund | Invoice | Amount | Approved | Rejected | Posted | Journal |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 1 | 6000.00 | Yes | No | Yes | Yes (1 entry) |
| 2 | 2 | 6000.00 | No | Yes | No | No |

## Accessibility (widget tests)

- **Labels:** every fact is read as "Label, value" (for example "Amount,
  ₱6,000.00"); the title is a header; the reason field is labelled "Approval
  reason" or "Rejection reason".
- **Keyboard:** Tab reaches "Post refund".
- **Layout:** no overflow at 320 px with 200 % text, including both dialogs.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Errors:** visible and announced (live region).
- **Destructive actions:** post and reject are confirmed in a dialog; reject
  needs a reason.

## Console and network (owner's standing rule)

- **Logcat:** 0 Flutter errors or exceptions (the 40 matches are Android
  system services: NullBinder, GMS auth, Finsky); 0 matches for
  `Idempotency-Key` or `session_token`.
- **Network:** every request 2xx except the deliberate AC4 ones: `POST
  /invoice-credits/refunds/2/approve` 403 (forced) and `GET /invoice-reports`
  403 (the dashboard without the invoice grants).

## Web

- The web uses the three refund endpoints. Only the denial audit is new;
  allowed behaviour is unchanged.
- The existing Playwright spec `tests/credit-memo-list.spec.ts`: 2 passed
  (sandbox stopped first).
- `apps/web` is unchanged.

## Pre-existing failures (untouched code, noted once)

- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`,
  `global-api-errors`, `invoice-pdf-export` (2), `password-reset-http`. Jest
  passed: 216 suites, 3220 tests.
- **`flutter test`:** `password_recovery_test.dart` › "a disallowed launch
  link falls back to the usual start".
- **Backend typecheck:** TS2571 in `customers-dto.spec.ts` and
  `products-services-dto.spec.ts`.
- **ESLint:** it cannot parse any `apps/backend/test/*.e2e-spec.ts` (not in the
  tsconfig project); the same for the existing CRD-5 spec.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | 0 changed |
| `flutter test` (whole suite) | 1015 passed, 1 pre-existing failure |
| `flutter test test/refund_decision_test.dart` | 11 passed |
| Red check (AC3 re-read before retry) | 1 failed while broken; all passed restored |
| Device `integration_test/refund_decision_test.dart` | 2 passed (one run) |
| Backend e2e `refund-decision.e2e-spec.ts` (harness) | 4 passed (one run) |
| Backend prettier, typecheck | clean (pre-existing typecheck issues only) |
| Contracts `node --test` | not run: no contract change |
| Web Playwright `credit-memo-list.spec.ts` | 2 passed |
| `scripts/ci-unit-tests.sh` | Jest all passed; pre-existing node failures above |
| Sandbox SELECTs | 1 audit row for the forced approve; refund 1 posted with one journal, refund 2 rejected |
