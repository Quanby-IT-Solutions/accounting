# Quanby POS + Accounting User Stories

## Document Control

| Field          | Value                                                                                                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product        | Quanby POS + Accounting                                                                                                                                                                       |
| Scope          | First-login setup, POS sales, payments, discounts, AP, AR, billing, treasury, reconciliation, accounting books, BIR reports, analytics, task management, audit, backup, and disaster recovery |
| Primary Actor  | Super Administrator                                                                                                                                                                           |
| Role Model     | Single role only: `super_administrator`                                                                                                                                                       |
| Target Stack   | Next.js App Router, PostgreSQL/Supabase, Drizzle, Better Auth, ORPC, Playwright                                                                                                               |
| Source Screens | `/accounting/*` workspace pages and `apps/web/features/accounting-fmis/accounting-modules.ts`                                                                                                 |
| Last Updated   | June 10, 2026                                                                                                                                                                                 |

## Purpose

This document is the implementation backlog for Quanby POS + Accounting. It intentionally contains multiple detailed user stories per page because the application has deep setup, POS, accounting, finance, reporting, and compliance workflows.

All stories assume there is only one application role: `Super Administrator`. The role has full access to every Quanby page, but first login must force setup completion before normal dashboard and operating modules are usable.

## Story Standards

Each story should be implemented as a complete vertical slice:

- UI state: page, modal, table, form, filters, empty state, loading state, error state.
- Validation: required fields, numeric values, dates, references, and posting rules.
- Data: create, update, list, search, filter, status change, and traceability.
- Audit: material setup, sales, posting, report, security, backup, and deletion actions must create audit evidence.
- Tests: at least one happy path and one validation or blocked-action case for each high-priority story.

## Global Acceptance Criteria

- Given I log in as Super Administrator, when the session is valid, then I should land on `/accounting/company-profile` and see a first-login "Setup your account" workflow.
- Given setup is incomplete, when I try to open dashboard or operating modules directly, then I should be redirected back to setup.
- Given setup is complete, when I open any accounting route, then the page should load without a blank screen, runtime panic, failed persistence error, or access-denied message.
- Given a module has records, when I search, filter, paginate, or open a record, then the visible data should match the page-specific columns and status tabs.
- Given a record is created, edited, posted, voided, refunded, filed, exported, backed up, restored, or deleted, then the change should be traceable in audit logs with user, timestamp, module, action, and before/after values where applicable.
- Given a transaction affects money, tax, inventory, receivables, payables, bank, or ledger balances, when it is posted, then downstream reports and books should reflect the change consistently.

## Story Map

| Epic   | Area                                          | Outcome                                                                                                 |
| ------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Epic 1 | Authentication, first-login setup, navigation | Super Administrator lands on setup and can reach all pages                                              |
| Epic 2 | Required setup                                | Company, chart, tax, branch, terminal, product, customer, and user setup are complete                   |
| Epic 3 | POS sales lifecycle                           | Sales invoices, discounts, payments, voids, refunds, returns, X readings, and Z readings are controlled |
| Epic 4 | Finance operations                            | AP, AR, billing, treasury, reconciliation, and tax management are operational                           |
| Epic 5 | Books of accounts                             | Accounting engine, journal, ledger, trial balance, and financial statements are complete                |
| Epic 6 | Reporting, analytics, and tasks               | BIR reports, BI analytics, and workflow task management support review and follow-up                    |
| Epic 7 | Audit, backup, and disaster recovery          | Compliance evidence, backup jobs, restore tests, and DR outcomes are reviewable                         |

---

# Epic 1: Authentication, First-Login Setup, and Navigation

## Page: Login

**Route**: `/login`  
**Purpose**: Authenticate the Super Administrator and route them into setup first.

### QBY-AUTH-001: Sign in as Super Administrator

**User Story**  
As a Super Administrator, I want to sign in with my email and password, so that I can access Quanby POS + Accounting.

**Acceptance Criteria**

- Given I enter valid credentials, when I submit the login form, then a session cookie is created.
- Given login succeeds, when the app redirects, then I land on `/accounting/company-profile`.
- Given credentials are invalid, when I submit the form, then I see a generic invalid username or password message.
- Given the login request is pending, when I click Login, then the button should show a loading state and prevent duplicate submits.

### QBY-AUTH-002: Quick login seeded Super Administrator

**User Story**  
As a local developer or demo user, I want to use the seeded Super Administrator quick login, so that I can enter the workspace quickly.

**Acceptance Criteria**

- Given the quick login account is visible, when I click it, then the app signs in as `admin@quanby.com`.
- Given quick login succeeds, when redirect completes, then the first screen is the setup page.
- Given quick login fails, when the auth endpoint returns an error, then the form shows the same safe error behavior as manual login.

### QBY-AUTH-003: Enforce password-change before setup when required

**User Story**  
As a Super Administrator, I want forced password change to be handled before setup, so that the first operational session is secure.

**Acceptance Criteria**

- Given `mustChangePassword` is true or the password is expired, when I log in, then I am routed to `/force-password-change`.
- Given I complete the password change, when the session refreshes, then I am routed to `/accounting/company-profile`.
- Given I attempt to bypass the password change by URL, when the security policy still requires change, then I am redirected back to password change.

## Page: Setup Entry and Navigation

**Route**: `/accounting/company-profile`  
**Purpose**: Show first-login setup progress and give direct setup actions.

### QBY-ONBOARD-001: Show first-login setup panel

**User Story**  
As a Super Administrator, I want to see a clear "Setup your account" screen after login, so that I know the required setup before using the system.

**Acceptance Criteria**

- Given I log in successfully, when `/accounting/company-profile` loads, then I see "Setup your account" above the company profile records.
- Given the setup panel is visible, then it shows required setup areas, starting role, and first step.
- Given I click Continue Setup, then I navigate to the next setup page.
- Given I open the page on mobile, then the setup panel remains readable and all step links remain tappable.

### QBY-ONBOARD-002: Gate workspace until setup is complete

**User Story**  
As a Super Administrator, I want the app to block non-setup modules while setup is incomplete, so that transactions cannot be created with missing BIR or accounting configuration.

**Acceptance Criteria**

- Given setup checklist status is pending, when I open `/dashboard`, then I am redirected to `/accounting/company-profile`.
- Given setup checklist status is pending, when I open setup pages, then those pages are allowed.
- Given setup has required records and is marked complete, when I open operating pages, then the app allows access.
- Given setup cannot be checked because the database is unavailable, then the app fails closed to setup instead of allowing operational posting.

### QBY-NAV-001: Navigate all accounting pages as Super Administrator

**User Story**  
As a Super Administrator, I want sidebar and direct URL navigation to all accounting pages, so that I can work across setup, sales, books, finance, reports, and compliance.

**Acceptance Criteria**

- Given I am logged in, when I open `/accounting`, then I see grouped modules.
- Given I click a module card or sidebar link, then the correct route opens.
- Given I use search or direct URL, then the page loads if my session is valid.
- Given I open a route that redirects, such as `/accounting/finance`, then I land on the correct replacement route.

---

# Epic 2: Required Setup

## Page: Company Profile

**Route**: `/accounting/company-profile`  
**Key Data**: legal name, trade name, TIN, branch code, RDO code, BIR certificate, business address, registered email, registered phone, software name, software version, setup completion.

### QBY-SETUP-CP-001: Maintain taxpayer identity

**User Story**  
As a Super Administrator, I want to create and update the company taxpayer profile, so that all receipts, invoices, reports, and audit outputs use the correct registered business identity.

**Acceptance Criteria**

- Given I create a company profile, when legal name, trade name, TIN, branch code, RDO, BIR certificate, address, email, and phone are valid, then the record can be saved.
- Given a required company field is empty, when I save, then validation identifies the missing field.
- Given the TIN already exists, when I save a duplicate, then the system rejects the duplicate.
- Given the company is active, when reports or receipts render, then the registered profile is available to those outputs.

### QBY-SETUP-CP-002: Maintain BIR software visibility

**User Story**  
As a Super Administrator, I want software name and version captured in setup, so that official documents can show the correct POS and accounting system identity.

**Acceptance Criteria**

- Given I update software name or version, when I save the profile, then the new values are stored with the company.
- Given receipt preview is opened, when company setup exists, then software name and version are available in footer or compliance details.
- Given the software version is blank, when I save, then the system applies the default configured Quanby version or blocks save.

### QBY-SETUP-CP-003: Mark company profile setup complete

**User Story**  
As a Super Administrator, I want the company profile step to contribute to setup completion, so that the workspace can unlock only after required taxpayer information is valid.

**Acceptance Criteria**

- Given company profile required fields are complete, when setup state is evaluated, then company profile requirement is true.
- Given any required company profile field is missing, when setup state is evaluated, then company profile requirement is false.
- Given company profile setup changes after completion, when a required value is cleared, then setup should no longer be considered valid.

## Page: Chart of Accounts

**Route**: `/accounting/chart-of-accounts`  
**Key Data**: account code, account name, account type, normal balance, posting flag, posting use, tax mapping, active status.

### QBY-SETUP-COA-001: Create posting accounts

**User Story**  
As a Super Administrator, I want to create posting accounts, so that sales, VAT, discounts, refunds, inventory, cash, receivables, payables, and treasury transactions have valid ledger destinations.

**Acceptance Criteria**

- Given I create an account, when account code, name, type, and normal balance are valid, then the account is saved.
- Given the account code exists for the same company, when I save, then the system blocks the duplicate.
- Given `isPostingAccount` is false, when assigning posting rules, then the account should not be available as a transaction destination.

### QBY-SETUP-COA-002: Control account activation

**User Story**  
As a Super Administrator, I want to activate or deactivate accounts, so that old accounts remain historically visible but cannot be used in new postings.

**Acceptance Criteria**

- Given an account is inactive, when a new product, tax code, or posting rule is configured, then inactive accounts are excluded.
- Given an inactive account has historical postings, when I view the ledger, then historical entries still display.
- Given I reactivate an account, when a new transaction is configured, then it can be selected again.

### QBY-SETUP-COA-003: Validate required system accounts

**User Story**  
As a Super Administrator, I want the system to require default cash, AR, sales, VAT, inventory, COGS, discount, and return accounts, so that posting can run without manual fixes.

**Acceptance Criteria**

- Given setup is evaluated, when any required default account is missing, then chart of accounts setup remains incomplete.
- Given tax configuration needs an output VAT account, when no valid liability account exists, then setup blocks completion.
- Given product setup needs sales, inventory, and COGS accounts, when those accounts are missing, then product setup blocks completion.

## Page: Tax Configuration

**Route**: `/accounting/tax-configuration`  
**Key Data**: tax code, name, tax type, rate, output VAT account, default flag, effective dates, active status.

### QBY-SETUP-TAX-001: Configure VAT and non-VAT tax codes

**User Story**  
As a Super Administrator, I want to configure VATable, VAT-exempt, zero-rated, and non-VAT tax codes, so that invoice lines calculate tax correctly.

**Acceptance Criteria**

- Given I create a tax code, when code, name, tax type, rate, and output VAT account are valid, then the tax code is saved.
- Given tax type is VATable, when rate is entered, then the rate supports decimal precision.
- Given the tax code is inactive, when a new product or sale line is created, then the inactive tax code is not selectable.

### QBY-SETUP-TAX-002: Enforce effective dates

**User Story**  
As a Super Administrator, I want tax rules to have effective date control, so that future or expired tax rules do not affect the wrong sale period.

**Acceptance Criteria**

- Given a tax rule has a future effective date, when I create a sale before that date, then the tax code is unavailable or clearly marked unavailable.
- Given a tax rule has an effective-to date, when I create a sale after that date, then the rule is unavailable.
- Given a sale already used an older tax rule, when I review the sale later, then the original tax computation is preserved.

### QBY-SETUP-TAX-003: Map output VAT to accounting

**User Story**  
As a Super Administrator, I want every tax code mapped to an output VAT account, so that posted sales create correct accounting entries.

**Acceptance Criteria**

- Given I save a tax configuration, when output VAT account is missing, then the system blocks save.
- Given a VATable sale posts, when journal entries are generated, then output VAT is credited to the mapped account.
- Given a refund reverses VAT, when the refund posts, then the same mapped output VAT account is used for reversal.

## Page: Branch Setup

**Route**: `/accounting/branch-setup`  
**Key Data**: branch code, branch name, address, RDO code, permit to use number, head office flag, active status.

### QBY-SETUP-BR-001: Maintain branches

**User Story**  
As a Super Administrator, I want to maintain branch records, so that sales, terminals, reports, and accounting records are tied to the correct location.

**Acceptance Criteria**

- Given I create a branch, when code, name, address, RDO, and PTU number are valid, then the branch is saved.
- Given branch code already exists for the company, when I save, then the system blocks the duplicate.
- Given a branch is inactive, when creating a new terminal or sale, then that branch cannot be selected.

### QBY-SETUP-BR-002: Identify head office

**User Story**  
As a Super Administrator, I want to mark a branch as the head office, so that default branch setup and report grouping are clear.

**Acceptance Criteria**

- Given I mark a branch as head office, when no other head office exists, then it is saved.
- Given another head office already exists, when I mark a second branch as head office, then the system requires confirmation or switches the prior one off.
- Given the head office is active, when a new user or default terminal is created, then the head office can be suggested by default.

### QBY-SETUP-BR-003: Require branch compliance data

**User Story**  
As a Super Administrator, I want branch RDO and PTU fields required, so that each branch can support compliant receipts and reports.

**Acceptance Criteria**

- Given a branch lacks RDO code or PTU number, when setup is evaluated, then branch setup remains incomplete.
- Given a branch has complete compliance fields, when a POS terminal is assigned, then terminal setup can proceed.
- Given a BIR report is grouped by branch, when branch data is complete, then RDO and PTU details are available.

## Page: POS Terminals

**Route**: `/accounting/pos-terminals`  
**Key Data**: terminal code, branch, MIN, serial number, model, PTU number, accreditation number, receipt sequence, software version, online status.

### QBY-SETUP-POS-001: Register POS terminal identity

**User Story**  
As a Super Administrator, I want to register each POS terminal with MIN, serial, model, PTU, and accreditation details, so that sales can be tied to compliant device identifiers.

**Acceptance Criteria**

- Given I create a terminal, when terminal code, branch, MIN, serial number, model, PTU, and accreditation number are valid, then the terminal is saved.
- Given MIN already exists, when I save a duplicate, then the system blocks the duplicate.
- Given a terminal is inactive, when creating a sale, then it cannot be selected.

### QBY-SETUP-POS-002: Maintain receipt sequence

**User Story**  
As a Super Administrator, I want terminal receipt sequences configured, so that sales invoices and official receipts use correct numbering.

**Acceptance Criteria**

- Given a terminal has active receipt sequences, when a sale posts, then the next number is assigned.
- Given the next number exceeds the end number, when posting a sale, then the system blocks posting and warns that the sequence is exhausted.
- Given a sequence is advanced by a sale, when the transaction is voided, then the sequence number remains reserved for audit.

### QBY-SETUP-POS-003: Monitor terminal online state

**User Story**  
As a Super Administrator, I want to see terminal online, offline, and training state, so that I can monitor operational readiness.

**Acceptance Criteria**

- Given a terminal syncs, when the page loads, then last synced and online state are visible.
- Given a terminal is in training mode, when creating production sales, then it is not available for production posting.
- Given a terminal goes offline, when reviewing terminal status, then the row clearly shows offline state.

## Page: Products and Services

**Route**: `/accounting/products-services`  
**Key Data**: SKU, barcode, name, description, type, unit, price, cost, tax code, sales account, inventory account, COGS account, status.

### QBY-SETUP-PS-001: Maintain sellable items

**User Story**  
As a Super Administrator, I want to maintain products and services, so that invoice line items have default prices, tax treatment, and accounting mappings.

**Acceptance Criteria**

- Given I create an item, when SKU, barcode, name, description, type, unit, price, cost, tax code, and accounts are valid, then the item is saved.
- Given SKU already exists for the company, when I save, then the system blocks the duplicate.
- Given item status is inactive or archived, when creating a new sale, then the item is not selectable.

### QBY-SETUP-PS-002: Default tax and account mappings on invoice lines

**User Story**  
As a Super Administrator, I want item setup to default invoice line tax and accounts, so that cashiers do not manually choose posting rules for every sale.

**Acceptance Criteria**

- Given I select an item on a sale line, when the item has a tax code, then the sale line defaults to that tax code.
- Given I select an item with mapped sales, inventory, and COGS accounts, when posting runs, then those accounts are used.
- Given an item lacks any required account mapping, when setup is evaluated, then product setup remains incomplete.

### QBY-SETUP-PS-003: Validate price and cost fields

**User Story**  
As a Super Administrator, I want item price and cost validated, so that sales totals and inventory accounting are reliable.

**Acceptance Criteria**

- Given unit price is negative, when I save, then validation blocks the save.
- Given cost is negative, when I save, then validation blocks the save.
- Given item type is service, when inventory and COGS accounts are still required by schema, then the form must explain or default the required mappings.

## Page: Customers

**Route**: `/accounting/customers`  
**Key Data**: customer number, type, name, TIN, email, phone, address, credit limit, AR status, active flag.

### QBY-SETUP-CUS-001: Maintain customer master records

**User Story**  
As a Super Administrator, I want to maintain customer records, so that invoices, receipts, AR collections, refunds, and reports reference accurate customer details.

**Acceptance Criteria**

- Given I create a customer, when number, type, name, TIN, email, phone, and address are valid, then the customer is saved.
- Given customer number already exists for the company, when I save, then the system blocks the duplicate.
- Given customer is inactive, when creating a new sale or AR invoice, then the customer cannot be selected.

### QBY-SETUP-CUS-002: Support walk-in customers

**User Story**  
As a Super Administrator, I want a default walk-in customer, so that POS sales can be completed quickly while still preserving a valid customer reference.

**Acceptance Criteria**

- Given the default walk-in customer exists, when a new POS sale starts, then it can default to Walk-in Customer.
- Given the walk-in customer has placeholder TIN/contact values, when receipts print, then the output remains compliant with configured business rules.
- Given the walk-in customer is deactivated, when creating a sale, then the system warns that a default customer is missing.

### QBY-SETUP-CUS-003: Control credit sale eligibility

**User Story**  
As a Super Administrator, I want customer credit status and credit limit visible, so that credit sales and receivable balances are controlled.

**Acceptance Criteria**

- Given a customer is cash-only, when I attempt a credit sale, then the system blocks or warns based on policy.
- Given a customer is over limit, when I create a credit sale, then the system blocks posting or requires explicit approval.
- Given a customer is good standing, when I create a credit sale within limit, then AR tracking is allowed.

## Page: Users and Roles

**Route**: `/accounting/users-roles`  
**Key Data**: user name, email, role, branch, terminal access, status, password change flag, review date.

### QBY-SETUP-UAM-001: Maintain the Super Administrator account

**User Story**  
As a Super Administrator, I want to maintain the only system role and account details, so that access control remains simple and consistent.

**Acceptance Criteria**

- Given I create or edit a user, when role is selected, then only Super Administrator is available.
- Given legacy role values exist, when the database migration runs, then they are normalized to `super_administrator`.
- Given a user is suspended, when login is attempted, then the system blocks access.

### QBY-SETUP-UAM-002: Assign company, branch, and terminal context

**User Story**  
As a Super Administrator, I want the admin user linked to company, branch, and terminal context, so that setup and reports can infer the correct workspace.

**Acceptance Criteria**

- Given the admin user has no company, when setup is evaluated, then the system falls back safely to the first company or requires assignment.
- Given a branch is assigned, when creating a sale or report, then that branch can be used as default context.
- Given terminal access is assigned, when POS terminal lists are filtered, then assigned terminals are visible.

### QBY-SETUP-UAM-003: Review security status

**User Story**  
As a Super Administrator, I want to review security status, so that password compliance, lockout, suspension, and last-login behavior are visible.

**Acceptance Criteria**

- Given a user must change password, when the user logs in, then the system routes to forced password change.
- Given failed login count reaches the lockout threshold, when login is attempted, then the account is locked.
- Given last login and last review dates exist, when I open Users and Roles, then the page shows current security posture.

---

# Epic 3: POS Sales Lifecycle

## Page: Sales Invoice / Official Receipt

**Route**: `/accounting/sales-invoice-official-receipt`  
**Key Data**: OR/SI number, customer, invoice date, due date, branch, terminal, line items, gross, discount, VAT, net, amount paid, tender, posting status, template settings.

### QBY-SALES-INV-001: Create invoice header

**User Story**  
As a Super Administrator, I want to create a sales invoice or official receipt header, so that each sale has customer, branch, terminal, date, and document metadata.

**Acceptance Criteria**

- Given required setup exists, when I click Add Sales Invoice / OR, then the editor opens.
- Given customer, branch, terminal, invoice date, and document type are valid, when I save draft, then the header is stored.
- Given branch or terminal is missing, when I attempt to save or post, then the system blocks the transaction.

### QBY-SALES-INV-002: Add line items and compute totals

**User Story**  
As a Super Administrator, I want to add line items with quantity, unit price, discount, tax code, and account, so that the invoice total is accurate.

**Acceptance Criteria**

- Given I add a product or service line, when SKU is selected, then description, price, tax code, and accounts default from setup.
- Given quantity, price, or discount changes, when the line recalculates, then gross, discount, VAT, VAT-exempt, zero-rated, and net totals update.
- Given a required line field is missing, when I post, then validation identifies the line and field.

### QBY-SALES-INV-003: Preview compliant receipt

**User Story**  
As a Super Administrator, I want to preview the receipt before posting, so that company, customer, terminal, line, tax, discount, and footer details are correct.

**Acceptance Criteria**

- Given invoice data exists, when preview opens, then it shows company name, TIN, address, software version, branch, terminal, MIN, serial, PTU, OR/SI number, line items, tax breakdown, and tender summary.
- Given I customize document label or visible columns, when settings change, then preview updates immediately.
- Given preview data is incomplete, when I attempt to print or post, then the system blocks the action.

### QBY-SALES-INV-004: Save and post sale

**User Story**  
As a Super Administrator, I want to save drafts and post final sales, so that draft work is preserved and final transactions feed payments, accounting, BIR reports, and audit.

**Acceptance Criteria**

- Given invoice is draft, when I save, then it remains editable.
- Given invoice is valid and posted, when posting completes, then sequence number, status, totals, and audit event are recorded.
- Given invoice is posted, when I attempt to edit amount fields, then the system prevents direct modification and requires void/refund/return flows.

## Page: Discounts

**Route**: `/accounting/discounts`  
**Key Data**: discount type, beneficiary, ID number, OR/SI number, gross, VAT adjustment, discount amount, approval, notes.

### QBY-SALES-DISC-001: Capture statutory discount details

**User Story**  
As a Super Administrator, I want to capture Senior Citizen, PWD, Solo Parent, National Athlete, promo, and manual discount details, so that the invoice has legal supporting data.

**Acceptance Criteria**

- Given a statutory discount is applied, when beneficiary name and ID are required, then save is blocked until they are entered.
- Given a discount is applied to a VATable line, when totals calculate, then VAT impact and discount amount are computed separately.
- Given discount details are saved, when BIR discount report runs, then beneficiary and approval details are included.

### QBY-SALES-DISC-002: Approve discount exceptions

**User Story**  
As a Super Administrator, I want discount approvals captured, so that manual and high-value discounts are controlled.

**Acceptance Criteria**

- Given a discount type requires approval, when saving without approver, then the system blocks or marks for review.
- Given an approver is recorded, when the discount posts, then approver is visible in discount records and audit trail.
- Given a discount is rejected or archived, when reports run, then it is excluded from posted discount totals.

### QBY-SALES-DISC-003: Trace discount to sale and accounting

**User Story**  
As a Super Administrator, I want each discount tied to OR/SI and discount account, so that accounting and compliance reports reconcile.

**Acceptance Criteria**

- Given a discount is linked to an invoice, when I open the invoice, then the discount appears in the line or totals.
- Given accounting entries generate, when discount exists, then discount debit and VAT adjustment are included.
- Given discount report is generated, then the OR/SI number and amount reconcile to sales totals.

## Page: Payments

**Route**: `/accounting/payments`  
**Key Data**: payment number, OR/SI number, tender, reference, amount, change, cashier, reconciliation status, notes.

### QBY-SALES-PAY-001: Record tendered payment

**User Story**  
As a Super Administrator, I want to record cash, card, e-wallet, bank transfer, check, or credit sale payment, so that settlement status is accurate.

**Acceptance Criteria**

- Given a posted invoice exists, when I record payment, then payment links to that invoice.
- Given tender type requires reference, when reference is missing, then validation blocks save.
- Given amount paid equals balance due, when saved, then invoice is marked paid.

### QBY-SALES-PAY-002: Calculate change and balance due

**User Story**  
As a Super Administrator, I want the payment form to calculate change or remaining balance, so that cashier accountability and AR are accurate.

**Acceptance Criteria**

- Given cash tender exceeds amount due, when payment saves, then change due is calculated.
- Given payment is partial, when credit sale is allowed, then remaining balance is tracked as receivable.
- Given payment is overpaid for non-cash tender, when save is attempted, then the system warns or blocks based on policy.

### QBY-SALES-PAY-003: Reconcile payment

**User Story**  
As a Super Administrator, I want payment reconciliation status tracked, so that bank, card, e-wallet, and cash records can be cleared later.

**Acceptance Criteria**

- Given a payment is recorded, when it is not yet matched to treasury or settlement records, then status is unreconciled.
- Given a payment is matched to treasury or bank data, when reconciliation runs, then status is reconciled.
- Given reconciliation status changes, then audit captures user, old status, and new status.

## Page: Void Transactions

**Route**: `/accounting/void-transactions`  
**Key Data**: void number, original OR/SI, cashier, reason, approver, reversal JE, notes.

### QBY-SALES-VOID-001: Request transaction void

**User Story**  
As a Super Administrator, I want to void an erroneous posted transaction with reason and approval, so that incorrect sales are reversed without deleting evidence.

**Acceptance Criteria**

- Given a posted transaction exists, when I create a void request, then original OR/SI and reason are required.
- Given the transaction is already voided, when I try to void again, then the system blocks duplicate voiding.
- Given void is created, when I open audit trail, then void reason and user are visible.

### QBY-SALES-VOID-002: Generate reversal journal entry

**User Story**  
As a Super Administrator, I want voided transactions to generate reversal entries, so that books remain balanced.

**Acceptance Criteria**

- Given a void is approved, when accounting engine processes it, then a reversal JE is created.
- Given the reversal entry is unbalanced, when posting is attempted, then posting is blocked.
- Given the reversal JE posts, when ledger is reviewed, then original and reversal references are traceable.

### QBY-SALES-VOID-003: Preserve receipt sequence

**User Story**  
As a Super Administrator, I want voided receipts preserved in sequence, so that BIR sequence audit remains intact.

**Acceptance Criteria**

- Given a receipt is voided, when sequence is reviewed, then the original receipt number remains consumed.
- Given BIR void report runs, then original OR/SI, void reason, approver, and reversal reference appear.
- Given a voided receipt appears in sales reports, then it is clearly classified as voided and excluded from net sales where required.

## Page: Refund Transactions

**Route**: `/accounting/refund-transactions`  
**Key Data**: refund number, original OR/SI, customer, tender, gross refund, VAT reversal, approver, notes.

### QBY-SALES-REF-001: Create refund document

**User Story**  
As a Super Administrator, I want to create refund records linked to original sales, so that customer refunds are controlled and auditable.

**Acceptance Criteria**

- Given an original sale exists, when I create refund, then original OR/SI and customer are required.
- Given refund amount exceeds refundable balance, when saving, then the system blocks the refund.
- Given refund is saved, when customer history is opened, then refund is visible.

### QBY-SALES-REF-002: Reverse VAT and tender

**User Story**  
As a Super Administrator, I want refund VAT and tender reversals calculated, so that cash, bank, receivable, and VAT accounts are accurate.

**Acceptance Criteria**

- Given refund includes VATable items, when refund posts, then VAT reversal is calculated.
- Given refund tender is cash, card, bank, or e-wallet, then the correct clearing account is used.
- Given refund posts, then accounting engine creates balanced refund entries.

### QBY-SALES-REF-003: Report refunds for compliance

**User Story**  
As a Super Administrator, I want refunds included in BIR and management reports, so that sales deductions are transparent.

**Acceptance Criteria**

- Given refund records exist, when refund report runs, then refund number, original OR/SI, amount, VAT reversal, customer, and approver appear.
- Given daily sales report runs, then refunds reduce net sales according to report rules.
- Given a refund is voided or reversed, then reports preserve both the original refund and reversal trail.

## Page: Sales Return

**Route**: `/accounting/sales-return`  
**Key Data**: return number, original OR/SI, item, quantity, reason, adjustment amount, refund link, notes.

### QBY-SALES-RET-001: Record returned item

**User Story**  
As a Super Administrator, I want to record returned items, so that inventory, sales adjustments, and customer service history are complete.

**Acceptance Criteria**

- Given original sale exists, when I create return, then original OR/SI, item, quantity, and reason are required.
- Given return quantity exceeds sold quantity, when saving, then the system blocks the return.
- Given return is saved, then it appears in return table and customer transaction history.

### QBY-SALES-RET-002: Link return to refund or credit memo

**User Story**  
As a Super Administrator, I want sales returns linked to refund or credit documents, so that financial settlement is clear.

**Acceptance Criteria**

- Given a return produces cash back, when refund is created, then the return references the refund number.
- Given a return produces credit, when credit memo is created, then the return references the credit memo.
- Given return is unresolved, then status remains pending or for review.

### QBY-SALES-RET-003: Post return adjustment

**User Story**  
As a Super Administrator, I want returns to post accounting adjustments, so that sales and inventory balances are correct.

**Acceptance Criteria**

- Given a product return is approved, when posting runs, then sales return, VAT reversal, inventory, and COGS adjustments are generated.
- Given a service return is approved, then only revenue, VAT, and receivable/cash adjustments apply.
- Given posting fails, then return remains unposted with a clear error.

## Page: X Reading

**Route**: `/accounting/x-reading`  
**Key Data**: shift number, cashier, terminal, opening cash, cash sales, non-cash sales, voids, refunds, accountability.

### QBY-SALES-XR-001: Generate shift reading without reset

**User Story**  
As a Super Administrator, I want to generate X Reading during a shift, so that sales and cashier accountability can be reviewed without closing the day.

**Acceptance Criteria**

- Given an open shift has sales, when X Reading is generated, then it includes cash sales, non-cash sales, voids, refunds, discounts, and accountability.
- Given X Reading is generated, then the shift remains open.
- Given new sales occur after X Reading, when another X Reading runs, then totals include the new activity.

### QBY-SALES-XR-002: Compare expected and actual cash

**User Story**  
As a Super Administrator, I want X Reading to compare accountability, so that cashier variance can be identified before day close.

**Acceptance Criteria**

- Given opening cash and cash sales exist, when accountability is calculated, then expected cash is shown.
- Given actual cash count is entered, when variance exists, then variance is highlighted.
- Given variance exceeds threshold, then the reading is marked for review.

## Page: Z Reading

**Route**: `/accounting/z-reading`  
**Key Data**: Z number, terminal, business date, receipt range, VAT sales, exempt sales, discounts, voids, reset counter.

### QBY-SALES-ZR-001: Close business day

**User Story**  
As a Super Administrator, I want to generate Z Reading at end of day, so that the terminal day is closed and totals are preserved for BIR compliance.

**Acceptance Criteria**

- Given a terminal has open business day sales, when Z Reading is generated, then receipt range, sales totals, VAT, discounts, voids, refunds, and reset counter are recorded.
- Given Z Reading completes, then sales for the closed day cannot be directly edited.
- Given Z Reading fails, then the day remains open and the error is visible.

### QBY-SALES-ZR-002: Prevent duplicate Z Reading

**User Story**  
As a Super Administrator, I want one final Z Reading per terminal and business date, so that day-end reports are not duplicated.

**Acceptance Criteria**

- Given a Z Reading exists for terminal and business date, when I try to generate another, then the system blocks it.
- Given a correction is required, when approved, then the system creates an adjustment record instead of replacing the original.
- Given BIR reports are generated, then Z Reading data is the source for closed-day totals.

---

# Epic 4: Finance Operations

## Page: Accounts Payable

**Route**: `/accounting/accounts-payable`  
**Key Data**: purchase orders, invoice matches, disbursement vouchers, discrepancies, vendor, amount, approval, payment status.

### QBY-FIN-AP-001: Create purchase order

**User Story**  
As a Super Administrator, I want to create purchase orders, so that vendor commitments are recorded before invoices and disbursements.

**Acceptance Criteria**

- Given I create a PO, when vendor, description, amount, fund/source, and status are valid, then the PO is saved.
- Given required PO fields are missing, when saving, then the form shows validation.
- Given PO is approved, when invoice matching starts, then the PO is selectable.

### QBY-FIN-AP-002: Match supplier invoice to PO

**User Story**  
As a Super Administrator, I want to match invoices to purchase orders, so that payables are validated before payment.

**Acceptance Criteria**

- Given invoice amount matches PO amount within tolerance, when matched, then status becomes matched or ready for DV.
- Given invoice amount differs from PO amount, when matched, then a discrepancy can be logged.
- Given invoice lacks PO reference, when save is attempted, then validation blocks or marks it as exception based on policy.

### QBY-FIN-AP-003: Prepare disbursement voucher

**User Story**  
As a Super Administrator, I want to prepare disbursement vouchers from approved payables, so that payments can be controlled and posted.

**Acceptance Criteria**

- Given matched invoice exists, when I create DV, then payee, amount, reference, and approval route are prefilled where possible.
- Given DV is approved, when payment is released, then AP liability and cash/bank are updated.
- Given DV is rejected, then invoice remains unpaid and rejection reason is stored.

### QBY-FIN-AP-004: Resolve payable discrepancies

**User Story**  
As a Super Administrator, I want to log and resolve discrepancies, so that unmatched invoices and PO exceptions are auditable.

**Acceptance Criteria**

- Given discrepancy is logged, when description and related PO/invoice are saved, then it appears in discrepancy tab.
- Given discrepancy is resolved, then resolution user, date, and notes are recorded.
- Given unresolved discrepancy exists, then related DV cannot be fully approved unless override is allowed.

## Page: Accounts Receivable

**Route**: `/accounting/accounts-receivable`  
**Key Data**: AR invoices, payment collections, credit memos, overdue accounts, client, amount, status, receipt.

### QBY-FIN-AR-001: Issue AR invoice

**User Story**  
As a Super Administrator, I want to issue accounts receivable invoices, so that credit sales or billable services can be collected later.

**Acceptance Criteria**

- Given I create an AR invoice, when client, description, amount, due date, and status are valid, then invoice is saved.
- Given due date is before invoice date, when saving, then validation warns or blocks.
- Given invoice is issued, then it appears in AR aging and collection workflows.

### QBY-FIN-AR-002: Record collection against AR invoice

**User Story**  
As a Super Administrator, I want to record customer collections, so that receivable balances are reduced.

**Acceptance Criteria**

- Given AR invoice exists, when I record payment, then receipt number, amount, method, and client are saved.
- Given payment amount exceeds open balance, when saving, then system blocks or creates overpayment based on policy.
- Given payment fully settles invoice, then invoice status becomes paid.

### QBY-FIN-AR-003: Create credit memo

**User Story**  
As a Super Administrator, I want to create credit memos, so that approved adjustments reduce customer receivables.

**Acceptance Criteria**

- Given invoice exists, when I create credit memo, then memo number, client, amount, reason, and approver are required.
- Given credit memo posts, then AR and revenue/adjustment accounts are updated.
- Given credit memo exceeds invoice balance, then save is blocked.

### QBY-FIN-AR-004: Manage overdue accounts

**User Story**  
As a Super Administrator, I want to log and monitor overdue accounts, so that collections follow-up can be prioritized.

**Acceptance Criteria**

- Given invoice is past due, when overdue job runs or manual log is created, then overdue record is visible.
- Given overdue amount is collected, then status updates or record is closed.
- Given overdue account is high risk, then it can be flagged for follow-up task.

## Page: Billing and Collections

**Route**: `/accounting/billing-collections`  
**Key Data**: bill number, payee, fund code, line items, due date, collection date, amount collected, payment method, receipt number, overdue state.

### QBY-FIN-BC-001: Create bill with line items

**User Story**  
As a Super Administrator, I want to create bills with multiple line items, so that billing details and total amount are transparent.

**Acceptance Criteria**

- Given I create a bill, when payee, fund code, fiscal year, due date, and at least one line item are valid, then the bill is saved.
- Given any line item lacks description or positive amount, when saving, then validation blocks save.
- Given bill is saved, then total equals the sum of line items.

### QBY-FIN-BC-002: Record collection against bill

**User Story**  
As a Super Administrator, I want to record collections against bills, so that paid and partially paid balances are tracked.

**Acceptance Criteria**

- Given a bill exists, when collection amount, payment method, collection date, and receipt number are valid, then collection is saved.
- Given collection partially pays the bill, then bill status becomes partially paid.
- Given collection fully pays the bill, then bill status becomes paid.

### QBY-FIN-BC-003: Monitor overdue bills

**User Story**  
As a Super Administrator, I want overdue bills visible, so that collection follow-up is not missed.

**Acceptance Criteria**

- Given bill due date has passed and balance remains, when overdue tab loads, then bill appears as overdue.
- Given overdue bill is collected, then it leaves overdue list or status changes.
- Given overdue records exist, then dashboard metrics show overdue count and amount.

## Page: Treasury

**Route**: `/accounting/treasury`  
**Key Data**: cash position, bank accounts, bank transactions, statement import, release utilization, currency, balances.

### QBY-FIN-TR-001: Maintain treasury bank accounts

**User Story**  
As a Super Administrator, I want to maintain treasury bank accounts, so that cash position and bank transactions have valid account context.

**Acceptance Criteria**

- Given I create bank account, when account name, bank name, account number, currency, balance, and statement date are valid, then account is saved.
- Given account is deactivated, when recording new bank transactions, then inactive accounts are excluded.
- Given bank account is edited, then audit records old and new values.

### QBY-FIN-TR-002: Record bank transaction

**User Story**  
As a Super Administrator, I want to record debit and credit bank transactions, so that cash position stays current.

**Acceptance Criteria**

- Given a bank account exists, when transaction date, description, reference, and debit or credit are valid, then transaction is saved.
- Given both debit and credit are zero, when saving, then validation blocks the transaction.
- Given transaction is saved, then bank balance and cash position update.

### QBY-FIN-TR-003: Import bank statement

**User Story**  
As a Super Administrator, I want to import bank statement CSV data, so that treasury transactions can be loaded and matched efficiently.

**Acceptance Criteria**

- Given I upload CSV with date, description, amount, and reference columns, when import runs, then valid rows become bank transactions.
- Given rows have invalid dates or amounts, then import result shows rejected rows and reasons.
- Given imported reference matches GL or treasury data, then match suggestions are created.

### QBY-FIN-TR-004: Monitor release utilization

**User Story**  
As a Super Administrator, I want to monitor fund release utilization, so that approved, released, utilized, and available amounts are visible.

**Acceptance Criteria**

- Given release utilization data exists, when dashboard loads, then utilization percentages and balances are shown.
- Given release row is filtered by status or fund, then matching rows are displayed.
- Given utilization exceeds threshold, then row is highlighted for review.

## Page: Reconciliation

**Route**: `/accounting/reconciliation`  
**Key Data**: reconciliation session, period, data source, CSV/manual items, match status, confidence, internal reference, resolution note.

### QBY-FIN-REC-001: Create reconciliation session

**User Story**  
As a Super Administrator, I want to create reconciliation sessions by period and source, so that matching work is grouped and auditable.

**Acceptance Criteria**

- Given I create a session, when period and data source are valid, then session is saved as in progress.
- Given a session exists for the same period and source, when creating duplicate, then system warns or blocks duplicate.
- Given session is completed, then item status summary is frozen for audit.

### QBY-FIN-REC-002: Import or manually enter reconciliation items

**User Story**  
As a Super Administrator, I want to import or manually enter reconciliation items, so that bank, GL, treasury, or manual records can be matched.

**Acceptance Criteria**

- Given CSV mode is selected, when file content is provided, then records are parsed into date, description, amount, and external reference.
- Given manual mode is selected, when items are added, then each item requires date, amount, and external reference.
- Given invalid rows exist, then import result identifies rejected rows.

### QBY-FIN-REC-003: Match and resolve exceptions

**User Story**  
As a Super Administrator, I want to mark items matched or flagged with notes, so that exceptions can be cleared or escalated.

**Acceptance Criteria**

- Given item has high confidence match, when I confirm, then status becomes matched and internal reference is stored.
- Given item cannot be matched, when I flag it, then resolution note is required.
- Given flagged items remain, when completing session, then system warns or blocks based on policy.

## Page: Tax Management

**Route**: `/accounting/tax-management`  
**Key Data**: tax records, tax type, source, taxable amount, tax rate, tax amount, period, due date, linked reference, client, error flag, templates.

### QBY-FIN-TAXM-001: Create tax record

**User Story**  
As a Super Administrator, I want to create tax records from AP, AR, payroll, or manual sources, so that filing obligations are tracked.

**Acceptance Criteria**

- Given I create tax record, when tax type, source, taxable amount, rate, period, due date, linked reference, and client are valid, then tax amount is computed and saved.
- Given taxable amount or rate changes, when form updates, then tax amount recalculates.
- Given tax amount has an error flag, then record appears in With Errors filter.

### QBY-FIN-TAXM-002: Maintain tax schedule templates

**User Story**  
As a Super Administrator, I want reusable tax templates, so that common EWT, VAT, income tax, DST, and other tax schedules can be applied consistently.

**Acceptance Criteria**

- Given I create template, when code, name, tax type, rate, applicable sources, and status are valid, then template is saved.
- Given template is active, when creating tax record, then it can prefill type and rate.
- Given template is inactive, then it is not offered for new records.

### QBY-FIN-TAXM-003: Track filing status

**User Story**  
As a Super Administrator, I want tax records to move from draft to filed or voided, so that compliance status is visible.

**Acceptance Criteria**

- Given a tax record is validated, when filed, then filing status and audit event are recorded.
- Given record has computation error, when filing is attempted, then system blocks filing.
- Given a filed record is voided, then reason and audit trail are required.

## Page: Legacy Finance Redirect

**Route**: `/accounting/finance`  
**Purpose**: Redirect legacy finance route to Treasury.

### QBY-FIN-LEG-001: Redirect finance route

**User Story**  
As a Super Administrator, I want old finance links to redirect to Treasury, so that existing bookmarks do not break.

**Acceptance Criteria**

- Given I open `/accounting/finance`, when the route loads, then I am redirected to `/accounting/treasury`.
- Given I am unauthenticated, when I open the route, then auth guard applies before or during redirect.
- Given the redirect occurs, then no blank page is shown.

---

# Epic 5: Books of Accounts

## Page: Accounting Engine

**Route**: `/accounting/accounting-engine`  
**Key Data**: batch number, source type, source document, posting rule, debit total, credit total, balance status.

### QBY-BOOK-ENG-001: Generate journal batch from source transaction

**User Story**  
As a Super Administrator, I want the accounting engine to generate journal batches from posted transactions, so that manual encoding is minimized.

**Acceptance Criteria**

- Given a posted cash sale exists, when engine runs, then it generates Dr Cash, Dr Discount or Return if applicable, Cr Sales, and Cr Output VAT.
- Given a posted credit sale exists, then it generates Dr Accounts Receivable instead of Dr Cash.
- Given a refund, void, or return exists, then reversal or adjustment entries are generated.

### QBY-BOOK-ENG-002: Validate balanced entries

**User Story**  
As a Super Administrator, I want the engine to validate debit and credit equality, so that only balanced entries can post.

**Acceptance Criteria**

- Given debit total equals credit total, when posting is requested, then the entry can move to journal.
- Given debit and credit differ, then posting is blocked and variance is shown.
- Given a required posting account is missing, then engine identifies the missing setup mapping.

### QBY-BOOK-ENG-003: Trace source document

**User Story**  
As a Super Administrator, I want every engine batch tied to its source document, so that accounting entries can be traced back to sales, payments, refunds, voids, AP, AR, or treasury.

**Acceptance Criteria**

- Given a batch is generated, then source module, document type, and source document number are stored.
- Given I open a batch, then source references are visible.
- Given source document is opened, then related journal batch can be found.

## Page: General Journal

**Route**: `/accounting/general-journal`  
**Key Data**: JE number, date, source document, account, debit, credit, preparer, posting status.

### QBY-BOOK-GJ-001: Review generated journal entries

**User Story**  
As a Super Administrator, I want to review generated journal entries, so that I can verify accounts and amounts before ledger posting.

**Acceptance Criteria**

- Given journal entries exist, when page loads, then JE number, date, source, accounts, debit, credit, preparer, and status are visible.
- Given I search by JE number or source document, then matching rows appear.
- Given entry is unbalanced, then row is highlighted and cannot post.

### QBY-BOOK-GJ-002: Post journal entry

**User Story**  
As a Super Administrator, I want to post reviewed journal entries, so that they update the general ledger.

**Acceptance Criteria**

- Given entry is balanced and reviewed, when I post, then status becomes posted.
- Given entry posts, then ledger postings are created for each line.
- Given entry is already posted, then duplicate posting is blocked.

### QBY-BOOK-GJ-003: Reverse journal entry

**User Story**  
As a Super Administrator, I want to reverse a posted journal entry, so that approved corrections preserve the audit trail.

**Acceptance Criteria**

- Given posted JE exists, when reversal is approved, then a reversing JE is created.
- Given reversing JE posts, then original JE remains unchanged and linked.
- Given reversal reason is missing, then system blocks reversal.

## Page: General Ledger

**Route**: `/accounting/general-ledger`  
**Key Data**: account code, account name, period, opening balance, debits, credits, ending balance, subsidiary source.

### QBY-BOOK-GL-001: View account ledger activity

**User Story**  
As a Super Administrator, I want to view ledger activity by account and period, so that I can inspect balances and transaction movement.

**Acceptance Criteria**

- Given ledger postings exist, when I filter by account and period, then matching opening, debit, credit, and ending balances are shown.
- Given no postings match, then page shows empty state instead of error.
- Given source document exists, then ledger row links or references the source.

### QBY-BOOK-GL-002: Maintain running balances

**User Story**  
As a Super Administrator, I want ledger running balances calculated correctly, so that account balances are reliable.

**Acceptance Criteria**

- Given posted journal lines exist, when ledger refreshes, then debit-normal and credit-normal accounts calculate ending balance correctly.
- Given a reversal posts, then running balance reflects reversal date and amount.
- Given period is closed, then historical balances remain unchanged unless adjustment is posted.

### QBY-BOOK-GL-003: Support subsidiary review

**User Story**  
As a Super Administrator, I want subsidiary source details visible, so that AR, AP, tax, bank, and customer balances can be reconciled to ledger.

**Acceptance Criteria**

- Given ledger account has subsidiary source, when row expands or preview opens, then source details appear.
- Given AR or AP ledger is reviewed, then customer/vendor references are visible.
- Given bank account ledger is reviewed, then treasury transaction reference is visible.

## Page: Trial Balance

**Route**: `/accounting/trial-balance`  
**Key Data**: run number, period, debit total, credit total, variance, generated by, status.

### QBY-BOOK-TB-001: Generate trial balance by period

**User Story**  
As a Super Administrator, I want to generate trial balance by period, so that total debits and credits can be proven before reports.

**Acceptance Criteria**

- Given ledger balances exist, when I generate a period trial balance, then debit and credit totals calculate.
- Given totals match, then status is balanced or reviewed.
- Given totals do not match, then variance is displayed and report is marked for review.

### QBY-BOOK-TB-002: Drill into variance

**User Story**  
As a Super Administrator, I want to drill into trial balance variances, so that posting errors can be corrected.

**Acceptance Criteria**

- Given variance exists, when I select the variance, then accounts contributing to variance are listed.
- Given an account is selected, then ledger details for that period are available.
- Given correction entry is posted, when TB regenerates, then variance updates.

### QBY-BOOK-TB-003: Export trial balance

**User Story**  
As a Super Administrator, I want to export trial balance, so that working papers can be shared for review.

**Acceptance Criteria**

- Given trial balance exists, when I export, then exported file includes period, accounts, debit, credit, totals, variance, and generated by.
- Given filters are applied, then export respects the filters.
- Given export completes, then audit logs export action.

## Page: Financial Statements

**Route**: `/accounting/financial-statements`  
**Key Data**: statement type, period, source trial balance, amount summary, prepared by, review status.

### QBY-BOOK-FS-001: Generate financial statements

**User Story**  
As a Super Administrator, I want to generate Income Statement, Balance Sheet, Cash Flow, and Equity Statement, so that management can review financial position and performance.

**Acceptance Criteria**

- Given reviewed trial balance exists, when I generate statements, then selected statement type and period are created.
- Given statement data is incomplete, then generation blocks with missing account mapping or classification details.
- Given statement generates, then prepared by and source TB are stored.

### QBY-BOOK-FS-002: Review and approve statements

**User Story**  
As a Super Administrator, I want to review financial statement status, so that reports can be marked draft, generated, reviewed, filed, or exported.

**Acceptance Criteria**

- Given statement is generated, when reviewed, then status changes to reviewed with timestamp.
- Given statement is exported, then exported status and audit record are created.
- Given statement is filed, then direct edits are blocked and correction requires new run or adjustment.

### QBY-BOOK-FS-003: Compare periods

**User Story**  
As a Super Administrator, I want to compare statement periods, so that trends and unusual movements can be identified.

**Acceptance Criteria**

- Given multiple periods exist, when comparison is selected, then current and prior period amounts are displayed.
- Given variance exceeds threshold, then movement is highlighted.
- Given a variance line is selected, then ledger or trial balance source can be traced.

---

# Epic 6: Reporting, Analytics, and Tasks

## Page: BIR Reports

**Route**: `/accounting/bir-reports`  
**Key Data**: report type, period/date, branch, terminal, receipt range, totals, generated by, output status.

### QBY-RPT-BIR-001: Generate daily sales report

**User Story**  
As a Super Administrator, I want daily sales reports by branch, terminal, and date, so that BIR sales summaries can be reviewed.

**Acceptance Criteria**

- Given posted sales exist, when I generate daily sales report, then receipt range, gross, discount, VAT, net, tender, void, refund, and return totals are shown.
- Given I filter by branch or terminal, then report totals only include matching transactions.
- Given no transactions exist, then report shows zero totals and no error.

### QBY-RPT-BIR-002: Generate VAT and sales summary reports

**User Story**  
As a Super Administrator, I want VAT and sales summary reports, so that taxable, exempt, zero-rated, and non-VAT sales are clear.

**Acceptance Criteria**

- Given mixed tax sales exist, when VAT report runs, then report separates VATable sales, VAT-exempt sales, zero-rated sales, non-VAT sales, output VAT, and supporting receipts.
- Given refunds or voids exist, then report shows their effect separately.
- Given report is filed or exported, then status and audit record are stored.

### QBY-RPT-BIR-003: Generate discount, void, and refund reports

**User Story**  
As a Super Administrator, I want discount, void, and refund reports, so that statutory deductions and corrections are available for BIR review.

**Acceptance Criteria**

- Given discounts exist, then discount report includes beneficiary, ID, OR/SI, gross, VAT adjustment, discount amount, and approval.
- Given voids exist, then void report includes original OR/SI, reason, approver, reversal JE, and status.
- Given refunds exist, then refund report includes original OR/SI, customer, gross refund, VAT reversal, tender, and approver.

## Page: Business Intelligence and Analytics

**Route**: `/accounting/bi-analytics`  
**Key Data**: dashboard widgets, KPIs, forecasts, financial health, annotations, monthly trends, fund source breakdown.

### QBY-RPT-BI-001: Monitor executive dashboard

**User Story**  
As a Super Administrator, I want an executive dashboard of financial KPIs, so that I can monitor budget, releases, utilization, collections, bank reconciliation, cash runway, and financial health.

**Acceptance Criteria**

- Given BI data loads, then dashboard shows approved budget, released funds, utilized funds, collections, bank balance, KPI attainment, and health score.
- Given a widget is inactive, then it is hidden from dashboard.
- Given dashboard data fails to load, then page shows clear error without crashing.

### QBY-RPT-BI-002: Manage KPI targets

**User Story**  
As a Super Administrator, I want to create and update KPI targets, so that performance thresholds are explicit.

**Acceptance Criteria**

- Given I create KPI, when name, metric type, target value, unit, and active flag are valid, then KPI is saved.
- Given actual value is below target, then KPI status shows watch or off-track.
- Given KPI is deleted or inactive, then it no longer appears in active monitoring.

### QBY-RPT-BI-003: Review predictive outlook and health signals

**User Story**  
As a Super Administrator, I want predictive analytics and financial health signals, so that risks can be identified before period close.

**Acceptance Criteria**

- Given forecast data exists, when predictive tab opens, then projected revenue, expenditure, collections, and ending cash are charted.
- Given health score exists, when financial health tab opens, then status, signals, and supporting metrics are shown.
- Given user adds annotation, then comment is linked to widget or KPI and appears in annotation feed.

## Page: Task Manager

**Route**: `/accounting/task-manager`  
**Key Data**: task code, title, category, assignee, assigner, priority, status, deadline, start date, completed date, related module, workflow templates.

### QBY-WF-TASK-001: Create workflow task

**User Story**  
As a Super Administrator, I want to create workflow tasks, so that financial review, approvals, audit, reconciliation, and compliance work can be assigned and tracked.

**Acceptance Criteria**

- Given I create task, when title, category, assignee, assigner, priority, deadline, start date, description, and related module are valid, then task is saved.
- Given deadline is past, then task is marked overdue unless completed.
- Given task status advances, then audit records status change.

### QBY-WF-TASK-002: Maintain workflow templates

**User Story**  
As a Super Administrator, I want reusable workflow templates, so that common budget review, audit, report, approval, reconciliation, and compliance tasks can be created faster.

**Acceptance Criteria**

- Given I create template, when code, name, category, default priority, estimated days, description, and status are valid, then template is saved.
- Given template is active, when creating task, then template can prefill category, priority, and description.
- Given template is inactive, then it cannot be applied to new tasks.

### QBY-WF-TASK-003: Track task completion

**User Story**  
As a Super Administrator, I want task status and completion dates tracked, so that work queues and overdue obligations are visible.

**Acceptance Criteria**

- Given task is completed, when status changes to Completed, then completed date is set.
- Given task is cancelled, then notes or reason are required.
- Given tasks are filtered by priority, status, category, or overdue, then matching records appear.

---

# Epic 7: Audit, Backup, and Disaster Recovery

## Page: Audit Trail

**Route**: `/accounting/audit-trail`  
**Key Data**: timestamp, user, role, module, activity, old value, new value, IP/terminal, severity, notes.

### QBY-AUD-001: Capture immutable audit events

**User Story**  
As a Super Administrator, I want material events recorded in an immutable audit trail, so that compliance review can prove who changed what and when.

**Acceptance Criteria**

- Given setup, sales, posting, void, refund, filing, backup, restore, or security action occurs, then audit record is created.
- Given old and new values exist, then before and after values are stored.
- Given audit row is created, then regular users cannot edit or delete it through the UI.

### QBY-AUD-002: Search and filter audit trail

**User Story**  
As a Super Administrator, I want to search and filter audit records, so that investigations can focus on user, module, date, action, terminal, or severity.

**Acceptance Criteria**

- Given audit records exist, when I filter by date range, then matching records display.
- Given I filter by module or user, then only matching events display.
- Given I search source document or reference number, then related audit events appear.

### QBY-AUD-003: Review sensitive security events

**User Story**  
As a Super Administrator, I want failed login, lockout, password change, suspension, and role events visible, so that security activity is monitored.

**Acceptance Criteria**

- Given failed login occurs, then event type, email/user if available, IP, terminal/user agent, and timestamp are recorded.
- Given password change occurs, then event is logged without storing password values.
- Given suspension or unlock occurs, then old and new status are captured.

## Page: Backup and Disaster Recovery

**Route**: `/accounting/backup-disaster-recovery`  
**Key Data**: job number, backup type, storage target, RPO/RTO, started, completed, checksum, restore result, scenario, findings.

### QBY-BDR-001: Monitor backup jobs

**User Story**  
As a Super Administrator, I want to monitor backup jobs, so that I know whether the system has recent recoverable data.

**Acceptance Criteria**

- Given backup jobs exist, when page loads, then job number, type, target, started time, completed time, status, checksum, and requester are visible.
- Given backup fails, then error message and failed status are visible.
- Given backup completes, then checksum or verification status is available.

### QBY-BDR-002: Record restore test

**User Story**  
As a Super Administrator, I want to record restore tests, so that disaster recovery readiness is supported by evidence.

**Acceptance Criteria**

- Given a DR test is created, when scenario, RPO, RTO, actual recovery minutes, findings, tester, and status are valid, then test record is saved.
- Given actual recovery exceeds RTO, then test is highlighted for review.
- Given restore test passes, then result is visible in compliance summary.

### QBY-BDR-003: Track RPO and RTO compliance

**User Story**  
As a Super Administrator, I want RPO and RTO results tracked, so that backup and recovery procedures can be improved.

**Acceptance Criteria**

- Given backup cadence is evaluated, then latest successful backup is compared with RPO target.
- Given restore test completes, then actual recovery time is compared with RTO target.
- Given targets are missed, then action item or task can be created.

---

# Cross-Module Stories

## QBY-XMOD-001: Universal search, filter, and pagination

**User Story**  
As a Super Administrator, I want every module table to support search, status filters, and pagination, so that large operational datasets remain usable.

**Acceptance Criteria**

- Given a module has records, when I search any visible key field, then matching rows display.
- Given status tabs exist, when a tab is selected, then rows match the selected status.
- Given pagination exists, when I change page size or page, then row order and filters remain stable.

## QBY-XMOD-002: Consistent record modals

**User Story**  
As a Super Administrator, I want create and edit modals to behave consistently, so that every page is predictable.

**Acceptance Criteria**

- Given I open a create modal, then fields are blank or defaulted appropriately.
- Given I open edit, then current record values populate the form.
- Given I cancel, then no partial changes are saved.
- Given save succeeds, then modal closes, table updates, and success feedback appears.

## QBY-XMOD-003: Import, export, and print controls

**User Story**  
As a Super Administrator, I want import, export, and print controls where relevant, so that setup, reports, and finance records can be moved into or out of the system.

**Acceptance Criteria**

- Given export is available, when I export filtered data, then the output respects current filters.
- Given print is available, when I print receipt/report, then the printed output includes required headers and totals.
- Given import is available, when file rows are invalid, then rejected row reasons are shown.

## QBY-XMOD-004: Audit every material action

**User Story**  
As a Super Administrator, I want every material action audited, so that compliance review can reconstruct the full transaction lifecycle.

**Acceptance Criteria**

- Given a record is created, edited, deleted, posted, voided, refunded, filed, exported, imported, backed up, or restored, then audit event is created.
- Given values changed, then old and new values are captured where safe.
- Given action is system-generated, then actor identifies system job or service.

## QBY-XMOD-005: Prevent blank pages and redirect loops

**User Story**  
As a Super Administrator, I want route guards and loading states to avoid blank screens, so that navigation failures are obvious and recoverable.

**Acceptance Criteria**

- Given I am unauthenticated and open a workspace URL, then I am redirected to login without a blank white page.
- Given I am authenticated and setup is incomplete, then I am redirected to setup without a loop.
- Given client data is loading, then skeleton or loading state is shown.
- Given data fails, then clear error state and retry path are shown.

## QBY-XMOD-006: Seed realistic development data

**User Story**  
As a developer, I want realistic seed data across all modules, so that page development, demos, and tests can run without manual setup.

**Acceptance Criteria**

- Given I run seed, then Super Administrator, company, setup checklist, branches, terminals, chart accounts, taxes, products, customers, receipt sequences, sales, payments, reports, audit, and backup samples exist.
- Given schema fields are required, then seed values satisfy all not-null constraints.
- Given seed completes, then login and setup page are immediately usable.

---

# Definition of Done

- Story is tied to a specific page or cross-module behavior.
- Story includes actor, action, and outcome.
- Acceptance criteria are concrete enough to implement and test.
- Required data and downstream effects are identified.
- Validation, audit, and error states are included for high-priority flows.
- Story supports the single-role Super Administrator model.
- Page can be opened by direct route without blank screen, panic, or access-denied state.

# Suggested E2E Coverage

| Test Area            | Expected Coverage                                                                                                                   |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Login and setup gate | Login lands on `/accounting/company-profile`; setup UI appears; incomplete setup blocks dashboard                                   |
| Setup pages          | Company, COA, tax, branch, terminal, product, customer, and users pages create/edit/search/filter records                           |
| Sales lifecycle      | Create invoice, add lines, apply discount, record payment, void, refund, return, generate X and Z readings                          |
| Finance operations   | AP PO/invoice/DV/discrepancy; AR invoice/payment/credit memo/overdue; billing/collections; treasury; reconciliation; tax management |
| Books                | Accounting engine generates balanced entries; journal posts; ledger updates; trial balance balances; statements generate            |
| Reports and BI       | BIR reports generate; BI widgets/KPIs/forecast/annotations work; task manager creates tasks and templates                           |
| Audit and BDR        | Audit captures material actions; backups and restore tests show status and evidence                                                 |
| Stability            | All accounting routes load; no blank page, panic, failed persistence, or unauthorized text for Super Administrator                  |
