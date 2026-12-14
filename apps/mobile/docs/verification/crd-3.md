# CRD-3 verification record

- **Ticket:** CRD-3 Approve or reject a credit memo
  (`docs/mobile/TICKETS.md`, item 45).
- **Dependency:** CRD-2 (`847f89fd`), already done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-11.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a
    fresh FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../credit-decision.md`](../credit-decision.md).

## Owner decisions (2026-12-11)

All four were asked and answered before any code was written, including the
backend audit change. CRD-3 is not an FND ticket, so no separate plan review
applies.

- **Capability: "Align with server".** `credit.memo.approve` is now write on
  either invoice grant, the server's rule for approve and reject. It was
  write on `/accounting/credit-memo`. No existing test changed, and the
  `docs/DOMAIN-MODEL.md` row was updated.
- **Audit: "Approve and reject".** The opt-in page-denial marker
  (`invoice-credits`, "Credit memo") is on `approveCreditMemo` and
  `rejectCreditMemo`. Post and refunds stay unmarked. No contract or schema
  change.
- **Write safety: "Keyed, replay-safe if proven".**
  - One `Idempotency-Key` per decision (`sendWrite`).
  - Proof: the new `apps/backend/test/credit-approval.e2e-spec.ts`.
    `mobile-idempotency.e2e-spec.ts` is unmodified.
  - The proof held, so `credit.approve` and `credit.reject` are replay-safe.
  - No `operation_record`: RF-3 doesn't list CRD-3.
- **UI: "Memo detail, reason dialogs".**
  - A pending memo's detail shows Approve and Reject. Each requires a reason
    in a dialog.
  - Reject is error-coloured and says that it releases the reservation and
    can't be undone.
  - The approval reason goes in `notes`; the server keeps it in the approval's
    audit entry, because `sales_returns` has no approval-reason column. The
    rejection reason goes in `reason`, stored on the memo.

## Scope extracted from the ticket

- **User story:** a user with `credit.memo.approve` approves or rejects
  pending credit memos with a reason.
- **Risky flow:** RF-7 Credit and refund caps.
  - All writes pause while the histories refresh.
  - Rejection releases the reservation.
- **Out of scope:** enforcing a second approver.
- **Endpoints:** `invoiceCredits.approveCreditMemo` and `rejectCreditMemo`.
- **Tables:**
  - `sales_returns`: `approved_by_id`, `original_journal_entry_id` (set on
    approval), `reason` (`[REJECTED] …` on rejection), `notes`,
    `linked_refund_id`.
  - `audit_logs`.
  - Every column is in DOMAIN-MODEL; none was added.
- **Current → required:**
  - Before: the memo detail had no decision, and refusals were not audited.
  - Now: Approve and Reject with reasons, keyed writes, audited 403s.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | A `requested` memo, when approved: `approveCreditMemo` moves it to `approved` and the reason is stored | PASS | **Widget:** the dialog refuses an empty reason (visible error, nothing sent). It then sends `POST /invoice-credits/2/approve` `{id: 2, notes}` with a UUID key, shows "Credit memo approved." and "Status, Approved", and no decision remains. **Backend e2e:** 200 `approved`. The same key and body return the stored answer, with exactly one "Approved" audit entry carrying the reason. A changed body gets 409. **Device:** staff approve memo 1 (200). The SELECT shows `original_journal_entry_id` set, and the audit entry note is "CRD-3 device approval". |
| 2 | Rejection confirmed with a reason: `rejectCreditMemo` moves it to `rejected` and releases its reservation | PASS | **Widget:** the dialog explains the release, and Cancel sends nothing. Confirming sends `{id: 2, reason}` and shows "Status, Rejected". **Backend e2e:** while the memo is pending, the remaining value plus what it holds is refused (400). After the rejection (200, reason stored on the memo, one audit entry, replay returns the stored answer, a changed body gets 409), more than the old remaining value is accepted (200), so the reservation is released. **Device:** memo 2 rejected (200). Its stored reason is `[REJECTED] CRD-3 device rejection`. |
| 3 | While the histories refresh, either action is disabled | PASS | **Widget:** while the refund history is held, both are disabled with the loading reason; once it answers they are enabled. After a reload with a failed refund history, both are disabled with the failed reason. No POST is sent. **Red check:** removing the history gate from the decisions makes AC3 fail (1 failed, 8 passed); restored, all 9 pass. |
| 4 | Without `credit.memo.approve`, forcing approval gets 403 (audited) | PASS | **Unit:** the key holds with either invoice grant; the credit-memo grant alone, or a read-only workspace, has none. **Widget:** read-only shows both disabled with the reason. Credit-memo only shows no decision. A server 403 shows denied, once. **Backend e2e:** without the grants, approve and reject each get 403, the memo is unchanged, and there are 2 audit rows. **Device:** with the invoice grants removed, the memo shows denied, and forced approve and reject each get 403. The SELECT is below. |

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
| update | invoice-credits | Credit memo | t | t | denied | 403 | POST | /api/v1/invoice-credits/3/approve | ["/accounting/sales-invoice"] |
| update | invoice-credits | Credit memo | t | t | denied | 403 | POST | /api/v1/invoice-credits/3/reject | ["/accounting/sales-invoice"] |

The same read showed:

| Memo | State after the run |
| --- | --- |
| 1 | Approved |
| 2 | `[REJECTED] CRD-3 device rejection` |
| 3 (the denied target) | Untouched |

| Audit entry | Note |
| --- | --- |
| Approved sales return RET-2026-000001 | "CRD-3 device approval" |
| Rejected sales return RET-2026-000002 | "CRD-3 device rejection" |

## Failure branch and duplicates (P08, P09)

- **Lost answer (widget):** resent once with the same key. A second loss
  shows the unknown message, and the other decision waits. "Try again:
  approve" sends the same key and body without asking again: 3 POSTs, 1 key,
  1 body, then approved.
- **Refusal (widget):** a 400 shows "refused" and re-reads the histories.
- **Server proof (backend e2e):** the same key and body take effect once,
  and a changed body gets 409.

## Accessibility (widget tests)

- **Labels:** the dialog fields are labelled "Approval reason" and "Rejection
  reason", and "Decision" is a header.
- **Keyboard:** Tab reaches Approve and Reject.
- **Layout:** no overflow at 320 px with 200 % text, on the detail or in the
  dialog. The decision section sits under a `ColoredBox`, as in the app shell.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Errors:** visible and announced (live region).
- **Destructive action:** Reject asks for confirmation in a dialog that says
  what it does.

## Console and network (owner's standing rule)

- **Logcat (the one run):** 0 Flutter errors or exceptions, and 0 matches for
  `Idempotency-Key` or `session_token`.
- **Network, deliberate non-2xx only:**
  - `POST /invoice-credits/3/approve` 403: AC4, forced.
  - `POST /invoice-credits/3/reject` 403: AC4, forced.
  - `GET /invoice-reports` 403: the dashboard without the invoice grants.
  - Everything else is 200.

## Web

- The web's credit panel calls approve and reject.
- The only server change is the opt-in audit marker, which writes a row on a
  refusal. The answers are unchanged; the e2e shows the same 200 and 403
  answers.
- `apps/web` and the contracts are unchanged, so no page check was run.

## Pre-existing failures (untouched code, noted once)

- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`
  (`self-profile` import, ACC-6), `global-api-errors` (INV-6),
  `invoice-pdf-export` (2), `password-reset-http`. Jest passed: 216 suites,
  3220 tests.
- **`flutter test`:** `password_recovery_test.dart` › "a disallowed launch
  link falls back to the usual start".
- **Backend typecheck:** TS2571 in `customers-dto.spec.ts` and
  `products-services-dto.spec.ts`.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | 0 changed |
| `flutter test` (whole suite) | 986 passed, 1 pre-existing failure |
| `flutter test test/credit_decision_test.dart` | 9 passed |
| Red check (AC3 history gate) | 1 failed while broken; all passed restored |
| Device `integration_test/credit_decision_test.dart` | 2 passed (one run) |
| Backend jest (invoice-credits, page-access metadata) | 17 passed (existing specs unmodified) |
| Backend prettier, eslint (controller), typecheck | clean (pre-existing typecheck issues only) |
| Backend e2e `credit-approval.e2e-spec.ts` (harness) | 3 passed (the first run failed in the new spec's own setup: the rejection test used the whole line, leaving no value for the 403 test's memo; fixed in the spec; the second run of the fixed spec passed all 3, including the reservation-release and audited-403 tests) |
| Contracts `node --test` (`pnpm --filter @repo/contracts test`) | 182 passed (contracts unchanged; run once for completeness) |
| `scripts/ci-unit-tests.sh` | Jest all passed; pre-existing node failures above |
| Sandbox audit SELECT | 1 row per forced decision; memo states as expected |
