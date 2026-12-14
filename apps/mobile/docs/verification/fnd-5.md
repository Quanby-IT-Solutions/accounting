# FND-5 verification record

Ticket: **FND-5 Export calculation golden fixtures for both clients**
(`docs/mobile/TICKETS.md`). Dependency FND-1 was done first (`e4bd70cb`,
`172acedb`). Branch `mobile-app`. Recorded 2026-12-10. Every fixture was
produced by the real backend on the E2E harness database: a throwaway Docker
Postgres, never the shared `invoicing` database. How it works:
[`../calculation-fixtures.md`](../calculation-fixtures.md) and
[`packages/contracts/fixtures/README.md`](../../../../packages/contracts/fixtures/README.md).

## Scope extracted from the ticket

- **User story:** a QA engineer wants server-produced calculation fixtures
  that the web and mobile suites both run, so a mobile screen can never show a
  total different from the server's.
- **Capability key:** none. This is test infrastructure, so no permission
  check applies. The generator signs in as the synthetic seeded
  administrators and goes through the same server checks as any client:
  `FreshActorGuard`, workspace headers, and page grants on the invoice,
  credit and product endpoints.
- **Risky flow:** none named.
- **Tables:** none added or changed, and no schema change. The fixtures go
  through the API. Read-only `psql` lookups find the seeded tax and customer
  IDs. The draft PDF sample copies a server-calculated invoice into the
  throwaway database as a draft.
- **Current → required:** before, there were no shared fixtures. Every
  expected value was an inline literal in one suite. Now there is a generator
  over the real API, 34 cases in 13 guide §6 categories, 6 PDF samples, three
  consumer suites (mobile, contracts, web) and a CI drift and approval gate.

## Owner decisions (2026-12-10)

- **Generator: "Real API on harness DB".** The fixtures are what the real
  backend answers. The server's totals, collections and refunds live in
  DB-backed services, so a pure-function generator would have re-implemented
  them. The generator lives beside the harness it uses
  (`packages/e2e-web/scripts/calculation-fixtures.mjs`), and the backend's
  `fixtures:calculation` and `fixtures:documents` scripts call it (the
  `backend-e2e` pattern).
- **Approval: "Label gate".** CI fails on drift, and it fails when a pull
  request changes committed fixtures until a person adds the label
  `calculation-fixtures-approved`.
- **Web side: "Contracts + web formatter".** A contracts node test replays the
  cases through `calculateInvoiceAmounts`. A `scripts/__tests__` test runs the
  web's `formatInvoiceReportMoney` on every display string. No existing test
  and no web code changed.
- **Partial collections: "Pending case, owned by COL-1".** No collection
  endpoint is mounted (`POST /payments` answers 404, and
  `salesInvoices.recordPayment` is filtered out of the API). Mounting one is
  COL-1, gated by PRD D1. The category is in the manifest as `pending` (owner
  COL-1, gate PRD D1), with the server-produced unpaid credit sale it can show
  today. COL-1 adds the partial-payment cases.

## Verdict per acceptance criterion

| #   | Criterion                                                                                                                                                                                           | Verdict | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `pnpm --filter @repo/backend fixtures:calculation` writes `packages/contracts/fixtures/calculation/*.json`; each case has input, expected server output (decimal strings) and its guide §6 category | PASS    | The command (exit 0) starts the harness, builds and starts the backend, and runs 34 cases through the real API as the synthetic North (VAT) and South (Non-VAT) administrators. It writes 13 category files and `manifest.json`. Each case has `category`, `input` and `expected` (every amount a decimal string), or `refused` for error cases. **Deterministic:** two generator runs, each on a fresh harness, were byte-identical, and a third through the exact command was identical again. The backend logged no ERROR or WARN in any run (the generator fails if it does). |
| 2   | The mobile suite's Dart decimal formatting and display code reproduces every expected display string exactly                                                                                        | PASS    | `test/fixtures/calculation_test.dart`, 39 tests. For each of the 23 non-error cases: every amount is a decimal string with a display string, every display string has an amount, and `formatMoney(amount)` equals it exactly (for example `₱1,120.00`). No amount is a JSON number. The same strings come out of the web's `formatInvoiceReportMoney` (24 tests), so both clients show the server's amounts identically. **Red check:** a `.` thousands separator fails 16 tests (`'₱1,120.00'` expected, `'₱1.120.00'` actual).                                                  |
| 3   | A backend change that alters an expected value fails CI until a human approves the new values in the PR                                                                                             | PASS    | `.github/workflows/calculation-fixtures.yml` regenerates the fixtures and runs `scripts/check-calculation-fixtures.mjs`. It has its own workflow so a label re-runs it. `fixtureGate` (4 tests): drift fails even with the label; a PR that changes fixtures fails until `calculation-fixtures-approved` is added; a push checks drift only. End to end, on the local commit `51e959ad`:                                                                                                                                                                                          |

- The committed fixtures pass (exit 0).
- A PR changing the fixtures (base `HEAD~1`) without the label fails (exit 1), and passes once `calculation-fixtures-approved` is added (exit 0).
- A PR that doesn't touch the fixtures passes (exit 0).
- **Drift:** before the commit, the real gate on the working tree reported every regenerated file as drift (exit 1).

A regeneration after a deliberate server calculation change was skipped at the owner's request (2026-12-10, to save time). The drift branch is covered by that run and by `fixtureGate`'s unit test. |
| 4 | Every guide §6 category has at least one case, and rejected ambiguous legacy facts are error cases | PASS (partial collections pending, owner decision) | Every guide §6 category has a file: VAT-inclusive 2, VAT-exclusive 2, exempt and zero-rated 2, Non-VAT split 2, mixed 2, ordinary discounts 3 (1 refused), statutory benefits 4 (1 refused), CWT 2 (1 refused), partial collections 1 (pending COL-1), returns and price credits 3 (1 refused), refunds 2 (1 refused), zero and rounding 4 (1 refused), and rejected legacy facts 5, all refused. Legacy: missing evidence, missing buyer, NON-VAT invoice with VAT, precision loss, VAT above the line, each with the server's own message. Enforced by the Dart and contracts tests. |

### What the server produced (examples)

| Case                        | Server result                                                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `senior-citizen-meal`       | 1120.00 VAT-inclusive, classified `sc_pwd_20`: VAT exempt 120.00, 20 % of 1000.00 = 200.00, due 800.00 (`statutoryDiscountBreakdown` kept) |
| `cwt-vat-service`           | Withholding 10.00: `totalAmountDue` 1110.00                                                                                                |
| `non-vat-sspt-exempt-split` | `summary.nonVatSales` 1000.00, `summary.exemptSales` 250.00                                                                                |
| `rounding-half-up`          | 3 × 0.35 and 0.3333 × 10.00: gross 4.38, VAT 0.47                                                                                          |
| `quantity-return`           | 1 of 2 units: credit 560.00, VAT 60.00                                                                                                     |
| `refund-after-price-credit` | Price credit 112.00 (VAT 12.00), cash refund 112.00, posted                                                                                |
| `all-zero-refused`          | 400: "A posting must contain at least two non-zero lines."                                                                                 |

## Consumers (both clients run the same fixtures)

| Suite     | Test                                                                                                                                                                                                      | Result                                                                          |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Mobile    | `apps/mobile/test/fixtures/calculation_test.dart`                                                                                                                                                         | 39 passed                                                                       |
| Contracts | `packages/contracts/test/calculation-fixtures.test.mjs`: the shared `calculateInvoiceAmounts`, called once per line as `computeTotals` does, reproduces the 17 server-saved ordinary invoices to the cent | 19 passed. **Red check:** truncating instead of rounding half up fails 4 cases. |
| Web       | `scripts/__tests__/calculation-fixtures-display.test.mjs`: the real `formatInvoiceReportMoney`, compiled from the `.tsx`                                                                                  | 24 passed. **Red check:** USD instead of PHP fails 23.                          |
| Gate      | `scripts/__tests__/check-calculation-fixtures.test.mjs`                                                                                                                                                   | 4 passed                                                                        |

Statutory-benefit lines (resolved against the buyer's verification) and
historical captures are not replayed in the contracts test. They have their
own suites, and their server values are still checked for display on both
clients.

## PDF samples (guide §11)

`pnpm --filter @repo/backend fixtures:documents` exited 0. The samples were
rendered by the backend (`POST /accounting/invoice-pdf`,
`GET /invoice-credits/{id}/pdf`) from synthetic invoices:

| File                          | Layout           | Checked with poppler                                          |
| ----------------------------- | ---------------- | ------------------------------------------------------------- |
| `vat-invoice.pdf`             | VAT invoice      | 1 page, "VAT REG TIN", VATable Sales 1,000.00, total 1,120.00 |
| `non-vat-invoice.pdf`         | Non-VAT invoice  | 1 page, "NON-VAT REG TIN", Percentage Tax (SSPT)              |
| `non-vat-mixed-invoice.pdf`   | Non-VAT mixed    | 2 pages, Exempt Sales 250.00, total 1,250.00                  |
| `long-multi-page-invoice.pdf` | VAT, 60 lines    | 3 pages, all 60 lines                                         |
| `draft-invoice.pdf`           | Draft (60 lines) | 3 pages, all 60 lines, "DRAFT - NOT ISSUED" on every page     |
| `credit-memo.pdf`             | Credit memo      | 1 page, total credit PHP 560.00                               |

PDF bytes carry render times, so the samples are not diff-gated. Regenerate
them when a layout changes.

## Console, network, server, accessibility

- **App code:** unchanged (`apps/mobile/lib` has no diff). FND-5 adds a unit
  test and docs, and no screen.
- **Device: skipped by owner decision (2026-12-10).** FND-5 changes no app
  code, so a device run is regression only. The owner stopped it as too slow
  for this ticket. A partial run on a fresh sandbox had already finished:
  - **Passed:** invoice_detail 4/4, invoice_register 3/3, dashboard 3/3,
    resume_revalidation 4/4, workspace_switch 6/6, navigation_shell 4/4.
  - **workspace_cache 3/4.** Its sign-out/sign-in test failed in the shared
    `signInThroughScreen` helper (the Email field was gone when it retried)
    right after the emulator had to be restarted. This is the cold-start
    sign-in timing flake recorded in INV-2. That helper and all app code are
    unchanged here, and the suite passed 4/4 on the same app code in INV-2's
    final batch.
  - **Not run:** the rest of the batch.
- **Server logs:** the generator fails on any backend ERROR or WARN line. All
  five generator runs (three calculation, two document) had none.
- **Network:** every generator request is to the local harness backend. The
  only non-2xx answers are the 11 deliberate refusals recorded as error cases.
  The first document run's credit-memo answer was JSON with base64, so the
  generator now decodes that form.
- **Web:** `apps/web` is unchanged. The web test only reads
  `formatInvoiceReportMoney`.
- **Accessibility:** no UI in this ticket.

## Pre-existing, not from this ticket

- `pnpm lint` fails in `@repo/backend` with 29 errors (`prefer-template`,
  `eqeqeq`) in 39 backend source files. None of those files is changed here;
  backend lint reads `src/**` only, and FND-5 changes no backend source (only
  two `package.json` script lines). The changed-files lint job checks only
  changed files.
- `.github/workflows/auto-draft-pr.yml` was already unformatted for Prettier
  at HEAD.
- `pnpm lint:ws` warns that `apps/ocr-worker` has no `package.json`. The
  warning is the same without this change.

## Final run (on this code)

| Check                                              | Result                                                                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter @repo/backend fixtures:calculation` | Exit 0, 34 cases, byte-identical across three runs on fresh harnesses                                            |
| `pnpm --filter @repo/backend fixtures:documents`   | Exit 0, 6 PDF samples                                                                                            |
| `flutter analyze` / `dart format`                  | No issues / clean (128 files)                                                                                    |
| `flutter test`                                     | 364 passed (INV-2's 325 + 39 FND-5)                                                                              |
| Contracts `node --test` (new test)                 | 19 passed                                                                                                        |
| `bash scripts/ci-unit-tests.sh`                    | Exit 0: node 1446 passed (1418 before + 24 web display + 4 gate), jest unchanged (2913 passed)                   |
| `pnpm typecheck`                                   | Clean                                                                                                            |
| `pnpm lint`                                        | Fails only in backend source files FND-5 doesn't touch (pre-existing, above); the new scripts are prettier-clean |
| Red checks                                         | Dart grouping → 16 fail; engine truncation → 4 fail; web USD → 23 fail; gate without label → exit 1              |
| Device                                             | Skipped by owner decision; partial regression run above                                                          |
| Teardown                                           | Sandbox stopped, no `qe-*` containers, device credentials removed                                                |

## Not in this ticket

- Partial-collection cases (COL-1, after PRD D1).
- Screen-level use of the fixtures (INV-5, INV-6, INV-9 and later).
