# Module Tasks: General Ledger

Route: `/accounting/general-ledger`  
Source stories: `QBY-BOOK-GL-001`, `QBY-BOOK-GL-002`, `QBY-BOOK-GL-003`  
Priority: P0

## Scope

Show account activity, running balances, and subsidiary traces from posted journals.

## Tasks

- [ ] Build page-specific ledger table, metrics, account summary, filters, detail view, and export controls.
- [ ] Support filters for account, period, date range, source module, branch, terminal, customer, supplier, and status.
- [ ] Show beginning balance, debit, credit, ending balance, and running balance.
- [ ] Link ledger lines to journal entry and source document.
- [ ] Add subsidiary views for AR, AP, inventory, bank, customer, supplier, and terminal where data supports it.
- [ ] Prevent direct editing of ledger lines.
- [ ] Support export for selected filters.
- [ ] Show empty state for accounts with no activity.
- [ ] Show imbalance warning if ledger source data is inconsistent.

## Validation

- [ ] Require selected period or date range for large queries.
- [ ] Validate account exists when filtering by account.
- [ ] Validate only posted journals are included.
- [ ] Validate running balance direction follows account normal balance.

## Data, Audit, Seed, And Tests

- [ ] Seed ledger activity across sales, payments, AP, AR, treasury, and journals.
- [ ] Audit ledger export and review annotations.
- [ ] Test running balance, account filter, period filter, source drill-down, no-direct-edit behavior, export, and direct route load.

## Done

- [ ] Posted journal activity is visible by account with reliable balances and source trace.
