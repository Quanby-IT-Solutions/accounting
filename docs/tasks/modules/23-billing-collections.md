# Module Tasks: Billing and Collections

Route: `/accounting/billing-collections`  
Source stories: `QBY-FIN-BC-001`, `QBY-FIN-BC-002`, `QBY-FIN-BC-003`  
Priority: P1

## Scope

Create billings, record collections, monitor overdue bills, and connect collections to payments/books.

## Tasks

- [ ] Build page-specific billing table, metrics, status tabs, search, filters, detail view, and create/edit workflows.
- [ ] Support bill number, customer, billing period, bill date, due date, line items, tax, charges, total, collected amount, balance, collection status, and notes.
- [ ] Create bills with multiple line items and tax treatment.
- [ ] Record full and partial collections against bills.
- [ ] Track overdue bills and follow-up status.
- [ ] Link collections to payment records and bank/treasury transactions.
- [ ] Post bill and collection effects to ledger.
- [ ] Prevent ordinary edits after collection; require adjustment flow.
- [ ] Support cancellation only before collection/posting unless reversal flow exists.

## Validation

- [ ] Require customer.
- [ ] Require billing period.
- [ ] Require due date.
- [ ] Require at least one billing line.
- [ ] Validate line amounts and tax values.
- [ ] Validate collection amount does not exceed bill balance.

## Data, Audit, Seed, And Tests

- [ ] Seed draft, issued, partially collected, overdue, fully collected, and adjusted bill examples.
- [ ] Audit bill create, issue, edit, collect, adjust, cancel, post, and export.
- [ ] Test line totals, partial collection, overdue status, blocked edit after collection, ledger posting, and direct route load.

## Done

- [ ] Billing records can be issued, collected, monitored, and reconciled.
