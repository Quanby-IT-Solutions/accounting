# Module Tasks: Reconciliation

Route: `/accounting/reconciliation`  
Source stories: `QBY-FIN-REC-001`, `QBY-FIN-REC-002`, `QBY-FIN-REC-003`  
Priority: P1

## Scope

Match bank statement items against book transactions and resolve exceptions.

## Tasks

- [ ] Build page-specific reconciliation session table, metrics, status tabs, search, filters, matching workspace, and detail view.
- [ ] Support bank account, period, opening balance, statement balance, book balance, matched amount, unreconciled amount, variance, status, and notes.
- [ ] Import or manually enter bank statement items.
- [ ] Load book-side transactions from payments, treasury, AP, AR, billing, and POS deposits.
- [ ] Auto-match by date, amount, reference, and tolerance rules.
- [ ] Allow manual match, unmatch, and exception resolution.
- [ ] Add exception types Bank Charge, Interest, Duplicate, Timing Difference, Missing Book Entry, Missing Statement Entry, and Correction.
- [ ] Close reconciliation only when unresolved exceptions are cleared or approved.
- [ ] Lock matched items after close.

## Validation

- [ ] Require bank account.
- [ ] Require reconciliation period.
- [ ] Validate imported statement rows.
- [ ] Prevent duplicate open sessions for same bank account/period.
- [ ] Prevent close with unresolved blocking exceptions.
- [ ] Validate matched amounts balance within configured tolerance.

## Data, Audit, Seed, And Tests

- [ ] Seed open, in-review, closed, variance, and exception-heavy reconciliation sessions.
- [ ] Audit session create, import, auto-match, manual match, unmatch, exception resolution, close, reopen, and export.
- [ ] Test auto-match, manual match, duplicate session block, close blocking, close lock, and direct route load.

## Done

- [ ] Bank and book balances can be reconciled with a clear exception trail.
