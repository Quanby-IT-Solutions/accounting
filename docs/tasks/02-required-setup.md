# Tasks: Required Setup Modules

Source stories: `QBY-SETUP-*`

## Module: Company Profile

Route:

- `/accounting/company-profile`

Tasks:

- [ ] Replace placeholder content with page-specific company profile code.
- [ ] Implement create, edit, view, archive, and restore company profile actions.
- [ ] Add fields for TIN, RDO code, registered name, trade name, business style, registered address, registered email, registered phone, BIR certificate of registration number, PTU/accreditation number, software name, software version, and compliance notes.
- [ ] Validate TIN format, required RDO code, required registered contact details, and unique active company profile.
- [ ] Show status tabs for All, Draft, Active, For Review, and Archived.
- [ ] Show metrics for total profiles, active profiles, and review items.
- [ ] Add setup-complete evaluation for company profile.
- [ ] Audit create, edit, activate, archive, restore, and setup-complete changes.
- [ ] Seed one complete active company profile and at least one draft/review sample.
- [ ] Add tests for required fields, active profile uniqueness, setup completion, and audit creation.

## Module: Chart of Accounts

Route:

- `/accounting/chart-of-accounts`

Tasks:

- [ ] Build a page-specific chart of accounts table and form.
- [ ] Support account code, account name, class, normal balance, posting type, parent account, tax mapping, active flag, and notes.
- [ ] Validate unique account code and required account class.
- [ ] Add account classes: Asset, Liability, Equity, Revenue, Expense.
- [ ] Add normal balance options: Debit and Credit.
- [ ] Prevent deactivation of required system accounts while referenced by setup or transactions.
- [ ] Add required system account checklist for cash, sales revenue, output VAT, inventory, COGS, AR, AP, discounts, refunds, and retained earnings.
- [ ] Show setup progress based on required system account coverage.
- [ ] Seed a complete POS/accounting chart of accounts.
- [ ] Add tests for account creation, duplicate account code, required system accounts, and blocked deactivation.

## Module: Tax Configuration

Route:

- `/accounting/tax-configuration`

Tasks:

- [ ] Build tax configuration table, detail view, and create/edit form.
- [ ] Support tax code, tax name, rate, treatment, effective date, expiry date, output VAT account, discount VAT rule, and notes.
- [ ] Add treatments for VATable, zero-rated, VAT-exempt, non-VAT, and out-of-scope.
- [ ] Validate rate range, required effective date, and mapped output VAT account when rate is VATable.
- [ ] Prevent overlapping effective periods for the same tax code.
- [ ] Make active tax codes available to products and sales invoice lines.
- [ ] Add setup-complete check for at least one active VAT code and one active non-VAT/exempt code.
- [ ] Audit create, edit, activate, deactivate, and effective-date changes.
- [ ] Seed standard Philippine VAT and exempt tax examples.
- [ ] Add tests for rate validation, effective-date overlap, product mapping, and setup completeness.

## Module: Branch Setup

Route:

- `/accounting/branch-setup`

Tasks:

- [ ] Build branch setup table, detail panel, and create/edit form.
- [ ] Support branch code, branch name, branch type, RDO code, address, permit-to-use number, contact details, head office flag, and notes.
- [ ] Validate unique branch code and required RDO/permit data.
- [ ] Enforce exactly one head office branch unless the business explicitly archives it and assigns another.
- [ ] Prevent deleting branches used by terminals, users, sales, receipts, or reports.
- [ ] Make active branches available to POS terminals and user context.
- [ ] Add setup-complete check for one active head office branch.
- [ ] Audit branch create, edit, head office change, archive, and restore.
- [ ] Seed head office plus sample branches.
- [ ] Add tests for head office rule, required compliance data, linked terminal prevention, and setup completeness.

## Module: POS Terminals

Route:

- `/accounting/pos-terminals`

Tasks:

- [ ] Build POS terminal table, detail view, and create/edit form.
- [ ] Support terminal number, MIN, serial number, model, branch, accreditation number, permit-to-use number, software version, online status, receipt sequence, and notes.
- [ ] Validate unique terminal number, unique serial number, required model, required accreditation, and branch assignment.
- [ ] Add online, offline, training, disabled, and archived states.
- [ ] Create and maintain receipt sequence records per terminal.
- [ ] Prevent sales posting when terminal setup is incomplete or disabled.
- [ ] Add setup-complete check for one active terminal with a valid sequence.
- [ ] Audit terminal registration, configuration changes, status changes, and receipt sequence changes.
- [ ] Seed at least one active terminal and one training terminal.
- [ ] Add tests for required fields, duplicate serial number, sequence creation, and blocked sales posting.

## Module: Products and Services

Route:

- `/accounting/products-services`

Tasks:

- [ ] Build products/services table, detail view, and create/edit form.
- [ ] Support SKU, barcode, description, item type, category, price, cost, tax configuration, sales account, inventory account, COGS account, active flag, and notes.
- [ ] Validate required barcode, description, tax configuration, and accounting mappings.
- [ ] Validate price and cost are not negative.
- [ ] Support Product, Service, Fee, Discountable, and Non-discountable flags where needed.
- [ ] Default tax and account mappings into sales invoice lines.
- [ ] Prevent archiving active products referenced by open sales, refunds, returns, or inventory postings.
- [ ] Add setup-complete check for at least one active sellable item.
- [ ] Seed realistic products and services with full mappings.
- [ ] Add tests for required mappings, negative values, invoice defaults, and setup completeness.

## Module: Customers

Route:

- `/accounting/customers`

Tasks:

- [ ] Build customer master table, detail view, and create/edit form.
- [ ] Support customer number, customer name, customer type, TIN, email, phone, address, credit limit, AR status, and notes.
- [ ] Validate required TIN, email, phone, and address for non-walk-in customers.
- [ ] Create a protected walk-in customer used by cash sales.
- [ ] Prevent deletion of customers referenced by sales, AR invoices, payments, refunds, returns, or reports.
- [ ] Add credit eligibility states: Cash Only, Good Standing, Watchlist, Blocked.
- [ ] Block credit sales for blocked customers.
- [ ] Add setup-complete check for protected walk-in customer.
- [ ] Seed walk-in, individual, corporate, and government customers.
- [ ] Add tests for required fields, walk-in protection, credit blocking, and setup completeness.

## Module: Users and Roles

Route:

- `/accounting/users-roles`

Tasks:

- [ ] Build user management table, detail view, and edit form scoped to the single Super Administrator role.
- [ ] Remove any ability to create legacy role types.
- [ ] Support name, email, role display, active status, company context, branch context, terminal access, password status, last login, and notes.
- [ ] Validate that at least one active Super Administrator remains.
- [ ] Allow Super Administrator context assignment to active company, branch, and terminal.
- [ ] Show security status for password change required, locked, active, and disabled.
- [ ] Audit user updates, activation changes, context changes, and password status changes.
- [ ] Seed a single active Super Administrator.
- [ ] Add tests for role restriction, last-admin protection, context assignment, and audit creation.

Done when:

- [ ] Setup completion can be calculated from real persisted setup data.
- [ ] A seeded workspace can pass setup without manual edits.
- [ ] Every setup route has create/edit/search/filter/status behavior.
