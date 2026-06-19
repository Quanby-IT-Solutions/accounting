# New Ticket: Sales Invoice Posting And Numbering

Route: `/accounting/sales-invoice-official-receipt`  
Source stories: `QBY-SALES-NUMBERING-001`, `QBY-SALES-NUMBERING-002`, `QBY-SALES-NUMBERING-003`  
Priority: P0

## Scope

Update sale posting so it consumes one configured primary invoice series and no longer consumes an Official Receipt sequence when the sale is posted.

## Regulatory Basis

- BIR RMC No. 77-2024: Invoice is the primary evidence for sales of goods and services.
- Official Receipt, Payment Receipt, Collection Receipt, Billing Statement, and Statement of Account are supplementary documents under RR No. 7-2024 when issued for sale transactions.
- Taxpayers may use transaction-specific invoice labels such as Invoice, Sales Invoice, Cash Invoice, Charge Invoice, Billing Invoice, or Service Invoice.

Reference URL:

- `https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024.pdf`

## Tasks

- [ ] Resolve the posting document type from company issuing scope and invoice strategy.
- [ ] For `single_mixed`, consume one mixed primary invoice series.
- [ ] For `separate_goods_services`, consume goods invoice series for product-only sales and service invoice series for service/fee-only sales.
- [ ] Define behavior for mixed carts under `separate_goods_services`: block mixed line types unless a mixed primary invoice series exists.
- [ ] Stop fetching and incrementing `official_receipt` sequence during sale posting.
- [ ] Assign the generated invoice number as the primary sale document number.
- [ ] Preserve draft behavior: drafts must not consume official numbers.
- [ ] Preserve transaction safety: select and increment the series in one database transaction.
- [ ] Add audit records for successful number consumption and failed posting reason.
- [ ] Update journal entry descriptions, voids, refunds, returns, discounts, X readings, Z readings, and reports to use the primary invoice number label.

## Validation

- [ ] Block posting when setup is incomplete.
- [ ] Block posting when no valid active primary invoice series exists.
- [ ] Block posting when selected terminal is inactive or not linked to the selected branch.
- [ ] Block posting when series is exhausted.
- [ ] Block posting when line item types are incompatible with issuing scope.
- [ ] Ensure consumed invoice numbers are never reused.

## Data, Audit, Seed, And Tests

Likely files:

- `apps/backend/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service.ts`
- `packages/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema.ts`
- `packages/db/src/schema.ts`
- `apps/backend/src/modules/v1/x-readings/x-readings.service.ts`
- `apps/backend/src/modules/v1/z-readings/z-readings.service.ts`
- `apps/backend/src/modules/v1/void-transactions/void-transactions.service.ts`
- `apps/backend/src/modules/v1/refund-transactions/refund-transactions.service.ts`
- `apps/backend/src/modules/v1/sales-returns/sales-returns.service.ts`

Tests:

- [ ] Test posting assigns exactly one invoice number and advances exactly one series.
- [ ] Test posting does not advance payment receipt or official receipt sequence.
- [ ] Test exhausted invoice series blocks posting.
- [ ] Test draft save does not consume a number.
- [ ] Test void/refund/return preserves original invoice number.

## Done

- [ ] A posted sale has one compliant primary invoice number, and no sale-time Official Receipt number is consumed.
