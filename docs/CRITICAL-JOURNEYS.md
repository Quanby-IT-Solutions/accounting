# Critical User Journeys

Rule of thumb: if this flow broke in production, would it be an emergency?

Each journey below runs in the web e2e suite (`packages/e2e-web`) against a throwaway database seeded with the demo companies. Run it with `pnpm --filter @repo/e2e-web e2e`. Ported from the template's file in E2E-5. Journeys 1 to 4 pass locally against the harness (8 December 2026); the first CI run is the first on Linux.

| # | Journey | Why critical | E2E spec | Covered? |
|---|---|---|---|---|
| 1 | Sign in | No sign-in means no access to any workspace | `tests/auth.spec.ts`, `tests/auth-negative.spec.ts`, `tests/authenticated.spec.ts` | Yes |
| 2 | Issue an invoice: create and post one line, server-allocated number in the branch series, totals equal to the server's decimal strings (P05, P07) | Issuing invoices is the product's core flow | `tests/issue-invoice.spec.ts` | Yes |
| 3 | Open the issued invoice's saved PDF with the same number, after preparation finishes if it is pending (P13) | Buyers and auditors receive the PDF, not the screen | `tests/issue-invoice.spec.ts` | Yes |
| 4 | Buyer link: opens in a fresh browser without signing in and shows only that invoice; a wrong token gets the invalid-link page and a 404 | Buyers reach their invoice only through this link | `tests/issue-invoice.spec.ts` | Partly: an expired link is `fixme`, because the 7-day lifetime (`BUYER_LINK_TTL_MS`) is a constant with no override |
| 5 | Credit memo against an issued invoice (P10) | Corrections to issued invoices go only through credit memos | — | Not yet covered |

Workspace isolation and offline-worker safety are covered by `tests/workspace-isolation.spec.ts` and the `offline-worker*` specs (E2E-3, E2E-4).

## Notes on the invoice journey

- The create dialog has no separate draft step: "Create & Post Invoice" creates and posts in one request. The test checks the posted result of that request.
- The test uses the North client administrator, switches the branch workspace to `00001 · North Branch` ("All branches" can't issue, P04) and enters a new customer by name, so it needs nothing from the seed beyond the demo companies and their branch series. It writes nothing to the database except through the app's API.
- PDF preparation needs Playwright Chromium on the backend; the CI job installs it.

## Not critical (cover elsewhere)

Flows that matter but don't need E2E-level guarantees. Cover them with unit or backend e2e tests instead.

- Invoice calculation edge cases (discounts, SC/PWD benefits, withholding): `packages/contracts` unit tests.
- Report exports and filters: backend unit and e2e specs.
- BIR submission: gated and out of scope.
