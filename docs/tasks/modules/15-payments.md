# Module Tasks: Payments

Route: `/accounting/payments`  
Source stories: `QBY-SALES-PAY-001`, `QBY-SALES-PAY-002`, `QBY-SALES-PAY-003`  
Priority: P0

## Scope

Record tendered payments, calculate change/balance due, and support reconciliation.

## Tasks

- [ ] Build page-specific payments table, metrics, status tabs, search, filters, detail view, and payment form.
- [ ] Support sale/invoice reference, customer, tender type, amount tendered, amount applied, change, balance due, bank/reference number, terminal, branch, reconciliation status, and notes.
- [ ] Support cash, card, bank transfer, e-wallet, check, mixed tender, and on-account payment.
- [ ] Calculate change for over-tendered cash payment.
- [ ] Calculate balance due for partial payment.
- [ ] Update sale/payment status when fully paid.
- [ ] Post cash/bank/AR effects to books.
- [ ] Link payments to sales, AR invoices, billing records, treasury, and reconciliation.
- [ ] Prevent deletion of posted or reconciled payments.
- [ ] Support reversal flow for payment mistakes.

## Validation

- [ ] Require source invoice/sale when payment is not standalone.
- [ ] Require tender type.
- [ ] Require positive amount.
- [ ] Validate amount applied does not exceed payable balance unless change/overpayment rules allow it.
- [ ] Require bank/reference number for non-cash methods when configured.
- [ ] Block payment when source document is voided, refunded, or locked.

## Data, Audit, Seed, And Tests

- [ ] Seed cash, card, mixed tender, partial, fully paid, and reconciled examples.
- [ ] Audit create, edit, post, reconcile, reverse, and failed validation.
- [ ] Test change calculation, balance due, partial payment, full settlement status, reconciliation lock, and direct route load.

## Done

- [ ] Payments settle sales accurately and feed treasury/reconciliation without orphan records.
