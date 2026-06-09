# FMS-TKT-019: Cash Advance and Audit Exception Reporting Pack

## Status

Missing report pack.

## Mapped User Stories

- `FMS-CA-007`
- `FMS-RPT-004`
- `FMS-GAM-006`
- `FMS-WF-006`

## Suggested Routes

- `/reports/cash-advance-aging`
- `/reports/audit-exceptions`

## Suggested Structure

```txt
apps/web/app/(site)/reports/cash-advance-aging/page.tsx
apps/web/app/(site)/reports/audit-exceptions/page.tsx
apps/web/features/reporting/components/cash-advance-aging-report.tsx
apps/web/features/reporting/components/audit-exceptions-report.tsx
packages/contracts/src/modules/v1/audit-exception-reports/audit-exception-reports.schema.ts
packages/contracts/src/modules/v1/audit-exception-reports/audit-exception-reports.contract.ts
apps/backend/src/modules/v1/audit-exception-reports/audit-exception-reports.module.ts
apps/backend/src/modules/v1/audit-exception-reports/audit-exception-reports.controller.ts
apps/backend/src/modules/v1/audit-exception-reports/audit-exception-reports.service.ts
```

## Acceptance Criteria

1. Cash advance aging report groups records by accountable officer, due date, status, and days outstanding.
2. Audit exception report includes returned, rejected, reversed, cancelled, overdue, over-budget, unmatched, and unresolved items.
3. Each report line links to source transaction and workflow history.
4. Export actions are logged.

