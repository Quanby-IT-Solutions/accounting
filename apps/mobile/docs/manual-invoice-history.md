# Manual invoice history (OFF-5)

Invoices → More actions → Downtime Records (`/more/downtime-records`) is a read-only history of
paper invoices recorded during downtime (M25). It never offers issue, post,
credit or buyer-link actions, and the paper original stays authoritative.

## Who sees it

- **Key:** `downtime.manual.view`. It is the server's rule for
  `GET /einvoice/manual-invoices`: the `/accounting/manual-invoices` or the
  `/accounting/sales-invoice` grant (OFF-5 aligned `capabilities.dart` and
  the DOMAIN-MODEL row to it).
- **Without the key:** the screen still asks the server, which refuses with
  403 and audits it (module `manual-invoices`, "Manual invoice history").
  The app shows only the denied state.

## Two kinds of record, kept apart (AC1)

| Kind | Table | Read from | Scope | Route key |
| --- | --- | --- | --- | --- |
| Legacy manual invoice | `sales_invoice` with `manual_serial` | `GET /einvoice/manual-invoices?from&to` | the workspace branch; All branches = company | `legacy-<id>` |
| Paper register record | `downtime_paper_invoices` | `GET /einvoice/downtime-invoices?from&to`, rows with `paperRecordId` only | All branches only (the table has no branch column) | `paper-<id>` |

- **Sections:** each kind has its own section and label: "Paper register
  record #N", or "Legacy manual invoice, <reference>".
- **Excluded report rows:** the downtime report also lists legacy rows
  (`manual-paper:<id>`) and offline rows. The history ignores them, so no
  record is shown twice and nothing changes identity.
- **Concrete branch:** the paper register is never asked for. The screen
  says to review it from All branches.
- **Period:** this month in Manila by default; 1 to 366 days
  (`reportPeriodError`, checked before sending). A workspace change starts
  again from this month.
- **Freshness:** reads are fresh (`Cache-Control: no-store`) and nothing is
  cached. Loading, empty, denied, failed and offline each have their own
  state; pull to refresh.
- **Money:** amounts are the server's decimal strings, shown with
  `formatMoney`.

## Record detail (AC2)

`/more/downtime-records/<key>` shows the record's facts only:

- **Paper record:** booklet serial, printed date (or its timestamp in Manila
  time), customer, VAT buckets, total, status, recorded by and when.
- **Legacy record:** manual serial, recorded invoice reference, date,
  downtime window and reason, status, gross and net.

There are no write actions. A paper record in All branches has one button,
"Open source-record copy".

## Source-record copy (AC3)

- **Endpoint:** `/more/downtime-records/paper-<id>/copy` calls
  `GET /einvoice/downtime-paper-invoices/{id}/copy`.
- **Display:** the server's bytes, checked to be a PDF and never rendered
  locally.
- **Label:** "COPY – NOT AN ORIGINAL SCAN", plus "Generated from the saved
  paper facts".
- **Actions:** print or share.
- **Concrete branch:** the server refuses it (403, no verified branch
  attribution), and the app shows that it is available only from All
  branches.
- **Audit:** a page-grant refusal is audited ("Paper source record copy").

## Print

"Print" builds an A4 PDF on the phone from the rows shown (`manualHistoryPdf`):
the period, the scope, and one table per kind, with amounts digit for digit
(`PHP 1,234.00`). It is labelled as a read-only history, not an invoice or an
original. It goes to the system print dialog through `pdfPlatformProvider`.

## Downtime Report

With `downtime.report.view`, "Open the Downtime Report" links to
`/more/downtime-report` (OFF-7).

## Server

- **Audit markers added (OFF-5):** `manualInvoices`, `downtimeInvoices` and
  the paper copy controller. No other server change, and responses are
  unchanged.
- **Known gap (OFF-7):** the downtime report is company-scoped. The app reads
  it only in All branches. Adding branch predicates is OFF-7.

## Tests

- `test/manual_invoice_history_test.dart`
- `integration_test/manual_invoice_history_test.dart`, with the sandbox seed
  `integration_test/support/manual_history_seed.mjs`
- `apps/backend/test/manual-invoice-history.e2e-spec.ts` (harness)

## Authenticated link to the copy (OFF-10)

The source-record copy screen offers **Copy authenticated link**, as the web's
downtime report does: `https://<first APP_LINK_HOSTS host>/api/v1/einvoice/downtime-paper-invoices/<id>/copy`
(`paperCopyLink`), built like the legal page links. It is hidden when
`APP_LINK_HOSTS` is unset. The confirmation uses the web's words ("The
recipient must sign in and have access to this paper record."); the link itself
is never shown in a message, logged or cached (P14), and it grants nothing.
Tests: `test/offline_draft_remove_test.dart`.
