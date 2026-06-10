# Module Tasks: Trial Balance

Route: `/accounting/trial-balance`  
Source stories: `QBY-BOOK-TB-001`, `QBY-BOOK-TB-002`, `QBY-BOOK-TB-003`  
Priority: P1

## Scope

Generate account-level debit and credit balances by period and expose variances.

## Tasks

- [ ] Build page-specific trial balance generator, metrics, period selector, results table, variance state, drill-down links, and export controls.
- [ ] Generate balances from posted journal entries only.
- [ ] Show account code, account name, beginning balance, period debit, period credit, ending debit, ending credit, and variance.
- [ ] Validate total debits equal total credits.
- [ ] Provide drill-down to general ledger by account/period.
- [ ] Highlight imbalance and blocked financial statement approval if variance exists.
- [ ] Support export to CSV/PDF where app patterns support it.
- [ ] Support review annotations.

## Validation

- [ ] Require accounting period.
- [ ] Validate period exists.
- [ ] Validate closed period status if generating official report.
- [ ] Validate posted-only source rule.
- [ ] Block approval/export-as-final when totals do not balance.

## Data, Audit, Seed, And Tests

- [ ] Seed balanced and variance-review sample periods.
- [ ] Audit generation, review annotation, export, and variance detection.
- [ ] Test period generation, debit/credit equality, variance flag, ledger drill-down, export, and direct route load.

## Done

- [ ] Trial balance proves whether books balance for the selected period.
