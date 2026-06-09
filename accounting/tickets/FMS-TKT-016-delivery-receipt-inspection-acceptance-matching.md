# FMS-TKT-016: Delivery Receipt, Inspection, and Acceptance Matching for Payment

## Status

Data-backed but needs deeper matching with PO, accepted quantity/amount, and DV/AP eligibility.

## Mapped User Stories

- `FMS-PROC-004`
- `FMS-PROC-005`
- `FMS-ASSET-001`

## Suggested Routes

- Enhance `/supply/delivery-receipts`
- Enhance `/inspection/receipt-approval`

## Suggested Structure

```txt
apps/web/features/gam/delivery-receipts/components/acceptance-matching-panel.tsx
apps/web/features/gam/inspection-and-acceptance-reports/components/payment-eligibility-panel.tsx
packages/contracts/src/modules/v1/delivery-receipts/delivery-receipts.schema.ts
packages/contracts/src/modules/v1/delivery-receipts/delivery-receipts.contract.ts
packages/contracts/src/modules/v1/inspection-and-acceptance-reports/inspection-and-acceptance-reports.schema.ts
packages/contracts/src/modules/v1/inspection-and-acceptance-reports/inspection-and-acceptance-reports.contract.ts
apps/backend/src/modules/v1/procurement-ops/delivery-receipts/delivery-receipts.service.ts
apps/backend/src/modules/v1/gam-documents/inspection-and-acceptance-reports/inspection-and-acceptance-reports.service.ts
packages/db/src/migrations/{timestamp}_enhance_delivery_acceptance_matching.sql
```

## Acceptance Criteria

1. Delivery receipt links to PO line items.
2. Inspection officer records accepted/rejected quantity, condition, and recommendation.
3. Accepted quantities and amounts become eligible for AP/DV matching.
4. Asset acquisition can be created from accepted PPE deliveries.

