# Linked refund request (CRD-5)

A user with `credit.refund.manage` requests a refund linked to a posted
credit memo, so that returned tender is recorded (guide M15, F5).

- A refund is a record. The app never moves money through a bank or card
  provider.
- Approval and posting are CRD-6.

## Who

`credit.refund.manage` is write on either invoice grant
(`/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt`).
That is the server's rule: `requestRefund` checks accounting write authority
and `/accounting/sales-invoice`. The `/accounting/credit-memo` grant alone
opens nothing.

## Which memo (AC2)

`canRefund(memo, refunds)` is true only when all of these hold:

- the memo is posted;
- the server links no refund to it yet (`linkedRefundRef`);
- no pending, approved or posted refund in the history names it. A rejected
  refund frees it again.

A pending, approved or rejected memo has no refund action. The server allows
one refund per memo.

## Where

- **Posted memo detail:** "Request refund" (`CreditMemoRefundAction`) opens
  `/credit-memos/invoices/:id/refund?memo=<id>`.
- **Invoice credit screen (CRD-1):** "Record refund" opens the same form, with
  a picker of the memos that can take a refund.
- **Availability:** both take `actionAvailability(..., credit.refund.manage,
  revalidation:, history: creditHistoryReadiness(memos, refunds))`. They are
  disabled, with the reason, while either history refreshes or failed (P11,
  RF-7).

## The form (AC1, AC4)

**From the server, always fresh (`no-store`):**

- From `invoiceCredits.refundableBalance` (`GET
  /invoice-credits/refunds/refundable?salesInvoiceId&linkedReturnRef`, added
  in CRD-5):
  - the **maximum refund**;
  - the memo's **credit remaining**;
  - the **refundable tender**: posted payments, less withholding (CWT), the
    effective charge, and settled and pending refunds.
- From `salesInvoices.get`: the invoice **outstanding** balance.

The app shows these figures as the server sends them and never computes one.

**Fields:**

| Field | Values |
| --- | --- |
| Method | Cash, card, e-wallet, bank transfer or check. Store credit is not a refund. |
| Amount | Above zero, at most 2 decimal places, and at most the maximum |
| Reason | Required |

- No VAT is sent: a memo's refund doesn't reverse revenue or VAT again.
- A maximum of ₱0.00 (for example an unpaid invoice, with no tender) shows
  that nothing can be refunded, and nothing is sent.

## The request (AC3, RF-3)

- **Saved first.** The `operation_record` (kind `credit.refundRequest`, the
  exact payload) is saved before dispatch.
- **One UUID, two jobs.** Its UUID is the body's `requestId` and the
  `Idempotency-Key`.
- **Replay-safe** (`refund-request.e2e-spec.ts`): a lost answer is resent once
  with the same key. A second loss shows "Outcome unknown" and locks the form;
  Try again sends the stored payload.
- **Failures:**
  - 403: denied.
  - Another 4xx (over the cap, or the memo already has a refund): refused.
    The histories and the cap are re-read.
- **Success:** the app returns to the credit history: "Refund recorded.
  Approval and posting are separate steps; no money is moved by this app."
- **Approval threshold:** the server marks a refund below its approval
  threshold as approved at request time (existing behaviour; CRD-6 handles
  approval).

## Server (additive)

**`invoiceCredits.refundableBalance` (new, read-only):**

- It returns the same calculation `requestRefund` enforces.
- That calculation (`linkedRefundCaps`) is extracted unchanged from the
  private `getRefundableBalance` and used by both.
- It refuses an unposted or rejected memo, or one that already has a refund.
- Contract: `packages/contracts/.../invoice-credits.contract.ts`. The web
  doesn't use it.

**Audit:** `refundableBalance` and `requestRefund` carry the opt-in
page-denial audit (`module invoice-credits`).

**No schema change.**

## Tests

- `test/refund_request_test.dart`
- `integration_test/credit_refund_test.dart` with
  `integration_test/support/credit_refund_seed.mjs` (sandbox only)
- `apps/backend/test/refund-request.e2e-spec.ts` (harness only)
