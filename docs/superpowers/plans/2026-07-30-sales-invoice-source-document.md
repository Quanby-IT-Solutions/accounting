# Sales Invoice Source Document Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Add Source Document → Sales Invoice open a complete, OCR-enabled sales invoice editor matching the supplied printed invoice.

**Architecture:** Extend the canonical sales invoice header and line tables, contracts, and service rather than creating a parallel source-document model. Add a focused frontend invoice-form model for line calculations and OCR normalization, then use it from the existing sales invoice page and receipt preview.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS, NestJS, Drizzle ORM/PostgreSQL, Zod, AWS Textract, Jest, and Playwright.

## Global Constraints

- Preserve the existing posting, document-series, customer, receipt-template, and looseleaf-book integrations.
- Use the existing QAS component and color system.
- Display no more than two header inputs per row; line items and totals use full-width table layouts.
- OCR results require user review before being applied.
- Monetary adjustments are non-negative and final amount due cannot be negative.

---

### Task 1: Sales invoice contract and persistence

**Files:**
- Modify: `packages/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema.ts`
- Modify: `packages/db/src/schema.ts`
- Create: `packages/db/src/migrations/20260730110000_add_sales_invoice_source_fields.sql`
- Modify: `apps/backend/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service.ts`
- Test: `apps/backend/src/modules/v1/sales-invoice-official-receipt/sales-invoice-source-fields.spec.ts`

**Interfaces:**
- Produces invoice fields `businessStyle`, `terms`, `oscaPwdIdNo`,
  `cardholderSignature`, `scPwdDiscount`, `withholdingTax`, and `additionalVat`.
- Produces line field `unit`.
- Create/update inputs accept the header fields and line unit; outputs and previews return them.

- [ ] Write a Jest contract test that parses a create payload containing every new field,
      accepts multiple line items, and rejects negative adjustments.
- [ ] Run the test and verify it fails because the fields are stripped or rejected.
- [ ] Add the Zod fields, Drizzle columns, and SQL migration.
- [ ] Update create, update, mapping, and preview logic; calculate final amount as canonical
      net less the two discounts/taxes plus additional VAT.
- [ ] Run the targeted Jest test, backend typecheck, and contracts build.

### Task 2: OCR aliases and table normalization

**Files:**
- Modify: `apps/backend/src/modules/ocr/textract.service.ts`
- Modify: `apps/backend/src/modules/ocr/textract.service.spec.ts`
- Create: `apps/web/features/sales-invoice-official-receipt/lib/sales-invoice-form-model.ts`
- Test: `apps/backend/src/modules/ocr/textract.service.spec.ts`
- Test: `apps/web/e2e/looseleaf-books.spec.ts`

**Interfaces:**
- OCR fields use snake-case aliases matching the requested labels.
- `normalizeSalesInvoiceOcr(result)` returns normalized header values, adjustment values,
  and rows shaped as `{ productServiceId, productServiceName, unit, description, quantity,
  unitPrice, discountAmount }`.
- `calculateInvoiceEditorTotals(lines, adjustments)` returns all displayed summary rows.

- [ ] Extend the Textract test with header queries and a Qty/Unit/Articles/Unit Price/Amount table.
- [ ] Run the test and verify the requested aliases are missing.
- [ ] Add all requested Textract invoice queries and robust header alias matching.
- [ ] Add a Playwright OCR fixture with the full field map and table rows.
- [ ] Run the Playwright test and verify the current one-line form cannot apply the data.
- [ ] Implement the pure OCR/table normalizer and totals calculator used by the UI.
- [ ] Re-run the targeted Jest test.

### Task 3: Complete printed-invoice editor

**Files:**
- Modify: `apps/web/app/(site)/(workspace)/accounting/sales-invoice/page.tsx`
- Modify: `apps/web/features/sales-invoice-official-receipt/components/receipt-document.tsx`
- Modify: `apps/web/features/sales-invoice-official-receipt/lib/receipt-template.ts`
- Test: `apps/web/e2e/looseleaf-books.spec.ts`
- Test: `apps/web/e2e/sales-invoice.spec.ts`

**Interfaces:**
- Manual Entry and OCR both open the same `Create Invoice` dialog.
- The editor exposes exact labels requested by the user.
- Add/remove line controls update an array of line items and summary totals immediately.
- Submission maps every row and header field to the extended API payload.

- [ ] Add Playwright assertions for every requested label, the five-column line table,
      add/remove behavior, and the complete totals section.
- [ ] Run the tests and verify the missing controls fail.
- [ ] Replace the single-line state with line-item array state and add the requested header fields.
- [ ] Build the printed-invoice-style header, line grid, and two-column totals panel using existing
      QAS controls and responsive breakpoints.
- [ ] Map manual and OCR data into the same form, preserve editing behavior, and submit all lines.
- [ ] Extend the live receipt preview with Unit, Business Style, Terms, OSCA/PWD details, and
      adjustment rows.
- [ ] Run the targeted Playwright tests until green.

### Task 4: Visual and production verification

**Files:**
- Modify only files above if QA reveals a defect.
- Capture: `/tmp/quanby-sales-invoice-source-document.png`

**Interfaces:**
- The browser workflow is Add Source Document → Sales Invoice → Manual Entry/Scan with OCR →
  review → create.

- [ ] Run frontend and backend typechecks, ESLint, targeted Jest tests, and Playwright tests.
- [ ] Open the desktop form and capture a screenshot at a viewport close to the supplied reference.
- [ ] Inspect the supplied image and implementation screenshot side by side for field order,
      line-table anatomy, totals hierarchy, typography, spacing, and palette.
- [ ] Repeat at a mobile viewport and fix clipping or overflow.
- [ ] Run the cache-free production web build.
- [ ] Commit the verified implementation.

