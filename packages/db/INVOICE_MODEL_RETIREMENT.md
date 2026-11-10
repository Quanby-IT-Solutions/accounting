# One active invoice model

Sales and receivables use `sales_invoice` / `sales_invoice_line` with
`sales_payments`. Purchases and payables use `purchase_invoice` /
`purchase_invoice_line` with `ap_vouchers`. The former `ap_invoices`,
`ap_invoice_lines`, `ar_invoices`, `ar_invoice_lines`, `ar_payments`, and
`ar_credit_memos` definitions and duplicate demo source fixtures are retired.
Historical migration files/snapshots remain unchanged. Do not run seeds or a
migration runner to perform this consolidation.
The six legacy tables may stay live with their rows. `drizzle.config.ts`
excludes them from schema push (`src/schema-push-filters.ts`), so `db:push` and
direct Drizzle push never modify or drop them. The `db:push` preflight allows
live legacy tables only when push excludes them and fails closed otherwise.
Remove them only with the reviewed retirement operation below.

Existing source rows cannot be converted automatically. Legacy AP statuses do
not establish payment dates, cash accounts, verified unpaid balances, historical
VAT treatment or tax bases. Legacy AR ownership may be unknown. Filing catalogs
such as VAT, EWT and OPT are separate from invoice VAT treatments: do not match
them by rate, name, or ID. The original filing account code is not permission to
post to that account. No new invoice, receipt, payable, payment, credit memo or
journal is created by retirement.

The generic `retired_accounting_records` archive stores source table/ID, exact
original PostgreSQL row JSON text, JSONB representation, SHA-256, proven nullable
company, provenance, database operator, reason and archive timestamp. The source
key is unique. Provenance includes exact tax catalog snapshots for classified
lines and the explicitly matched legacy journal-batch reference. Numeric ID
collisions do not establish source links. Existing journals/batches/books remain
unchanged. Unresolved companies stay null. Canonical accounting APIs never use
the archive as an invoice model. Access to unowned evidence must remain platform
only; any future owner view must scope to the proven company. There is no archive
mutation endpoint. UPDATE/DELETE and TRUNCATE of populated evidence are blocked;
identical archive retries retain their original attribution and timestamp.

Before deploying canonical code, review schema-only additive DDL for these
nullable columns; do not populate them by inference:

- `sales_invoice_line.filing_tax_type_id` (FK `tax_types`, delete restrict) and
  `filing_account_code` (text).
- `purchase_invoice_line.filing_tax_type_id` and `filing_account_code` with the
  same types and rule.
- `tax_computation_records.company_id` (FK `companies`, delete restrict) plus
  `tax_computation_company_period_idx(company_id,period)`. All existing unowned
  records stay null and are excluded from tenant computation APIs.

Use `RETIRED_ACCOUNTING_RECORDS_DDL` from `@repo/db/invoice-retirement` for the
reviewed archive table and immutable guards. Fresh explicit bootstrap installs
the guards via its existing custom-schema command; that compatibility preparation
does not archive or drop sources. Application startup never runs the helper.

The standalone command uses normal configured PostgreSQL/TLS settings and defaults
to an enforced read-only transaction. It does not invoke seeds or migrations:

```sh
pnpm --filter @repo/db retire:invoice-models --expected-database DATABASE_NAME
```

Save its output privately and review every count, source hash, provenance hash,
ownership result and dependency. The output contains metadata and catalog
snapshots, not invoice row payloads. A plan is tied to the exact six-table source
state and direct provenance; changed rows, owner links or tax catalog snapshots
invalidate it. First deploy canonical code and drain old processes using the
retired model before dropping their tables. While the old runtime is still live,
preserve evidence with the separately reviewed archive-only operation:

```sh
pnpm --filter @repo/db retire:invoice-models --expected-database DATABASE_NAME --archive-only --approved-plan /private/path/reviewed-plan.json
```

Archive-only uses the same source/provenance locks, immutable copy, hash checks,
and canonical fingerprint checks. It preserves all six live source tables and
their constraints and returns `status: "archived"`. The audit status is
`archive-awaiting-cutover`. Identical retries retain archive attribution/time and
add no duplicate audit event. Changed live records fail closed; an existing
snapshot is never overwritten even after generating a fresh review plan.

Only after the matching canonical runtime is verified and all older processes
are drained, invoke the reviewed archive-and-retire operation with that plan:

```sh
pnpm --filter @repo/db retire:invoice-models --expected-database DATABASE_NAME --apply --approved-plan /private/path/reviewed-plan.json
```

Apply uses one bounded transaction: verify target and reviewed source state,
lock all six source tables and relevant canonical/provenance tables, archive
exact rows without overwriting differing evidence, verify hashes, drop children
then headers with `RESTRICT`, and compare canonical/journal/batch/book/tax rows
and constraints before commit. Unexpected incoming foreign keys or other
dependencies abort; no `CASCADE` is used. All changes roll back on failure.
The ordinary audit event contains only table counts/hashes and zero financial
change/backfill indicators plus the operation status, never original business payloads. Ownership of tax
computations is not backfilled by this operation. Retrying after successful
retirement verifies archived hashes without creating another audit event.
`--archive-only` and `--apply` are mutually exclusive; each requires the expected
database and approved plan. Neither invokes a migration runner or seed.

Read-only inventory and exact source backups must remain private, outside Git.
No database host, connection URL, credential, client TIN or raw invoice payload
belongs in normal application logs or audit activity text.
