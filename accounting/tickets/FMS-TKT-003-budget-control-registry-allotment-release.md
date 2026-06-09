# FMS-TKT-003: Budget Control Registry, Allotment Release, Savings, Augmentation, and Restricted Fund Controls

## Status

Partial. Budget allocation exists, but registry-level controls and allotment, savings, augmentation, and restricted-fund rules are not complete.

## Mapped User Stories

- `FMS-BUDCTRL-001`
- `FMS-BUDCTRL-002`
- `FMS-BUDCTRL-003`
- `FMS-BUDCTRL-004`
- `FMS-BUDCTRL-005`
- `FMS-BUDCTRL-006`
- `FMS-BUDCTRL-007`

## Suggested Route

- `/lgu/fms/budget-control-registry`

## Suggested Structure

```txt
apps/web/app/(site)/lgu/fms/budget-control-registry/page.tsx
apps/web/features/budget-control/api/use-budget-control.ts
apps/web/features/budget-control/components/budget-control-workbench.tsx
apps/web/features/budget-control/components/allotment-release-form.tsx
apps/web/features/budget-control/components/raod-registry-table.tsx
packages/contracts/src/modules/v1/budget-control/budget-control.schema.ts
packages/contracts/src/modules/v1/budget-control/budget-control.contract.ts
apps/backend/src/modules/v1/finance-core/budget-control/budget-control.module.ts
apps/backend/src/modules/v1/finance-core/budget-control/budget-control.controller.ts
apps/backend/src/modules/v1/finance-core/budget-control/budget-control.service.ts
packages/db/src/migrations/{timestamp}_add_budget_control_tables.sql
```

## Data Model Suggestion

- `budget_control_balances`
- `allotment_releases`
- `allotment_release_lines`
- `budget_control_transactions`
- `restricted_fund_rules`
- `savings_augmentation_actions`

## Acceptance Criteria

1. System computes appropriation, allotment, obligation, disbursement, and remaining balance by fiscal year, fund, office, PPA, expense class, and object code.
2. Allotment releases reduce available allocation and update registry balances.
3. Obligation and DV submissions validate against available budget and allotment.
4. Restricted funds allow only configured PPAs, object codes, and transaction types.
5. RAOD-style registry exports reconcile to source records.

