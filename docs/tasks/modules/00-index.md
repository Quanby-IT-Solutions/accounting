# Complete Module Task Index

This is the per-module developer handoff for Quanby POS + Accounting. Each file is scoped to one page, route, or cross-module platform slice.

## Assignment Rules

- Assign one module file to one developer unless the module is intentionally split.
- Do not merge multiple page implementations into a generic dynamic route.
- Keep each accounting page inside `apps/web/app/(site)/(workspace)/accounting/<module>/page.tsx`.
- Keep shared code small and explicit: validators, formatters, hooks, table primitives, and API helpers are fine; generic page workbenches are not.
- Every module must include page UI, data/API, validation, audit, seed, and tests before it is considered done.

## Auth and Onboarding

- [Login](./01-login.md)
- [Force Password Change](./02-force-password-change.md)
- [Accounting Home and Navigation](./03-accounting-home-navigation.md)
- [First-Login Setup Entry](./04-first-login-setup-entry.md)

## Required Setup

- [Company Profile](./05-company-profile.md)
- [Chart of Accounts](./06-chart-of-accounts.md)
- [Tax Configuration](./07-tax-configuration.md)
- [Branch Setup](./08-branch-setup.md)
- [POS Terminals](./09-pos-terminals.md)
- [Products and Services](./10-products-services.md)
- [Customers](./11-customers.md)
- [Users and Roles](./12-users-roles.md)

## POS Sales Lifecycle

- [Sales Invoice / Official Receipt](./13-sales-invoice-official-receipt.md)
- [Discounts](./14-discounts.md)
- [Payments](./15-payments.md)
- [Void Transactions](./16-void-transactions.md)
- [Refund Transactions](./17-refund-transactions.md)
- [Sales Return](./18-sales-return.md)
- [X Reading](./19-x-reading.md)
- [Z Reading](./20-z-reading.md)

## Finance Operations

- [Accounts Payable](./21-accounts-payable.md)
- [Accounts Receivable](./22-accounts-receivable.md)
- [Billing and Collections](./23-billing-collections.md)
- [Treasury](./24-treasury.md)
- [Reconciliation](./25-reconciliation.md)
- [Tax Management](./26-tax-management.md)
- [Finance Redirect](./27-finance-redirect.md)

## Books of Accounts

- [Accounting Engine](./28-accounting-engine.md)
- [General Journal](./29-general-journal.md)
- [General Ledger](./30-general-ledger.md)
- [Trial Balance](./31-trial-balance.md)
- [Financial Statements](./32-financial-statements.md)

## Reports, Analytics, and Workflow

- [BIR Reports](./33-bir-reports.md)
- [Business Intelligence and Analytics](./34-bi-analytics.md)
- [Task Manager](./35-task-manager.md)

## Audit, Backup, and Platform

- [Audit Trail](./36-audit-trail.md)
- [Backup and Disaster Recovery](./37-backup-disaster-recovery.md)
- [Cross-Module Platform](./38-cross-module-platform.md)

## Completion Checklist For Every Module

- [ ] Direct route loads without blank screen, runtime error, or access-denied state for Super Administrator.
- [ ] Page has its own implementation file and page-specific business behavior.
- [ ] Table/list has useful columns, search, filters, status tabs, pagination, and empty state.
- [ ] Create/edit/view actions are implemented where the module manages records.
- [ ] Required fields are validated in the UI and server/API layer.
- [ ] Material actions write audit events.
- [ ] Seed data exists and satisfies schema not-null constraints.
- [ ] Tests cover happy path, validation failure, and direct route load.
