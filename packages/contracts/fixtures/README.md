# Golden fixtures (FND-5)

Server-produced fixtures that both clients run. The web and the mobile app
show the server's amounts; these files prove that each client's display
reproduces those amounts exactly (guide §6, PRD D9). The data is synthetic
(guide §10).

| Folder         | What                                                                                                                     | Written by                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| `calculation/` | Guide §6 calculation cases: input, the server's output as decimal strings, and the web's display string for every amount | `pnpm --filter @repo/backend fixtures:calculation` |
| `documents/`   | A saved PDF sample for each layout (guide §11): VAT, Non-VAT, Non-VAT mixed, long multi-page, draft, credit memo         | `pnpm --filter @repo/backend fixtures:documents`   |

Both commands start the E2E harness (a throwaway Postgres container, pushed
and demo-seeded; Docker is required, and no configured database is
reachable). They then build and start the real backend on it and run every
case through the real API, as the synthetic North (VAT) and South (Non-VAT)
administrators. The generator is
`packages/e2e-web/scripts/calculation-fixtures.mjs`, and the cases are in
`calculation-cases.mjs` beside it.

## `calculation/`

- `manifest.json` lists the 13 guide §6 categories with their file, the
  number of cases and error cases, and their status. `covered` means it has
  server-produced cases. `pending` names its owner and gate.
  - Partial collections is pending: no collection endpoint is mounted yet.
    COL-1 adds the partial-payment cases once product approves the
    collection scope (PRD D1). Until then its file holds the unpaid credit
    sale the server produces today.
- `<category>.json` holds `{ category, label, cases[] }`. Each case is:
  - `id`, `title`, `seller` (`vat` | `non_vat`), `kind`
    (`invoice` | `credit` | `refund`), `error`.
  - `input`: the request, with taxes named by the seed's codes (`VAT12`,
    `VATEX`, `ZERO`, `NONVAT`) and classified items by their statutory
    category (`product: "sc_pwd_20"`), never by database ID.
  - `expected`: what the server saved and answered.
    - `invoice` (the saved totals), `lines`, `summary` (the document summary
      from `/preview`, which also splits Non-VAT SSPT from exempt sales) and
      `statutoryDiscountBreakdown`.
    - For credits and refunds: `creditMemo`, `refund` and `invoiceAfter`.
    - Every amount is a decimal string.
  - `display`: for each amount, by path (`lines[0].vatAmount`), the web's
    display (`formatInvoiceReportMoney`, en-PH peso), for example
    `"₱1,120.00"`.
  - Error cases have no `expected` or `display`. Instead,
    `refused: { status, message }` holds the server's refusal.
- Dates, IDs, document numbers and timestamps are left out, so a regeneration
  is byte-identical unless the backend's results change.

### Who runs them

| Suite                     | Test                                                                                                                                                            |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mobile (`flutter test`)   | `apps/mobile/test/fixtures/calculation_test.dart`: `formatMoney` reproduces every display string; every guide §6 category is present; refusals carry no amounts |
| Contracts (`node --test`) | `test/calculation-fixtures.test.mjs`: the shared `calculateInvoiceAmounts` reproduces every ordinary saved line, as the server calls it once per line           |
| Web (`scripts/__tests__`) | `calculation-fixtures-display.test.mjs`: the web's `formatInvoiceReportMoney` gives every display string                                                        |

### Changing values

The `Calculation fixtures` workflow (`.github/workflows/calculation-fixtures.yml`)
regenerates the fixtures and runs `scripts/check-calculation-fixtures.mjs`. It
fails when:

1. **Drift:** the backend now produces values different from the committed
   ones. Regenerate, review the diff and commit it.
2. **Approval:** a pull request changes committed fixtures, and nobody has
   added the label `calculation-fixtures-approved` after reviewing the new
   values.

A new case goes in `calculation-cases.mjs`. Regenerate the fixtures and
commit both files; the approval label applies to that pull request too.

## `documents/`

Rendered by the backend from synthetic invoices through the same endpoints
the apps use: `POST /accounting/invoice-pdf` and
`GET /invoice-credits/{id}/pdf`. The draft is the long invoice's
server-calculated rows saved as an unposted draft in the throwaway database.
It is watermarked "DRAFT - NOT ISSUED" on every page.

PDF bytes carry render times, so these samples are **not** diff-checked.
Regenerate them when a layout changes. `manifest.json` names each file's
layout.
