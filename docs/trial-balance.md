# Trial balance reports

`/accounting/trial-balance` supports annual and monthly saved reports. Select a
reporting year (including historical years such as 2023), choose the scope, and
generate a report from the active company's posted ledger. Monthly callers that
send only `periodId` retain their existing behavior.

The report workspace has three views:

- **Annual:** account titles, closing debit/credit balances, totals, and their
  difference. Zero-balance company chart accounts remain visible. The existing
  beginning/period/ending columns are available as additional detail.
- **Annual Rounded:** the same saved values and two-decimal presentation. This
  matches the supplied workbook; selecting this view does not round to whole
  units or finalize the report.
- **Ledger:** select an account and an optional month to inspect its saved
  opening balance, monthly totals, transactions, running balance, and source
  references. Reconciliation compares the full saved ledger with the report
  control, even when the transaction view is filtered to a month.

All date boundaries use Asia/Manila. Balances use exact integer cents; opening
balances include posted history before the reporting range. Amounts are the
existing general ledger's PHP base amounts. Company headings come from the
active company, not the reference workbook's filename.

## Saved reports and review

Generation saves report lines and in-range ledger evidence in one repeatable-read
transaction. Subsequent changes to posted history or account mapping mark the
report's ledger stale without changing saved amounts. Generate a new report to
include those changes. Older reports remain viewable but have no ledger evidence
until regenerated.

Read-only users can view reports and ledger details. Generation, review, notes,
and audited exports require write access. Final export additionally requires a
reviewed, balanced report, unchanged source evidence, mapped accounts, and closed
periods. Annual final export requires all twelve company periods for the selected
year to exist and be closed.

## Exports

CSV and PDF use the saved account balances. Excel exports contain `ANNUAL`,
`ANNUAL ROUNDED`, and `Ledger`; both annual sheets retain cents and calculated
totals. A final heading appears only for an actually finalized report. Excel
exports reject amounts beyond Excel's safe precision with a message directing
the user to CSV or PDF.

The reference workbook defines presentation, not journal postings. Importing
historical balances requires a separate reviewed account mapping and actual
opening/source records; its blank Ledger tab cannot supply transactions.

## Database migration and validation

The additive migration
`20261110150000_trial_balance_annual_ledger.sql` is registered with the existing
custom migration runner. It adds report metadata and
`trial_balance_run_ledger_lines`, preserving existing reports and source books.
Apply it through the normal database deployment process before deploying the new
API. No production migration is run by the implementation tests.

Relevant checks:

```sh
pnpm --filter @repo/contracts build
pnpm --filter @repo/db build
pnpm --filter @repo/backend test --runInBand --testPathPatterns=trial-balance
node --test scripts/__tests__/trial-balance-contract.test.mjs scripts/__tests__/trial-balance-workspace.test.mjs
```

Isolated PostgreSQL checks opt in through `TRIAL_BALANCE_TEST_POSTGRES_BIN`, a
directory containing `initdb` and `pg_ctl`. They create disposable data directories
and Unix sockets and do not load application credentials:

```sh
TRIAL_BALANCE_TEST_POSTGRES_BIN=/path/to/postgres/bin node --test packages/db/test/trial-balance-annual-migration.test.mjs
TRIAL_BALANCE_TEST_POSTGRES_BIN=/path/to/postgres/bin pnpm --filter @repo/backend test:e2e --runInBand --runTestsByPath test/trial-balance.e2e-spec.ts
```
