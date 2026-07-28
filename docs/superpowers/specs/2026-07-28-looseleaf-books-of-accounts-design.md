# Looseleaf Books of Accounts Design

## Goal

Implement every bookkeeping worksheet represented by `Sample Looseleaf Books of Accounts for Bookkeeping.xlsx` as a persistent accounting workspace:

- Source Documents
- Sales Book Journal
- Cash Receipts Journal
- Purchases Book Journal
- Cash Disbursements Journal
- General Journal
- General Ledger

The workbook is the source of truth for labels, columns, calculations, and sample transactions. The application remains the system of record.

## Architecture

Use one company-scoped `looseleaf_source_documents` table for the sales and purchase source transactions. The Source Documents page performs CRUD against this table. The four special journals are deterministic views of the same records, so a correction to a source transaction is reflected consistently in every affected book.

The existing `gl_journal_entries`, `gl_journal_entry_lines`, and General Ledger service remain authoritative for the General Journal and General Ledger. Their schema already supports the workbook fields: date, explanation, reference, account title, debit, credit, and running balance. Workbook-aligned sample postings will be added to those existing tables instead of creating duplicate ledgers.

## Data Model

`looseleaf_source_documents` contains:

- `id`
- `company_id`
- `document_type`: `sale` or `purchase`
- `document_date`
- `party_tin`
- `party_name`
- `party_address`
- `invoice_no`
- `reference_no`, unique within a company
- `description`
- `tax_treatment`: `vatable`, `tax_exempt`, or `zero_rated`
- `gross_amount`
- `vat_rate`, default `0.12`
- `created_by_id`
- `created_at`
- `updated_at`

API responses include the company registered name, TIN, and business address so each page can reproduce the workbook heading.

## Journal Calculations

The system rounds displayed values to two decimal places.

- Sales Book Journal:
  - `vatableSales = grossAmount` for `vatable`
  - `taxExemptSales = grossAmount` for `tax_exempt`
  - `zeroRatedSales = grossAmount` for `zero_rated`
- Cash Receipts Journal:
  - `vatExclusiveSales = grossAmount / (1 + vatRate)` for `vatable`
  - `outputVat = grossAmount - vatExclusiveSales`
  - `vatableSales = grossAmount`
- Purchases Book Journal:
  - `vatablePurchases = grossAmount` for `vatable`
  - `vatExemptPurchases = grossAmount` for `tax_exempt`
- Cash Disbursements Journal:
  - `vatExclusivePurchase = grossAmount / (1 + vatRate)` for `vatable`
  - `inputVat = grossAmount - vatExclusivePurchase`
  - `grossPurchases = grossAmount`

Non-vatable records carry zero VAT. Zero-rated sales stay visible in the Sales Book and carry zero VAT in the Cash Receipts view.

## Pages and Navigation

Add dedicated routes for:

- `/accounting/source-documents`
- `/accounting/sales-book-journal`
- `/accounting/cash-receipts-journal`
- `/accounting/purchases-book-journal`
- `/accounting/cash-disbursements-journal`

Keep the existing:

- `/accounting/general-journal`
- `/accounting/general-ledger`

The five new pages share a focused `LooseleafBookPage` component. It provides:

- workbook-style registered-company heading;
- four summary metrics;
- search, transaction-type, tax-treatment, and date filters;
- a horizontally scrollable journal table with workbook columns;
- create/edit/detail/delete interactions for source records;
- loading, empty, validation, and API error states;
- currency and date formatting appropriate for Philippine bookkeeping.

The sidebar lists Source Documents in the source-document section and all six books in the Books section. All routes participate in route access and seeded administrator permissions.

## Validation and Error Handling

- Require document date, party name, reference number, description, and positive gross amount.
- Require invoice number for sales records.
- Reject duplicate company/reference combinations.
- Only permit the three workbook tax treatments.
- Apply server-side filtering and company scoping.
- Return clear not-found and conflict errors.

## Seed Data

Seed the workbook examples with complete, testable details:

- Customer 1 sale: PHP 1,000.00, vatable.
- Customer 2 sale: PHP 2,000.00, vatable.
- Supplier 1 purchase: PHP 500.00, vatable.
- Supplier 2 purchase: PHP 350.00, tax exempt.
- General Journal depreciation: PHP 10,000.00 debit to Depreciation Expense and credit to Accumulated Depreciation.
- General Ledger postings reflecting PHP 3,000.00 sales and PHP 850.00 purchases through balanced journal entries.

## Testing

- Unit-test the journal projection calculations with literal workbook expectations, including `1000 / 1.12 = 892.86` and VAT `107.14`.
- Test contract validation for required fields and positive amounts.
- Test the backend service’s company scoping, duplicate protection, CRUD behavior, and filters.
- Add Playwright coverage that opens each dedicated page and verifies its workbook column headings and seeded records.
- Run database, contracts, backend, and web type checks plus focused lint.
- Perform visual browser QA on all seven routes at desktop width and verify horizontal-table behavior.

## Scope Boundaries

- Do not modify or regenerate the supplied workbook.
- Do not replace the existing General Journal or General Ledger schema.
- Do not introduce VAT Relief export or BIR 2550Q automation in this change.
- Do not auto-post new source documents to the General Journal; the accounting engine remains responsible for posting workflows.
