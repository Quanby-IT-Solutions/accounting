# Quanby POS + Accounting User Stories

## Document Control

| Field | Value |
|---|---|
| Product | Quanby POS + Accounting |
| Scope | BIR-compliant POS, sales, payments, accounting engine, reports, audit, backup, and disaster recovery |
| Primary Actor | Super Administrator |
| Target Stack | Next.js, Supabase/PostgreSQL, Drizzle, Better Auth, Playwright |
| Source Flow | Setup -> Sales -> Payments -> Accounting Engine -> BIR Reports -> Audit & Compliance |
| Last Updated | June 10, 2026 |

## Purpose

This document converts the Quanby POS + Accounting flowchart into implementation-ready user stories. It assumes the current product scope uses one role only: `Super Administrator`. The Super Administrator can access all modules, create setup records, create and post sales, record payments, review accounting outputs, generate BIR reports, and review compliance activities.

## Source Flowchart

```mermaid
flowchart TD
    A[Login as Super Administrator] --> B[Open Quanby POS + Accounting]
    B --> C[Setup]
    C --> C1[Company Profile]
    C --> C2[Chart of Accounts]
    C --> C3[Tax Configuration]
    C --> C4[Branch Setup]
    C --> C5[POS Terminals]
    C --> C6[Products & Services]
    C --> C7[Customers]

    C7 --> D[Sales]
    D --> D1[Create Sales Invoice / OR]
    D1 --> D2[Select Customer, Branch, Terminal]
    D2 --> D3[Add Line Items]
    D3 --> D4[Set Qty, Price, Discount, Tax Code, Account]
    D4 --> D5[Review Live Totals and Receipt Preview]
    D5 --> D6[Customize Invoice Template if needed]
    D6 --> D7[Save / Post Sale]

    D7 --> E[Payments]
    E --> E1[Record Cash, Card, E-Wallet, Bank, or Credit Sale]
    E1 --> E2[Print / Review Receipt]

    D7 --> F[Accounting Engine]
    F --> F1[Auto-generate Journal Entry]
    F1 --> F2[Post to General Journal]
    F2 --> F3[Update General Ledger]
    F3 --> F4[Generate Trial Balance]
    F4 --> F5[Generate Financial Statements]

    D7 --> G[BIR Reports]
    G --> G1[X Reading]
    G --> G2[Z Reading]
    G --> G3[Daily Sales Report]
    G --> G4[VAT / Discount / Void / Refund Reports]

    D7 --> H[Audit & Compliance]
    H --> H1[Audit Trail]
    H --> H2[Activity Logs]
    H --> H3[Backup & Disaster Recovery]
```

## Global Acceptance Criteria

- Given the user is a valid Super Administrator, when the user logs in, then all Quanby POS + Accounting pages must be available from the sidebar, dashboard, search, and direct URL access.
- Given a page is opened, when seeded or locally saved data exists, then the page must show module-specific columns, tabs, metrics, forms, and preview details.
- Given stale local workspace data exists, when the module loads, then the page must not show generic placeholder rows, `Failed to persist`, `Panic in async function`, or access-denied text.
- Given a transaction is saved or posted, when related accounting, BIR, and audit pages are opened, then the transaction should be traceable through reports, logs, and accounting references.
- Given a module form is opened, when required fields are missing or invalid, then the system must prevent save and show clear validation feedback.

## Story Map

| Epic | Flow Area | Outcome |
|---|---|---|
| Epic 1 | Login and Navigation | Super Administrator can access Quanby POS + Accounting |
| Epic 2 | Setup | Required company, tax, branch, terminal, item, and customer data exists |
| Epic 3 | Sales Invoice / OR | BIR-compliant sale can be created, previewed, customized, saved, and posted |
| Epic 4 | Payments | Cash, card, e-wallet, bank, and credit sale payments are recorded |
| Epic 5 | Accounting Engine | Sales automatically produce balanced accounting records |
| Epic 6 | Books and Financial Statements | Journal, ledger, trial balance, and statements are generated |
| Epic 7 | BIR Reports | X/Z reading and BIR sales reports are available |
| Epic 8 | Audit and Compliance | Audit logs, activity logs, backup, and DR records are reviewable |

---

# Epic 1: Login and Navigation

## QBY-AUTH-001: Login as Super Administrator

**User Story**  
As a `Super Administrator`, I want to log in to Quanby POS + Accounting, so that I can access all modules needed to operate and administer the system.

**Priority**: High  
**Module**: Authentication  
**Primary Page**: `/login`

**Acceptance Criteria**

- Given I am on the login page  
  When I enter valid Super Administrator credentials  
  Then I should be redirected to the dashboard.

- Given my credentials are invalid  
  When I attempt to log in  
  Then the system should display a generic invalid username or password message.

- Given I am logged in as Super Administrator  
  When I open the app  
  Then I should have access to all Quanby POS + Accounting modules.

**Test Notes**

- Verify seeded login works with `admin@quanby.com` and `password123`.
- Verify no role-restricted module is hidden from Super Administrator.

## QBY-NAV-001: Open Quanby POS + Accounting

**User Story**  
As a `Super Administrator`, I want to open the Quanby POS + Accounting workspace, so that I can navigate to setup, sales, accounting, reporting, and compliance functions.

**Priority**: High  
**Module**: Navigation  
**Primary Page**: `/accounting`

**Acceptance Criteria**

- Given I am logged in  
  When I click Quanby POS + Accounting  
  Then I should see the accounting overview page.

- Given I am on the accounting overview  
  When the page loads  
  Then I should see the main groups: Setup, Sales, Accounting Engine, Books, BIR Reports, and Audit & Compliance.

- Given I use the sidebar  
  When I expand or collapse a main group  
  Then the subitems should show or hide without losing the active page state.

**Test Notes**

- Verify all 24 sidebar pages open without panic.
- Verify the sidebar does not show item counts if counts were removed from design.

---

# Epic 2: Setup

## QBY-SETUP-001: Maintain Company Profile

**User Story**  
As a `Super Administrator`, I want to maintain the company profile, so that receipts, invoices, BIR reports, and financial reports use the correct taxpayer information.

**Priority**: High  
**Module**: Company Profile  
**Primary Page**: `/accounting/company-profile`

**Required Data**

| Field | Description |
|---|---|
| Registered Name | Legal taxpayer name |
| Trade Name | Business/trading name |
| TIN | Philippine taxpayer identification number |
| RDO Code | BIR Revenue District Office |
| Business Address | Registered business address |
| Business Style | BIR business style or line of business |
| PTU/Accreditation No. | BIR permit/accreditation reference |
| Software Name | Quanby POS + Accounting |
| Software Version | Visible version number |
| Status | Draft, Active, For Review, Archived |

**Acceptance Criteria**

- Given I am on Company Profile  
  When I create or update taxpayer details  
  Then the system should save the record with required company information.

- Given company profile data exists  
  When I preview a receipt or report  
  Then registered name, TIN, address, PTU number, and software version should be available for output.

- Given a required company field is missing  
  When I attempt to save  
  Then the system should prevent saving and show validation feedback.

## QBY-SETUP-002: Maintain Chart of Accounts

**User Story**  
As a `Super Administrator`, I want to maintain the Chart of Accounts, so that sales, payments, VAT, discounts, refunds, and receivables can post to correct accounts.

**Priority**: High  
**Module**: Chart of Accounts  
**Primary Page**: `/accounting/chart-of-accounts`

**Required Data**

| Field | Description |
|---|---|
| Account Code | Unique account code |
| Account Name | Account description |
| Account Class | Asset, Liability, Equity, Revenue, Expense |
| Normal Balance | Debit or Credit |
| Posting Use | Cash, AR, Sales, VAT, Discount, Refund, Return |
| Tax Mapping | Optional tax/account mapping |
| Active Flag | Whether account can be used |

**Acceptance Criteria**

- Given I am on Chart of Accounts  
  When I add an account with valid code, name, class, and normal balance  
  Then the account should be saved and available for product, tax, and posting rules.

- Given an account is inactive  
  When I create a new sales invoice line  
  Then the inactive account should not be used for new postings.

- Given an account code already exists  
  When I attempt to save a duplicate  
  Then the system should prevent the duplicate.

## QBY-SETUP-003: Maintain Tax Configuration

**User Story**  
As a `Super Administrator`, I want to maintain tax codes and VAT rules, so that sales invoices calculate VAT, VAT-exempt amounts, zero-rated amounts, and discount VAT impacts correctly.

**Priority**: High  
**Module**: Tax Configuration  
**Primary Page**: `/accounting/tax-configuration`

**Required Data**

| Field | Description |
|---|---|
| Tax Code | VAT12, VATEX, ZERO, NONVAT, or other configured code |
| Rate | Tax percentage |
| Treatment | VATable, VAT-exempt, zero-rated, non-VAT |
| Effective Date | Start date of tax rule |
| Output VAT Account | GL account for output VAT |
| Discount/VAT Rule | Rule for SC/PWD/Solo Parent/National Athlete discount handling |
| Status | Draft, Active, For Review, Archived |

**Acceptance Criteria**

- Given I am on Tax Configuration  
  When I configure a VATable 12% tax code  
  Then the tax code should be available in sales invoice lines.

- Given a line item uses VAT 12%  
  When quantity, price, or discount changes  
  Then the system should calculate VAT based on the configured rule.

- Given a tax rule is inactive  
  When I create a new invoice line  
  Then the inactive tax code should not be selectable.

## QBY-SETUP-004: Maintain Branch Setup

**User Story**  
As a `Super Administrator`, I want to maintain branches, so that each sale, receipt, terminal, and report is tied to the correct business location.

**Priority**: High  
**Module**: Branch Setup  
**Primary Page**: `/accounting/branch-setup`

**Required Data**

| Field | Description |
|---|---|
| Branch Code | Unique branch identifier |
| Branch Name | Branch display name |
| RDO Code | Branch RDO |
| Address | Branch address |
| PTU Number | BIR permit reference |
| Branch Type | Head Office, Branch, Training |
| Status | Draft, Active, For Review, Archived |

**Acceptance Criteria**

- Given I am on Branch Setup  
  When I create an active branch  
  Then the branch should be available for POS terminals and sales invoices.

- Given a branch is inactive  
  When I create a new invoice  
  Then the inactive branch should not be used for new sale posting.

## QBY-SETUP-005: Maintain POS Terminals

**User Story**  
As a `Super Administrator`, I want to maintain POS terminals, so that sales are linked to terminal identifiers, serial numbers, and receipt sequences.

**Priority**: High  
**Module**: POS Terminals  
**Primary Page**: `/accounting/pos-terminals`

**Required Data**

| Field | Description |
|---|---|
| Terminal No. | POS terminal number |
| MIN | Machine Identification Number |
| Serial No. | Hardware serial number |
| Branch | Assigned branch |
| Receipt Sequence | Current SI/OR sequence |
| Software Version | POS software version |
| Online/Offline | Current connection status |
| Status | Draft, Active, For Review, Archived |

**Acceptance Criteria**

- Given I am on POS Terminals  
  When I create an active terminal assigned to a branch  
  Then the terminal should be selectable during invoice creation.

- Given a terminal has a receipt sequence  
  When a sale is posted  
  Then the system should use the configured sequence for BIR receipt numbering.

## QBY-SETUP-006: Maintain Products and Services

**User Story**  
As a `Super Administrator`, I want to maintain products and services, so that invoice line items use correct prices, tax codes, and sales accounts.

**Priority**: High  
**Module**: Products & Services  
**Primary Page**: `/accounting/products-services`

**Required Data**

| Field | Description |
|---|---|
| SKU | Stock or service code |
| Barcode | Optional item barcode |
| Item Name | Product or service name |
| Type | Product or Service |
| Price | Default sales price |
| Tax Code | Default tax treatment |
| Sales Account | Default revenue account |
| Status | Draft, Active, For Review, Archived |

**Acceptance Criteria**

- Given I am on Products & Services  
  When I create an active item with price, tax code, and sales account  
  Then the item should be available in invoice line items.

- Given an item has a default tax code and account  
  When I select that item in an invoice line  
  Then the line should default to the configured tax code and account.

## QBY-SETUP-007: Maintain Customers

**User Story**  
As a `Super Administrator`, I want to maintain customers, so that sales invoices and receipts can reference accurate customer details.

**Priority**: High  
**Module**: Customers  
**Primary Page**: `/accounting/customers`

**Required Data**

| Field | Description |
|---|---|
| Customer No. | Unique customer identifier |
| Customer Name | Customer display name |
| TIN | Optional customer TIN |
| Address | Customer address |
| Customer Type | Walk-in, Individual, Company, Government, Senior Citizen, PWD |
| Credit Limit | Maximum credit exposure |
| AR Status | Current receivable status |

**Acceptance Criteria**

- Given I am on Customers  
  When I create an active customer  
  Then the customer should be selectable in Sales Invoice / OR.

- Given a customer has credit limit rules  
  When I create a credit sale  
  Then the system should display or enforce receivable limits based on configured rules.

---

# Epic 3: Sales Invoice / Official Receipt

## QBY-SALES-001: Create Sales Invoice / Official Receipt

**User Story**  
As a `Super Administrator`, I want to create a Sales Invoice / Official Receipt, so that a BIR-compliant sale can be recorded.

**Priority**: High  
**Module**: Sales Invoice / OR  
**Primary Page**: `/accounting/sales-invoice-official-receipt`

**Acceptance Criteria**

- Given setup records exist  
  When I click Add Sales Invoice / OR  
  Then the system should open a sales invoice editor.

- Given I am in the sales invoice editor  
  When the form loads  
  Then I should see customer, branch, terminal, SI/OR metadata, invoice date, due date, tender, and status fields.

- Given the invoice has missing required header fields  
  When I attempt to save  
  Then the system should prevent saving and show validation feedback.

## QBY-SALES-002: Select Customer, Branch, and Terminal

**User Story**  
As a `Super Administrator`, I want to select a customer, branch, and terminal on an invoice, so that the sale is tied to the correct taxpayer, location, and BIR sequence.

**Priority**: High  
**Module**: Sales Invoice / OR

**Acceptance Criteria**

- Given active customers, branches, and terminals exist  
  When I create an invoice  
  Then I should be able to select customer, branch, and terminal.

- Given I select a terminal  
  When the invoice is prepared for posting  
  Then the receipt sequence and terminal details should be available for the receipt preview.

## QBY-SALES-003: Add Invoice Line Items

**User Story**  
As a `Super Administrator`, I want to add product and service line items, so that the invoice reflects what was sold.

**Priority**: High  
**Module**: Sales Invoice / OR

**Acceptance Criteria**

- Given I am editing an invoice  
  When I add a line item  
  Then the line should allow SKU, item name, description, quantity, unit price, discount, tax code, and account.

- Given I add multiple line items  
  When the invoice totals are calculated  
  Then the system should aggregate gross, discount, VAT, and net amounts.

- Given I remove a line item  
  When the line is deleted  
  Then totals and preview should update immediately.

## QBY-SALES-004: Set Quantity, Price, Discount, Tax Code, and Account

**User Story**  
As a `Super Administrator`, I want to set quantity, price, discount, tax code, and account per line, so that the sale amount and accounting treatment are correct.

**Priority**: High  
**Module**: Sales Invoice / OR

**Acceptance Criteria**

- Given a line item exists  
  When I change quantity or unit price  
  Then the line total and invoice totals should update.

- Given I enter a discount  
  When the discount is applied  
  Then the system should calculate gross sale, discount, VAT effect, and net amount.

- Given I choose a tax code  
  When the tax code changes  
  Then VAT or exemption calculations should update according to tax configuration.

- Given I choose an account  
  When the sale is posted  
  Then the accounting engine should use the selected account for journal entries.

## QBY-SALES-005: Review Live Totals and Receipt Preview

**User Story**  
As a `Super Administrator`, I want to review live totals and receipt preview before saving, so that I can confirm amounts and BIR details are correct.

**Priority**: High  
**Module**: Sales Invoice / OR

**Acceptance Criteria**

- Given I am editing invoice header fields or line items  
  When I change any amount-related value  
  Then gross, discount, VAT, and net totals should update immediately.

- Given invoice data is entered  
  When I view the preview  
  Then the preview should display company details, customer, branch, terminal, SI/OR number, line items, taxes, discounts, payment summary, and footer details.

## QBY-SALES-006: Customize Invoice Template

**User Story**  
As a `Super Administrator`, I want to customize the invoice template, so that the printed receipt can match operational and BIR display requirements.

**Priority**: Medium  
**Module**: Sales Invoice / OR

**Acceptance Criteria**

- Given I am in the invoice editor  
  When I change the document label to Sales Invoice, Official Receipt, or SI / OR  
  Then the receipt preview should update immediately.

- Given I toggle preview columns  
  When I show or hide SKU, description, account, tax code, or discount  
  Then the preview should reflect those preferences.

- Given I update header or footer text  
  When the template settings change  
  Then the preview should display the updated text.

## QBY-SALES-007: Save or Post Sale

**User Story**  
As a `Super Administrator`, I want to save or post a sale, so that the transaction becomes available for payment, accounting, reporting, and audit.

**Priority**: High  
**Module**: Sales Invoice / OR

**Acceptance Criteria**

- Given all required invoice fields are valid  
  When I save the invoice  
  Then the invoice should appear in the Sales Invoice / OR table.

- Given the invoice is posted  
  When I open Accounting Engine  
  Then the sale should be available for journal generation or review.

- Given the invoice is saved or posted  
  When I open Audit Trail  
  Then the create or post action should be traceable.

## QBY-SALES-008: Validate Missing Setup Before Posting

**User Story**  
As a `Super Administrator`, I want the system to validate required setup data before posting a sale, so that incomplete configuration does not create invalid accounting or BIR records.

**Priority**: High  
**Module**: Sales Invoice / OR

**Acceptance Criteria**

- Given no active branch or terminal exists  
  When I attempt to post a sale  
  Then the system should block posting and identify missing setup data.

- Given no valid tax code or sales account exists  
  When I attempt to post a line item  
  Then the system should prevent posting and identify the missing mapping.

---

# Epic 4: Payments

## QBY-PAY-001: Record Cash, Card, E-Wallet, Bank, or Credit Sale

**User Story**  
As a `Super Administrator`, I want to record payment using cash, card, e-wallet, bank, or credit sale, so that invoice settlement and receivables are tracked correctly.

**Priority**: High  
**Module**: Payments  
**Primary Page**: `/accounting/payments`

**Acceptance Criteria**

- Given a posted invoice exists  
  When I record a cash payment  
  Then the payment should be linked to the invoice and cash amount should be captured.

- Given a card, e-wallet, or bank payment is entered  
  When I save the payment  
  Then the system should capture tender type, reference number, amount, cashier, and reconciliation status.

- Given the transaction is a credit sale  
  When I save the invoice as credit  
  Then the unpaid amount should be tracked as Accounts Receivable.

## QBY-PAY-002: Print or Review Receipt

**User Story**  
As a `Super Administrator`, I want to print or review the receipt, so that the customer receives a compliant transaction document.

**Priority**: High  
**Module**: Payments

**Acceptance Criteria**

- Given a sale is paid or posted  
  When I open receipt review  
  Then the receipt should show the SI/OR number, customer, branch, terminal, line items, VAT, discounts, total amount, payment method, and footer details.

- Given the receipt has BIR sequence data  
  When I print or preview  
  Then the output should preserve the official sequence number and terminal details.

## QBY-PAY-003: Track Change and Receivable Balance

**User Story**  
As a `Super Administrator`, I want the payment module to calculate change or receivable balance, so that payment status is clear.

**Priority**: Medium  
**Module**: Payments

**Acceptance Criteria**

- Given payment amount exceeds net amount due  
  When I save a cash payment  
  Then the system should calculate change due.

- Given payment amount is less than net amount due  
  When the sale is allowed as credit  
  Then the remaining amount should be tracked as AR balance.

---

# Epic 5: Accounting Engine

## QBY-ACCT-001: Auto-generate Journal Entry

**User Story**  
As a `Super Administrator`, I want the accounting engine to auto-generate journal entries from sales transactions, so that accounting records do not need to be encoded manually.

**Priority**: High  
**Module**: Accounting Engine  
**Primary Page**: `/accounting/accounting-engine`

**Acceptance Criteria**

- Given a cash sale is posted  
  When the accounting engine runs  
  Then it should generate `Dr Cash`, `Cr Sales`, and `Cr Output VAT`.

- Given a credit sale is posted  
  When the accounting engine runs  
  Then it should generate `Dr Accounts Receivable`, `Cr Sales`, and `Cr Output VAT`.

- Given the generated entry is unbalanced  
  When the system validates the posting  
  Then the entry should not be posted and should show a balance error.

## QBY-ACCT-002: Post to General Journal

**User Story**  
As a `Super Administrator`, I want auto-generated accounting entries to post to the General Journal, so that the books of accounts preserve the original transaction basis.

**Priority**: High  
**Module**: General Journal  
**Primary Page**: `/accounting/general-journal`

**Acceptance Criteria**

- Given a balanced journal entry exists  
  When it is posted  
  Then it should appear in the General Journal with JE number, date, source document, accounts, debit, credit, preparer, and status.

- Given a posted journal entry exists  
  When I review the source document  
  Then I should be able to trace it back to the original invoice, payment, refund, or void.

## QBY-ACCT-003: Update General Ledger

**User Story**  
As a `Super Administrator`, I want posted journal entries to update the General Ledger, so that account balances remain current.

**Priority**: High  
**Module**: General Ledger  
**Primary Page**: `/accounting/general-ledger`

**Acceptance Criteria**

- Given a journal entry is posted  
  When the ledger is refreshed  
  Then affected accounts should show updated debit, credit, and ending balances.

- Given I filter by account or period  
  When ledger records exist  
  Then the system should show the matching ledger activity and balances.

## QBY-ACCT-004: Generate Trial Balance

**User Story**  
As a `Super Administrator`, I want to generate a Trial Balance, so that I can verify total debits and credits before preparing financial statements.

**Priority**: High  
**Module**: Trial Balance  
**Primary Page**: `/accounting/trial-balance`

**Acceptance Criteria**

- Given General Ledger balances exist  
  When I generate Trial Balance for a period  
  Then total debits and credits should be calculated.

- Given debit and credit totals match  
  When the report is generated  
  Then the Trial Balance status should show balanced or ready for review.

- Given a variance exists  
  When the report is generated  
  Then the variance amount should be shown for investigation.

## QBY-ACCT-005: Generate Financial Statements

**User Story**  
As a `Super Administrator`, I want to generate financial statements from the Trial Balance, so that I can review business performance and financial position.

**Priority**: High  
**Module**: Financial Statements  
**Primary Page**: `/accounting/financial-statements`

**Acceptance Criteria**

- Given a reviewed Trial Balance exists  
  When I generate financial statements  
  Then the system should produce Income Statement, Balance Sheet, Cash Flow Statement, and Statement of Changes in Equity.

- Given statement data exists  
  When I filter by period or statement type  
  Then the system should display the matching statement summary.

---

# Epic 6: BIR Reports

## QBY-BIR-001: Generate X Reading

**User Story**  
As a `Super Administrator`, I want to generate X Reading, so that I can review cashier or shift sales without closing the business day.

**Priority**: High  
**Module**: X Reading  
**Primary Page**: `/accounting/x-reading`

**Acceptance Criteria**

- Given shift transactions exist  
  When I generate X Reading  
  Then the report should show cashier, terminal, opening cash, cash sales, non-cash sales, voids, refunds, discounts, and accountability.

- Given X Reading is generated  
  When more sales are added in the same business day  
  Then the day should remain open for further transactions.

## QBY-BIR-002: Generate Z Reading

**User Story**  
As a `Super Administrator`, I want to generate Z Reading, so that the business day is closed and daily sales totals are preserved for BIR compliance.

**Priority**: High  
**Module**: Z Reading  
**Primary Page**: `/accounting/z-reading`

**Acceptance Criteria**

- Given the business day is ready to close  
  When I generate Z Reading  
  Then the report should show terminal, business date, receipt range, VAT sales, exempt sales, discounts, voids, refunds, and reset counter.

- Given Z Reading is completed  
  When I attempt to alter closed-day totals  
  Then the system should prevent changes or require compliant adjustment records.

## QBY-BIR-003: Generate Daily Sales Report

**User Story**  
As a `Super Administrator`, I want to generate a Daily Sales Report, so that I can review sales totals by branch, terminal, cashier, and business date.

**Priority**: High  
**Module**: BIR Reports  
**Primary Page**: `/accounting/bir-reports`

**Acceptance Criteria**

- Given sales transactions exist  
  When I generate a Daily Sales Report  
  Then the report should show receipt range, gross sales, discounts, VAT, net sales, tenders, voids, refunds, and totals.

- Given I filter by branch, terminal, or date  
  When report data exists  
  Then the report should show only matching transactions.

## QBY-BIR-004: Generate VAT, Discount, Void, and Refund Reports

**User Story**  
As a `Super Administrator`, I want to generate VAT, discount, void, and refund reports, so that compliance documents are available for BIR review.

**Priority**: High  
**Module**: BIR Reports

**Acceptance Criteria**

- Given VATable, VAT-exempt, zero-rated, and non-VAT sales exist  
  When I generate VAT Report  
  Then the report should summarize taxable sales, exempt sales, zero-rated sales, output VAT, and supporting receipt references.

- Given Senior Citizen, PWD, Solo Parent, or National Athlete discounts exist  
  When I generate Discount Reports  
  Then the report should show beneficiary, ID/reference number, OR/SI number, gross amount, VAT adjustment, discount amount, and approval status.

- Given voided or refunded transactions exist  
  When I generate Void or Refund Reports  
  Then the report should show original OR/SI number, reason, approver, reversal reference, amounts, and status.

---

# Epic 7: Audit and Compliance

## QBY-AUDIT-001: View Audit Trail

**User Story**  
As a `Super Administrator`, I want to view the audit trail, so that I can trace user actions and data changes for compliance review.

**Priority**: High  
**Module**: Audit Trail  
**Primary Page**: `/accounting/audit-trail`

**Acceptance Criteria**

- Given a user performs a significant action  
  When I open Audit Trail  
  Then I should see timestamp, user, role, module, activity, old value, new value, IP or terminal, and severity.

- Given I filter by date, module, user, or severity  
  When matching audit logs exist  
  Then the system should display matching audit records.

- Given a void, refund, tax configuration change, or role/security action occurs  
  When audit logs are reviewed  
  Then the before and after values should be preserved where applicable.

## QBY-AUDIT-002: View Activity Logs

**User Story**  
As a `Super Administrator`, I want to view activity logs, so that operational events can be reviewed separately from formal audit changes.

**Priority**: Medium  
**Module**: Audit Trail / Activity Logs

**Acceptance Criteria**

- Given login, logout, report generation, backup, or failed access events occur  
  When I open Activity Logs  
  Then the system should show event time, user, activity, module, terminal, and result.

- Given I filter activity logs  
  When matching events exist  
  Then the system should display only relevant logs.

## QBY-BDR-001: Monitor Backup and Disaster Recovery

**User Story**  
As a `Super Administrator`, I want to monitor backup and disaster recovery records, so that business data can be protected and restored when needed.

**Priority**: High  
**Module**: Backup & Disaster Recovery  
**Primary Page**: `/accounting/backup-disaster-recovery`

**Acceptance Criteria**

- Given backup jobs exist  
  When I open Backup & Disaster Recovery  
  Then I should see job number, backup type, storage target, RPO/RTO, start time, completion time, restore result, and status.

- Given a backup fails  
  When I review backup records  
  Then the system should show failed status, error details, and follow-up action.

- Given a DR test is completed  
  When I review DR records  
  Then the system should show test date, scenario, restore result, RTO/RPO result, reviewer, and status.

---

# Cross-Module Stories

## QBY-XMOD-001: Search and Filter Module Records

**User Story**  
As a `Super Administrator`, I want to search and filter records on each Quanby page, so that I can quickly find setup records, transactions, reports, and logs.

**Priority**: Medium  
**Modules**: All Quanby POS + Accounting pages

**Acceptance Criteria**

- Given a module has records  
  When I type in search  
  Then records should filter by page-specific fields.

- Given a module has status tabs  
  When I select a tab  
  Then only records matching that workflow status should be displayed.

## QBY-XMOD-002: Restore Detailed Sample Data

**User Story**  
As a `Super Administrator`, I want to restore detailed Quanby sample data, so that demo or local workspace data can be reset to realistic BIR/accounting records.

**Priority**: Medium  
**Modules**: All Quanby POS + Accounting pages

**Acceptance Criteria**

- Given local data is stale or generic  
  When I restore samples  
  Then the system should restore Quanby-specific detailed rows for the current module.

- Given restored data is loaded  
  When I open any Quanby page  
  Then no generic placeholder text such as `TBD`, `gam_page_collections`, or `standard work item` should be visible.

## QBY-XMOD-003: Prevent Runtime Panic and Persistence Errors

**User Story**  
As a `Super Administrator`, I want all Quanby pages to load without runtime panic or persistence errors, so that the application remains usable during setup, sales, and reporting.

**Priority**: High  
**Modules**: All Quanby POS + Accounting pages

**Acceptance Criteria**

- Given I open any Quanby page directly by URL  
  When the page loads  
  Then it should not show `Panic in async function`.

- Given I create, edit, or restore local records  
  When the page persists data  
  Then it should not show `Failed to persist`.

- Given I am logged in as Super Administrator  
  When I open any Quanby page  
  Then it should not show access denied.

---

# Definition of Done

- User story has clear actor, action, and benefit.
- Acceptance criteria are written in Given/When/Then format.
- Required data is identified where applicable.
- Page route and module are identified.
- Story can be converted into a GitHub/Jira ticket.
- Relevant Playwright or manual test note is included.
- Story supports the source flowchart and BIR/accounting context.

# Suggested E2E Coverage

| Test Area | Expected Coverage |
|---|---|
| Login | Super Administrator can log in with seeded credentials |
| Accounting Overview | Shows all Quanby modules |
| Direct Routes | All 24 Quanby accounting pages open |
| Setup Pages | Page-specific seeded rows and search fields are visible |
| Sales Invoice | Add invoice, add line items, compute totals, customize template, save |
| Payments | Payment page opens and seeded payment rows are visible |
| Accounting Engine | Accounting engine, journal, ledger, trial balance, and statements pages open |
| BIR Reports | X Reading, Z Reading, Daily Sales, VAT/Discount/Void/Refund pages open or report rows visible |
| Audit & Backup | Audit Trail and Backup & DR pages open and show detailed records |
| Error Guard | No panic, failed persistence, or access denied text appears |

