# Module Tasks: Sales Invoice / Official Receipt

Route: `/accounting/sales-invoice-official-receipt`  
Source stories: `QBY-SALES-INV-001`, `QBY-SALES-INV-002`, `QBY-SALES-INV-003`, `QBY-SALES-INV-004`  
Priority: P0

## Scope

Create POS sales invoices and official receipts with compliant numbering, tax calculation, payment status, and accounting posting.

## Tasks

- [ ] Build page-specific invoice/receipt table, metrics, status tabs, search, filters, detail view, create/edit screen, and receipt preview.
- [ ] Support header fields for OR/SI number, terminal, branch, cashier/Super Administrator, customer, invoice date, due date, sales type, payment status, posting status, and notes.
- [ ] Support line fields for product/service, description, quantity, unit price, discount, tax code, VAT amount, net amount, gross amount, and line notes.
- [ ] Compute subtotal, discount total, VATable sales, VAT-exempt sales, zero-rated sales, output VAT, grand total, tendered amount, change, and balance due.
- [ ] Assign receipt sequence only when posting or finalizing according to terminal rules.
- [ ] Save draft without ledger posting.
- [ ] Post final sale to revenue, output VAT, cash/AR, inventory, and COGS accounts.
- [ ] Generate receipt preview with taxpayer, branch, terminal, MIN, serial, PTU/accreditation, item lines, VAT summary, tender details, and footer.
- [ ] Prevent posting when setup is incomplete, terminal inactive, customer blocked, sequence invalid, or accounting entries unbalanced.
- [ ] Lock posted sales from direct edit; use void/refund/return flows instead.

## Validation

- [ ] Require active terminal and branch.
- [ ] Require customer.
- [ ] Require at least one line item.
- [ ] Require positive quantity.
- [ ] Require non-negative price and discount.
- [ ] Validate product tax/account mappings exist.
- [ ] Validate receipt sequence has available next number.
- [ ] Validate debits equal credits before posting.

## Data, Audit, Seed, And Tests

- [ ] Seed draft, posted, paid, voided, and refunded sale examples.
- [ ] Audit draft save, edit, post, receipt number assignment, print, export, and failed posting reason.
- [ ] Test line totals, VAT breakdown, blocked setup, sequence assignment, posting entries, receipt preview, and direct route load.

## Done

- [ ] A compliant sale can be drafted, posted, printed, paid, and traced to books.
