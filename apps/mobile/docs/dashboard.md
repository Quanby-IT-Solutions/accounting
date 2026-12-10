# Dashboard (DSH-1)

The Dashboard tab shows the server's invoice totals and counts for a period, branch, invoice status, email status and search (M05). It is the first screen with money and business dates, so it brings the shared display kit for both.

## Where the numbers come from

Everything comes from `invoiceReports.overview`, `GET /api/v1/invoice-reports`, with `from` and `to` (Philippine dates), and optionally `branchId`, `status`, `deliveryStatus` and `search`.

- **Totals and counts are the server's:**
  - Amounts: net invoiced, original invoiced, posted credits, outstanding, recorded tender refunds.
  - Counts: matching records, issued, drafts, voided, cancelled.
  - The app never sums rows or adds anything up. Drafts, void and cancelled invoices, and historical imports are left out of the amounts by the server.
- **Amounts are decimal strings.** `core/format/money.dart` (`formatMoney`) shows them digit for digit (`"1234567.5"` → `₱1,234,567.50`). It never parses them into a `double` and never rounds. Anything that is not a decimal string is refused, and the report shows "failed".
- **Dates are Asia/Manila.** `core/format/business_date.dart` takes "today" from the instant plus eight hours, whatever the phone's time zone. The default period is this month so far. `generatedAt` is shown as Manila time.
- **Nothing is cached.** A refused, failed or offline load shows its P11 state with Retry and no numbers, not even numbers from an earlier answer. A new workspace (switch or resume) starts again from this month.

## Filters

| Filter                       | Rule                                                                                                                                                                                                                                                                                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Period                       | Chosen in a date range picker (typed or calendar). It must be 1 to 366 days, with the end not before the start; this is checked on the device first, so an invalid period is never sent. The server checks it again.                                                                                                                |
| Branch                       | In a branch workspace, fixed to that branch: the request carries no `branchId`, and the server scopes it by the workspace headers. In "All branches" (administrators), the totals cover the company and the screen says "All branches (reporting)". One branch from `/branch-workspaces` can be picked to narrow them (`branchId`). |
| Invoice status, email status | One value or all. "SMTP accepted" is what the server can confirm, not inbox delivery.                                                                                                                                                                                                                                               |
| Search                       | Invoice number or customer, at most 100 characters. Sent when submitted.                                                                                                                                                                                                                                                            |

## Access

- **The tab** shows with `dashboard.report.view` (the `/dashboard` grant). The server's route-access always includes `/dashboard` (`normalizeAllowedRoutes`), so in practice every signed-in user has the tab.
- **The report** is checked by the server against the `/accounting/sales-invoice` grant (the same rule the web dashboard has). A refusal is **403** and is **audited**: `@AuditPageDenial` on the invoice-reports controller makes `FreshActorGuard` write one masked `audit_logs` row (`module = invoice-reports`, `outcome = denied`). The row holds the route and the grants required, not the dates or the search. The app shows the denied state with no numbers.
- **Without the key** (if the server ever stopped granting `/dashboard`), a deep link still asks the server, which decides and audits. The app shows only the denied state, whatever the answer.

## Tests

| What                                                                                                                                                                        | Where                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Money and date kit, query building, every acceptance criterion through the screen, accessibility (labels, announced amounts, keyboard, 320 px at 200 % text), no cache      | `test/dashboard_test.dart`                                                                                          |
| On a device against the sandbox: totals and filters, an invalid period is not sent, All branches and one branch, a staff member without the invoice grants refused with 403 | `integration_test/dashboard_test.dart`                                                                              |
| Backend: allowed 200 with decimal totals and no audit; refused 403 with one audit row; unmarked endpoints write none                                                        | `apps/backend/test/invoice-report-denial.e2e-spec.ts`, `apps/backend/src/common/security/audit-page-denial.spec.ts` |
