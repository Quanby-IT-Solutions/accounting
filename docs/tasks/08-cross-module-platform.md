# Tasks: Cross-Module Platform Work

Source stories: `QBY-XMOD-*`

## Module: Page Structure and Routing

Tasks:

- [ ] Keep all POS + Accounting pages under `apps/web/app/(site)/(workspace)/accounting`.
- [ ] Ensure each page has a specific folder with its own `page.tsx`.
- [ ] Do not use a catch-all dynamic route for accounting module pages.
- [ ] Remove imports of generic shared workbench screens from page files where the page needs dedicated behavior.
- [ ] Keep shared code limited to small UI primitives, data adapters, validators, formatters, and hooks.
- [ ] Add direct route smoke tests for every accounting page.
- [ ] Ensure each page has a loading, empty, error, and populated state.

## Module: Shared Tables and Record Modals

Tasks:

- [ ] Standardize table columns, status tabs, metric cards, search input, filters, pagination, and row action menus.
- [ ] Create reusable table primitives only when they do not hide page-specific business logic.
- [ ] Standardize create/edit/view modal behavior.
- [ ] Confirm cancel closes modals without saving partial data.
- [ ] Confirm save success closes modal, refreshes table, and shows feedback.
- [ ] Confirm save failure keeps user input and shows actionable errors.
- [ ] Add accessibility labels for action menus, icon buttons, dialogs, and form errors.
- [ ] Add tests for create modal, edit modal, validation failure, successful save, and cancel behavior.

## Module: Search, Filter, and Pagination

Tasks:

- [ ] Implement consistent search behavior across setup, sales, finance, books, reports, audit, and BDR pages.
- [ ] Add page-specific searchable fields for each module.
- [ ] Add status tab filtering with counts.
- [ ] Add date range filters where records are period-based.
- [ ] Preserve filters when pagination changes.
- [ ] Reset page number when search/filter criteria changes.
- [ ] Add empty state when filters return no records.
- [ ] Add tests for search, status filter, date filter, pagination, and no-results state.

## Module: Import, Export, and Print

Tasks:

- [ ] Define which modules support import, export, and print.
- [ ] Export filtered table data rather than all records unless explicitly selected.
- [ ] Print receipts, reports, readings, and statements with required business headers and totals.
- [ ] Validate import files before mutation and show row-level rejection reasons.
- [ ] Audit import, export, and print actions where compliance-sensitive.
- [ ] Add tests for filtered export, print preview, invalid import rows, and audit event creation.

## Module: Audit Integration

Tasks:

- [ ] Add audit helper/API that can be called by setup, sales, finance, books, reports, backup, and security flows.
- [ ] Capture old/new values where safe and useful.
- [ ] Capture source record references consistently.
- [ ] Mask sensitive values before saving audit details.
- [ ] Add audit events to seed data for development review.
- [ ] Add integration tests that prove major module actions create audit entries.

## Module: Schema, Seed, and Migrations

Tasks:

- [ ] Keep `packages/db/src/schema.ts` aligned with required setup fields and single-role Super Administrator behavior.
- [ ] Keep `packages/db/src/seed.ts` aligned with every not-null constraint.
- [ ] Keep pre-push data backfill logic safe for existing local databases.
- [ ] Add seed data for every accounting page in this task pack.
- [ ] Add realistic references between company, branches, terminals, products, customers, sales, payments, reports, journals, audit, and backup data.
- [ ] Verify `pnpm db:push` works against a database with older nullable seed data.
- [ ] Verify `pnpm --filter @repo/db build` passes after schema changes.

## Module: Testing and Quality

Tasks:

- [ ] Add route-level smoke coverage for all accounting pages.
- [ ] Add setup gate coverage for incomplete and complete setup.
- [ ] Add sales lifecycle coverage from invoice to payment to Z Reading.
- [ ] Add books coverage proving posted source transactions reach journal, ledger, trial balance, and statements.
- [ ] Add audit coverage for create, edit, post, void, refund, export, backup, and restore actions.
- [ ] Add responsive checks for desktop and mobile widths on login, setup, sales invoice, dashboard-style pages, and tables.
- [ ] Run typecheck before handoff.
- [ ] Run lint/build checks before handoff where available.

Done when:

- [ ] Developers can pick any module file and implement without guessing scope.
- [ ] All page-level work maps back to the user stories document.
- [ ] The product has a clear path from setup to transaction processing to reporting and audit.
