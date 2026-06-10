# Module Tasks: Treasury

Route: `/accounting/treasury`  
Source stories: `QBY-FIN-TR-001`, `QBY-FIN-TR-002`, `QBY-FIN-TR-003`, `QBY-FIN-TR-004`  
Priority: P1

## Scope

Maintain bank/cash accounts, record treasury transactions, import statements, and monitor release utilization.

## Tasks

- [ ] Build page-specific treasury dashboard/table, metrics, bank account detail, transaction list, and create/edit workflows.
- [ ] Support bank account code, bank name, masked account number, currency, opening balance, current balance, status, and notes.
- [ ] Support transaction types Deposit, Withdrawal, Transfer, Bank Charge, Interest, Fund Release, POS Deposit, AP Payment, AR Collection, and Adjustment.
- [ ] Import bank statement rows or manually enter statement lines.
- [ ] Link transactions to payments, AP vouchers, AR collections, POS deposits, and reconciliation.
- [ ] Track release budget, utilized amount, available amount, and utilization percentage where applicable.
- [ ] Prevent deleting posted or reconciled bank transactions.
- [ ] Post treasury transactions to bank/cash and offset accounts.
- [ ] Support reversal flow for mistakes.

## Validation

- [ ] Require bank account.
- [ ] Require transaction date.
- [ ] Require transaction type.
- [ ] Require positive amount.
- [ ] Validate transfer source and destination accounts differ.
- [ ] Validate statement import columns and duplicate reference handling.

## Data, Audit, Seed, And Tests

- [ ] Seed bank accounts, deposits, withdrawals, transfers, statement imports, fund releases, and reconciled transactions.
- [ ] Audit bank account changes, transaction create/edit/post/reverse, statement import, and release utilization changes.
- [ ] Test balance updates, transfer behavior, statement import validation, payment link, reconciliation lock, and direct route load.

## Done

- [ ] Cash and bank movements can be tracked from source transaction through reconciliation and books.
