# FMS-TKT-004: Disbursement Voucher and Payment Management

## Status

Missing standalone module. Disbursement voucher UI exists only as local state inside `/accounting/accounts-payable`.

## Mapped User Stories

- `FMS-DV-001`
- `FMS-DV-002`
- `FMS-DV-003`
- `FMS-DV-004`
- `FMS-DV-005`
- `FMS-DV-006`
- `FMS-DV-007`
- `FMS-DV-008`

## Suggested Route

- `/accounting/disbursement-vouchers`

## Suggested Structure

```txt
apps/web/app/(site)/accounting/disbursement-vouchers/page.tsx
apps/web/features/disbursement-vouchers/api/use-disbursement-vouchers.ts
apps/web/features/disbursement-vouchers/components/disbursement-voucher-workbench.tsx
apps/web/features/disbursement-vouchers/components/dv-form.tsx
apps/web/features/disbursement-vouchers/components/payment-form.tsx
apps/web/features/disbursement-vouchers/components/check-register-table.tsx
packages/contracts/src/modules/v1/disbursement-vouchers/disbursement-vouchers.schema.ts
packages/contracts/src/modules/v1/disbursement-vouchers/disbursement-vouchers.contract.ts
apps/backend/src/modules/v1/disbursement-vouchers/disbursement-vouchers.module.ts
apps/backend/src/modules/v1/disbursement-vouchers/disbursement-vouchers.controller.ts
apps/backend/src/modules/v1/disbursement-vouchers/disbursement-vouchers.service.ts
packages/db/src/migrations/{timestamp}_add_disbursement_voucher_tables.sql
```

## Data Model Suggestion

- `disbursement_vouchers`
- `disbursement_voucher_lines`
- `disbursement_voucher_deductions`
- `payment_releases`
- `check_register_entries`
- `payment_reversals`

## Acceptance Criteria

1. Accountant can create DV from obligation, AP invoice, payable, or allowed payment-without-obligation type.
2. System computes gross, deductions, withholdings, and net amount.
3. DV validation checks obligation balance, budget balance, and cash availability.
4. Treasurer can record check, cash, bank transfer, cancellation, replacement, and stale check actions.
5. Posted payment generates or queues accounting entries where configured.
6. Check register and report of checks issued are exportable.

