# Credit memo request (CRD-2)

A user with `credit.memo.request` requests a credit memo for one line of an
issued electronic invoice (guide M14, F5). Approval (CRD-3) and posting
(CRD-4) are separate steps; the original invoice is never changed (P10).
CWT-only corrections are not offered.

## Who

`credit.memo.request` is write on either invoice grant
(`/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt`).
That is the server's rule: `invoiceCredits.requestCreditMemo` checks
accounting write authority and `/accounting/sales-invoice`. The
`/accounting/credit-memo` grant alone opens nothing. A read-only workspace
has no request.

## Where

- **Invoice credit screen** (CRD-1, `/credit-memos/invoices/:id`): "Request
  credit memo" opens the form. It is disabled, with the reason, while either
  history loads or failed (P11, RF-7), in a read-only workspace, or while
  access is rechecked (WSP-4).
- **Register row menu** (INV-1): "Request credit memo" on an issued
  electronic row opens the same form.
- **Form** (`/credit-memos/invoices/:id/request`, `CreditRequestScreen`).

## What the form shows (AC1, AC2)

- **Fresh reads:** the invoice from `salesInvoices.get`, and both histories
  from `invoiceCredits.listCreditMemos` and `listRefunds`, all `no-store` and
  never cached.
- **Eligibility:** only an issued electronic invoice (posted, paid, partly
  paid or refunded) has the form (`canRequestCredit`). A draft, historical
  import or paper record shows that it can't be credited.
- **A line,** then its remaining values (`remainingFor`):
  - *Quantity:* sold, less every returned quantity on that line.
  - *Value:* `netAmount`, plus `vatAmount` when the price excluded VAT
    (`invoiceLineGross`), less every credited amount.
  - *VAT:* the line's output VAT, less every credited VAT.
  - Every memo on the line that is pending, approved or posted counts. A
    rejected one releases its reservation.
- **Exact arithmetic (P05):** the sums use integer cents and ten-thousandths
  (`BigInt`), as the server's `creditAllocation` does, and never a `double`.
- **Return items or Reduce price:**
  - A price reduction has no quantity field, sends `quantityReturned: 0` and
    never offers a restock (AC2).
  - A return offers "Return items to stock" only for an item in good
    condition.
- **Amount:** blank means the most allowed. For a return, the cap is the
  returned quantity's share of the remaining value; for a price reduction,
  the whole remaining value. Both use the server's half-up rounding.
- **VAT follows the saved allocation:** the form shows the VAT share the
  server will allocate. The app sends no `outputVatAmount`.
- **Before sending:** the reason, quantity and amount are checked against
  these values. The server rechecks everything.

## The request (AC3, RF-3)

1. **Saved first.** `OperationRecordStore.begin` stores the
   `operation_record`, with its UUID and the exact payload, in the encrypted
   local database, before anything is sent.
2. **One UUID, two jobs.** That UUID is the body's `requestId` and the
   `Idempotency-Key` (`WriteOperation.creditMemoRequest`, `credit.request`).
3. **Sent once.** `POST /invoice-credits` goes through `sendWrite`. A tap
   while one is on its way does nothing (P08).
4. **Settled.** The record ends `confirmed` (with the memo ID), `refused` or
   `unknown`.

The write is **replay-safe** (`credit-request.e2e-spec.ts`), so a lost answer
is resent once with the same key and body.

## Failures (AC4)

| Answer | App behaviour | Record |
| --- | --- | --- |
| 400 or another 4xx (over-credit, incompatible quantity or restock, a modified replay, a history that changed) | Shows a fixed message, never the server's text, and re-reads both histories. Nothing more is sent. | `refused` |
| 403 | Shows denied. | `refused` |
| Writes paused (WSP-4) | Shows checking. | `refused` (nothing was sent) |
| No answer twice, 408, 409 (same key still in progress), 429, 5xx, or an unreadable answer | Shows "Outcome unknown". The form locks, so an edit can't become a new intent under the old key. Try again resends the stored payload with the same UUID; the server records it once. | `unknown` |

While either history loads or has failed, the request is disabled. A request
built from a stale history is refused by the server, because it exceeds what
remains.

## Server

- `requestCreditMemo` is marked for the opt-in page-denial audit
  (`module invoice-credits`, entity "Credit memo"), as the CRD-1 reads are.
  A page-grant refusal answers the same 403 and writes one masked
  `audit_logs` row.
- The request is deduplicated twice:
  - by its receipt (`Idempotency-Key`);
  - by `requestId` and a hash of the request (`assertSameCreditRequest`).
- There is no contract or schema change.

## Tests

- `test/credit_request_test.dart`: one test per acceptance criterion, plus
  arithmetic, capability, eligibility and accessibility tests.
- `integration_test/credit_request_test.dart` with
  `integration_test/support/credit_request_seed.mjs` (sandbox only).
- `apps/backend/test/credit-request.e2e-spec.ts` (harness only).
