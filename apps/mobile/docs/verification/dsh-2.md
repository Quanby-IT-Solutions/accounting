# DSH-2 verification record

Ticket: **DSH-2 Preview matching invoices and export CSV** (QUANBY-187).
Dependency DSH-1 is on `mobile-app`. Recorded 2026-12-10 on a Samsung SM-A725F
(Android, wireless adb) against the local backend (`:3000`, local `invoicing`
demo database, demo account `branch-1@north`). How it works:
[`../dashboard.md`](../dashboard.md).

## Scope

- **User story:** a user with `dashboard.report.view` previews and exports the
  invoices behind the totals to share with their accountant.
- **Endpoints:** `invoiceReports.overview` (rows, `rowLimit`, `truncated`) and
  `invoiceReports.exportCsv` (`GET /invoice-reports/csv`). Both exist; no
  backend, contract or schema change, no `db:push`, migrate or seed.
- **Dependency added:** `share_plus` 13.3.1 for the OS share sheet.
- **Tables:** none read directly; the API is used.

## Test data (created through the API only)

Two customers named `=HYPERLINK("http://evil.example","QA")` and
`-DSH2 Minus Buyer`, one invoice for each, and 100 bulk invoices as
`branch-1@north`, on top of the 1 demo invoice: 103 invoices for Dec 1-10 2026,
so the preview is truncated.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| - | --------- | ------- | ----- |
| AC1 | Preview shows at most 100 server rows with the same filters as the totals | Pass | Phone: "Showing the first 100 of 103 matching invoices." (`05-preview-summary.png`), rows below the totals (`02-preview-export-button.png`). Rows and totals come from one `overview` response (`test/dashboard_preview_test.dart`: one request; a filter change updates both; more than 100 rows is refused). |
| AC2 | Export over 10,000 rows asks for a narrower range and produces no partial file | Pass (unit tests) | No request is sent above 10,000 and the narrower-range message shows; the server's 400 gives the same message; no file exists (`test/dashboard_export_test.dart`). 10,000 invoices were not created on the phone. |
| AC3 | Export within limits comes from `invoiceReports.exportCsv`, is checked for `=` `+` `-` `@` cells, and opens the OS share sheet | Pass | Phone: share sheet with `invoice-report-2026-12-01-to-2026-12-10.csv` (`03-share-sheet.png`). The exported file was pulled from the app's `cache/share_plus` (`exported.csv`) and checked: see below. Dismissing the sheet shows no error and leaves no file in the workspace cache (`04-after-share-dismissed.png`). Unsafe cells are refused in `test/csv_safety_test.dart` and `test/dashboard_export_test.dart`. |
| AC4 | A user without the grant is denied with 403 (audited) | Pass (code + unit test) | Not shown on the phone: every demo account that reaches the dashboard has the `/accounting/sales-invoice` grant, so no refusal can be produced. `InvoiceReportsController` is `@RequireAnyPage("/accounting/sales-invoice")` with class-level `@AuditPageDenial`, covering `/invoice-reports/csv` as well. The app maps 403/404 to a fixed "no access" message and makes no file (`test/dashboard_export_test.dart`). |

## CSV contents check (file pulled from the phone)

- 13,899 bytes; UTF-8 BOM; CRLF line ends, no bare LF.
- 104 records: 1 header and 103 data rows, equal to the report's matching
  records. 12 columns.
- The two formula-leading customers are written `'-DSH2 Minus Buyer` and
  `'=HYPERLINK(...)` (quote-prefixed by the server and passed by the app's check).
  No cell starts with `=`, `+`, `-` or `@`.

## Checks

| Check | Result |
| ----- | ------ |
| `flutter analyze lib test` | No issues |
| `dart format` on changed files | Clean |
| `flutter test` | 425 passed; 2 failed (`analytics_identity_test`, `auth_hardening_test`: CRLF on Windows, known, unrelated) |

## Not covered

- 10,000-invoice export and the offline export on the phone (unit-tested only).
- Backend e2e for the CSV route: mobile tickets add no backend file, and the
  harness needs Docker.