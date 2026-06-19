# New Ticket: Invoice Preview And Template Wording

Route: `/accounting/receipt-template`, `/accounting/sales-invoice-official-receipt`  
Source stories: `QBY-DOC-INVOICE-001`, `QBY-DOC-INVOICE-002`, `QBY-DOC-INVOICE-003`  
Priority: P0

## Scope

Rename the sales document preview and template from receipt-first wording to BIR-safe invoice wording, while keeping payment receipts only for later collections.

## Regulatory Basis

- BIR sample invoice formats require the word "Invoice" to be printed prominently.
- Required invoice information includes seller identity, buyer details, serial number, transaction date, description of goods or nature of service, quantity, unit price/cost, amount, VAT breakdown when applicable, ATP/PTU details, and approved inclusive serial numbers.
- Payment Receipt is shown as a supplementary invoice/document for recording collection of payment or cash receipt.

Reference URL:

- `https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024%20Annex%20A1-B6.pdf`

## Tasks

- [ ] Change default template title from "Official Receipt" to a configured invoice label.
- [ ] Rename "receipt template" user-facing copy to "invoice template" where it refers to sale documents.
- [ ] Keep internal code names only when refactoring would create unnecessary churn, but ensure user-visible labels are invoice-safe.
- [ ] Show Invoice No. as the primary number in table, detail, preview, download, and PDF export.
- [ ] Show ATP number, PTU number, date issued if available, and approved inclusive series.
- [ ] Show seller registered name, trade name, TIN, branch code, registered address, branch, terminal code, MIN, serial number, and software version.
- [ ] Show buyer name, TIN, address, transaction date, and cash/credit sale indicator.
- [ ] Show line item description or nature of service, quantity, unit price/cost, gross amount, discount, VAT, and net amount.
- [ ] Preserve Payment Receipt / Official Receipt labels only for subsequent payment collection flows.
- [ ] Update sample preview data to use invoice examples.

## Validation

- [ ] Sale preview title includes the word "Invoice".
- [ ] Posted sale preview displays the primary invoice number.
- [ ] Sale preview does not label the primary sale document as Official Receipt.
- [ ] Payment collection preview can still use Payment Receipt or Official Receipt when appropriate.
- [ ] Non-VAT invoice template can show the required "not valid for claim of input tax" text when configured.

## Data, Audit, Seed, And Tests

Likely files:

- `apps/web/features/sales-invoice-official-receipt/lib/receipt-template.ts`
- `apps/web/features/sales-invoice-official-receipt/components/receipt-document.tsx`
- `apps/web/app/(site)/(workspace)/accounting/receipt-template/page.tsx`
- `apps/web/app/(site)/(workspace)/accounting/sales-invoice-official-receipt/page.tsx`
- `apps/backend/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service.ts`
- `packages/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema.ts`

Tests:

- [ ] Add E2E check that sale preview is an invoice.
- [ ] Add E2E check that ATP/PTU and approved series are visible.
- [ ] Add E2E check that Payment Receipt wording remains limited to collections.

## Done

- [ ] Sale documents render as invoices and collection documents remain separate supplementary receipts.
