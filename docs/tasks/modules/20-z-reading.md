# Module Tasks: Z Reading

Route: `/accounting/z-reading`  
Source stories: `QBY-SALES-ZR-001`, `QBY-SALES-ZR-002`  
Priority: P0

## Scope

Close terminal business day, lock included transactions, and feed BIR/books.

## Tasks

- [ ] Build page-specific Z Reading table, metrics, status tabs, filters, detail view, and close-day action.
- [ ] Generate by terminal, branch, and business date.
- [ ] Include receipt range, transaction count, gross sales, discounts, voids, refunds, returns, net sales, VAT breakdown, tender breakdown, cash variance, and closing totals.
- [ ] Close the business day for that terminal/date.
- [ ] Prevent duplicate Z Reading for the same terminal/date.
- [ ] Lock included sales, payments, voids, refunds, returns, and readings from ordinary edits.
- [ ] Feed Z Reading totals to BIR reports, analytics, and accounting books.
- [ ] Support print/export and reviewed/filed status.
- [ ] Add correction flow only if approved by product owner; otherwise block edits after close.

## Validation

- [ ] Require active terminal.
- [ ] Require setup complete.
- [ ] Validate no duplicate Z Reading exists.
- [ ] Validate all included posted transactions are balanced.
- [ ] Require variance notes for cash discrepancy.
- [ ] Block close if pending critical void/refund/payment state exists.

## Data, Audit, Seed, And Tests

- [ ] Seed pending, closed, reviewed, variance, and duplicate-prevention examples.
- [ ] Audit generate, close, lock, review, print, export, and correction attempt.
- [ ] Test duplicate prevention, transaction lock, report feed, books feed, variance note, and direct route load.

## Done

- [ ] A terminal/day can be closed once, safely, with reportable totals and locked source records.
