# Module Tasks: Discounts

Route: `/accounting/discounts`  
Source stories: `QBY-SALES-DISC-001`, `QBY-SALES-DISC-002`, `QBY-SALES-DISC-003`  
Priority: P1

## Scope

Capture statutory and operational discounts, approval exceptions, and their impact on sales, VAT, reports, and books.

## Tasks

- [ ] Build page-specific discount table, metrics, status tabs, search, filters, detail view, and create/edit modal.
- [ ] Support discount code, type, rate, fixed amount, statutory category, customer, ID/reference number, sale reference, approval reference, status, and notes.
- [ ] Add Senior Citizen, PWD, employee, promotional, manual adjustment, and other configured discount types.
- [ ] Require statutory details for Senior Citizen and PWD discounts.
- [ ] Add approval flow for discounts above configured thresholds.
- [ ] Apply approved discount to invoice totals and VAT calculation.
- [ ] Trace discount to sale, receipt preview, BIR reports, and journal entry.
- [ ] Lock posted discounts from direct edit.
- [ ] Support reversal or adjustment for mistakes after posting.

## Validation

- [ ] Require discount type.
- [ ] Require either rate or amount.
- [ ] Validate rate and amount are not negative.
- [ ] Validate discount does not exceed configured sale/line limits.
- [ ] Require statutory ID/reference for statutory discounts.
- [ ] Require approval before applying exceptions.

## Data, Audit, Seed, And Tests

- [ ] Seed statutory, promotional, pending approval, approved, and reversed discount examples.
- [ ] Audit create, edit, approval, rejection, application, reversal, and export.
- [ ] Test statutory requirements, threshold approval, invoice totals, VAT impact, report trace, and direct route load.

## Done

- [ ] Discounts are controlled, approved when needed, and visible through sale, report, and accounting traces.
