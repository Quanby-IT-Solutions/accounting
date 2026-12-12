# Paper register: record a paper original (OFF-8)

Downtime Report → **Record paper invoice** (`/more/downtime-report/record`)
records a paper invoice issued during downtime as report-only evidence (M27,
F7). It never creates a sale, VAT, journal, payment, inventory movement,
buyer token or electronic serial. The record then shows in the downtime
report (OFF-7) as a "Paper register" row.

## Who can record

| Key | Server rule | Write |
| --- | --- | --- |
| `downtime.paper.record` | write authority (not a read-only or viewer workspace) and the `/accounting/reports/invoices-issued-during-downtime`, `/accounting/sales-invoice` or `/accounting/manual-invoices` grant (`REPORT_PAGES`) | `POST /einvoice/downtime-paper-invoices` |

- **Alignment:** OFF-8 aligned the key to the server. DOMAIN-MODEL had only
  write on the report grant.
- **Workspace:** any, All branches included. `downtime_paper_invoices` has no
  branch column; the record belongs to the company.
- **Read-only workspace:** the button shows disabled with the reason.
- **Without the key:** the form shows denied. A save forced without it is
  refused by the server with 403 and audited ("Downtime paper record",
  module `manual-invoices`).

## The form

| Field | Rule |
| --- | --- |
| Booklet serial | required; letters, digits, `.`, `/`, `-`; up to 40 |
| Printed date | required, picked by the user (Philippine date). Never defaulted to today |
| Printed time | optional `HH:MM` (Manila, 24-hour). **Blank = unknown: the record stays date-only** |
| VATable, VAT, exempt, zero-rated | decimal strings, at most two decimals; at least one above zero |
| Total | optional; when entered it must equal the four amounts |
| Customer name, TIN, device, details | optional (160, 40, 64, 500 characters) |

- **Date precision (AC2):** without a time the body carries `issuedDate`
  only; with a time it carries `issuedAt` (the Manila time as UTC) only. The
  device clock is used only to refuse a future date or time, never to fill
  one in.
- **Money (P05):** amounts are checked in exact integer cents
  (`paperCents`), never as `double`, and sent as the strings typed.
- **Checks on the phone** show their reasons and send nothing; the server
  checks everything again.

## Sending (P08, P09)

1. A confirmation shows the serial, the printed date (and time, or "time
   unknown: kept date-only") and the total, and says the record is
   report-only evidence.
2. The `operation_record` (UUID and exact payload) is saved first.
3. The write is sent as `WriteOperation.downtimePaperRecord` with the UUID as
   `Idempotency-Key`. It is replay-safe (`downtime-paper-record.e2e-spec.ts`).

| Answer | Shown |
| --- | --- |
| 200 | "Paper invoice recorded" with the serial and the server's total; the report is reloaded |
| answer lost | resent once automatically with the same key and body |
| lost again, timeout, 408, 429, 5xx, malformed | "may or may not be recorded"; the form locks, and only **Try again** resends the same UUID and payload |
| 403 | denied; nothing recorded |
| 409 | conflict: the serial is already recorded with different facts, or has a legacy manual invoice. The saved evidence is unchanged |
| other 4xx | the facts were refused; the entered values are kept |
| writes paused (resume check) | "Checking your session and workspace" |

Messages are fixed strings, never server text.

## Server behaviour relied on

- **Identity:** the record is keyed by company and booklet serial. The same
  facts under a new key return the kept record. Changed facts are a 409, and
  the record is not changed.
- **Legacy serials:** a serial that already has a legacy manual invoice
  (`sales_invoice.manual_serial`) is a 409, and nothing is written.
- **Same key:** the same key and body return the stored answer; a changed
  body is a 409.
- **What is written:** only one `downtime_paper_invoices` row. The harness
  spec checks that `sales_invoice`, `sales_payments`, `gl_journal_entries`,
  `journal_entries`, `buyer_invoice_links` and `product_inventory_counts`
  are unchanged.

## Tests

- `test/downtime_paper_record_test.dart`: AC1–AC4, the draft rules, replay,
  and accessibility.
- `integration_test/downtime_paper_record_test.dart` (sandbox only, no seed):
  - the administrator records a paper invoice and sees it date-only in the
    report;
  - changed facts for the same serial are a conflict;
  - staff without the grants see denied, and a forced save gets 403.
- `apps/backend/test/downtime-paper-record.e2e-spec.ts` (harness).
