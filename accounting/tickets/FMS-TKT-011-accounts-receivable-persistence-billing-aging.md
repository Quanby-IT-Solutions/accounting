# FMS-TKT-011: Accounts Receivable Persistence, Billing, Payment Application, Credit Memo, and Aging

## Status

UI exists but currently uses local state in `/accounting/accounts-receivable`; contracts/backend exist and should be wired into the page.

## Mapped User Stories

- `FMS-AR-001`
- `FMS-AR-002`
- `FMS-AR-003`
- `FMS-AR-004`
- `FMS-AR-005`
- `FMS-AR-006`

## Suggested Route

- Enhance `/accounting/accounts-receivable`

## Suggested Structure

```txt
apps/web/features/accounts-receivable/api/use-accounts-receivable.ts
apps/web/app/(site)/accounting/accounts-receivable/components/accounts-receivable-workbench.tsx
apps/web/app/(site)/accounting/accounts-receivable/components/payment-application-panel.tsx
apps/web/app/(site)/accounting/accounts-receivable/components/ar-aging-report.tsx
packages/contracts/src/modules/v1/accounts-receivable/accounts-receivable.schema.ts
packages/contracts/src/modules/v1/accounts-receivable/accounts-receivable.contract.ts
apps/backend/src/modules/v1/accounts-receivable/accounts-receivable.module.ts
apps/backend/src/modules/v1/accounts-receivable/accounts-receivable.controller.ts
apps/backend/src/modules/v1/accounts-receivable/accounts-receivable.service.ts
packages/db/src/migrations/{timestamp}_enhance_accounts_receivable_tables.sql
```

## Data Model Suggestion

- `ar_invoices`
- `ar_invoice_lines`
- `ar_payments`
- `ar_credit_memos`
- `ar_aging_snapshots`

## Acceptance Criteria

1. AR invoices, payments, credit memos, and overdue records persist after page refresh.
2. Payments apply to receivable balances.
3. Credit memo approval changes receivable balance and logs audit trail.
4. AR aging groups records by payer, due date, source, status, and aging bucket.
5. Revenue collection and GL links are visible.

