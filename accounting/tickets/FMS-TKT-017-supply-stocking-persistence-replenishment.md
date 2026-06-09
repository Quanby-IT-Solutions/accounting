# FMS-TKT-017: Supply Stocking Persistence and Replenishment Workflow

## Status

Placeholder/mock. Current page uses empty mock data.

## Mapped User Stories

- `FMS-ASSET-003`
- `FMS-ASSET-004`
- `FMS-GAM-002`

## Suggested Route

- Enhance `/supply/supply-stocking`

## Suggested Structure

```txt
apps/web/features/supply-stocking/api/use-supply-stocking.ts
apps/web/features/supply-stocking/components/supply-stocking-workbench.tsx
apps/web/features/supply-stocking/components/replenishment-form.tsx
apps/web/features/supply-stocking/components/stock-movement-ledger.tsx
packages/contracts/src/modules/v1/supply-stocking/supply-stocking.schema.ts
packages/contracts/src/modules/v1/supply-stocking/supply-stocking.contract.ts
apps/backend/src/modules/v1/supply-stocking/supply-stocking.module.ts
apps/backend/src/modules/v1/supply-stocking/supply-stocking.controller.ts
apps/backend/src/modules/v1/supply-stocking/supply-stocking.service.ts
packages/db/src/migrations/{timestamp}_add_supply_stocking_tables.sql
```

## Data Model Suggestion

- `stocking_batches`
- `stock_movements`
- `replenishment_requests`
- `stocking_receipts`

## Acceptance Criteria

1. Stocking records persist after refresh.
2. Replenishment request links to item catalog, warehouse, fund, and source document.
3. Stock movement ledger updates running quantity and value.
4. RSMI and inventory count reports reconcile to stock movements.

