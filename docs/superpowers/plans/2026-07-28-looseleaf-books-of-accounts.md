# Looseleaf Books of Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build persistent Source Documents and four derived looseleaf journals from the supplied workbook while extending the existing General Journal and General Ledger with matching seed postings.

**Architecture:** A company-scoped `looseleaf_source_documents` table is the single source of truth for sales and purchase source records. One oRPC CRUD API exposes those records and company heading data; a shared React workbench renders the Source Documents register and four deterministic workbook views. Existing GL tables and pages remain authoritative for General Journal and General Ledger.

**Tech Stack:** PostgreSQL, Drizzle ORM, NestJS, oRPC, Zod, React 19, Next.js, TanStack Query, Playwright, Jest.

## Global Constraints

- Match the worksheet columns and two-decimal calculations in `bir-forms/Sample Looseleaf Books of Accounts for Bookkeeping.xlsx`.
- Keep all seven accounting books on separate routes.
- Store source records in the database; do not use in-memory page state as the system of record.
- Reuse the existing General Journal and General Ledger tables.
- Preserve the supplied workbook unchanged.
- Use the existing blue/magenta accounting workspace visual language and sales-invoice interaction pattern.

---

### Task 1: Projection Contract and Tests

**Files:**
- Create: `packages/contracts/src/modules/v1/looseleaf-books/looseleaf-books.schema.ts`
- Create: `packages/contracts/src/modules/v1/looseleaf-books/looseleaf-books.contract.ts`
- Create: `apps/backend/src/modules/v1/looseleaf-books/looseleaf-books.projection.ts`
- Test: `apps/backend/src/modules/v1/looseleaf-books/looseleaf-books.projection.spec.ts`
- Modify: `packages/contracts/src/modules/v1/v1.contract.ts`

**Interfaces:**
- Produces: `LooseleafSourceDocumentSchema`, CRUD input schemas, `LooseleafBookPayloadSchema`, and `projectLooseleafDocument(document)`.
- Projection output contains `vatExclusiveAmount`, `vatAmount`, `vatableAmount`, `taxExemptAmount`, and `zeroRatedAmount` as two-decimal strings.

- [ ] **Step 1: Write the failing projection test**

```ts
expect(projectLooseleafDocument({
  documentType: "sale",
  taxTreatment: "vatable",
  grossAmount: "1000.00",
  vatRate: "0.12",
})).toMatchObject({
  vatExclusiveAmount: "892.86",
  vatAmount: "107.14",
  vatableAmount: "1000.00",
  taxExemptAmount: "0.00",
  zeroRatedAmount: "0.00",
})
```

- [ ] **Step 2: Run the test and verify RED**

Run: `pnpm --filter @repo/backend test -- looseleaf-books.projection.spec.ts --runInBand`

Expected: FAIL because the projection module does not exist.

- [ ] **Step 3: Implement schemas, contracts, and the minimal projection**

Use integer-cent rounding for displayed monetary values and return zero VAT for tax-exempt and zero-rated records.

- [ ] **Step 4: Run the test and typecheck**

Run:

```bash
pnpm --filter @repo/backend test -- looseleaf-books.projection.spec.ts --runInBand
pnpm --filter @repo/contracts typecheck
```

Expected: PASS.

### Task 2: Database Schema, Migration, and Seed Data

**Files:**
- Modify: `packages/db/src/schema.ts`
- Modify: `packages/db/src/seed.ts`
- Create: `packages/db/src/migrations/20260728120000_add_looseleaf_books.sql`

**Interfaces:**
- Produces: `looseleafDocumentTypeEnum`, `looseleafTaxTreatmentEnum`, and `looseleafSourceDocuments`.
- Unique key: `(company_id, reference_no)`.

- [ ] **Step 1: Add a schema smoke test to the projection spec**

Import the source document table and assert its exported symbol can be used by the service test. Run the backend test and verify it fails because the table export is absent.

- [ ] **Step 2: Implement Drizzle schema and SQL migration**

Create the two enums, table, foreign keys, unique index, company/date index, and document-type/date index.

- [ ] **Step 3: Seed workbook records and access routes**

Insert Customer 1 (PHP 1,000), Customer 2 (PHP 2,000), Supplier 1 (PHP 500), and Supplier 2 (PHP 350). Add the five new routes to `SEEDED_ADMIN_ROUTES` and grant them to existing super administrators in the migration.

- [ ] **Step 4: Add workbook-aligned GL seeds**

Add balanced posted entries for PHP 3,000 sales, PHP 850 purchases, and PHP 10,000 depreciation using existing finance accounts. Do not create duplicate GL tables.

- [ ] **Step 5: Typecheck database and verify migration syntax**

Run:

```bash
pnpm --filter @repo/db typecheck
pnpm --filter @repo/db build
```

Expected: PASS.

### Task 3: Persistent Looseleaf Books API

**Files:**
- Create: `apps/backend/src/modules/v1/looseleaf-books/looseleaf-books.service.ts`
- Create: `apps/backend/src/modules/v1/looseleaf-books/looseleaf-books.controller.ts`
- Create: `apps/backend/src/modules/v1/looseleaf-books/looseleaf-books.module.ts`
- Test: `apps/backend/src/modules/v1/looseleaf-books/looseleaf-books.service.spec.ts`
- Modify: `apps/backend/src/modules/v1/v1.module.ts`

**Interfaces:**
- `list(input): Promise<LooseleafBookPayload>`
- `get(id): Promise<LooseleafSourceDocument>`
- `create(input, actorId?): Promise<LooseleafSourceDocument>`
- `update(input): Promise<LooseleafSourceDocument>`
- `remove(id): Promise<void>`

- [ ] **Step 1: Write failing service tests**

Cover company heading data, document-type/date/search filters, positive amount validation, duplicate reference conflicts, update, and delete-not-found behavior against a specific fake database boundary.

- [ ] **Step 2: Run and verify RED**

Run: `pnpm --filter @repo/backend test -- looseleaf-books.service.spec.ts --runInBand`

Expected: FAIL because the service does not exist.

- [ ] **Step 3: Implement the service**

Resolve the requested company or the first configured company, apply SQL filters, map dates and numerics to contract strings, and join the company heading.

- [ ] **Step 4: Implement controller and module**

Wire list/get/create/update/delete handlers to the oRPC contract and use the authenticated user as `createdById` when available.

- [ ] **Step 5: Run focused tests and backend typecheck**

Run:

```bash
pnpm --filter @repo/backend test -- looseleaf-books --runInBand
pnpm --filter @repo/backend typecheck
```

Expected: PASS.

### Task 4: Query Hooks and Shared Workbench

**Files:**
- Create: `apps/web/features/looseleaf-books/api/use-looseleaf-books.ts`
- Create: `apps/web/features/looseleaf-books/lib/looseleaf-book-definitions.ts`
- Create: `apps/web/features/looseleaf-books/components/looseleaf-book-page.tsx`
- Test: `apps/web/e2e/looseleaf-book-projections.spec.ts`

**Interfaces:**
- `LooseleafBookKind = "source-documents" | "sales-book-journal" | "cash-receipts-journal" | "purchases-book-journal" | "cash-disbursements-journal"`
- `LooseleafBookPage({ kind })`
- Query and mutation hooks invalidate the common `looseleafBooks` key.

- [ ] **Step 1: Write a failing Playwright projection test**

Import the book definitions and assert literal workbook column sequences and the PHP 1,000 projection values. Run it and verify it fails because the definitions do not exist.

- [ ] **Step 2: Implement definitions and hooks**

Define workbook labels, document filters, column accessors, metrics, and the oRPC query/mutation hooks.

- [ ] **Step 3: Implement the shared workbench**

Build company heading, metrics, filters, scrollable journal table, source-record create/edit/detail/delete dialogs, loading, empty, and error states. Limit editable forms to source fields; derived amounts remain read-only.

- [ ] **Step 4: Run the projection test and web typecheck**

Run:

```bash
pnpm --filter @repo/web exec playwright test e2e/looseleaf-book-projections.spec.ts
pnpm --filter @repo/web typecheck
```

Expected: PASS.

### Task 5: Dedicated Pages and Navigation

**Files:**
- Create: `apps/web/app/(site)/(workspace)/accounting/source-documents/page.tsx`
- Create: `apps/web/app/(site)/(workspace)/accounting/sales-book-journal/page.tsx`
- Create: `apps/web/app/(site)/(workspace)/accounting/cash-receipts-journal/page.tsx`
- Create: `apps/web/app/(site)/(workspace)/accounting/purchases-book-journal/page.tsx`
- Create: `apps/web/app/(site)/(workspace)/accounting/cash-disbursements-journal/page.tsx`
- Modify: `packages/contracts/src/app-routes.ts`
- Modify: `apps/web/core/lib/route-access.ts`
- Modify: `apps/web/core/components/sidebar/app-sidebar.tsx`
- Test: `apps/web/e2e/looseleaf-books.spec.ts`

**Interfaces:**
- Each route renders one `LooseleafBookPage` kind.
- New routes reuse `accounting.general_journal` capability.

- [ ] **Step 1: Write the failing route test**

Authenticate once, visit all five new routes, and assert the page title plus workbook headers. Verify RED with 404s.

- [ ] **Step 2: Add routes and access rules**

Register all paths in `VISITABLE_APP_ROUTES`, route access, seeded permissions, and migration grants.

- [ ] **Step 3: Add pages and sidebar entries**

Place Source Documents in `SOURCE DOCUMENTS`; place Sales Book, Cash Receipts, Purchases Book, Cash Disbursements, General Journal, and General Ledger in `Books`.

- [ ] **Step 4: Run the route test**

Run: `pnpm --filter @repo/web exec playwright test e2e/looseleaf-books.spec.ts`

Expected: PASS.

### Task 6: Final Verification and Visual QA

**Files:**
- Modify only files required by defects found during verification.

**Interfaces:**
- No new interfaces.

- [ ] **Step 1: Run focused tests**

```bash
pnpm --filter @repo/backend test -- looseleaf-books --runInBand
pnpm --filter @repo/web exec playwright test e2e/looseleaf-book-projections.spec.ts e2e/looseleaf-books.spec.ts e2e/general-journal.spec.ts
```

- [ ] **Step 2: Run package checks**

```bash
pnpm --filter @repo/db typecheck
pnpm --filter @repo/contracts typecheck
pnpm --filter @repo/backend typecheck
pnpm --filter @repo/web typecheck
```

- [ ] **Step 3: Run focused lint and diff checks**

Lint every changed TypeScript/TSX file, then run `git diff --check`.

- [ ] **Step 4: Perform browser QA**

Capture desktop screenshots for all seven routes. Verify company identity, workbook column order, two-decimal values, dialogs, empty/error states, and horizontal scrolling without clipping.

- [ ] **Step 5: Commit**

Stage only the feature files and commit:

```bash
git commit -m "feat(accounting): add looseleaf books of accounts"
```
