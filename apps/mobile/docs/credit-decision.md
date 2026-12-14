# Credit memo approval and rejection (CRD-3)

A user with `credit.memo.approve` approves or rejects a pending credit memo,
each with a reason (guide M15).

- Approval and posting are separate stages. Posting is CRD-4.
- The person who requested a memo may also approve it: the server doesn't
  require a second approver today, and enforcing one is out of scope.

## Who

`credit.memo.approve` is write on either invoice grant
(`/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt`).
That is the server's rule: `approveCreditMemo` and `rejectCreditMemo` check
accounting write authority and `/accounting/sales-invoice`.

- The `/accounting/credit-memo` grant alone opens nothing.
- A read-only workspace shows both actions disabled, with the reason.

## Where

The memo detail (`/credit-memos/invoices/:id/memos/:memoId`, CRD-1) shows a
**Decision** section (`CreditMemoDecisions`) for a `pending` memo that is not
posted. An approved, rejected or posted memo has no decision.

Approve and Reject share one availability:
`actionAvailability(access, credit.memo.approve, revalidation:, history:
creditHistoryReadiness(memos, refunds))`. Both are disabled, with the reason,
while either history loads, reloads or failed (AC3, P11, RF-7), or while
access is rechecked (WSP-4). A reload keeps the memo on screen while its
decisions wait.

## The dialogs

Each button opens a dialog that requires a reason. The error is shown under
the field.

| | Says | Button | Sends | Where the reason is kept |
| --- | --- | --- | --- | --- |
| **Approve** | Posting is a separate step | Approve | `POST /invoice-credits/{id}/approve` `{id, notes}` | The server's audit entry for the approval (`audit_logs.new_values.note`); `sales_returns` has no approval-reason column |
| **Reject** | It ends the request, releases the reserved value, and can't be undone | Reject (error-coloured) | `POST /invoice-credits/{id}/reject` `{id, reason}` | On the memo (`sales_returns.reason`, `[REJECTED] …`). A rejected memo no longer counts against the line's remaining values (CRD-2) |

Cancel sends nothing.

## Write safety (P08, P09)

- **Registered writes:** `credit.approve` and `credit.reject` are both
  replay-safe (`credit-approval.e2e-spec.ts`).
- **One key per decision.** A lost answer is resent once with the same key
  (`sendWrite`).
- **A second loss** shows "No answer…". The key and reason are kept, the
  other decision waits, and "Try again: approve" or "Try again: reject" sends
  the same request without asking again.

| Answer | App behaviour |
| --- | --- |
| 403 | Denied |
| Another 4xx (already decided or posted, or the credit no longer fits) | "Refused" |
| Writes paused | Checking |

After every answer, both histories are read again, so the detail shows the
server's status.

## Server

`approveCreditMemo` and `rejectCreditMemo` carry the opt-in page-denial audit
(`module invoice-credits`, entity "Credit memo"). A page-grant refusal answers
the same 403 and writes one masked `audit_logs` row. There is no contract or
schema change.

## Tests

- `test/credit_decision_test.dart`
- `integration_test/credit_decision_test.dart` with
  `integration_test/support/credit_decision_seed.mjs` (sandbox only)
- `apps/backend/test/credit-approval.e2e-spec.ts` (harness only)
