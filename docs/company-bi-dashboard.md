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

The Create widget data source is a searchable company Chart of Accounts catalog,
grouped by account type and labelled with account code and name. The setup file
`chart-of-account-records.ts` supplies optional presets only; it is not transaction
data and is not used as the BI account catalog. Stable `account:<id>` sources are
validated against the authenticated company when saving and drilling down.

Account charts use the same posted General Ledger entries underlying Books. The
review covered the Chart of Accounts setup API, source documents and the sales,
purchase, cash receipt and cash disbursement book projections, General Journal,
General Ledger, BI access controls, saved definitions and export audit flow.
Book projections and their ledger entries are not added together.

Each account reports **selected-period net movement**, not opening/closing balance:
debits less credits for debit-normal accounts, credits less debits for credit-normal
accounts. Account time buckets, comparisons and record totals share that basis.
Archived accounts remain available for historical reporting. Non-posting/parent
accounts show direct postings only, not rolled-up child balances. No activity is
empty; invalid posted amounts are unavailable, never silently replaced with zero.

- Income and contra-income ledger credits minus debits are revenue.
- Expense ledger debits minus credits are expenses, including posted cost of sales.
- Profit is revenue minus expenses and can be negative.
- Customer collections sum signed posted/refund payments by receipt date, including
  payments against older invoices. Separate sales refunds are not deducted again.
- Net receivables (1100) and payables (2000 / 2110) use current ledger balances through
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

## Dashboard controls

Financial overview contains all saved metric widgets, with their edit, duplicate,
fullscreen, remove and arrangement controls. Default summaries fill in revenue,
expenses, net profit, customer collections, current net receivables and current net
payables only where that source has no saved metric. Saved metric copies remain
distinct; the overview does not add another automatic copy of the same source.
Charts & insights contains only charts and tables. Both sections read the same
company snapshot and filters and open the same underlying-records flow. Rendering
projects the saved layout without writing it. Section edits merge into the complete
definition, preserving the other section and untouched responsive breakpoints.
The current balance cards explicitly state that transaction dates do not apply.
Charts show trends or breakdowns; their count need not match the overview cards.
Whole-dashboard PDF/print and Excel exports use the same overview selection,
with each metric listed once in the summary and charts listed separately. Single-widget
exports include only the selected widget, identified in the export response.

Company administrators can use Duplicate widget from a card's menu. A copy keeps
the source and visualization, receives a new UUID and a title ending in "copy",
and is added to every saved responsive layout. Copies save automatically and can
be edited or removed independently. Multiple widgets may use the same account or
summary source; creation, editing and the save API permit this. Widget IDs and
layout entries remain unique, and the dashboard limit remains 24 widgets.
Revenue by customer and revenue by branch are distinct breakdowns even when
their totals are equal.

New dashboards start with five shadcn chart cards: profitability, collections,
expenses by account, revenue by customer and revenue by branch. Existing saved
layouts and summary widgets retain their definitions. Area charts use gradient
fills, shared chart containers and tooltips; negative donut data uses signed bars.

The page separates filters, financial overview and Charts & insights. Export actions
are grouped in the header Export menu. The dashboard and each widget have full-screen and exit controls. Dashboard mode
uses the browser Fullscreen API when available, with a viewport fallback. Widget
full-screen opens a viewport-sized accessible dialog. PDF download and Print / Save
as PDF are available for the whole dashboard and individual enlarged widgets.
Print opens an audited PDF in a new tab; the browser must allow that tab, and the
user can select Save as PDF in the print dialog. Exports require a saved revision.
Single-widget exports validate membership in the saved dashboard and record the
selected widget in the audit entry. Removed account sources remain explicitly
unavailable in the PDF/XLSX instead of disappearing from the export.

No additional database migration is required for these account sources; widget
definitions remain in the existing company dashboard JSON column.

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
