# FMS-TKT-006: Treasury Cash Program, Check Register, and Daily Cash Reports

## Status

Partial. Treasury bank account and bank transaction modules exist, but cash program, check register, and daily cash reporting are not complete.

## Mapped User Stories

- `FMS-TREAS-003`
- `FMS-TREAS-006`
- `FMS-DV-006`
- `FMS-DV-008`

## Suggested Routes

- `/accounting/treasury/cash-program`
- Keep `/accounting/treasury` as the hub.

## Suggested Structure

```txt
apps/web/app/(site)/accounting/treasury/cash-program/page.tsx
apps/web/features/treasury/components/cash-program-workbench.tsx
apps/web/features/treasury/components/check-register-workbench.tsx
packages/contracts/src/modules/v1/treasury-cash-program/treasury-cash-program.schema.ts
packages/contracts/src/modules/v1/treasury-cash-program/treasury-cash-program.contract.ts
apps/backend/src/modules/v1/treasury/cash-program/cash-program.module.ts
apps/backend/src/modules/v1/treasury/cash-program/cash-program.controller.ts
apps/backend/src/modules/v1/treasury/cash-program/cash-program.service.ts
packages/db/src/migrations/{timestamp}_add_treasury_cash_program_tables.sql
```

## Data Model Suggestion

- `cash_programs`
- `cash_program_lines`
- `daily_cash_reports`
- `check_register_entries`

## Acceptance Criteria

1. Treasurer can prepare cash program by period, fund, office, and planned disbursement.
2. Approved DVs and fund releases can be selected as cash requirements.
3. Check register shows issued, cancelled, replaced, stale, and cleared checks.
4. Daily cash report shows beginning balance, collections, deposits, payments, adjustments, and ending balance.

