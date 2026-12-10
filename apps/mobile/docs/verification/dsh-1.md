# DSH-1 verification record

Ticket: **DSH-1 Show dashboard totals with filters** (`docs/mobile/TICKETS.md`).
Dependency WSP-2 was done first. Branch `mobile-app`. Recorded 2026-12-10 on
the Android emulator (`Pixel_8_Pro`) against the FND-2 sandbox, and on the
backend against the E2E harness database (never the shared database). How it
works: [`../dashboard.md`](../dashboard.md).

## Owner decisions (2026-12-10)

- **Audit the 403: "Opt-in guard audit."** `@AuditPageDenial` makes
  `FreshActorGuard` write one masked `audit_logs` row, via
  `recordWorkspaceAudit`, when a page grant refuses a marked endpoint. Only
  the invoice-reports controller is marked. This is a backend change for a
  mobile ticket, approved for this purpose.
- **Key vs server: "Server unchanged."** The report stays guarded by
  `/accounting/sales-invoice`, as on the web. The app shows the denied state
  if the key is missing or the server says 403, and never shows numbers
  without both.
- **Test edit: "Approve."** In `integration_test/workspace_switch_test.dart`
  (WSP-1, RF-2 test), two lines found the page on screen by type
  `DestinationPage`. DSH-1 replaced the Dashboard placeholder with
  `DashboardScreen`, so those two lookups now use `DashboardScreen`, and the
  now-unused `app_shell.dart` import was removed. The assertion (the page is
  rebuilt after a switch) is unchanged.

## Found while proving AC5

The server's `route-access` always includes `/dashboard`
(`normalizeAllowedRoutes` in `packages/contracts/src/app-routes.ts`), so every
signed-in user holds `dashboard.report.view` and has the tab. The effective
permission for the numbers is the report's own server check,
`/accounting/sales-invoice`. AC5 is therefore proven twice:

- the app's own branch (no key) in unit tests;
- the real-world branch on the device: the business administrator removes a
  staff member's invoice grants, the staff member opens the dashboard by deep
  link, and the server answers 403, audited.

`docs/DOMAIN-MODEL.md` now says this in the key's row.

## Verdict per acceptance criterion

| #   | Criterion                                                                                                                         | Verdict | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | --------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Totals and counts come from `invoiceReports.overview`, and amounts display from decimal strings without floating-point conversion | PASS    | **Unit:** the screen shows the server's values, including `12345678901234567890.12` exactly (a double would lose it). Each filter goes into the query. A source check finds no `double.parse`, `num.parse` or `toDouble` in the kit or the dashboard. `formatMoney` refuses anything that is not a decimal string. **Device:** branch staff land on the dashboard. `GET /invoice-reports?from=<1st of month>&to=<today>` (Manila dates) returns 200 and pesos are shown. Status, email status and search are each sent and answered 200. **Backend:** the administrator gets 200 with every amount matching `^\d+\.\d{2}$`.                                                                                                                                                                                       |
| 2   | A period over 366 days or an invalid range is blocked before calling the server                                                   | PASS    | **Unit:** typing 12/01/2024 to 12/10/2026 into the date range picker shows "Choose a period of 1 to 366 days…" and sends no request. An end before the start is refused too. 366 days is sent. **Device:** 366 days is sent and answered 200. 367 days is refused on the device, and the request count does not change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 3   | No authorized live report (denied or failed): the denied or failed state, with no cached financial numbers                        | PASS    | **Unit:** 403 shows denied, and 409 and 500 show failed, each with no `₱` on screen. No answer shows offline. A malformed amount shows failed. After a refresh is refused, the earlier numbers are gone, and Retry brings live ones. Red check: with the guard on errors removed, 6 tests fail. Source check: no `WorkspaceCacheStore` or `SharedPreferences` in the dashboard. A new workspace asks again from this month.                                                                                                                                                                                                                                                                                                                                                                                       |
| 4   | All branches: totals cover the company, and the banner reads reporting                                                            | PASS    | **Unit:** "All branches (reporting): totals cover every branch of North Trading Demo." The request has no `branchId`. Picking a branch (from `/branch-workspaces`) sends `branchId=2`. A branch workspace is fixed to its branch. **Device:** the business administrator picks All branches. The note and the workspace banner read "All branches (reporting)". The request has no `branchId` (200). Picking a branch sends it (200).                                                                                                                                                                                                                                                                                                                                                                             |
| 5   | A user without `dashboard.report.view`, by deep link: the server denies with 403 (audited) and the denied state shows             | PASS    | **Unit:** without the key, a deep link shows the denied state and still asks the server. Even a 200 answer shows no numbers. **Device:** staff without the invoice grants open `/dashboard` by deep link. The server answers 403 and the denied state shows, with no `₱`. The grants are restored afterwards. **Backend e2e:** 403, then exactly one `audit_logs` row: `action read`, `module invoice-reports`, in the staff member's company, `{outcome: denied, status: 403, method: GET, path: /api/v1/invoice-reports, requiredPages: [/accounting/sales-invoice]}`. No dates or search are stored. An unmarked endpoint refused by the same guard writes no row. Red check: without the marker, the denial test fails. **Sandbox Postgres** (read-only SELECT): row 19, the same shape, from the device run. |

## Accessibility

- **Fields:** period, branch, invoice status, email status and search are
  labelled fields. The period field is a button announced as "Report period,
  Dec 1, 2026 – Dec 10, 2026. Change".
- **Amounts:** each is announced with its label (for example "Net invoiced,
  ₱1,239.50").
- **Keyboard:** Tab reaches the period field and the search field, and dates
  can be typed in the picker.
- **Layout:** no overflow at 320 px wide with 200 % text.
- **States:** the denied, failed and offline states are the shared, announced
  P11 views.

## Console and network

- **Console:** the emulator's logcat. The owner decided in WSP-4 that this
  counts for the mobile UI, because the app has no web target. 0 Flutter
  errors or warnings, 0 crashes, 0 widget exceptions.
- **Network:** every request in the device tests is logged. The only non-2xx
  answer is the deliberate 403 in AC5.
- **Backend log:** no ERROR or WARN lines in the sandbox, and none in the
  backend e2e run.

## Final run (on this code)

| Check                                                 | Result                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flutter analyze` / `dart format`                     | No issues / clean                                                                                                                                                                                                                                                                       |
| `flutter test`                                        | 273 passed (247 before + 26 new)                                                                                                                                                                                                                                                        |
| Backend unit (`jest`, new spec + guard specs)         | Pass. `bash scripts/ci-unit-tests.sh` exit 0                                                                                                                                                                                                                                            |
| Backend typecheck, lint and prettier on changed files | Clean                                                                                                                                                                                                                                                                                   |
| Backend e2e `invoice-report-denial.e2e-spec.ts`       | 3/3                                                                                                                                                                                                                                                                                     |
| Backend e2e, all specs                                | 5 suites pass. 3 fail before and after this change, with the same 5 tests: `health`, `payments` and `sales-invoice-official-receipt`, from Nest dependency injection and ESM loading in their own test modules. Proven by running them on the committed code without the DSH-1 changes. |
| Device, fresh sandbox, every suite                    | dashboard 3/3, resume_revalidation 4/4, workspace_cache 4/4, workspace_switch 6/6 (after the approved edit), navigation_shell 4/4, second_factor 6/6, password_change 1/1, sandbox_reachability 1/1, session_transport 4/4                                                              |
| `audit_logs` over the batch                           | One `invoice-reports` denial (AC5). The others are the deliberate seller-switch denials of WSP-1 and WSP-4.                                                                                                                                                                             |

## Not in this ticket

- Matching-invoice preview and CSV export (DSH-2).
- FND-5 calculation fixtures: not available yet. The kit has its own tests,
  and the ticket says to test it against the fixtures "when they land".
