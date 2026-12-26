# Collections scope (PRD D1, COL-1)

**Approved by the product owner in chat on 2026-12-12** ("alright please proceed", answering the COL-1 scope question). This approval opens the COL epic, which PRD D1 had gated.

## In scope for COL-1

- **What:** a collection recorded against one issued **charge** invoice that still has a balance (`payments.create`, `POST /api/v1/payments`). Only this route of the payments contract is mounted.
- **Tenders:** cash, card, bank transfer, e-wallet and check. Every non-cash tender needs its reference number and must equal the amount applied. Only cash can be over-tendered, and the excess is the change. On-account and mixed tender are not collections: a mixed payment is recorded as one collection per tender.
- **Partial payments:** allowed. The amount applied plus the withholding can't be more than the balance.
- **Withholding (CWT):** entered as its own amount, separate from the cash, and capped at the invoice's unsettled withholding. Refunding withholding is not allowed.
- **Fields kept apart:** cash or amount received, amount applied, change and withholding.
- **Dates, numbers and receiver:** the server stamps the received date (Asia/Manila), allocates the receipt and records the session user as the receiver (P02, P06, P07). The app sends none of them.
- **Access:** write authority on `/accounting/sales-invoice` (either invoice grant), a concrete branch, and the invoice in that company and branch. "All branches" can't collect (P04). A refused request is audited (module `payments`, entity "Collection", P15).
- **Write safety (RF-3):** an `Idempotency-Key` on every request. The same key and body give one payment; a changed body is a 409.
- **Offline:** never. The balance is read fresh, and nothing is queued (P12).

## In scope for COL-2

On the web invoice register, open an issued charge invoice in its branch workspace and choose **Record confirmed online payment**. Enter the bank transfer, card or e-wallet confirmation reference, the amount and the date received. Recording it produces the saved collection receipt. Staff can open the receipt from the invoice's **Payments and receipts** section. To hold a sales order before issuance, save it as an invoice draft. This creates no collection receipt.

- **History:** an invoice's collections (`payments.list` with `salesInvoiceId`), shown in the order received, each with its own date, amounts and the balance left after it.
- **Receipt:** one collection (`payments.get`) and its archived receipt PDFs (`/accounting/documents?paymentId=`, kind `payment-receipt`). A pending PDF is only a document status and never offers another payment (P13).
- **Guards:** the same as COL-1. Only collections on invoices in the workspace's branch are returned, and receipts not tied to an invoice are left out. A refusal is audited (`payments`, "Collection history" / "Collection receipt").
- **Read-only:** no editing.

## Not in scope

- Editing payments.
- Acknowledgement receipts, QLegal payments, reconciliation and payment reversal (`payments.acknowledge`, `recordQlegalPayment`, `updateReconciliation`, `reverse`). These stay gated (REL-1).
- Collections on cash sales (they are settled at issue) and on historical invoices from the app.
