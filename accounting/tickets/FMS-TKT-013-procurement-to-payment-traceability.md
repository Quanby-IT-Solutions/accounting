# FMS-TKT-013: Procurement-to-Payment Traceability Workbench

## Status

Partial. Source modules exist, but there is no single traceability view across PPMP, APP, PR, obligation, PO, delivery, acceptance, invoice, DV, payment, GL, and reports.

## Mapped User Stories

- `FMS-PROC-001`
- `FMS-PROC-002`
- `FMS-PROC-003`
- `FMS-PROC-004`
- `FMS-PROC-005`
- `FMS-PROC-006`

## Suggested Route

- `/accounting/procurement-traceability`

## Suggested Structure

```txt
apps/web/app/(site)/accounting/procurement-traceability/page.tsx
apps/web/features/procurement-traceability/api/use-procurement-traceability.ts
apps/web/features/procurement-traceability/components/procurement-traceability-workbench.tsx
apps/web/features/procurement-traceability/components/source-document-timeline.tsx
packages/contracts/src/modules/v1/procurement-traceability/procurement-traceability.schema.ts
packages/contracts/src/modules/v1/procurement-traceability/procurement-traceability.contract.ts
apps/backend/src/modules/v1/procurement-traceability/procurement-traceability.module.ts
apps/backend/src/modules/v1/procurement-traceability/procurement-traceability.controller.ts
apps/backend/src/modules/v1/procurement-traceability/procurement-traceability.service.ts
```

## Acceptance Criteria

1. User can search by PR, obligation, PO, delivery, invoice, DV, payment, or supplier reference.
2. Timeline shows linked documents from planning through payment.
3. Gaps or mismatches are flagged.
4. Auditor can open each source document in read-only mode.

