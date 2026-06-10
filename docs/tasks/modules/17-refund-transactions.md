# Module Tasks: Refund Transactions

Route: `/accounting/refund-transactions`  
Source stories: `QBY-SALES-REF-001`, `QBY-SALES-REF-002`, `QBY-SALES-REF-003`  
Priority: P1

## Scope

Create full or partial refunds and reverse tender, VAT, and accounting effects.

## Tasks

- [ ] Build page-specific refund table, metrics, status tabs, search, filters, detail view, and refund form.
- [ ] Support original sale, customer, terminal, branch, refund reason, refund method, refunded amount, VAT reversal, tender reversal, linked return, approval status, posting status, and notes.
- [ ] Support full and partial refunds.
- [ ] Link refund to sales return when item return is required.
- [ ] Reverse tender according to original payment method.
- [ ] Reverse VAT and revenue where applicable.
- [ ] Update original sale refunded balance/status.
- [ ] Include refunds in BIR and sales reports.
- [ ] Prevent refunding voided or fully refunded transactions.

## Validation

- [ ] Require original sale.
- [ ] Require refund reason.
- [ ] Require positive refund amount.
- [ ] Validate refund amount does not exceed refundable balance.
- [ ] Validate source transaction is eligible for refund.
- [ ] Require approval for configured refund thresholds.

## Data, Audit, Seed, And Tests

- [ ] Seed pending, approved, full, partial, and posted refund examples.
- [ ] Audit create, edit, approval, rejection, post, reversal, and report export.
- [ ] Test over-refund blocking, VAT reversal, tender reversal, linked return, report inclusion, and direct route load.

## Done

- [ ] Refunds correctly reduce sale/tax/tender balances and are reportable.
