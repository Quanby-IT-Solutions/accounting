# FMS-TKT-001: Budget Call, Submission Calendar, and Performance-Informed Budget Fields

## Status

Partial. Budget proposal module exists, but budget call, submission calendar, versioned submissions, and performance-informed fields are not fully implemented.

## Mapped User Stories

- `FMS-BUDPREP-001`
- `FMS-BUDPREP-003`
- `FMS-BUDPREP-007`
- `FMS-BUDPREP-008`
- `FMS-BUDPREP-009`

## Suggested Routes

- Enhance `/lgu/fms/budget-planning-preparation`
- Enhance `/lgu/fms/budget-proposals`

## Suggested Structure

```txt
apps/web/features/budget-planning/api/use-budget-call.ts
apps/web/features/budget-planning/components/budget-call-workbench.tsx
apps/web/features/budget-planning/components/proposal-submission-calendar.tsx
apps/web/features/budget-planning/components/performance-target-fields.tsx
packages/contracts/src/modules/v1/budget-call/budget-call.schema.ts
packages/contracts/src/modules/v1/budget-call/budget-call.contract.ts
apps/backend/src/modules/v1/budget-call/budget-call.module.ts
apps/backend/src/modules/v1/budget-call/budget-call.controller.ts
apps/backend/src/modules/v1/budget-call/budget-call.service.ts
packages/db/src/migrations/{timestamp}_add_budget_call_tables.sql
```

## Data Model Suggestion

- `budget_calls`
- `budget_call_departments`
- `budget_proposal_versions`
- `budget_performance_targets`
- `budget_planning_links`

## Acceptance Criteria

1. Budget officer can create and publish a budget call with fiscal year, start date, deadline, instructions, and required fields.
2. Departments can submit only during the active submission window unless allowed by override.
3. Budget proposals can capture output, target, indicator, expected result, AIP, PPMP, and APP references.
4. Returned and revised proposals preserve version history.
5. All submission, return, revision, and approval actions are logged.

