# Calculation golden fixtures (FND-5)

The app never calculates an authoritative amount (P05): totals, VAT, benefits,
withholding, credits and refunds come from the server as decimal strings, and
the app shows them digit for digit with `core/format/money.dart`
(`formatMoney`). FND-5 proves that the display is exact, using fixtures the
server itself produced.

- **Fixtures:** `packages/contracts/fixtures/calculation/`. The format, the
  generator and the approval rule are in
  [`packages/contracts/fixtures/README.md`](../../../packages/contracts/fixtures/README.md).
- **Test:** `test/fixtures/calculation_test.dart`, part of `flutter test`.
  It reads the shared files from the repository (`../../packages/...` from
  `apps/mobile`), so the Mobile workflow also runs when the fixtures change.

## What the test checks

| Group          | Check                                                                                                                                                                                                                        |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coverage       | Exactly the 13 guide §6 categories; each has at least one case; only partial collections is pending, and it names COL-1 and PRD D1; the rejected legacy facts are all error cases; case IDs are unique                       |
| Display parity | For every non-error case: every amount in `expected` is a decimal string with a display string, every display string has an amount, `formatMoney(amount)` equals the display exactly, and no amount arrived as a JSON number |
| Refusals       | Every error case has a 4xx status and a server message, and no amounts                                                                                                                                                       |

## Using them in feature tickets

INV-5, INV-6, INV-9 and later screens that show server totals reuse these
cases: show the server's values for a case's input and compare them with
`display`. A new case belongs in the generator
(`packages/e2e-web/scripts/calculation-cases.mjs`), never hand-written here.

The PDF samples in `packages/contracts/fixtures/documents/` (VAT, Non-VAT,
mixed, long multi-page, draft, credit memo) are the reference for the
full-screen viewer (INV-2) and later document tickets.
