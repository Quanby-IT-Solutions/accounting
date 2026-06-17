# Module Tasks: Chart of Accounts

Route: `/accounting/chart-of-accounts`  
Source stories: `QBY-SETUP-COA-001`, `QBY-SETUP-COA-002`, `QBY-SETUP-COA-003`  
Priority: P0

## Scope

Maintain the posting accounts required by POS, tax, inventory, finance, and books.

## Tasks

- [ ] Build page-specific chart list, account tree/grouping if needed, metrics, status tabs, search, filters, detail view, and create/edit modal.
- [ ] Support account code, account name, account class, normal balance, parent account, posting use, tax mapping, active flag, system-required flag, and notes.
- [ ] Add account classes Asset, Liability, Equity, Revenue, and Expense.
- [ ] Add normal balance values Debit and Credit.
- [ ] Support active/inactive/archive states without deleting historical accounts.
- [ ] Add required system account checklist for sales and accounting setup.
- [ ] Make active posting accounts available to tax configuration, products/services, sales posting, AP, AR, billing, treasury, and journals.
- [ ] Prevent deactivation of accounts used by active setup mappings or posted transactions.
- [ ] Show setup progress based on required system account coverage.

## Required System Accounts

- [ ] Cash on hand.
- [ ] Bank/cash clearing.
- [ ] Accounts receivable.
- [ ] Accounts payable.
- [ ] Sales revenue.
- [ ] Output VAT.
- [ ] Inventory.
- [ ] Cost of goods sold.
- [ ] Sales discounts.
- [ ] Refunds/returns.
- [ ] Retained earnings or equity close account.

## Data, Audit, Seed, And Tests

E2E spec: `apps/web/e2e/06-chart-of-accounts.spec.ts`

- [ ] Confirm schema supports account class, normal balance, active flag, and required account mappings.
- [ ] Seed a complete chart of accounts for POS + accounting.
- [ ] Audit create, edit, activate, deactivate, archive, restore, and required mapping changes.
- [ ] Test duplicate account code, required fields, required account checklist, blocked deactivation, and direct route load.

## Done

- [ ] Every downstream posting flow can resolve a valid account mapping.
