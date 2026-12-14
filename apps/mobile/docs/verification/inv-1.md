# INV-1 verification record

Ticket: **INV-1 Browse and search the invoice register**
(`docs/mobile/TICKETS.md`). Dependency WSP-2 was done first. Branch
`mobile-app`. Recorded 2026-12-10 on the Android emulator (`Pixel_8_Pro`)
against the FND-2 sandbox, and on the backend against the E2E harness
database (never the shared database). How it works:
[`../invoice-register.md`](../invoice-register.md).

## Owner decisions (2026-12-10)

- **Register API: "Extend salesInvoices.list".** New optional input fields:
  `from`, `to`, `source`, `limit` (1–100) and `offset`. With `limit`, the
  server pages, filters and searches in the query, and adds the optional
  `source` and `buyerName` to each row. Without it, the list is unchanged.
  Contracts and backend change.
- **Guard: "Invoice or Credit Memo".** In response to the conflict below:
  **"Guard register mode only".** `page-access-metadata.spec.ts` asserts
  that `list` has no page requirement, and existing specs must pass
  unmodified. So the grant is checked in the service, only in register mode.
  A refusal is audited through `recordPageDenial` (from DSH-1) and answered 403. The unpaged list stays a shared read, as before.

## Verdict per acceptance criterion

| #   | Criterion                                                                                                                             | Verdict | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Rows from `salesInvoices.list` for the current workspace, paged; numbers as strings (leading zeros kept); totals from decimal strings | PASS    | **Backend e2e:** `limit` and `offset` pages are newest first, with no overlap, and match the full list. `invoiceNo` `0000<tag>` is kept, and `netAmount` `1000.50` and `balanceDue` `200.25` are strings. Staff get only their branch. **Unit:** the first request is `limit=25&offset=0`. Scrolling loads `offset=25`, then "End of the list.". Numbers and money (including 20 digits) are shown as sent, and malformed values are refused. **Device:** branch staff open Invoices: `GET …/invoices?limit=25&offset=0` returns 200. `0000770001` and `Balance ₱200.25` are shown. The other branch's invoice is not listed.                                                                                       |
| 2   | Filters (status, date, source, search) are applied by the server, and the source shows as a label on each row                         | PASS    | **Backend e2e:** `source=historical`, `draft`, `manual` and `electronic`, `status=draft`, `from`/`to`, and search by number and by buyer name each return exactly the expected rows. An unknown source is a 400. **Unit:** every filter goes into the query, and all four labels show. **Device:** search `INV1DEV` and `source=historical` are each sent and answered 200. The four rows show Electronic, Draft, Historical import and Paper (manual).                                                                                                                                                                                                                                                             |
| 3   | A draft, historical or manual row shows no issued-electronic-only action (credit, buyer link, email)                                  | PASS    | **Unit:** `registerRowActions` gives credit, buyer link and email only for an issued electronic row. It gives none for draft, historical, paper, voided or cancelled rows. Keys still decide: without the credit grant, credit is hidden, and a read-only workspace disables the actions with the reason. On screen, exactly one actions menu appears, on the electronic row. Red check: without the source rule, 3 tests fail. **Device:** exactly one actions menu, on `0000770001`.                                                                                                                                                                                                                              |
| 4   | A row from another branch reached by an old link: the server denies it, and the app shows the denied state                            | PASS    | **Backend e2e:** staff `GET /invoices/<other-branch id>` returns **404** ("not found in this company and branch workspace"), with nothing of the invoice in the body. Their own invoice returns 200. **Unit:** both 404 and 403 show "You don’t have access", with no amounts. **Device:** an old link to the other branch's invoice is refused by the server and the denied state shows. The own-branch link opens.                                                                                                                                                                                                                                                                                                |
| 5   | A user without `invoice.register.view`: the server returns 403 (audited)                                                              | PASS    | **Backend e2e:** without the Invoice, Official Receipt and Credit Memo grants, register mode answers 403, with no invoice data in the body. Exactly one `audit_logs` row: `action read`, `module sales-invoices`, in the user's company, `{outcome: denied, status: 403, requiredPages: [/accounting/sales-invoice, /accounting/credit-memo]}`. **Unit:** without the key, a link asks the server and shows only the denied state. **Device:** the business administrator removes the grants. The Invoices tab is hidden. A deep link to `/invoices` shows denied, and the server answers 403. Sandbox Postgres (read-only SELECT) has one `sales-invoices` denial row per run. The grants are restored afterwards. |

## Also in scope

- **Infinite scroll:** see AC1.
- **Cached first page (WSP-2):**
  - **Unit:** the live first page is written to the encrypted workspace cache
    (25 rows of 30), and nothing is written for a refused register. Offline,
    the saved page shows with "You’re offline. Showing the first page saved …"
    and no actions. A 403 never shows it.
  - **Device:** after the network goes off, the saved page for the filters
    shows, marked, with no actions.
- **Schema:** the source rule reads `manual_serial`, which `docs/DOMAIN-MODEL.md`
  did not list. It is now listed on `sales_invoice`, as the ticket requires.

## Known gap (pre-existing, owner-accepted)

The unpaged `salesInvoices.list` (no `limit`) is still a shared read for any
company user, as it was before INV-1. The web's own pages use it that way, and
the existing backend spec keeps it unguarded. The backend e2e test checks that
it is unchanged. Closing it needs that spec changed (an owner decision) and a
check of the web callers.

## Accessibility

- **Rows:** each row is read as one sentence ("Invoice 0000123, Dec 1, 2026,
  ACME Trading, North Branch, Electronic, Posted, Total ₱1,120.00, Balance
  ₱50.25") and is a button.
- **Filters:** search, status, source and dates are labelled fields. The date
  field is announced as "Invoice dates, Any date. Change".
- **Keyboard:** Tab reaches the search field.
- **Layout:** no overflow at 320 px wide with 200 % text.
- **States:** the denied, offline and empty states are the shared, announced
  P11 views.

## Console and network (owner decision, standing)

The owner confirmed for INV-1, and made it a **standing rule for every later
mobile-UI ticket** (2026-12-10): the Flutter app cannot run in Chrome (it has
no web target, and its cookie jar and SQLCipher cache are native), so the
emulator's logcat and the device network log are the console and network
check.

- **Console (logcat):** 0 Flutter errors or warnings, 0 crashes, 0 widget
  exceptions over the whole batch.
- **Network:** every request in the device tests is logged.
  - The only non-2xx answers are the deliberate refusals: the other branch's
    invoice, and the register with its dashboard in AC5.
  - The only transport errors are the deliberate offline step.
- **Backend log:** no ERROR or WARN lines in the sandbox or in the backend
  e2e runs.
- **Web:** `apps/web` is unchanged. Its unpaged list is untouched by INV-1,
  which the backend e2e checks, and the web typecheck is clean.

## Claude in Chrome: the web callers of the changed endpoint

Run in real Chrome (Claude in Chrome) on the INV-1 code: a fresh sandbox
backend (`SANDBOX_EXTRA_ORIGINS=http://localhost:3001`), seeded with
`register_seed.sql`, and the web app rebuilt against the changed contract on
`localhost:3001`. The owner signed in as the business administrator; Claude
never handled the password.

| Page                        | Console    | Network                                                                                                                     |
| --------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------- |
| `/login`                    | 0 messages | all 200                                                                                                                     |
| `/dashboard`                | 0 messages | every `/api/v1/*` call 200 (`invoice-reports` 200)                                                                          |
| `/accounting/sales-invoice` | 0 messages | 30 API calls, all 200. The unchanged unpaged `salesInvoices.list` returns 200 and renders the seeded `0000770005`           |
| `/accounting/credit-memo`   | 0 messages | Every call 200, except one `salesInvoices.list?branchId=2` cancelled by the browser (`ERR_ABORTED`), then repeated with 200 |

**The cancelled request: root-caused and fixed (`fa6f2095`).** The web
credit-memo page switched its invoice list off while its branch directory
refreshed in the background (`staleTime: 0`, `refetchOnWindowFocus`; the
list was gated on the directory being `fresh()`, i.e. not fetching), then on
again. TanStack therefore aborted the list request in flight
(`net::ERR_ABORTED`).

The list now keys and runs on the _confirmed_ branch scope: `branchKnown`,
i.e. settled even while refreshing. The screen still shows nothing until the
refresh is done (`branchReady`), as the existing
`credit-memo-workspace.test.mjs` requires: "cannot expose stale credit
details".

Proof:

- **Unit:** `scripts/__tests__/credit-memo-list-stability.test.mjs`, 3
  tests: during a refresh the list stays enabled with the same key and the
  picker stays hidden; error, pending, placeholder or paused still disable it;
  a new branch scope gives a new key. On the old code the refresh test fails.
  The 65 existing credit-memo and credit-panel tests pass unmodified.
- **Superseded (2026-12-13):** the `electronic-invoicing` merge replaced the
  credit-memo workspace with upstream's redesign (a register first; the
  invoice list loads inside the workflow). The web fix above and its test
  were dropped with it; upstream's `credit-memo-workspace.test.mjs` covers
  the new screen.
- **Real browser (Playwright Chromium, the project's suite):**
  `packages/e2e-web/tests/credit-memo-list.spec.ts` loads the credit-memo
  page three times. It fails on any aborted or failed invoice-list request,
  any 4xx/5xx and any console error or warning.
  - Old code: 3 `ERR_ABORTED`, failed.
  - Fixed code: passed.
  - Full web suite: 18 passed, 4 existing skips.
- **Checks:** web typecheck and lint clean, web build ok,
  `scripts/ci-unit-tests.sh` exit 0 (1418 passed).

**The Flutter screen in Chrome.** It cannot be run there: `apps/mobile` has
no web target, and its Keychain/Keystore cookie jar and SQLCipher cache are
native. The owner's standing rule therefore uses the emulator logcat and the
device network log for the Flutter UI (see above), and Chrome for the web
pages that call the changed endpoint (this section).

## Final run (on this code)

| Check                                                              | Result                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flutter analyze` / `dart format`                                  | No issues / clean                                                                                                                                                                                                                                                                  |
| `flutter test`                                                     | 295 passed (273 before + 22 new)                                                                                                                                                                                                                                                   |
| Contracts `node --test`                                            | 163 passed (161 before + 2 new), lint clean, build ok                                                                                                                                                                                                                              |
| Backend typecheck, eslint, prettier (changed files); web typecheck | Clean                                                                                                                                                                                                                                                                              |
| Backend jest (module and security specs)                           | Identical to the baseline without INV-1: the same 17 suites and 161 tests fail before and after, all quarantined in CI. `bash scripts/ci-unit-tests.sh`: exit 0, 1415 passed                                                                                                       |
| Backend e2e                                                        | `invoice-register` 5/5, `invoice-report-denial` 3/3, and the native WSP-1, FND-3 and ACC specs pass. The same 3 suites fail before and after (`health`, `payments`, `sales-invoice-official-receipt`: Nest dependency injection and ESM in their own test modules, shown in DSH-1) |
| Device, fresh sandbox, every suite                                 | invoice_register 3/3, dashboard 3/3, resume_revalidation 4/4, workspace_cache 4/4, workspace_switch 6/6, navigation_shell 4/4, second_factor 6/6, password_change 1/1, sandbox_reachability 1/1, session_transport 4/4                                                             |

## Not in this ticket

- Invoice detail and saved PDFs (INV-2). The opened invoice shows a summary
  and says so.
- New invoice (INV-5, INV-6). The header keeps those gated actions, which now
  name their own tickets.
- QR scan (DLV-3).
