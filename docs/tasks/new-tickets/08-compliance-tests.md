# New Ticket: BIR/DTI Compliance Test Coverage

Route: Cross-module test coverage  
Source stories: `QBY-QA-COMPLIANCE-001`, `QBY-QA-COMPLIANCE-002`, `QBY-QA-COMPLIANCE-003`  
Priority: P0

## Scope

Add focused E2E and backend tests for issuing scope, invoice series validation, setup gating, catalog restrictions, sale posting numbering, and invoice preview wording.

## Tasks

- [ ] Add company profile tests for issuing scope, invoice strategy, and DTI/PSIC descriptor.
- [ ] Add setup gate tests for missing branch, missing terminal, missing invoice series, missing catalog, missing customer, and missing Super Administrator context.
- [ ] Add POS terminal tests for active invoice series, invalid series range, exhausted series, and duplicate active series.
- [ ] Add products/services tests for goods-only, services-only, and goods-and-services scope rules.
- [ ] Add sales invoice posting tests for one-series consumption and no Official Receipt consumption.
- [ ] Add preview/template tests that the sale document is labeled as an invoice.
- [ ] Update seed data or test fixtures so goods-only, services-only, and goods-and-services scenarios can be exercised without brittle test setup.
- [ ] Keep existing setup and sales specs passing after wording changes.

## Required Scenarios

- [ ] Missing issuing scope blocks setup completion.
- [ ] Missing DTI/PSIC descriptor blocks setup completion.
- [ ] Missing invoice series blocks setup completion.
- [ ] Invalid `next_no` outside start/end range blocks save.
- [ ] Exhausted invoice series blocks sale posting.
- [ ] Duplicate active series per terminal/document type is rejected.
- [ ] Goods-only company cannot activate service or fee items.
- [ ] Services-only company cannot activate product items.
- [ ] Goods-and-services company can activate products and services.
- [ ] Draft sale does not consume a series number.
- [ ] Posted sale consumes exactly one primary invoice number.
- [ ] Posted sale does not consume Official Receipt sequence.
- [ ] Invoice preview displays invoice label, ATP/PTU, serial number, approved inclusive series, and line item details.

## Test Targets

E2E:

- [ ] `apps/web/e2e/04-first-login-setup.spec.ts`
- [ ] `apps/web/e2e/05-company-profile.spec.ts`
- [ ] `apps/web/e2e/pos-terminals.spec.ts`
- [ ] `apps/web/e2e/products-services.spec.ts`
- [ ] `apps/web/e2e/sales-invoice-official-receipt.spec.ts` or nearest existing sales invoice spec

Backend:

- [ ] Sales invoice posting service tests for transaction-safe series consumption.
- [ ] Products/services API tests for scope validation.
- [ ] Setup completion tests for complete and incomplete state.

Commands:

- [ ] `pnpm -F @repo/web test:e2e -- 04-first-login-setup.spec.ts`
- [ ] `pnpm -F @repo/web test:e2e -- 05-company-profile.spec.ts`
- [ ] `pnpm -F @repo/web test:e2e -- pos-terminals.spec.ts`
- [ ] `pnpm -F @repo/web test:e2e -- products-services.spec.ts`
- [ ] `pnpm -F @repo/backend test -- sales-invoice`
- [ ] `pnpm typecheck`

## Done

- [ ] Targeted tests cover the BIR/DTI setup correction and existing setup/sales flows remain green.
