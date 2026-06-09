# FMS-TKT-010: Accounts Payable Persistence, Invoice Matching, Discrepancy Resolution, and Payment Readiness

## Status

UI exists but currently uses local state in `/accounting/accounts-payable`; contracts/backend exist and should be wired into the page.

## Mapped User Stories

- `FMS-AP-001`
- `FMS-AP-002`
- `FMS-AP-003`
- `FMS-AP-004`
- `FMS-AP-005`
- `FMS-AP-006`

## Suggested Route

- Enhance `/accounting/accounts-payable`

## Suggested Structure

```txt
apps/web/features/accounts-payable/api/use-accounts-payable.ts
apps/web/app/(site)/accounting/accounts-payable/components/ap-workbench.tsx
apps/web/app/(site)/accounting/accounts-payable/components/invoice-match-table.tsx
apps/web/app/(site)/accounting/accounts-payable/components/discrepancy-resolution-panel.tsx
packages/contracts/src/modules/v1/accounts-payable/accounts-payable.schema.ts
packages/contracts/src/modules/v1/accounts-payable/accounts-payable.contract.ts
apps/backend/src/modules/v1/accounts-payable/accounts-payable.module.ts
apps/backend/src/modules/v1/accounts-payable/accounts-payable.controller.ts
apps/backend/src/modules/v1/accounts-payable/accounts-payable.service.ts
packages/db/src/migrations/{timestamp}_enhance_accounts_payable_tables.sql
```

## Data Model Suggestion

- `ap_supplier_invoices`
- `ap_invoice_lines`
- `ap_invoice_matches`
- `ap_discrepancy_notes`
- `ap_payment_readiness`

## Acceptance Criteria

1. AP records persist after page refresh.
2. Invoice matching compares PO, delivery/acceptance, invoice amount, quantity, and payee.
3. Discrepancy records can be assigned, resolved, and reviewed.
4. Approved payables can be marked payment-ready and selected by DV module.
5. Payable aging report is generated from persisted records.

