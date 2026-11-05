# Shared company BI dashboard

`/accounting/bi-analytics` reads the company-scoped API at
`/api/v1/bi-analytics/company-dashboard`. The legacy platform BI API remains
platform-protected. Personal widgets, KPIs and annotations remain stored separately.

## Rollout

Apply `packages/db/src/migrations/20261105100000_company_bi_dashboards.sql` before
deploying the new backend and frontend. It is registered in the existing custom
migration runner. The migration creates an additive table and index only; it does
not reset, reseed or modify accounting transactions. A missing company definition
returns the default preset at revision zero without writing a row.

## Access and persistence

Each request resolves the current authenticated user's company and requires BI
page access. Company administrators can write complete definitions. Viewers can
read, drill down and export. Branches and joined dimensions are company-scoped;
an invalid branch returns an error instead of falling back to all branches.

Definitions contain widgets and responsive layouts for 12, 6 and 1 columns.
Create, edit, remove, drag-end and resize-end enqueue an atomic save with the last
acknowledged revision. Measurement and responsive reflow never enqueue a save.
Failed saves retain the draft; conflicts require reloading the latest definition.

## Accounting basis

- Income and contra-income ledger credits minus debits are revenue.
- Expense ledger debits minus credits are expenses, including posted cost of sales.
- Profit is revenue minus expenses and can be negative.
- Customer collections sum signed posted/refund payments by receipt date, including
  payments against older invoices. Separate sales refunds are not deducted again.
- Net receivables (1100) and payables (2110) use current ledger balances through
  generation time and ignore transaction period filters. Branch selection applies.

Posted and Reversed entries count by their own dates. Account classifications use
the company chart, including inactive historical accounts. Unmapped or invalid
postings make affected sources unavailable. Empty activity is shown separately
from unavailable sources and request failures. Dates use Asia/Manila boundaries.
Comparisons use the preceding equal-length period, with no percentage when the
previous value is zero. SQL numeric aggregates return decimal strings.

Exports create an audit entry and a consistent company snapshot. Client PDF/XLSX
generation includes the saved widgets, filters, generation time and revision.
XLSX preserves unusually large decimal values as text to avoid Excel precision loss.

## Verification

```sh
node --test scripts/__tests__/company-bi-editor.test.mjs
pnpm --filter @repo/contracts build
node --test packages/contracts/test/company-bi.test.mjs
pnpm --filter @repo/db test
COMPANY_BI_TEST_POSTGRES_BIN=/opt/homebrew/opt/postgresql@17/bin pnpm --filter @repo/backend test -- --runInBand company-bi fresh-actor page-access-metadata
pnpm --filter @repo/backend typecheck
pnpm --filter @repo/web typecheck
```

The PostgreSQL BI fixtures create a disposable local cluster. The development-only
`/bi-design-preview` route uses clearly labeled sample data and browser-local
layout persistence; it never authenticates a user or writes accounting data.
