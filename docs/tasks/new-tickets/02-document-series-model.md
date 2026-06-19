# New Ticket: Document Series Model

Route: Setup data model  
Source stories: `QBY-SETUP-SERIES-001`, `QBY-SETUP-SERIES-002`, `QBY-SETUP-SERIES-003`  
Priority: P0

## Scope

Introduce BIR document series controls for invoice numbering and move sale-numbering semantics away from receipt-oriented fields.

## Regulatory Basis

- BIR RMC No. 77-2024: Different invoice types or names must have separate serial number sets.
- BIR Form 1906 October 2025: ATP invoice application captures invoice description, VAT/non-VAT type, and serial number start/end.
- BIR sample invoice formats show ATP/PTU details and approved inclusive serial numbers on invoices.

Reference URLs:

- `https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024.pdf`
- `https://bir-cdn.bir.gov.ph/BIR/pdf/1906%20October%202025%20ENCS%20Final.pdf`
- `https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024%20Annex%20A1-B6.pdf`

## Tasks

- [ ] Add a `document_series` table or extend the existing `receipt_sequences` table into a generic document series model.
- [ ] Track company, branch, terminal, document type, document title, prefix, start number, end number, next number, ATP number, PTU number, date issued, VAT/non-VAT flag, and active status.
- [ ] Support these document types at minimum: `invoice`, `sales_invoice`, `service_invoice`, `billing_invoice`, `payment_receipt`.
- [ ] Mark invoice-like document types as primary sales documents and payment receipts as supplementary collection documents.
- [ ] Add migration to backfill existing terminal `sequence_prefix`, `sequence_start`, `sequence_end`, and `sequence_next` into active invoice series.
- [ ] Keep the existing terminal fields temporarily if needed for compatibility, but make the document series model the source of truth for posting.
- [ ] Add indexes/constraints to prevent duplicate active series per terminal and document type.
- [ ] Add audit support for series create, edit, activate, archive, and next-number changes.

## Validation

- [ ] Require prefix, start number, end number, and next number.
- [ ] Validate `start_no <= next_no <= end_no`.
- [ ] Reject inactive, archived, or exhausted series for sale posting.
- [ ] Prevent lowering `next_no` below the highest consumed number.
- [ ] Prevent deleting or hard-resetting a series with consumed numbers.
- [ ] Require ATP/PTU reference fields for production invoice series where the setup has BIR compliance enabled.

## Data, Audit, Seed, And Tests

Likely files:

- `packages/db/src/schema.ts`
- `packages/db/src/migrations/*`
- `packages/db/src/seed.ts`
- `apps/web/app/api/v1/pos-terminals/route.ts`
- `apps/backend/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service.ts`

Tests:

- [ ] Add migration test or seed verification that existing terminal ranges become invoice series.
- [ ] Add backend tests for duplicate active series and invalid ranges.
- [ ] Add backend tests for exhausted series rejection.

## Done

- [ ] Active sales posting can resolve one valid primary invoice series for the selected terminal and document type.
