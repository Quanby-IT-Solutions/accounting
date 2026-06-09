# FMS-TKT-012: Revenue Deposit, Official Receipt Reference, and Collection-to-Bank Reconciliation

## Status

Partial. Revenue collection exists, but OR reference, deposit linkage, and bank reconciliation depth need implementation.

## Mapped User Stories

- `FMS-REV-001`
- `FMS-REV-002`
- `FMS-REV-003`
- `FMS-REV-004`
- `FMS-REV-005`
- `FMS-REV-006`

## Suggested Routes

- Enhance `/lgu/fms/revenue-collection`
- Enhance `/accounting/billing-collections`

## Suggested Structure

```txt
apps/web/features/revenue-collections/components/deposit-linking-panel.tsx
apps/web/features/revenue-collections/components/or-reference-form.tsx
packages/contracts/src/modules/v1/revenue-deposits/revenue-deposits.schema.ts
packages/contracts/src/modules/v1/revenue-deposits/revenue-deposits.contract.ts
apps/backend/src/modules/v1/revenue-deposits/revenue-deposits.module.ts
apps/backend/src/modules/v1/revenue-deposits/revenue-deposits.controller.ts
apps/backend/src/modules/v1/revenue-deposits/revenue-deposits.service.ts
packages/db/src/migrations/{timestamp}_add_revenue_deposit_tables.sql
```

## Data Model Suggestion

- `official_receipt_sequences`
- `collection_receipts`
- `collection_deposits`
- `collection_deposit_lines`

## Acceptance Criteria

1. Collection records require OR or configured collection document reference.
2. Deposits can select posted collections and mark them deposited.
3. Collection reports reconcile posted collections, deposits, and bank transactions.
4. Refunds of cash advances and other receipts are classifiable.

