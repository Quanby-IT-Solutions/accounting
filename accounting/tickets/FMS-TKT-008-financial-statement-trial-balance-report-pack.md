# FMS-TKT-008: Financial Statement, Trial Balance, and Statement Mapping Report Pack

## Status

Partial. General Ledger exists, but statement mapping and report pack are not yet a dedicated module.

## Mapped User Stories

- `FMS-GL-005`
- `FMS-GL-008`
- `FMS-RPT-003`

## Suggested Route

- `/accounting/financial-statements`

## Suggested Structure

```txt
apps/web/app/(site)/accounting/financial-statements/page.tsx
apps/web/features/financial-statements/api/use-financial-statements.ts
apps/web/features/financial-statements/components/financial-statements-workbench.tsx
apps/web/features/financial-statements/components/trial-balance-report.tsx
apps/web/features/financial-statements/components/statement-mapping-table.tsx
packages/contracts/src/modules/v1/financial-statements/financial-statements.schema.ts
packages/contracts/src/modules/v1/financial-statements/financial-statements.contract.ts
apps/backend/src/modules/v1/financial-statements/financial-statements.module.ts
apps/backend/src/modules/v1/financial-statements/financial-statements.controller.ts
apps/backend/src/modules/v1/financial-statements/financial-statements.service.ts
packages/db/src/migrations/{timestamp}_add_financial_statement_mapping_tables.sql
```

## Data Model Suggestion

- `financial_statement_templates`
- `financial_statement_lines`
- `financial_statement_account_mappings`
- `generated_financial_statement_runs`

## Acceptance Criteria

1. Accountant can generate trial balance by fiscal year, period, fund, and account class.
2. Statement lines map to chart of accounts and produce statement totals.
3. Reports include drill-down to GL source entries.
4. Exports are available in PDF, Excel, and CSV.

