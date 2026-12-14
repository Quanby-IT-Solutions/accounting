# CRD-1 verification record

Ticket: **CRD-1 Browse credit memos and refunds** (`docs/mobile/TICKETS.md`,
item 43). Dependency INV-2 was already done. Branch `mobile-app`. Recorded
2026-12-11 on the Android emulator (`Pixel_8_Pro`, `emulator-5554`) against
a fresh FND-2 sandbox, and on the backend against the E2E harness database
(never the shared database). How it works: [`../credit-memos.md`](../credit-memos.md).

## Owner decisions (2026-12-11)

- **Access key: "Align with server".** The server (`@RequireAnyPage("/accounting/sales-invoice")`
  through `isRouteAllowedByUser`) and the web's Credit Memo page open credit
  memos for either invoice grant. Mobile mapped `credit.memo.view` to the
  `/accounting/credit-memo` grant, which the server ignores. Now
  `credit.memo.view` is either invoice grant (`capabilities.dart` and the
  `docs/DOMAIN-MODEL.md` row).
- **Existing tests: approved edits, same intent.** In `test/navigation_shell_test.dart`
  (three cases), `test/resume_revalidation_test.dart` (AC2) and
  `integration_test/navigation_shell_test.dart`, "sales-invoice only" used to
  mean "no Credit Memos". These tests now remove the invoice grants instead,
  or expect the tab where the invoice grant is held.
- **Backend audit: "Three read handlers".** `listCreditMemos`, `listRefunds`
  and `creditMemoPdf` are marked for page-denial audit
  (`module invoice-credits`, `entityName Credit memo`). The writes are not
  marked. A refusal answers the same 403, plus one `audit_logs` row. No
  contract change and no schema change.
  - Applied as `SetMetadata(AUDIT_PAGE_DENIAL, …)`, which is exactly what
    `@AuditPageDenial(…)` does. Why: the existing
    `invoice-credits.controller.spec.ts` runs the controller in a VM with a
    stubbed `require` that has no entry for `audit-page-denial`. Existing
    tests stay unmodified, so the code changed instead.
- **Tab shape: "Pick invoice, then history".** Both lists require
  `salesInvoiceId`, so the tab lists issued electronic invoices and opens one
  invoice's two histories, as the web does. No contract change.

## Scope extracted from the ticket

- **User story:** a user with `credit.memo.view` sees the workspace's credit
  memos and refunds, to know what is pending and what is posted.
- **Capability key:** `credit.memo.view` (now either invoice grant).
- **Risky flow:** none is named for CRD-1. RF-7 (credit and refund caps) is
  touched only by its rule "histories refreshing → all writes paused", which
  is AC2.
- **Endpoints:** `invoiceCredits.listCreditMemos` (`GET /invoice-credits`),
  `listRefunds` (`GET /invoice-credits/refunds`), `creditMemoPdf`
  (`GET /invoice-credits/{id}/pdf`), and the register (`salesInvoices.list`,
  `source=electronic`) to choose the source invoice.
- **Tables:** `sales_returns`, `refund_transactions` and `adjustment_documents`
  are read through the API only. Their columns match `docs/DOMAIN-MODEL.md`.
  Status, the document number and the source invoice number are fields the
  API derives. No column was added.
- **Current → required:** before, `/credit-memos` was the FND-4 placeholder,
  and the tab followed a grant the server ignores. Now the list, both
  histories, memo detail and PDF are in place, writes are paused by history
  state, and refusals are audited.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | Memos from `listCreditMemos`, refunds from `listRefunds`, each with status and source invoice number | PASS | **Unit:** `AC1: memos from listCreditMemos, refunds from listRefunds…` checks the paths, `salesInvoiceId=7` and `no-store`. Two widget tests check the rows: "SR-000001 · Posted", "RF-000001 · Pending" and "Source invoice 0000770007" on all three rows. A number where money is expected is refused. **Device:** branch staff with only the invoice grant search `SI-B001-000000000001` and open it. `GET /invoice-credits` and `/invoice-credits/refunds` answer 200 with `salesInvoiceId=1`. Shown: `RET-2026-000001 · Posted`, `RET-2026-000002 · Pending`, the refund "for RET-2026-000001", and the source invoice on all three rows. **Backend e2e:** staff without the `/accounting/credit-memo` grant read both histories: statuses posted/posted and pending/unposted, and `originalReceiptNo` equal to the invoice number. |
| 2 | While either history loads or failed, every write on the tab is disabled with the reason | PASS | **Unit:** `actionAvailability` gives `historyLoading` or `historyFailed` for all four credit write keys, and never for other keys. Hidden and read-only still take precedence. Widget tests: a held refund history disables "Request credit memo" and "Record refund", each showing `historyLoadingReason`. A 500 disables both with `historyFailedReason` and shows Retry. Both are enabled once the histories load. **Red check:** making `loading` fall through fails both AC2 tests (2 failed, 17 passed); restored, 19 passed. **Device:** a test interceptor holds, then fails (503), the refund read. The buttons are disabled with each reason. After Retry both are enabled. |
| 3 | A posted memo's PDF opens from `creditMemoPdf`; an unposted memo has none | PASS | **Unit:** the posted memo → "Open credit memo PDF" → `GET /invoice-credits/1/pdf`. The viewer renders exactly the decoded bytes and shares and prints them unchanged. The pending memo has no button and makes no PDF request. A non-PDF payload, or an unsafe file name, is refused or replaced. **Device:** the pending memo says it has no PDF. The posted memo opens `GET /invoice-credits/{id}/pdf` 200 (`%PDF-`), shown as "Page 1 of N", with Share and Print. **Backend e2e:** posted → 200 `application/pdf`; pending → 404, with no bytes. |
| 4 | Without `credit.memo.view`, the server returns 403 (audited) | PASS | **Unit:** without the key nothing is asked, the tab is denied, and a server 403 shows only denied. With only the `/accounting/credit-memo` grant, the key is not granted. **Backend e2e:** with no invoice grant, all three reads answer 403 with no data, and each writes exactly one `audit_logs` row (`read`, `invoice-credits`, own company, `{outcome: denied, status: 403, method: GET, path, requiredPages: ["/accounting/sales-invoice"]}`). **Device:** staff without the invoice grants (Credit Memo grant kept): no tab. An old link shows denied and makes no credit request. Three forced reads through the app's client each answer 403. The SELECT is below. |

### Audit rows (read-only SELECT, sandbox Postgres `qe-e2e-60c6419f`)

```sql
SELECT a.action, a.module, a.company_id = u.company_id AS own_company,
       u.email = 'branch-1@north.demo.quanby.example' AS staff,
       a.new_values->>'outcome' AS outcome, a.new_values->>'status' AS status,
       a.new_values->>'method' AS method, a.new_values->>'path' AS path,
       a.new_values->'requiredPages' AS pages
FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
WHERE a.module = 'invoice-credits' ORDER BY a.id;
```

| action | module | own_company | staff | outcome | status | method | path | pages |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| read | invoice-credits | t | t | denied | 403 | GET | /api/v1/invoice-credits | ["/accounting/sales-invoice"] |
| read | invoice-credits | t | t | denied | 403 | GET | /api/v1/invoice-credits/refunds | ["/accounting/sales-invoice"] |
| read | invoice-credits | t | t | denied | 403 | GET | /api/v1/invoice-credits/1/pdf | ["/accounting/sales-invoice"] |

Exactly three rows: one for each forced read. The allowed reads wrote none.

## A defect found and fixed during validation

On the device, a search on the tab was lost: the register was re-asked without
`search`. The screen captured `ref.read(creditSourceSearchProvider.notifier).set`
as a tear-off at build time. At that moment the auto-disposed search provider
had no listener, so the captured notifier was a disposed one.

**Fix:** the handlers are now closures, and `CreditSourceInvoices` watches the
search before its first `await`. The new widget test "a search on the tab is
sent to the server" fails on the old code (`search` was null) and passes now.

Two device runs also failed because of the test itself; the app was fine:

- a tab tap while the dashboard was still loading;
- a Retry under the navigation bar, so the tap switched tabs.

The test now waits for the dashboard and scrolls each target into view. Only
the AC1–AC3 case was re-run after these fixes. AC4 had passed on the first
run, and none of the fixes touched its path.

## Accessibility

- **Labels:** each memo is one button, read as "Credit memo SR-000001,
  Posted, Price reduction, ₱112.00, source invoice 0000770007. PDF available.
  Open for details." Refunds and source invoices are labelled the same way.
  Share and Print have tooltips. PDF pages are "Page n of N".
- **Keyboard:** Tab reaches the writes, a memo, and the PDF button (unit test).
- **Layout:** at 320 px wide with 200 % text, the list, history, detail and
  viewer have no overflow (unit test).
- **Guidelines:** the Android tap-target, labelled tap-target and text
  contrast guidelines pass.
- **States:** loading, empty, denied, failed and offline are the shared P11
  views. The disabled reasons are live regions, and errors are visible with
  Retry. CRD-1 has no destructive action.

## Console and network (owner's standing rule)

The emulator logcat and the device network log stand in for the browser
console and network tab (standing rule from INV-1).

- **Logcat (every device run):** 0 Flutter errors or warnings, 0 crashes, 0
  widget exceptions. The only other `E/` lines are Android system lines
  (`SettingsToPropertiesMapper`), plus `FlutterSecureStorage` "key mismatch"
  lines once after `flutter clean` reinstalled the app.
- **Network, deliberate non-2xx only:**
  - AC1–AC3: `GET /invoice-credits/refunds` 503, produced by the test's own
    interceptor (it never reached the server).
  - AC4: the three forced reads, 403. `GET /invoice-reports` 403 is a side
    effect: without the invoice grants the dashboard is refused too.
  - Everything else is 200.

## Web callers of the changed endpoints

The audit marker is on routes the web's Credit Memo page also uses.
`apps/web` and the contracts are unchanged. Claude in Chrome had no browser
connected, so the existing Playwright spec `tests/credit-memo-list.spec.ts`
ran instead: 2 passed, with clean console and network. It loads the Credit
Memo page but does not open an invoice's credit panel. For users with the
grant, the three marked reads return unchanged answers, as the backend e2e
shows (200 with the same payloads). Only a refusal adds an audit row.

## Pre-existing failures (untouched code, noted once)

- `scripts/ci-unit-tests.sh`: `scripts/__tests__/invoice-pdf-export.test.mjs`
  fails 2 tests with "Unexpected controller import:
  @/common/security/audit-page-denial". It loads
  `sales-invoice-official-receipt.controller.ts`, which INV-4 marked
  (`587ff29e`). The rest passes (Jest: 192 suites, 2974 tests).
- `pnpm --filter @repo/backend typecheck`: TS2571 in
  `workspace-data/customers-dto.spec.ts:197` and
  `products-services-dto.spec.ts:194` (SET-7 and SET-8 specs).
- `dart format` after the rebase: `invoice_draft_controller.dart` and
  `test/setup_readiness_test.dart` arrive unformatted from upstream (INV-8
  and INV-9); left as they are.
- ESLint on `apps/backend/test/*.e2e-spec.ts`: "not found by the project
  service", the same for the existing `document-archive-denial.e2e-spec.ts`.

## Final run table

| Check | Result |
| --- | --- |
| `dart format --set-exit-if-changed lib test integration_test` | 0 changed |
| `flutter analyze` | No issues |
| `flutter test` (whole suite) | 509 passed |
| `flutter test test/credit_history_test.dart` | 20 passed |
| Red check (AC2, history gate) | 2 failed while broken; 19 passed restored |
| Device `integration_test/credit_history_test.dart` | AC4 passed (first run); AC1–AC3 passed (after the fixes above) |
| Backend `pnpm exec jest src/modules/v1/invoice-credits` | 13 passed (existing specs unmodified) |
| Backend prettier and eslint (controller) | clean |
| Backend e2e `invoice-credits-view.e2e-spec.ts` (harness) | 4 passed |
| Web Playwright `credit-memo-list.spec.ts` | 2 passed |
| `scripts/ci-unit-tests.sh` | Jest all passed; 2 pre-existing node failures (above) |
| Sandbox audit SELECT | 3 rows, as expected |
| After rebasing onto `origin/mobile-app` (INV-7, INV-8, INV-9, INV-11): `flutter analyze`, `flutter test` | No issues; 702 passed |
