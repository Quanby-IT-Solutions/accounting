# Approve, reject and post a linked refund (CRD-6)

A user with `credit.refund.manage` approves, rejects and posts a refund linked
to a posted credit memo, so the refund record is complete and correct (guide
M15).

- A refund is a record. The app never moves money through a bank or card
  provider.
- Posting never reduces sales or VAT again; the credit memo already did
  that (P10).

## Who

`credit.refund.manage` is write on either invoice grant
(`/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt`).
That is the server's rule for `approveRefund`, `rejectRefund` and
`postRefund`: each checks accounting write authority and
`/accounting/sales-invoice`. It is the same key CRD-5 uses to request a
refund. The `/accounting/credit-memo` grant alone opens nothing.

## Where

- **Refund history (CRD-1):** each refund row now opens its detail,
  `/credit-memos/invoices/:id/refunds/:refundId`.
- **Refund detail:** the refund's facts from `invoiceCredits.listRefunds`,
  with the actions the server allows:

| Refund | Actions |
| --- | --- |
| Pending | Approve, Reject |
| Approved, not posted | Post, Reject |
| Rejected or posted | None |

The server marks a refund below its approval threshold
(`REFUND_APPROVAL_THRESHOLD`, default 5000) approved when it is requested,
so a small refund goes straight to Post. The server also lets an approved
refund be rejected.

- **Availability:** every action takes `actionAvailability(...,
  credit.refund.manage, revalidation:, history: creditHistoryReadiness(memos,
  refunds))`. It stays disabled, with the reason, while either history
  refreshes or failed (P11, RF-7).

## Approve and reject (AC1, AC2)

- Each asks for a required reason in a dialog. Reject says the memo can take
  a new refund request afterwards.
- Approve sends `{id, notes}`; the server keeps the reason in its audit
  entry.
- Reject sends `{id, reason}`; the server stores it on the refund and frees
  the memo (`sales_returns.linked_refund_id` is cleared).
- **Replay-safe** (`credit.refundApprove`, `credit.refundReject`,
  `refund-decision.e2e-spec.ts`). Each intent has one key, kept while its
  outcome is unknown. A lost answer is resent once with the same key; a
  second loss shows "Try again: Approve" (or Reject), which sends the same
  key and body.

## Post (AC1, AC3, RF-3)

- **Confirmed first.** The dialog says posting is once, can't be undone, and
  reduces neither sales nor VAT.
- **Saved first.** The `operation_record` (kind `credit.refundPost`, payload
  `{id}`) is saved before dispatch, and its UUID is the `Idempotency-Key`.
- **Not resent automatically.** After a lost answer the app re-reads the
  refund history first. If it shows the refund posted, the operation is
  settled as confirmed. Otherwise "Check and try again" re-reads, then sends
  the same UUID and payload.
- **Server:** the same key returns the stored answer, and a new key on a
  posted refund returns it unchanged. Either way there is one refund, one
  reversal journal (customer credit `1100` against cash `1010` or bank
  `1020`) and one adjustment document.
- **Failures:** 403 shows denied, and the record is `refused`. Another 4xx
  (no longer approved, or over what can be refunded) is refused and both
  histories are re-read.

## Server (additive)

- No contract change. The three endpoints already existed.
- **Audit:** `approveRefund`, `rejectRefund` and `postRefund` carry the opt-in
  page-denial audit (`module invoice-credits`, `SetMetadata` form).
- **No schema change.**

## Tests

- `test/refund_decision_test.dart`
- `integration_test/refund_decision_test.dart` with
  `integration_test/support/refund_decision_seed.mjs` (sandbox only)
- `apps/backend/test/refund-decision.e2e-spec.ts` (harness only)
