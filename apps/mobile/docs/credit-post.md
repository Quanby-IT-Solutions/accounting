# Credit memo posting (CRD-4, RON-406)

A user with `credit.memo.post` posts an older credit memo that was never
posted, and sees its PDF (guide M15, F5). A new one is created and posted in
one step ([`credit-request.md`](credit-request.md)). The correction is issued exactly once. Refunds are CRD-5 and
CRD-6.

## Who

`credit.memo.post` is write on either invoice grant
(`/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt`).
That is the server's rule: `postCreditMemo` checks accounting write authority
and `/accounting/sales-invoice`.

- The `/accounting/credit-memo` grant alone opens nothing.
- A read-only workspace shows Post disabled, with the reason.

## Where

The memo detail (`/credit-memos/invoices/:id/memos/:memoId`, CRD-1) shows
**Post credit memo** (`CreditMemoPostAction`) for a memo that is neither
posted nor rejected.

It takes `actionAvailability(access, credit.memo.post, revalidation:,
history: creditHistoryReadiness(memos, refunds))`. So it is disabled, with
the reason, while either history loads or failed (P11, RF-7), or while access
is rechecked (WSP-4).

## Posting (RF-3)

1. **Confirm.** The dialog says posting issues a numbered credit memo for the
   amount against the invoice, once, that it can't be undone, and that the
   original invoice stays unchanged. Cancel sends nothing.
2. **Save first.** `OperationRecordStore.begin` stores the `operation_record`
   (kind `credit.post`, payload `{id}`) before dispatch.
3. **Send once.** `POST /invoice-credits/{id}/post` goes with that UUID as the
   `Idempotency-Key` (`WriteOperation.creditMemoPost`, not replay-safe:
   `sendWrite` never resends it).
   A memo whose record still says pending is approved first, as the web does:
   `POST /invoice-credits/{id}/approve` `{id}` with its own key, kept until it
   is answered. Nothing is posted unless that succeeds.
4. **Result (AC1).**
   - The answer must say `posted`.
   - The operation is settled `confirmed` with the memo ID, and both
     histories are re-read.
   - A message names the document number: "Credit memo posted as CM-…".
   - The memo PDF screen opens (`/credit-memos/memos/{id}/pdf`, CRD-1), with
     the bytes from `invoiceCredits.creditMemoPdf` and its loading, denied,
     failed and Retry states (RF-4).
   - Back on the detail, the memo shows Posted with its credit memo document
     number, and no post action.

## A lost answer (AC2)

The app never resends a post on its own:

1. The operation is settled `unknown`.
2. **The histories are re-read first.** If the memo now shows posted, the
   operation is confirmed and the PDF opens. Nothing is sent again.
3. Otherwise the detail shows "No answer…" and **Check and try again**. That
   re-reads the history first again, and only if the memo is still not posted
   does it send the same UUID and stored payload.

The server posts a memo once:

- The same key returns the stored answer.
- A new key on a posted memo returns it unchanged.
- No second journal entry or adjustment document is created
  (`credit-post.e2e-spec.ts`).

## Other failures

| Answer | App behaviour | Record |
| --- | --- | --- |
| 403 | Denied | `refused` |
| Another 4xx (no longer approved, or the credit no longer fits) | "Refused", and the histories are re-read | `refused` |
| Writes paused | Checking | `refused` (nothing was sent) |

## The original invoice (AC3, P10)

Posting sends only the post. The app never writes the invoice.

- **Unchanged on the server:** the invoice's number, date, lines, amounts and
  VAT (proved by the e2e spec and on the device).
- **Updated by the server:** only its balance and status follow the credit.
  These are not saved facts of the issued invoice.

## Server

- `postCreditMemo` carries the opt-in page-denial audit
  (`module invoice-credits`, entity "Credit memo"). A page-grant refusal
  answers the same 403, posts nothing, and writes one masked `audit_logs`
  row.
- There is no contract or schema change.

## Tests

- `test/credit_post_test.dart`
- `integration_test/credit_post_test.dart` with
  `integration_test/support/credit_post_seed.mjs` (sandbox only)
- `apps/backend/test/credit-post.e2e-spec.ts` (harness only)
