# Module Tasks: Accounts Receivable

Route: `/accounting/accounts-receivable`  
Source stories: `QBY-FIN-AR-001`, `QBY-FIN-AR-002`, `QBY-FIN-AR-003`, `QBY-FIN-AR-004`  
Priority: P1

## Scope

Manage credit invoices, collections, credit memos, aging, and overdue account controls.

## Tasks

- [ ] Build page-specific AR table, metrics, aging summary, status tabs, search, filters, detail view, and create/edit workflows.
- [ ] Support AR invoice number, customer, invoice date, due date, terms, line items, tax, amount due, amount collected, credit memo amount, balance, aging bucket, and notes.
- [ ] Issue AR invoices from credit sales or manual billing.
- [ ] Record full and partial collections against AR invoices.
- [ ] Create and apply credit memos.
- [ ] Track aging buckets current, 1-30, 31-60, 61-90, and over 90 days.
- [ ] Block new credit sales for blocked or over-limit customers.
- [ ] Post AR invoice to revenue/output VAT/AR and collection to cash/bank/AR.
- [ ] Support write-off or adjustment only through controlled journal/credit memo flow.

## Validation

- [ ] Require customer.
- [ ] Require invoice date and due date.
- [ ] Require at least one invoice line.
- [ ] Validate credit limit and customer AR status.
- [ ] Validate collection amount does not exceed outstanding balance unless allowed.
- [ ] Validate credit memo amount does not exceed eligible balance.

## Data, Audit, Seed, And Tests

- [ ] Seed current, overdue, partially paid, fully paid, credited, and blocked customer examples.
- [ ] Audit invoice issue, edit, collection, credit memo, write-off, status change, and export.
- [ ] Test aging calculation, balance calculation, credit block, partial collection, credit memo application, and direct route load.

## Done

- [ ] Credit sales can be tracked, collected, aged, and posted accurately.
