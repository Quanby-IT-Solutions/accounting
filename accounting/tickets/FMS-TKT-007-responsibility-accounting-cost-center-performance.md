# FMS-TKT-007: Responsibility Accounting and Cost Center Performance

## Status

Missing standalone module.

## Mapped User Stories

- `FMS-RESP-001`
- `FMS-RESP-002`
- `FMS-RESP-003`
- `FMS-RESP-004`
- `FMS-RESP-005`

## Suggested Route

- `/accounting/responsibility-accounting`

## Suggested Structure

```txt
apps/web/app/(site)/accounting/responsibility-accounting/page.tsx
apps/web/features/responsibility-accounting/api/use-responsibility-accounting.ts
apps/web/features/responsibility-accounting/components/responsibility-accounting-workbench.tsx
apps/web/features/responsibility-accounting/components/responsibility-center-form.tsx
apps/web/features/responsibility-accounting/components/budget-vs-actual-table.tsx
packages/contracts/src/modules/v1/responsibility-accounting/responsibility-accounting.schema.ts
packages/contracts/src/modules/v1/responsibility-accounting/responsibility-accounting.contract.ts
apps/backend/src/modules/v1/responsibility-accounting/responsibility-accounting.module.ts
apps/backend/src/modules/v1/responsibility-accounting/responsibility-accounting.controller.ts
apps/backend/src/modules/v1/responsibility-accounting/responsibility-accounting.service.ts
packages/db/src/migrations/{timestamp}_add_responsibility_accounting_tables.sql
```

## Data Model Suggestion

- `responsibility_centers`
- `responsibility_center_assignments`
- `responsibility_cost_snapshots`
- `responsibility_budget_actuals`

## Acceptance Criteria

1. Admin can create responsibility centers and assign offices, users, and managers.
2. Budget and transaction records can be charged to a responsibility center.
3. Reports show revenue, expense, budget, obligation, disbursement, balance, variance, and utilization rate by center.
4. Department head can view only assigned responsibility center data unless granted wider access.

