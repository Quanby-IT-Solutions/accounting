# Dashboard (DSH-1, DSH-2, DSH-4)

The Dashboard tab shows the server's invoice totals and counts for a period, branch, invoice status, email status and search (M05). It is the first screen with money and business dates, so it brings the shared display kit for both.

## Where the numbers come from

Everything comes from `invoiceReports.overview`, `GET /api/v1/invoice-reports`, with `from` and `to` (Philippine dates), and optionally `branchId`, `status`, `deliveryStatus` and `search`.

- **Totals and counts are the server's:**
  - Amounts: net invoiced, original invoiced, posted credits, outstanding.
  - Counts: posted invoices, drafts.
  - The app never sums rows. Only "Sales movement" (below) adds the server's days up. Drafts, void and cancelled invoices, and historical imports are left out of the amounts by the server.
- **Amounts are decimal strings.** `core/format/money.dart` (`formatMoney`) shows them digit for digit (`"1234567.5"` → `₱1,234,567.50`). It never parses them into a `double` and never rounds. Anything that is not a decimal string is refused, and the report shows "failed".
- **Dates are Asia/Manila.** `core/format/business_date.dart` takes "today" from the instant plus eight hours, whatever the phone's time zone. The dashboard opens on the last 12 months, as the web does (RON-412): 365 days ending today, inside the report's 366-day limit. `generatedAt` is shown as Manila time.
- **Nothing is cached.** A refused, failed or offline load shows its P11 state with Retry and no numbers, not even numbers from an earlier answer. A new workspace (switch or resume) starts again from the last 12 months.

## Filters

| Filter                       | Rule                                                                                                                                                                                                                                                                                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Period                       | Chosen in a date range picker (typed or calendar). It must be 1 to 366 days, with the end not before the start; this is checked on the device first, so an invalid period is never sent. The server checks it again.                                                                                                                |
| Branch                       | In a branch workspace, fixed to that branch: the request carries no `branchId`, and the server scopes it by the workspace headers. In "All branches" (administrators), the totals cover the company and the screen says "All branches (reporting)". One branch from `/branch-workspaces` can be picked to narrow them (`branchId`). |
| Invoice status, email status | One value or all. "SMTP accepted" is what the server can confirm, not inbox delivery.                                                                                                                                                                                                                                               |
| Search                       | Invoice number or customer, at most 100 characters. Sent when submitted.                                                                                                                                                                                                                                                            |
| Quick periods (DSH-4, RON-376) | "Month to date", "Today", "This week" (Monday to today), "Last month", "Last 90 days", "Last 12 months" (both with today included; the starting period, RON-412) and "Custom", in one row that scrolls sideways on a phone. "Custom" opens the date picker and is marked when no other chip matches. Each period is built from today in Manila and applied at once; the chip whose dates equal the period is marked selected. They go through the same period check.                                                                         |
| ESP own billing (DSH-4)      | Offered in Filters only when the server's answer says `ownBillingAvailable: true` (or the filter is already on). Sends `ownBillingOnly=true`. When the server refuses it (403), the screen shows only "ESP own billing availability could not be verified…" and "Clear ESP own-billing filter", never numbers; clearing returns to the standard report. |

## Access

- **The tab** shows with `dashboard.report.view` (the `/dashboard` grant). The server's route-access always includes `/dashboard` (`normalizeAllowedRoutes`), so in practice every signed-in user has the tab.
- **The report** is checked by the server against the `/accounting/sales-invoice` grant (the same rule the web dashboard has). A refusal is **403** and is **audited**: `@AuditPageDenial` on the invoice-reports controller makes `FreshActorGuard` write one masked `audit_logs` row (`module = invoice-reports`, `outcome = denied`). The row holds the route and the grants required, not the dates or the search. The app shows the denied state with no numbers.
- **Without the key** (if the server ever stopped granting `/dashboard`), a deep link still asks the server, which decides and audits. The app shows only the denied state, whatever the answer.

## Sales movement (RON-423)

Under the main cards, one section replaces "Amounts", "Invoice counts", "Payment summary" and "Matching invoices", as on the web (`invoice-report-panel.tsx`). It reads the same `invoiceReports.overview` answer as the cards; there is no second request. The search heads it and narrows every figure on the screen.

- **Four figures:**
  - Sales of the latest month in the period, against the same days of the month before. A finished month is compared with all of the month before; a day the shorter month doesn't have ends at its last day. When the period doesn't hold those earlier days, it says "Sales in the latest month shown".
  - Average posted invoice: net sales over posted invoices, to the nearest cent.
  - Best day: the day with the highest net sales.
  - Posted credits, with the original amount they were taken off.
- **Net sales by day, week or month:** up to 16 days by day, up to 112 by week (counted from the first day), longer by month. One bar is always read out: the latest with sales, until another is picked. A part of a week or month is never compared with a whole one; an unfinished month says "(so far)" or "(part)".
- **View as a table** lists the same bars, newest first.
- **Sales channels** shows posted invoice counts and net sales after credits for online, physical, and unclassified sales. **Invoice delivery** shows Email sent, pending sends, Email failed, Email received for clicks on emailed invoice links, and Invoice viewed across supported channels. Older reports show the QR-only count as Invoice viewed (QR). Both cards use the scoped report and are hidden when its server omits them.
- **Top customers:** at most five, from `analytics.topCustomers`. An older server doesn't send it, and the card is not shown. An empty list says there are no sales.
- **No sales:** "No posted sales match the selected period and filters."
- **No `analytics`** (older server): only the average and the credits.

**Calculation.** `data/sales_movement.dart` adds the server's days up in whole cents (`BigInt`) with the web's rules. A change is in tenths of a percent, cut, not rounded. Nothing is a `double` (P05). This is the only place where the dashboard adds amounts.

**Refresh.** Figures stay, dimmed, while the same report is read again. New filters, a new workspace, a failure or no connection drop them. With "ESP own billing only" they are dropped while the right to them is checked again, as on the web.

**Accessibility.** The chart is one control that steps through its bars; by touch, the whole height above a date picks the bar. The reading is a live region. Directions are words ("Up 12.5%"), not only an arrow or a colour.

The report's `rows` are still checked for shape, but not shown. Tender refunds and the rows are in the CSV.

Tests: `test/ron_423_sales_movement_test.dart`.

## CSV export (DSH-2)

"Export CSV" sends the report's filters to `invoiceReports.exportCsv` (`GET /api/v1/invoice-reports/csv`) and shares the server's file through the OS share sheet (`share_plus`).

| Step | Rule |
| --- | --- |
| Limit | Over 10,000 matching invoices, the app sends no request and asks for a narrower range. No file is made. The server's own 400 for the limit gives the same message. |
| Request | The same query as the overview, with a 60-second receive timeout for this request only. A GET, so it is not in the write register. |
| Check | `csv_safety.dart` checks the exact bytes before anything is written. They must be strict UTF-8 (BOM allowed), RFC 4180 with CRLF records, and the same width on every row. There must be exactly `rowCount` data rows, and `rowCount` must equal the report's `recordCount`. No cell, the header included, may start with `=`, `+`, `-` or `@` after leading whitespace or control characters, or start with a tab, CR or LF. The server already prefixes such cells with `'`. The app does not rewrite the file. If the check fails, the file is not shared. |
| File | The file is named `invoice-report-<from>-to-<to>.csv` (`invoice-report-own-billing-<from>-to-<to>.csv` with the ESP own-billing filter, DSH-4, as the server names it), rebuilt from the requested dates, and must match the server's name. It is written to `exports/` inside the workspace's cache directory (WSP-2), so a switch, sign-out or access loss purges it. It is deleted as soon as the share sheet returns, and on any failure. Anything left from an interrupted export is deleted first. |
| Context | A workspace switch, resume rebind or filter change during an export drops the answer, so nothing is written or shared (P03). |
| Messages | The app shows fixed strings by status or kind, never server text, file names or URLs (P14). 403/404 means no access, 409 means the report needs review, and no answer means offline. A changed row count means the invoices changed. Closing the share sheet is not an error. |

Android's share plugin copies the file into its own `cache/share_plus` folder for the receiving app. The plugin clears that folder on the next share.

**Access.** The button follows `dashboard.report.view` through `actionAvailability` (disabled while access is rechecked after a resume, WSP-4). The server checks `/accounting/sales-invoice` on the CSV route, the same as the overview. A refusal is 403 and is audited by the class-level `@AuditPageDenial` on `InvoiceReportsController`, which covers both routes.

## Tests

| What                                                                                                                                                                        | Where                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Money and date kit, query building, every acceptance criterion through the screen, accessibility (labels, announced amounts, keyboard, 320 px at 200 % text), no cache      | `test/dashboard_test.dart`                                                                                          |
| On a device against the sandbox: totals and filters, an invalid period is not sent, All branches and one branch, a staff member without the invoice grants refused with 403 | `integration_test/dashboard_test.dart`                                                                              |
| Backend: allowed 200 with decimal totals and no audit; refused 403 with one audit row; unmarked endpoints write none                                                        | `apps/backend/test/invoice-report-denial.e2e-spec.ts`, `apps/backend/src/common/security/audit-page-denial.spec.ts` |
| DSH-4: analytics parser, quick periods (month ends, leap year, January), own-billing query and CSV name, own-billing screens (offered, applied, refused, cleared), 320 px at 200 % | `test/dashboard_payment_summary_test.dart` |
| DSH-2: preview parser (100-row cap) and screen (one request, 320 px at 200 %); CSV check; export flow (limit, query parity, exact bytes, temp file, every failure) | `test/dashboard_preview_test.dart`, `test/csv_safety_test.dart`, `test/dashboard_export_test.dart` |

## Layout (UIUX-P4)

- Net invoiced is the loudest thing on the screen. Export CSV is a small pill
  at the foot of the hero card, in the page's own colours; what it does is
  unchanged.
- The daily chart sits in the hero, under the figure (DSH-3, below).

## Hero and metric cards (RON-376, mockup 03)

- **Hero** (`dashboard_hero.dart`): net invoiced with the days it covers, the
  daily bars, the collected line, the share of original invoiced, the branch
  (or "All branches (reporting)"), when the server made the report, and Export
  CSV. It is the brand's forest gradient; everything on it reads
  `BrandColors.onHero`, and the bars use `BrandColors.heroBar`.
- **Metric cards** (`dashboard_metrics.dart`): Outstanding, Collected, Posted
  invoices and Drafts, each with a short caption. Every figure is the server's
  and appears once on the screen. Without `analytics` there is no Collected
  card.
- **Windows** (RON-382 width classes): two by two on a phone (one column above
  150 % text), one row of four on a medium window, and beside the hero on an
  expanded one.
- Tests: `test/ron_376_dashboard_test.dart`.

## Setup status and quick actions (RON-369)

Below "Sales movement", as on the web dashboard (`dashboard_tools.dart`). They
show in every report state except a refusal.

- **Setup status** reads `GET /setup/state` through `setupReadinessProvider`:
  Company profile, Tax settings and Invoice template, each "Ready" or "Needs
  setup" (a skipped step needs setup, as on the web). While it loads it says
  "Checking". A failed read, or an answer for another company, says "Not
  loaded" with Retry, never an earlier answer. Pulling the dashboard down reads
  it again.
- **Quick actions** are the web's: Create invoice, Credit memo, Invoice
  template (opens Invoice Setup), Branches and numbering, and Paper invoices
  (opens Downtime Records). Each shows only when the user may open its screen,
  by the same rule as the tab or More entry. The server still decides.
- **Create invoice** is off, with the reason, in "All branches" (P04), in a
  read-only workspace, while access is rechecked, and until setup is confirmed.
- `DashboardScreen` takes the section as `tools`; the router passes it.
- Tests: `test/ron_369_dashboard_tools_test.dart`.

## Daily chart (DSH-3)

The hero shows one bar per Philippine day of the selected period, from `analytics.daily` in the same `invoiceReports.overview` answer as the totals. There is no second request and no new period control.

- **Every figure is the server's string.** A bar's height is that day's `netInvoiced` against the tallest day, worked out with whole-number arithmetic on the decimal strings (`DailyBarChart.heights`). That is the only thing the phone derives. It never adds days together and never shows a figure it computed. The label on the dashed line is the tallest day's own string through `formatMoney`.
- **Days with nothing issued** are not in the server's list. Each is drawn as a 2 dp neutral stub and cannot be picked, because the server sent no figure for it.
- **Picking a day.** Tap a bar, or drag across the plot. The hero then shows that day's `netInvoiced`, and the caption reads "Dec 9 · 3 invoices issued · ₱1,200.00 collected" (`issuedCount` and that day's `appliedPayments`). Tap the same bar again, or "Show period total", to go back. A new answer from the server drops the picked day.
- **Summary line.** Under the chart: "Collected ₱10,800.00 · 2 settled · 1 with a balance", from `analytics.appliedPayments`, `fullySettledCount` and `openBalanceCount`.
- **Long periods.** Bars thin down to 2 dp with a 1 dp gap. If the period still does not fit the width, the chart shows the most recent days that fit and says "Showing the last N days of this period". It never groups days; "Net sales by …" below does (RON-423).
- **Labels.** Up to 7 days: every day. 8 to 31 days: the first, the last and every 7th. Longer, or text above 130 %: the first and the last.
- **Parsing is strict.** A malformed `analytics` block (an amount that is not a decimal string, an invalid date, a day listed twice, more than 366 days) makes the whole report "failed".

| State | What shows |
| --- | --- |
| No `analytics` (older server) | No chart. The hero is as it was |
| `daily` is empty | The baseline, the first and last date, and "No invoices issued in this period" |
| Loading or new filters | The dashboard skeleton (no bars) |
| Failed or refused | The state only. Bars from an earlier answer are never shown |

**Accessibility.** The chart is one node: "Net invoiced by day, Dec 1 to Dec 10, 2026. 3 days with invoices." Each day with invoices is a node under it ("Dec 9, ₱1,200.00, 3 invoices"); stub days and axis labels are left out. A screen reader steps through the days with the increase and decrease actions (period total, then each day in order), and the hero announces the day it shows. On a phone a bar is narrower than 48 dp, so the bar itself is not a tap target for a screen reader; by touch, the whole height of the plot above a day picks it. Bars are at least 3:1 against the hero panel in light and dark, and the picked day is marked by a vertical rule as well as colour. Bars grow in once (250 ms), and not at all with reduced motion.

**No chart package.** `lib/shared/widgets/cards/daily_bar_chart.dart` is drawn with ordinary Flutter widgets. That keeps per-bar semantics, the touch area, the brand colour rules and "no timers on build" under our control. Tests: `test/dashboard_chart_test.dart`.

DSH-4 adds the quick periods and the ESP own-billing filter (above).
