# FMS-TKT-015: Purchase Order Contract Control and Payment Ceiling Validation

## Status

Data-backed but needs contract ceiling and payment validation depth.

## Mapped User Stories

- `FMS-PROC-002`
- `FMS-PROC-003`
- `FMS-PROC-005`

## Suggested Route

- Enhance `/supply/purchase-order`

## Suggested Structure

```txt
apps/web/features/gam/supply-purchase-orders/components/contract-control-panel.tsx
apps/web/features/gam/supply-purchase-orders/components/payment-ceiling-indicator.tsx
packages/contracts/src/modules/v1/supply-purchase-orders/supply-purchase-orders.schema.ts
packages/contracts/src/modules/v1/supply-purchase-orders/supply-purchase-orders.contract.ts
apps/backend/src/modules/v1/procurement-ops/supply-purchase-orders/supply-purchase-orders.module.ts
apps/backend/src/modules/v1/procurement-ops/supply-purchase-orders/supply-purchase-orders.controller.ts
apps/backend/src/modules/v1/procurement-ops/supply-purchase-orders/supply-purchase-orders.service.ts
packages/db/src/migrations/{timestamp}_enhance_purchase_order_contract_controls.sql
```

## Acceptance Criteria

1. PO must link to approved PR and obligation where required.
2. PO amount cannot exceed approved obligation or contract ceiling without approved exception.
3. Supplier, procurement mode, expected delivery, contract amount, and source fund are required.
4. Downstream DV and invoice matching can consume PO ceiling and accepted delivery balances.

