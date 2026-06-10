# Tasks: POS Sales Lifecycle

Source stories: `QBY-SALES-*`

## Module: Sales Invoice / Official Receipt

Route:

- `/accounting/sales-invoice-official-receipt`

Tasks:

- [ ] Build page-specific sales invoice and official receipt UI.
- [ ] Support invoice header fields: OR/SI number, terminal, branch, cashier/Super Administrator, customer, date, due date, sales type, and status.
- [ ] Support line item entry with product/service lookup, quantity, unit price, discount, tax code, VAT amount, net amount, gross amount, and line notes.
- [ ] Compute subtotal, discount total, VATable sales, VAT-exempt sales, zero-rated sales, output VAT, grand total, tendered amount, change, and balance due.
- [ ] Assign receipt sequence only when saving/posting according to terminal sequence rules.
- [ ] Add compliant receipt preview with taxpayer details, TIN, RDO, branch, terminal, MIN/serial, PTU/accreditation, item lines, VAT breakdown, tender details, and footer.
- [ ] Save draft invoices without posting ledger entries.
- [ ] Post invoices to sales, VAT, cash/AR, inventory, and COGS accounts.
- [ ] Prevent posting when setup is incomplete, terminal is disabled, customer is blocked, sequence is invalid, or totals are unbalanced.
- [ ] Audit draft save, edit, post, receipt number assignment, and print/export.
- [ ] Seed sample draft, posted, paid, voided, and refunded sales.
- [ ] Add tests for line totals, VAT breakdown, sequence assignment, posting, and blocked setup.

## Module: Discounts

Route:

- `/accounting/discounts`

Tasks:

- [ ] Build discounts table, detail view, and create/edit form.
- [ ] Support discount type, discount rate/amount, statutory category, customer, ID number, approval reference, sale reference, and notes.
- [ ] Add Senior Citizen, PWD, employee, promotional, and manual adjustment discount types.
- [ ] Require statutory ID/reference fields for Senior Citizen and PWD discounts.
- [ ] Add approval workflow for discount exceptions beyond configured thresholds.
- [ ] Apply approved discount to sales invoice totals and VAT calculation.
- [ ] Trace discount to sale, receipt preview, report, and journal entry.
- [ ] Prevent editing posted discount records except through reversal or adjustment.
- [ ] Audit discount creation, approval, rejection, application, and reversal.
- [ ] Seed statutory and promotional discount examples.
- [ ] Add tests for statutory requirements, approval threshold, invoice totals, and reporting trace.

## Module: Payments

Route:

- `/accounting/payments`

Tasks:

- [ ] Build payments table, detail view, and payment entry form.
- [ ] Support sale/invoice reference, customer, tender type, amount tendered, amount applied, change, balance due, bank/reference number, terminal, and status.
- [ ] Support cash, card, bank transfer, e-wallet, check, mixed tender, and on-account payments.
- [ ] Validate amount tendered, applied amount, and overpayment/change rules.
- [ ] Post cash payments to cash/bank accounts and AR payments to receivables.
- [ ] Link payments to sales invoices, AR invoices, billing records, refunds, and reconciliation.
- [ ] Mark sale as Paid when fully settled.
- [ ] Prevent deleting reconciled or posted payments.
- [ ] Audit payment create, edit, post, reconcile, and reversal.
- [ ] Seed cash, card, mixed tender, and AR collection examples.
- [ ] Add tests for change calculation, partial payment, full payment status, and blocked deletion.

## Module: Void Transactions

Route:

- `/accounting/void-transactions`

Tasks:

- [ ] Build void transaction table, detail view, and request form.
- [ ] Support original receipt reference, void reason, approval status, requested by, approved by, void timestamp, and notes.
- [ ] Prevent voiding transactions that are already voided, refunded, or outside configured void rules.
- [ ] Preserve original receipt number and mark it voided instead of reusing it.
- [ ] Generate reversal journal entries for sales, VAT, cash/AR, inventory, and COGS.
- [ ] Include voided transaction in BIR reports.
- [ ] Add approval step for posted transaction voids.
- [ ] Audit void request, approval, rejection, posting, and reversal.
- [ ] Seed pending, approved, and posted void examples.
- [ ] Add tests for duplicate void prevention, sequence preservation, reversal entries, and reporting inclusion.

## Module: Refund Transactions

Route:

- `/accounting/refund-transactions`

Tasks:

- [ ] Build refund table, detail view, and refund form.
- [ ] Support original sale reference, refund reason, customer, tender refund method, refunded amount, VAT reversal, item return reference, and status.
- [ ] Validate refund amount cannot exceed refundable balance.
- [ ] Reverse VAT and tender postings according to the original payment method.
- [ ] Support full and partial refunds.
- [ ] Link refund to sales return when physical item return is required.
- [ ] Prevent refunding voided or already fully refunded transactions.
- [ ] Include refunds in compliance reports.
- [ ] Audit refund create, approve, post, and reversal.
- [ ] Seed full, partial, and pending refund examples.
- [ ] Add tests for over-refund prevention, tender reversal, VAT reversal, and report inclusion.

## Module: Sales Return

Route:

- `/accounting/sales-return`

Tasks:

- [ ] Build sales return table, detail view, and return form.
- [ ] Support original sale, returned item, quantity returned, reason, condition, restock flag, refund/credit memo link, and status.
- [ ] Validate returned quantity cannot exceed sold quantity less prior returns.
- [ ] Restore inventory for restockable products.
- [ ] Post COGS/inventory reversal when applicable.
- [ ] Link return to refund transaction or credit memo.
- [ ] Prevent return without original sale reference unless configured as an exception with approval.
- [ ] Audit return create, approve, post, inventory adjustment, and linked refund/credit memo.
- [ ] Seed partial and full return examples.
- [ ] Add tests for quantity limits, inventory adjustment, refund linkage, and blocked unreferenced return.

## Module: X Reading

Route:

- `/accounting/x-reading`

Tasks:

- [ ] Build X Reading table, detail view, and generate action.
- [ ] Generate shift reading by terminal without closing or resetting the business day.
- [ ] Include receipt range, transaction count, gross sales, discounts, voids, refunds, net sales, VAT breakdown, tender breakdown, cash expected, cash declared, and variance.
- [ ] Allow multiple X readings during the same shift/day.
- [ ] Compare expected and actual cash and require notes for variance.
- [ ] Prevent editing generated X readings except through annotations.
- [ ] Audit generation, print/export, and variance annotation.
- [ ] Seed generated and reviewed X Reading examples.
- [ ] Add tests for no-reset behavior, multiple readings, cash variance, and audit.

## Module: Z Reading

Route:

- `/accounting/z-reading`

Tasks:

- [ ] Build Z Reading table, detail view, and close-day action.
- [ ] Generate end-of-day reading by terminal/business date.
- [ ] Include receipt range, transaction count, gross sales, discounts, voids, refunds, net sales, VAT breakdown, tender breakdown, and closing totals.
- [ ] Close the business day and prevent additional sales for that terminal/date unless authorized correction flow exists.
- [ ] Prevent duplicate Z Reading for the same terminal/date.
- [ ] Lock included sales, payments, voids, refunds, and returns from ordinary edits.
- [ ] Feed Z Reading totals to BIR reports and accounting books.
- [ ] Audit generation, close, print/export, and any correction flow.
- [ ] Seed closed and pending Z Reading examples.
- [ ] Add tests for duplicate prevention, lock behavior, report feed, and direct route load.

Done when:

- [ ] A sale can move through invoice, discount, payment, void/refund/return, X Reading, Z Reading, BIR report, and books without broken references.
- [ ] Receipt numbers are never reused.
- [ ] All posted monetary effects balance.
