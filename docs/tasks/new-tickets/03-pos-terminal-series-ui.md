# New Ticket: POS Terminal Invoice Series UI

Route: `/accounting/pos-terminals`  
Source stories: `QBY-SETUP-POS-SERIES-001`, `QBY-SETUP-POS-SERIES-002`, `QBY-SETUP-POS-SERIES-003`  
Priority: P0

## Scope

Update the POS Terminal setup screen so terminal readiness is based on invoice series, not receipt sequence wording.

## Tasks

- [ ] Replace visible "Receipt Sequence" labels with "Invoice Series".
- [ ] Show document title, prefix, approved inclusive series, next invoice number, ATP/PTU reference, and active/exhausted state.
- [ ] Rename table column and metric labels from receipt sequence to invoice series.
- [ ] Update preview sections to include "Invoice Series" and BIR series fields.
- [ ] Keep terminal identity fields: terminal code, MIN, serial number, model, branch, accreditation number, PTU number, software version, online status, and training mode.
- [ ] Update create/edit modal fields to save invoice series data through the API.
- [ ] Show a warning for exhausted or nearly exhausted active series.
- [ ] Update linked actions and seed notes so Sales Invoice consumes invoice series.

## Validation

- [ ] Require at least one active invoice series for an active production terminal.
- [ ] Validate `start_no <= next_no <= end_no`.
- [ ] Validate next number is within approved inclusive range.
- [ ] Validate terminal code, MIN, and serial number remain unique.
- [ ] Block Active status when terminal has no valid active invoice series.
- [ ] Block Active status when online status is Disabled.

## Data, Audit, Seed, And Tests

Likely files:

- `apps/web/app/(site)/(workspace)/accounting/pos-terminals/page.tsx`
- `apps/web/app/api/v1/pos-terminals/route.ts`
- `apps/web/e2e/pos-terminals.spec.ts`

Tests:

- [ ] Update E2E expectations from "Receipt Sequence" to "Invoice Series".
- [ ] Test invalid range blocks save.
- [ ] Test exhausted series is visible and blocks active terminal readiness.
- [ ] Test active compliant terminal with valid invoice series satisfies setup checks.

## Done

- [ ] POS Terminal setup clearly shows whether a terminal can issue compliant BIR invoices.
