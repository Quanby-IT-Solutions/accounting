# Module Tasks: Cross-Module Platform

Routes: all accounting routes  
Source stories: `QBY-XMOD-001` through `QBY-XMOD-006`  
Priority: P0

## Scope

Provide shared platform behavior that every module needs without replacing page-specific implementations.

## Page Structure Tasks

- [ ] Keep every POS + Accounting page under `apps/web/app/(site)/(workspace)/accounting`.
- [ ] Ensure every page has a specific folder and its own `page.tsx`.
- [ ] Do not add catch-all or dynamic routes for accounting module pages.
- [ ] Remove generic page workbench imports from modules that need dedicated behavior.
- [ ] Allow shared UI primitives only for repeated controls, not whole pages.
- [ ] Add route smoke coverage for every accounting page.

## Shared UI Tasks

- [ ] Standardize table layout, columns, status tabs, metric cards, search input, filters, pagination, row action menus, and empty state.
- [ ] Standardize create/edit/view modal behavior.
- [ ] Add consistent loading, saving, success, validation-error, server-error, and no-results states.
- [ ] Add accessible labels for buttons, menus, dialogs, form fields, and errors.
- [ ] Keep text inside cards/buttons from overflowing on mobile and desktop.
- [ ] Preserve Quanby visual style without large decorative landing-page sections.

## Data And API Tasks

- [ ] Define data access functions per module.
- [ ] Keep validators close to module/business logic.
- [ ] Share formatters for money, dates, statuses, TIN, receipt numbers, and account numbers.
- [ ] Add optimistic updates only where rollback is safe.
- [ ] Make all writes idempotent or protected from duplicate submit.
- [ ] Ensure every module can load seeded data immediately after `pnpm db:push` and seed.

## Audit Tasks

- [ ] Add central audit helper/API for module actions.
- [ ] Capture actor, timestamp, module, action, source record, reference, old values, new values, and reason where applicable.
- [ ] Mask secrets and sensitive identifiers.
- [ ] Add audit calls to create, edit, delete/archive, post, void, refund, approve, file, export, import, backup, restore, and security actions.
- [ ] Add tests that prove material actions create audit events.

## Schema And Seed Tasks

- [ ] Keep `packages/db/src/schema.ts` aligned with setup-required fields.
- [ ] Keep only Super Administrator role behavior in schema and seed.
- [ ] Keep `packages/db/src/seed.ts` aligned with every not-null constraint.
- [ ] Keep pre-push backfill safe for existing local databases.
- [ ] Seed records for every accounting page in this task pack.
- [ ] Seed realistic references between company, branches, terminals, products, customers, sales, payments, books, reports, audit, and backup data.
- [ ] Verify `pnpm db:push` works on older nullable local data.

## Testing Tasks

- [ ] Add direct route smoke test for each module page.
- [ ] Add setup gate tests for incomplete and complete setup.
- [ ] Add sales lifecycle test from invoice to payment to Z Reading.
- [ ] Add books test from source transaction to journal, ledger, trial balance, and statement.
- [ ] Add audit test for setup, sales, finance, books, report, export, backup, and restore actions.
- [ ] Add responsive checks for login, setup, sales invoice, dashboard/table pages, and report pages.
- [ ] Run typecheck before handoff.
- [ ] Run lint/build checks before handoff where available.

## Done

- [ ] Every module can be implemented independently while still sharing consistent platform behavior.
