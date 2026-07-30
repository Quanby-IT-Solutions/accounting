# Sales Invoice Source Document Design

## Objective

When a user chooses **Sales Invoice** from **Add Source Document**, both Manual Entry and
Scan with OCR must open the same complete sales-invoice creation workflow. The workflow
must follow the supplied printed invoice's visual hierarchy and preserve the accounting
system's existing posting, document-series, receipt-template, and looseleaf-book behavior.

## User Experience

The create dialog uses the existing QAS design system and remains responsive:

- Desktop: a wide modal with the editable invoice on the left and the existing live
  document preview on the right.
- Tablet/mobile: one column, with the preview below the editable invoice.
- The invoice editor mirrors the printed document:
  1. compact issuing setup;
  2. Sold To, TIN, Address, Business Style, Date, Terms, OSCA/PWD ID No., and
     Cardholder's Signature;
  3. an editable table with Qty, Unit, Articles, Unit Price, and Amount;
  4. the BIR sales and amount-due summary;
  5. actions to add/remove lines, cancel, save a draft, or create/post.

At least one line item is required. Amount is calculated per row from quantity and unit
price, less the row discount. Summary values are calculated from the line items and tax
configuration. SC/PWD discount, withholding tax, and additional VAT are explicit
adjustments. Calculated values remain visible and consistently formatted as Philippine
peso amounts.

## Data Model and API

The existing `sales_invoices` and `sales_invoice_lines` records remain canonical.

- Invoice header additions: business style, terms, OSCA/PWD ID number, cardholder
  signature, SC/PWD discount, withholding tax, and additional VAT.
- Line addition: unit.
- Customer name, TIN, and address continue to resolve through the customer record so
  existing accounting relationships remain intact.
- Existing computed VATable, VAT-exempt, zero-rated, VAT, gross, net, and balance fields
  continue to drive posting and reporting.
- Create, update, output, preview, and database schemas expose the new fields.
- A migration adds nullable text fields and zero-default numeric adjustment fields.

The final amount due is:

`existing invoice net amount - SC/PWD discount - withholding tax + additional VAT`

All adjustments must be non-negative and the final amount cannot be negative.

## OCR

AWS Textract queries must extract:

- invoice number, date, sold-to name, TIN, address, business style, terms;
- OSCA/PWD ID number and cardholder signature;
- VATable sales, VAT-exempt sales, VAT zero-rated sales, VAT amount;
- total sales VAT-inclusive, less VAT, net of VAT, SC/PWD discount, withholding tax,
  amount due, additional VAT, and total amount due;
- line-item table rows for Qty, Unit, Articles, Unit Price, and Amount.

OCR review remains mandatory. Applying OCR maps header fields, normalized table rows, and
monetary adjustments into the same manual-entry form. Low-confidence values remain
visible in the existing OCR review dialog before use.

## Error Handling

- Invalid or negative money values are rejected.
- Missing sold-to name, date, or line items blocks submission with a field-specific
  message.
- OCR rows that cannot be normalized are ignored rather than creating corrupt invoice
  lines; scalar fields still apply.
- Existing backend posting and document-series errors remain visible in the form.

## Verification

- Contract tests cover the extended create/update schemas.
- OCR parser tests cover aliases and invoice-table extraction.
- Frontend behavior tests cover opening from Add Source Document, all requested fields,
  multiple line items, calculated totals, and applying OCR.
- Typecheck, lint, targeted backend tests, Playwright browser QA, and a production web
  build must pass.
- Browser screenshots are compared with the supplied invoice for field order, table
  anatomy, totals hierarchy, typography, spacing, and responsive behavior.

