# Invoice table naming

The current physical tables are `sales_invoice`, `sales_invoice_line`,
`purchase_invoice`, and `purchase_invoice_line`. Existing TypeScript exports,
API names, foreign-key columns, document types, and explicit index/check names
remain stable. The initial naming cleanup removed the unused `ap_payments`
definition after verifying it was empty. The later consolidation of duplicate
AP/AR models is documented in [INVOICE_MODEL_RETIREMENT.md](INVOICE_MODEL_RETIREMENT.md);
it preserves original rows as immutable evidence rather than inventing canonical
transactions.

For an existing environment, prepare and test all code first, then stop old
application/worker processes for the name cutover. A physical rename immediately
breaks old SQL names. Review the four exact table renames and dependency catalog,
not a create-new/drop-old plan. Renames preserve OIDs, rows, foreign keys, index
attachments, sequence defaults, and trigger attachments.

The unmanaged invoice-number trigger requires one additional schema operation.
Obtain its exact reviewed definition from the built package:

```js
import { SALES_DOCUMENT_NUMBER_GUARD_SQL } from "./packages/db/dist/invoice-schema.js"
```

This constant contains only `CREATE OR REPLACE FUNCTION
public.protect_sales_document_number()`. Execute it inside the same bounded
maintenance transaction as the four `ALTER TABLE ... RENAME TO ...` operations.
It queries its trigger-owned relation through `TG_RELID::regclass` and binds
source values, so it works before and after the rename. It preserves the original
normalization, company/document scope, transaction advisory lock, and duplicate
error. Replacing the function preserves its OID and existing trigger attachment.
Do not replace the immutable `accounting_document_number_key` implementation or
rebuild source indexes as part of this naming change.

Within that maintenance transaction, lock all four old tables plus `ap_payments`,
confirm the obsolete table is still empty, install the reviewed function, perform
the four exact renames, and use `DROP TABLE ap_payments RESTRICT`. Abort on any
unexpected table, row, or dependency; use no `CASCADE`. Compare table/trigger OIDs,
source-row fingerprints, foreign keys, and unchanged active AP/AR rows before
commit. Verify duplicate-number rejection and application reads after cutover.
This is schema-only maintenance: no migration runner, seed, financial backfill,
or source-record modification is part of it. No new migration file is needed.

The installed Drizzle CLI's `--explain` previews SQL but still asks rename-choice
questions; choose each exact old-to-new table mapping. Choices are not persisted
to the later push. Its PostgreSQL push executes statements without an enclosing
transaction, so do not use it to split the atomic rename/function maintenance
described above. Reject unrelated schema drift. `--strict` is deprecated in this
installed version and `--force` skips loss prompts.

Historical migration files and snapshots are retained unchanged.
`adaptInvoiceTableSql` from `@repo/db/invoice-schema` maps their four exact old
identifiers when an explicit existing helper/repair command executes them on a
fresh current schema. It substitutes the canonical number guard at execution;
it leaves constraint/index names and document-type values unchanged. Bootstrap
expectations derive from the current Drizzle schema. These compatibility helpers
do not execute at application startup and are not part of the production naming
maintenance.
