# FMS-TKT-020: Data Migration, Import/Export, Backup, Restore, and Integration Evidence Workbench

## Status

Partial. Integration capabilities exist, but operational data-migration and recovery evidence workflows are not complete.

## Mapped User Stories

- `FMS-INT-001`
- `FMS-INT-002`
- `FMS-INT-003`
- `FMS-INT-004`
- `FMS-INT-005`
- `FMS-INT-006`
- `FMS-INT-007`

## Suggested Route

- `/superadmin/data-operations`

## Suggested Structure

```txt
apps/web/app/(site)/superadmin/data-operations/page.tsx
apps/web/features/data-operations/api/use-data-operations.ts
apps/web/features/data-operations/components/import-template-workbench.tsx
apps/web/features/data-operations/components/migration-run-workbench.tsx
apps/web/features/data-operations/components/backup-restore-workbench.tsx
packages/contracts/src/modules/v1/data-operations/data-operations.schema.ts
packages/contracts/src/modules/v1/data-operations/data-operations.contract.ts
apps/backend/src/modules/v1/data-operations/data-operations.module.ts
apps/backend/src/modules/v1/data-operations/data-operations.controller.ts
apps/backend/src/modules/v1/data-operations/data-operations.service.ts
packages/db/src/migrations/{timestamp}_add_data_operations_tables.sql
```

## Data Model Suggestion

- `data_import_templates`
- `data_import_runs`
- `data_import_errors`
- `migration_reconciliation_runs`
- `backup_jobs`
- `restore_tests`
- `integration_connection_tests`

## Acceptance Criteria

1. Admin can download import templates for chart of accounts, funds, offices, suppliers, payees, opening balances, cash advances, and property records.
2. Import runs validate required fields and show error rows.
3. Migration reconciliation can be marked as signed off.
4. Backup jobs and restore tests record status, timestamp, location, dataset, result, and operator.
5. Import, export, backup, restore, and integration tests appear in audit logs.

