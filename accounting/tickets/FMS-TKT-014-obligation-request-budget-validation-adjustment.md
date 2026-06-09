# FMS-TKT-014: Obligation Request Budget Validation and Adjustment Workflow

## Status

Data-backed, but budget certification, obligation registry posting, adjustment, cancellation, and reversal controls are shallow.

## Mapped User Stories

- `FMS-OBL-001`
- `FMS-OBL-002`
- `FMS-OBL-003`
- `FMS-OBL-004`
- `FMS-OBL-005`
- `FMS-OBL-006`

## Suggested Routes

- Enhance `/enduser/obligation-requests`
- Add finance view `/lgu/fms/obligation-requests`

## Suggested Structure

```txt
apps/web/app/(site)/lgu/fms/obligation-requests/page.tsx
apps/web/features/gam/obligation-requests/components/budget-certification-panel.tsx
apps/web/features/gam/obligation-requests/components/obligation-adjustment-modal.tsx
packages/contracts/src/modules/v1/obligation-requests/obligation-requests.schema.ts
packages/contracts/src/modules/v1/obligation-requests/obligation-requests.contract.ts
apps/backend/src/modules/v1/procurement-ops/obligation-requests/obligation-requests.module.ts
apps/backend/src/modules/v1/procurement-ops/obligation-requests/obligation-requests.controller.ts
apps/backend/src/modules/v1/procurement-ops/obligation-requests/obligation-requests.service.ts
packages/db/src/migrations/{timestamp}_enhance_obligation_request_controls.sql
```

## Acceptance Criteria

1. Obligation request validates available allotment before approval.
2. Budget officer can certify availability.
3. Approved obligation posts to obligation registry.
4. Adjustment, cancellation, and reversal require approval and preserve original record.
5. Obligation trace view shows budget, PR, attachments, approvals, and balance impact.

