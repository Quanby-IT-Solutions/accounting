# FMS-TKT-009: Chart of Accounts Object/Fund/Responsibility Mapping and Historical Code Audit

## Status

Partial. Chart of accounts exists, but object code, fund source, responsibility center, and statement line mapping need deeper implementation.

## Mapped User Stories

- `FMS-COA-001`
- `FMS-COA-002`
- `FMS-COA-003`
- `FMS-COA-004`
- `FMS-COA-005`

## Suggested Route

- `/accounting/chart-of-accounts/mapping`

## Suggested Structure

```txt
apps/web/app/(site)/accounting/chart-of-accounts/mapping/page.tsx
apps/web/features/chart-of-accounts/components/account-mapping-workbench.tsx
packages/contracts/src/modules/v1/account-mappings/account-mappings.schema.ts
packages/contracts/src/modules/v1/account-mappings/account-mappings.contract.ts
apps/backend/src/modules/v1/account-mappings/account-mappings.module.ts
apps/backend/src/modules/v1/account-mappings/account-mappings.controller.ts
apps/backend/src/modules/v1/account-mappings/account-mappings.service.ts
packages/db/src/migrations/{timestamp}_add_account_mapping_tables.sql
```

## Data Model Suggestion

- `object_codes`
- `account_object_mappings`
- `account_fund_mappings`
- `account_responsibility_mappings`
- `account_change_history`

## Acceptance Criteria

1. Accountant can map accounts to object codes, fund sources, responsibility centers, and statement lines.
2. Inactive or invalid codes cannot be selected on new budget or transaction records.
3. Code changes preserve old values, new values, user, timestamp, and remarks.

