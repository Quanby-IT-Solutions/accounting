# Module Tasks: X Reading

Route: `/accounting/x-reading`  
Source stories: `QBY-SALES-XR-001`, `QBY-SALES-XR-002`  
Priority: P1

## Scope

Generate shift readings without closing or resetting the business day.

## Tasks

- [ ] Build page-specific X Reading table, metrics, status tabs, filters, detail view, and generate action.
- [ ] Generate reading by terminal, branch, shift, business date, and time range.
- [ ] Include receipt range, transaction count, gross sales, discounts, voids, refunds, returns, net sales, VAT breakdown, tender breakdown, expected cash, declared cash, and variance.
- [ ] Allow multiple X readings for the same terminal/day.
- [ ] Do not reset terminal totals or close business day.
- [ ] Require variance notes when declared cash differs from expected cash beyond threshold.
- [ ] Lock generated readings from edit except review notes/annotations.
- [ ] Support print/export.

## Validation

- [ ] Require active terminal.
- [ ] Require business date/shift scope.
- [ ] Validate setup is complete.
- [ ] Validate source transactions exist or show empty reading state.
- [ ] Require variance reason when threshold is exceeded.

## Data, Audit, Seed, And Tests

- [ ] Seed generated, reviewed, variance, and empty X Reading examples.
- [ ] Audit generate, review, annotation, print, export, and variance reason update.
- [ ] Test multiple readings, no-reset behavior, cash variance, source totals, export, and direct route load.

## Done

- [ ] Shift reading can be generated repeatedly without affecting Z Reading close behavior.
