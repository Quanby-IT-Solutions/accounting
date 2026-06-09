# FMS-TKT-002: Budget Authorization, Review, Enactment, Veto, Override, and Reenacted Budget

## Status

Missing standalone module.

## Mapped User Stories

- `FMS-BUDREV-001`
- `FMS-BUDREV-002`
- `FMS-BUDREV-003`
- `FMS-BUDREV-004`
- `FMS-BUDREV-005`
- `FMS-BUDREV-006`

## Suggested Route

- `/lgu/fms/budget-authorization-review`

## Suggested Structure

```txt
apps/web/app/(site)/lgu/fms/budget-authorization-review/page.tsx
apps/web/features/budget-authorization/api/use-budget-authorization.ts
apps/web/features/budget-authorization/components/budget-authorization-workbench.tsx
apps/web/features/budget-authorization/components/ordinance-form.tsx
apps/web/features/budget-authorization/components/budget-version-compare.tsx
packages/contracts/src/modules/v1/budget-authorization/budget-authorization.schema.ts
packages/contracts/src/modules/v1/budget-authorization/budget-authorization.contract.ts
apps/backend/src/modules/v1/finance-core/budget-authorization/budget-authorization.module.ts
apps/backend/src/modules/v1/finance-core/budget-authorization/budget-authorization.controller.ts
apps/backend/src/modules/v1/finance-core/budget-authorization/budget-authorization.service.ts
packages/db/src/migrations/{timestamp}_add_budget_authorization_tables.sql
```

## Data Model Suggestion

- `budget_ordinances`
- `budget_ordinance_line_items`
- `budget_review_actions`
- `budget_authorization_versions`
- `budget_veto_actions`
- `reenacted_budget_records`

## Acceptance Criteria

1. Budget officer can encode annual and supplemental appropriation ordinances.
2. Reviewer can compare proposed, authorized, reviewed, and executable budget versions.
3. Approver can approve, veto, override, or mark reenacted budget status with remarks.
4. Review period, review result, attachment, and action history are visible.
5. Approved executable budget becomes the basis for allocation and control.

