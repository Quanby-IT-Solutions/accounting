# FMS-TKT-005: Cash Advance, Liquidation, and Petty Cash

## Status

Missing module.

## Mapped User Stories

- `FMS-CA-001`
- `FMS-CA-002`
- `FMS-CA-003`
- `FMS-CA-004`
- `FMS-CA-005`
- `FMS-CA-006`
- `FMS-CA-007`
- `FMS-CA-008`

## Suggested Route

- `/accounting/cash-advances`

## Suggested Structure

```txt
apps/web/app/(site)/accounting/cash-advances/page.tsx
apps/web/features/cash-advances/api/use-cash-advances.ts
apps/web/features/cash-advances/components/cash-advance-workbench.tsx
apps/web/features/cash-advances/components/cash-advance-request-form.tsx
apps/web/features/cash-advances/components/liquidation-form.tsx
apps/web/features/cash-advances/components/petty-cash-form.tsx
packages/contracts/src/modules/v1/cash-advances/cash-advances.schema.ts
packages/contracts/src/modules/v1/cash-advances/cash-advances.contract.ts
apps/backend/src/modules/v1/cash-advances/cash-advances.module.ts
apps/backend/src/modules/v1/cash-advances/cash-advances.controller.ts
apps/backend/src/modules/v1/cash-advances/cash-advances.service.ts
packages/db/src/migrations/{timestamp}_add_cash_advance_tables.sql
```

## Data Model Suggestion

- `cash_advance_requests`
- `cash_advance_releases`
- `cash_advance_liquidations`
- `cash_advance_liquidation_lines`
- `petty_cash_funds`
- `petty_cash_replenishments`

## Acceptance Criteria

1. Accountable officer can request cash advance by purpose, fund, PPA, object code, amount, and due date.
2. System blocks or flags additional cash advance when prior advance is unliquidated according to policy.
3. Treasurer can release approved cash advance and record payment details.
4. Accountable officer can submit liquidation with expenses, attachments, refunds, or reimbursement claim.
5. Accountant can approve, return, partially accept, or disallow liquidation lines.
6. Aging report groups advances by accountable officer, due date, status, and days outstanding.
7. Petty cash establishment, replenishment, liquidation, and closure are supported.

