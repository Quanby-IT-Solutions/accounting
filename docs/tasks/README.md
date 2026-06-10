# Quanby POS + Accounting Task Pack

This folder breaks the POS + Accounting backlog into implementation tasks for developers. The source backlog is `docs/quanby-pos-accounting-user-stories.md`.

Use the module-level task files first when assigning work:

- [Complete Module Task Index](./modules/00-index.md)

## Working Rules

- The only application role is `Super Administrator`.
- First login must land on `/accounting/company-profile`.
- Setup must be completed before normal operating modules are usable.
- Each page must keep its own route folder and page-specific implementation.
- Do not reintroduce generic dynamic accounting pages for module screens.
- Every task that changes business data must include validation, audit evidence, loading state, empty state, error state, and at least one test.

## Status Legend

- `[ ]` Not started
- `[~]` In progress
- `[x]` Done
- `[!]` Blocked

## Recommended Build Order

1. [Module Task Index](./modules/00-index.md)
2. [Authentication, Onboarding, and Navigation](./01-auth-onboarding-navigation.md)
3. [Required Setup Modules](./02-required-setup.md)
4. [POS Sales Lifecycle](./03-pos-sales-lifecycle.md)
5. [Finance Operations](./04-finance-operations.md)
6. [Books of Accounts](./05-books-of-accounts.md)
7. [Reports, Analytics, and Workflow Tasks](./06-reports-analytics-workflow.md)
8. [Audit, Backup, and Disaster Recovery](./07-audit-backup-dr.md)
9. [Cross-Module Platform Work](./08-cross-module-platform.md)

## Page Coverage

| Area                 | Routes                                                                                                                                                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth and onboarding  | `/login`, `/force-password-change`, `/accounting/company-profile`, `/dashboard`                                                                                                                                                                 |
| Setup                | `/accounting/company-profile`, `/accounting/chart-of-accounts`, `/accounting/tax-configuration`, `/accounting/branch-setup`, `/accounting/pos-terminals`, `/accounting/products-services`, `/accounting/customers`, `/accounting/users-roles`   |
| Sales                | `/accounting/sales-invoice-official-receipt`, `/accounting/discounts`, `/accounting/payments`, `/accounting/void-transactions`, `/accounting/refund-transactions`, `/accounting/sales-return`, `/accounting/x-reading`, `/accounting/z-reading` |
| Finance              | `/accounting/accounts-payable`, `/accounting/accounts-receivable`, `/accounting/billing-collections`, `/accounting/treasury`, `/accounting/reconciliation`, `/accounting/tax-management`, `/accounting/finance`                                 |
| Books                | `/accounting/accounting-engine`, `/accounting/general-journal`, `/accounting/general-ledger`, `/accounting/trial-balance`, `/accounting/financial-statements`                                                                                   |
| Reports and workflow | `/accounting/bir-reports`, `/accounting/bi-analytics`, `/accounting/task-manager`                                                                                                                                                               |
| Audit and BDR        | `/accounting/audit-trail`, `/accounting/backup-disaster-recovery`                                                                                                                                                                               |

## Common Definition of Done

- Page route opens directly without a blank screen or redirect loop.
- UI matches the existing Quanby shell and sidebar behavior.
- Data is loaded from persisted storage or a clearly isolated development adapter.
- Required form fields are enforced client-side and server-side.
- Status tabs, metrics, search, filter, pagination, and record actions work where applicable.
- Material actions create audit events.
- Seed data supports the page without manual database edits.
- Tests cover at least one happy path and one blocked or validation path.
