# Module Tasks: Accounts Payable

Route: `/accounting/accounts-payable`  
Source stories: `QBY-FIN-AP-001`, `QBY-FIN-AP-002`, `QBY-FIN-AP-003`, `QBY-FIN-AP-004`  
Priority: P1

## Scope

Manage purchase orders, supplier invoices, matching discrepancies, disbursement vouchers, and AP posting.

## Tasks

- [ ] Build page-specific AP table, metrics, status tabs, search, filters, detail view, and create/edit workflows.
- [ ] Support purchase order number, supplier, supplier TIN, PO date, expected delivery, line items, quantity, unit cost, tax, total, status, and notes.
- [ ] Support supplier invoice reference, invoice date, due date, matched PO, matched receipt if used, discrepancy status, and approval status.
- [ ] Match supplier invoices to purchase order lines by item, quantity, cost, tax, and total.
- [ ] Track discrepancies for quantity, price, tax, missing receipt, and duplicate invoice.
- [ ] Create disbursement voucher from approved supplier invoice.
- [ ] Post AP invoice to inventory/expense, input tax if used, and AP control.
- [ ] Post voucher payment to AP control and cash/bank.
- [ ] Prevent paying unapproved, disputed, or already paid invoices.
- [ ] Support reversal/cancellation flow for AP mistakes.

## Validation

- [ ] Require supplier.
- [ ] Require at least one PO/invoice line.
- [ ] Require positive quantity and cost.
- [ ] Validate duplicate supplier invoice number.
- [ ] Validate matched invoice does not exceed PO tolerance without approval.
- [ ] Validate payment amount does not exceed approved payable balance.

## Data, Audit, Seed, And Tests

- [ ] Seed PO, matched invoice, disputed invoice, approved voucher, paid invoice, and cancelled examples.
- [ ] Audit PO create, invoice match, discrepancy, approval, voucher creation, payment, reversal, and export.
- [ ] Test PO creation, invoice matching, discrepancy block, voucher creation, payment posting, and direct route load.

## Done

- [ ] AP can move from PO to invoice to voucher to payment with ledger and audit trace.
