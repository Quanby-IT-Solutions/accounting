# Downtime report (OFF-7)

Invoices → More actions → Downtime Report (`/more/downtime-report`) is a read-only view of
what was issued during downtime (M27, G04): offline invoices, the paper
register and legacy manual invoices, with the server's totals and a CSV or
PDF export of exactly the same filters. It records nothing (recording a
paper original is OFF-8).

## Who sees it

| Key | Server rule | Reads |
| --- | --- | --- |
| `downtime.report.view` | the `/accounting/reports/invoices-issued-during-downtime`, `/accounting/sales-invoice` or `/accounting/manual-invoices` grant (`REPORT_PAGES`) | `GET /einvoice/downtime-invoices`, `GET /einvoice/downtime-invoices/export?format=csv\|pdf` |

- **Alignment:** OFF-7 aligned the key to the server's rule. DOMAIN-MODEL
  had only the report grant.
- **Without the key:** the screen still asks the server for the report,
  which refuses with 403 and audits it ("Downtime invoice report",
  module `manual-invoices`). The app shows only the denied state. A refused
  export is audited too ("Downtime report export").

## Branch scope (server)

| Caller | Rows |
| --- | --- |
| Administrator (any workspace) | company-wide, exactly as before OFF-7: offline and legacy manual invoices of every branch, and the paper register |
| Assigned-branch staff (not administrator, `branchId` set) | only offline and legacy manual invoices whose `sales_invoice.branch_id` is their branch; no paper register rows |
| Non-administrator with no assigned branch | company-wide, as before (see the verification gaps) |

- **Paper register:** `downtime_paper_invoices` has no branch column, so a
  branch-scoped caller gets none of it. The screen says so for staff.
- **Export:** the export builds on the same report call, so it has the same
  scope and filters.
- **The app:** never filters rows itself. The scope line says
  "Company-wide…" for an administrator and "Your assigned branch only…" for
  staff.

## The screen

- **Period:** this month in Manila by default (`BusinessDate`), changed with
  a date-range picker; an invalid period is refused by `reportPeriodError`
  and never sent. A workspace change rebuilds the filters and the report.
- **Device or user filter:** free text, sent as `deviceOrUser`; "Apply
  filter" reloads.
- **Rows:** source label (Offline draft, Paper register, Legacy manual
  invoice), provisional and final numbers unchanged, created date, sync
  time, device, issued by, customer, amounts and status.
  - **Date-only evidence stays date-only:** a `YYYY-MM-DD` value shows only
    its date; no time is invented. An instant shows in Manila time.
- **Totals:** the server's `totals` strings, digit for digit
  (`formatMoney`); never summed on the phone (P05). A paper record whose
  source copy exists elsewhere is one row and counted once.
- **Freshness:** reads are fresh (`Cache-Control: no-store`), never cached.
  Failed, offline and denied each show their state, never earlier rows.

## Export and share

- **Same filters:** the export is asked for with the filters of the report
  on screen. If the filters or the workspace (user, company, branch) changed
  while it loaded, nothing is shared.
- **PDF:** the server's bytes, checked to start with `%PDF-`, handed to
  `pdfPlatformProvider.share`. Never rendered or rebuilt locally.
- **CSV:** checked by `checkDowntimeCsv` before sharing:
  - strict UTF-8 and well-formed;
  - the header row ("Provisional offline no.") and a final `TOTALS` row;
  - exactly as many data rows as the report on screen;
  - no cell that could run as a spreadsheet formula (a plain decimal amount
    may start with `-`).

  A CSV that fails is not shared ("The export failed a safety check…").
  A passing one is written to the workspace's WSP-2 export folder
  (`csvExportDirectoryProvider`), shared through `csvSharePlatformProvider`,
  and deleted afterwards.
- **Messages:** fixed strings only; never a server message, a URL or the
  file content in a log.

## Tests

- `test/downtime_report_test.dart`: AC1–AC4, the CSV check on the server's
  shape, and accessibility.
- `integration_test/downtime_report_test.dart` with
  `integration_test/support/downtime_report_seed.mjs` (sandbox only): staff
  scope and export, administrator company-wide, AC4 403.
- `apps/backend/test/downtime-report-scope.e2e-spec.ts` (harness): the
  server predicate, the export, and the audited 403s.

## TIN, VAT breakdown and paper copy (RON-319)

Each row shows the customer TIN and the server's VATable, VAT, exempt and
zero-rated strings. A paper register row offers "View non-posting copy" and
"Copy authenticated link" in All branches only.
