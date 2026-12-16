# New credit memo (CRD-2, RON-406)

A user with `credit.memo.request` creates and posts a credit memo for one line
of an issued electronic invoice, in one step, on the web's form
(`credit-memo-editor.tsx`). There is no separate approval. The original
invoice is never changed (P10), and withholding tax (CWT) is never corrected
with a credit memo.

## Who

`credit.memo.request` is write on either invoice grant
(`/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt`),
the server's rule. The `/accounting/credit-memo` grant alone opens nothing. A
read-only workspace can't create one.

## Where

| From | Opens |
| --- | --- |
| "New credit memo" on the Credit Memos tab | `/credit-memos/new`: the invoice is picked on the form |
| "New credit memo" on an invoice's credits, or the row menu of the invoice register | `/credit-memos/invoices/:id/request`: that invoice is already picked |

Both are `CreditRequestScreen`.

## The form

- **Original invoice** comes first. "Find an invoice" opens
  `pickCreditInvoice` (`salesInvoices.list`, `source=electronic`, issued rows
  only, searched by the server). Until an invoice is picked, and read, every
  other field is locked. Picking another starts the form over, after a
  question when something was typed.
- **Fresh reads:** the invoice (`salesInvoices.get`), both histories, and
  `GET /invoice-credits/source` for the preview; all `no-store`, never cached.
- **Credit memo type**, then **Item**, with its remaining quantity and credit
  under it. **Quantity returned**, **Item condition** and **Restore returned
  goods to stock** (off until asked for, in any condition) show only for a
  quantity return. Then **Credit amount (including any VAT)** and **Reason**.
- **Remaining values** (`remainingFor`) are the line's saved facts less every
  pending, approved or posted memo on it, in exact integer cents and
  ten-thousandths, as the server's `creditAllocation` (P05).
- **The amount** holds the most allowed until the user types one: for a
  return, the returned quantity's share of the remaining value; for a price
  reduction, all of it. A quantity, type or item change brings it back.
- **VAT** is shown as what the server will allocate. The app sends none.
- **Notes:** how many earlier memos on this invoice are not posted yet (they
  reserve value), and the CWT note.
- **Preview:** `CreditMemoPaper` draws the memo as it will print and follows
  the form. It is not a document: the issued PDF comes from the server only.
  When the buyer and seller fail to load, the form still works and the
  preview says so with Try again.

## Creating and posting (RF-3)

1. `OperationRecordStore.begin` saves the `operation_record` (kind
   `credit.issue`) with its UUID and exact payload.
2. That UUID is the body's `requestId` and the `Idempotency-Key`
   (`WriteOperation.creditMemoIssue`).
3. `POST /invoice-credits/issue` is sent once. The server requests, approves
   and posts in one transaction, so a refusal leaves no memo.
4. The answer must say `posted`. The app then returns to the Credit Memos tab
   with "Credit memo CM-… was created and posted."

The write is **not replay-safe**: no harness test proves that a changed body
under the same key is a 409. Nothing is resent on its own.

## Failures (P08)

| Answer | App behaviour | Record |
| --- | --- | --- |
| 400 or 422 | The server's reason (filtered by `creditRefusalReason`), else a fixed sentence. The entries stay, and both histories are re-read. | `refused` |
| 403, 401, 404 or writes paused, the first time | A fixed sentence; nothing was posted. | `refused` |
| No answer, another status, or an answer that is not a posted memo | The form locks with the web's "could not confirm" words. Only Try again sends, with the same UUID and stored payload. | `unknown` |
| 403, 401, 404 or paused on Try again | Still unknown: the first request may have posted. | `unknown` |

An unanswered memo survives closing the form: opening the same invoice's form
again shows what was sent, locked, with Try again. With no connection the
button is disabled; a credit memo is never queued offline (P12).

## Tests

- `test/credit_request_test.dart`, `test/credit_memo_ux_polish_test.dart`
- `integration_test/credit_request_test.dart` with
  `integration_test/support/credit_request_seed.mjs` (sandbox only)
- `apps/backend/test/credit-issue.e2e-spec.ts` (harness only)
