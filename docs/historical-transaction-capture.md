# Historical transaction capture

Historical capture preserves source evidence without issuing a new tax invoice or
assuming that an old amount remains unpaid. This document describes the implemented
workflow and rollout requirements; it does not establish deployment status.

## Storage tables

The current invoice tables are `sales_invoice`, `sales_invoice_line`,
`purchase_invoice`, and `purchase_invoice_line`. Application exports and API routes
retain their existing names. Table renames preserve IDs, records, foreign keys,
document references, archives and posted accounting history.

Accounts Receivable is a read-only view of `sales_invoice`, its actual collections
in `sales_payments`, and posted adjustments. It does not maintain a second invoice,
payment or credit-memo register. Tax Management uses the canonical issued sales
and posted purchase lines; filing classification changes metadata without changing
invoice amounts or posting a transaction. Current supplier payments use
`ap_vouchers`; the unused, empty `ap_payments` table is retired.

The separate legacy AP/AR invoice families are no longer runtime sources. Their
separately reviewed retirement preserves exact original rows and ownership evidence
in the immutable `retired_accounting_records` archive. The archive does not become
an invoice, receivable, tax or payment source and has no mutation endpoint. See
[Invoice model retirement](../packages/db/INVOICE_MODEL_RETIREMENT.md) for its
inspection, rollout and explicit archive-and-retire procedure. Historical capture
and application startup do not run that operation or infer financial transactions
from archived records.

## Sales records and evidence

In **Sales Invoice → Historical Record**, choose the evidence actually available:

- **Client ledger extract:** enter the source customer name, literal description,
  aggregate face amount, source record date, and workbook/sheet/cell reference.
  A supplied OR/invoice reference is preserved literally as a source document
  reference. The original document type, invoice issue date, itemization and
  settlement remain unconfirmed. One aggregate record uses internal quantity `1`
  and unit `source record`; these are not verified physical quantities or prices.
- **Original invoice:** preserve its original number, date and actual itemization.
  Saving still creates an unconfirmed historical draft. Original evidence and
  outstanding-receivable facts require separate review before posting is allowed.
  The current UI saves drafts; it does not provide a sales historical-confirmation
  workflow.

Keep unknown TINs, addresses and original numbers blank. Historical customer
snapshots do not require creating a directory customer. Capture the seller's tax
registration and any recorded VAT from the source, rather than today's company
profile or tax rates. NON-VAT alone does not establish percentage-tax applicability
or an 8% election. A missing VAT amount remains unconfirmed.

Historical sales saves do not allocate the current document series, post journals
or books, record cash, or create a reconstructed invoice PDF. Face amounts remain
visible, while settlement and balance are shown as unconfirmed and excluded from
sales/outstanding financial summaries. Collections are blocked until original
invoice and outstanding-receivable facts are confirmed and the invoice is posted.
Historical records remain source reviews instead of generated tax-invoice previews,
downloads or print exports, including after confirmation. Actual later collections
retain their separate payment-receipt archive.

## Supplier invoices and payment dates

Historical **Accounts Payable** capture preserves the supplier invoice number,
source date and explicitly entered line tax amounts, including zero. An original
attachment can be added later. The record stays pending/unposted, is excluded from
payable totals and payment selection, and displays settlement as unconfirmed.
Confirmation requires the protected original supplier invoice, original buyer VAT
registration, verified source facts, and confirmation that the full amount remains
unpaid. Posting is a separate action; it uses the source registration for input-VAT
eligibility. Partial or unknown opening balances must remain unconfirmed.

**Receipts** accepts `receivedDate` as a Philippine calendar date. **Payments**
accepts the actual outgoing `paidAt` date. Historical invoices require explicit
payment dates and source references; backdated incoming receipts also require an
original reference. Future or pre-invoice settlement dates are rejected. Dates flow
through the payment record, journal and source book, rather than using capture time.
Normal payment workflows can continue to use their current-date behavior.
Date-only values represent Asia/Manila business dates, even when their stored UTC
timestamp falls on the preceding day. Source-date displays and report boundaries
must retain that Philippine calendar day.

E-journal exports show timestamps with an explicit Philippine offset. Receipt
period selection uses the collection date independently of the invoice period;
terminal filters also require matching posted journal provenance for book rows.

## Rollout

Back up and verify the intended database before the schema change. The source SQL
[`20261105140000_historical_transaction_capture.sql`](../packages/db/src/migrations/20261105140000_historical_transaction_capture.sql)
is retained as historical evidence. Use the targeted command below on an existing
database with the prerequisite application schema. It adapts historical table
identifiers to the current names and installs the table-name-independent document
number guard. The update adds
provenance/review columns and document-number duplicate protection without
rewriting existing transactions, renumbering legacy rows or seeding records.
Original spelling is retained; numeric padding and case are normalized only for
duplicate comparison. Existing legacy duplicates are not backfilled or repaired.

Use the deployment's private connection configuration and independently check the
target database. The targeted command defaults to catalog-only inspection. Supply
the backend's reviewed `DATABASE_URL` and TLS settings through the deployment's
private environment wrapper; the command does not discover or print credentials.
Do not assume the package's local `.env` points to the backend's database.

```sh
pnpm --filter @repo/db historical-schema --expected-database YOUR_DATABASE
pnpm --filter @repo/db historical-schema --expected-database YOUR_DATABASE --apply
pnpm --filter @repo/db historical-schema --expected-database YOUR_DATABASE
```

Inspection reports `ready`, `missing`, or `incompatible`, with schema-object names
only. A non-ready inspection exits with code `1`. Applying requires an explicit
database name, checks it against the connected database, and runs only the linked
historical migration under an advisory lock and one bounded transaction. It
verifies column types, nullability/defaults, both document-number indexes, the
function bodies, and the enabled trigger before committing. An incompatible
existing column or index is rejected; failed application/verification rolls back.
A ready schema returns `applied: false` without running the migration again.
The command never seeds records or updates existing financial transaction values.

`HISTORICAL_SCHEMA_STALE_NUMBER_FUNCTION_WITH_INDEX` means the existing immutable
number-normalizing function differs from the reviewed version while its lookup
expression index exists. Replacing the function alone would leave index keys
computed by the old implementation. The command refuses this case without DDL;
there is no force/reindex option. Stop for separately reviewed function/index
maintenance rather than bypassing the diagnostic with direct SQL.

Do not execute the historical file directly against the renamed tables. The
targeted command applies the identifier adapter; the original file still records
the table names used when that historical change was written.

Do not use the all-migrations custom runner, schema push/reset, `fresh`, or seeds
as this upgrade procedure. The file is registered in the custom runner for normal
schema management, but that runner also executes other migrations.

Install the additive schema before starting the updated backend. Build shared
contracts/database packages and deploy matching backend **and web** revisions;
the frontend alone cannot enforce historical posting, numbering or PDF guards.
Apply the schema once per authoritative database, and separately to any independent
database that runs the updated application. Verify behavior with synthetic records
in an isolated environment before operational source entry.

## Verification

Run from the repository root. These focused suites use mocks or synthetic fixtures:

```sh
pnpm --filter @repo/contracts build
pnpm --filter @repo/db build
node --test packages/db/test/historical-schema.test.mjs
node --test scripts/__tests__/sales-invoice-readiness.test.mjs \
  scripts/__tests__/ap-historical-capture.test.mjs \
  scripts/__tests__/payment-invoice-registration.test.mjs \
  scripts/__tests__/purchase-payment-proof.test.mjs
pnpm --filter @repo/backend exec jest --runInBand \
  src/common/dates/philippine-business-date.spec.ts \
  src/modules/v1/sales-invoice-official-receipt/historical-invoice.rules.spec.ts \
  src/modules/v1/payments/payment-posting.spec.ts \
  src/modules/v1/accounts-payable-ap/ap-historical-capture.spec.ts
pnpm --filter @repo/backend typecheck
pnpm --filter @repo/web typecheck
```

Opt in to the three native PostgreSQL integration harnesses by setting paths to
installed PostgreSQL binaries. Each starts its own disposable cluster with a
private temporary Unix socket and no TCP listener, uses synthetic data, and cleans
up afterward. They do not load application env files or use a live database URL.
Without the variables, their integration cases are skipped.

```sh
HISTORICAL_INVOICE_TEST_POSTGRES_BIN=/path/to/postgresql/bin \
AP_HISTORY_TEST_POSTGRES_BIN=/path/to/postgresql/bin \
EJOURNAL_DATES_TEST_POSTGRES_BIN=/path/to/postgresql/bin \
pnpm --filter @repo/backend exec jest --runInBand \
  src/modules/v1/sales-invoice-official-receipt/historical-invoice.integration.spec.ts \
  src/modules/v1/accounts-payable-ap/ap-historical-capture.spec.ts \
  src/modules/v1/e-journal/e-journal-source-dates.spec.ts
```

Do not substitute the legacy live-data `test:e2e` suites for these checks.
