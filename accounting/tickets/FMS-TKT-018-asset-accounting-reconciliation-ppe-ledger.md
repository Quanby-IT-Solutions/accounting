# FMS-TKT-018: Asset-to-Accounting Reconciliation and PPE Subsidiary Ledger

## Status

Partial. Asset modules exist, but accounting reconciliation and PPE subsidiary ledger linkage need implementation.

## Mapped User Stories

- `FMS-ASSET-001`
- `FMS-ASSET-009`
- `FMS-ASSET-010`
- `FMS-GAM-003`

## Suggested Routes

- `/accounting/property-reconciliation`
- Enhance `/asset/asset-lifecycle`

## Suggested Structure

```txt
apps/web/app/(site)/accounting/property-reconciliation/page.tsx
apps/web/features/assets/components/property-reconciliation-workbench.tsx
apps/web/features/assets/components/ppe-subsidiary-ledger.tsx
packages/contracts/src/modules/v1/property-reconciliation/property-reconciliation.schema.ts
packages/contracts/src/modules/v1/property-reconciliation/property-reconciliation.contract.ts
apps/backend/src/modules/v1/property-reconciliation/property-reconciliation.module.ts
apps/backend/src/modules/v1/property-reconciliation/property-reconciliation.controller.ts
apps/backend/src/modules/v1/property-reconciliation/property-reconciliation.service.ts
packages/db/src/migrations/{timestamp}_add_property_accounting_reconciliation.sql
```

## Data Model Suggestion

- `ppe_subsidiary_ledger_entries`
- `asset_accounting_mappings`
- `asset_reconciliation_sessions`
- `asset_reconciliation_items`

## Acceptance Criteria

1. PPE acquisitions can be matched to accounting entries and property records.
2. Depreciation updates accounting-facing accumulated depreciation and book value.
3. Reconciliation flags asset records without accounting entry and accounting entries without property record.
4. PPELC and asset audit trail can drill down to linked accounting source.

