# Credit memo rejection (CRD-3, RON-406)

A user with `credit.memo.approve` rejects an older credit memo that was never
posted, with a reason. As on the web there is no separate approval: an
unposted memo, whether its record says pending or approved, shows "Not posted"
and can be posted ([`credit-post.md`](credit-post.md)) or rejected.

## Who

`credit.memo.approve` is write on either invoice grant
(`/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt`).
That is the server's rule: `approveCreditMemo` and `rejectCreditMemo` check
accounting write authority and `/accounting/sales-invoice`.

- The `/accounting/credit-memo` grant alone opens nothing.
- A read-only workspace shows it disabled, with the reason.

## Where

The memo detail (`/credit-memos/invoices/:id/memos/:memoId`, CRD-1) shows
**Reject** (`CreditMemoDecisions`) under "Post credit memo" for every memo
that is neither posted nor rejected. Each waits while the other is on its way
or unanswered.

Reject takes its availability from:
`actionAvailability(access, credit.memo.approve, revalidation:, history:
creditHistoryReadiness(memos, refunds))`. It is disabled, with the reason,
while either history loads, reloads or failed (AC3, P11, RF-7), or while
access is rechecked (WSP-4). A reload keeps the memo on screen meanwhile.

## The dialog

It says that rejection ends the memo, releases the value it reserved and can't
be undone, and it requires a reason. Reject sends
`POST /invoice-credits/{id}/reject` `{id, reason}`; the server keeps the
reason on the memo. Cancel sends nothing.

## Write safety (P08, P09)

- **Registered writes:** `credit.approve` and `credit.reject` are both
  replay-safe (`credit-approval.e2e-spec.ts`).
- **One key per decision.** A lost answer is resent once with the same key
  (`sendWrite`).
- **A second loss** shows "No answer…". The key and reason are kept,
  posting waits, and "Try again: reject" sends the same request without
  asking again.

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
