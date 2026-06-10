# Quanby POS + Accounting System
# Complete User Stories Based on Approved Process Flow

Prepared for Quanby

## 1. Purpose

This document converts the approved Quanby POS + Accounting process flow into implementation-ready user stories. The stories follow the flow from Super Administrator login and setup through sales, payments, accounting, BIR reports, audit oversight, backup, and disaster recovery.

## 2. Roles Covered

| Role | Main responsibility in the flow |
|---|---|
| Super Administrator | Owns all setup, sales, payment, accounting, reporting, compliance, audit, backup, and disaster recovery workflows for the current one-role Quanby scope. |

## 3. Global Acceptance Rules

1. Every transaction must record creator, timestamp, branch, terminal where applicable, status, and audit trail.
2. Returned, rejected, corrected, adjusted, voided, refunded, approved, and posted actions must require remarks.
3. Approved or posted records must not be hard-deleted; corrections must use void, refund, return, reversal, or adjustment workflows.
4. Receipt and invoice numbers must be sequential per configured branch and POS terminal.
5. Sales, payments, discounts, voids, refunds, and returns must be traceable to source documents and accounting entries.
6. Report totals must reconcile to posted source records and show filters, period, user, branch, terminal, and run date.
7. Super Administrator must be able to access all Quanby POS + Accounting pages in sidebar, dashboard, search, and direct URL.
8. All board rows default to Status = Backlogs and Assignee = Unassigned until the project manager assigns ownership.

## 4. User Stories by Process Flow

### 4.1 Login, Navigation, and Super Administrator Access

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-001 | Login as Super Administrator | Super Administrator | As a Super Administrator, I want to log in to Quanby POS + Accounting, so that I can access all operational, accounting, reporting, and compliance modules. | Valid credentials redirect to dashboard; invalid credentials show a generic error; login is recorded in the audit trail. | Backlogs | Unassigned |
| QBY-FLOW-002 | Open Quanby POS + Accounting | Super Administrator | As a Super Administrator, I want to open the Quanby POS + Accounting workspace, so that I can manage the full POS and accounting flow. | Accounting overview displays Setup, Sales, Accounting Engine, Books, BIR Reports, and Audit & Compliance groups. | Backlogs | Unassigned |
| QBY-FLOW-003 | View Sidebar Groups | Super Administrator | As a Super Administrator, I want Setup, Sales, Books, BIR Reports, and Compliance shown as main sidebar groups, so that navigation follows the business flow. | Sidebar groups render as main items and contain only the configured Quanby subpages. | Backlogs | Unassigned |
| QBY-FLOW-004 | Collapse Sidebar Subitems | Super Administrator | As a Super Administrator, I want to collapse and expand sidebar subitems, so that I can focus on the module group I am using. | Each group can be expanded or collapsed without losing the current active page. | Backlogs | Unassigned |
| QBY-FLOW-005 | Open Direct URLs | Super Administrator | As a Super Administrator, I want direct URLs for every Quanby module to work, so that bookmarked pages and project links remain usable. | All 24 accounting module routes load without access denied, panic, or missing page errors. | Backlogs | Unassigned |
| QBY-FLOW-006 | View Breadcrumbs | Super Administrator | As a Super Administrator, I want breadcrumbs to show the current group and page, so that I always know where I am in the workflow. | Each module page shows breadcrumbs such as Accounting > Setup > Company Profile. | Backlogs | Unassigned |
| QBY-FLOW-007 | Search Modules | Super Administrator | As a Super Administrator, I want to search Quanby pages, so that I can open setup, sales, report, and compliance pages quickly. | Search results include all 24 Quanby pages and open the selected direct route. | Backlogs | Unassigned |
| QBY-FLOW-008 | Avoid Legacy FMIS Pages | Super Administrator | As a Super Administrator, I want Quanby module routes to override conflicting legacy accounting pages, so that I see POS + Accounting screens only. | Chart of Accounts, General Journal, and General Ledger routes display Quanby detailed pages. | Backlogs | Unassigned |

### 4.2 Company Profile and Compliance Setup

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-009 | Create Company Profile | Super Administrator | As a Super Administrator, I want to create the company profile, so that taxpayer information appears on receipts and reports. | Profile requires registered name, trade name, TIN, RDO, business style, address, PTU/accreditation number, and status. | Backlogs | Unassigned |
| QBY-FLOW-010 | Edit Company Registration Details | Super Administrator | As a Super Administrator, I want to edit company registration details, so that changes to taxpayer records are reflected in outputs. | Changes save with old and new values captured in audit trail. | Backlogs | Unassigned |
| QBY-FLOW-011 | Maintain Business Address | Super Administrator | As a Super Administrator, I want to maintain registered and branch addresses, so that printed invoices and BIR reports show correct locations. | Address fields are required before receipt preview or branch-level reporting can be finalized. | Backlogs | Unassigned |
| QBY-FLOW-012 | Store PTU and Accreditation Data | Super Administrator | As a Super Administrator, I want to store PTU and software accreditation references, so that BIR compliance documents are complete. | PTU/accreditation number is visible in profile preview and receipt template details. | Backlogs | Unassigned |
| QBY-FLOW-013 | Show Software Name and Version | Super Administrator | As a Super Administrator, I want software name and version visible, so that BIR software identification requirements are met. | Login, home/dashboard, and receipt/footer areas can display Quanby POS + Accounting and version number. | Backlogs | Unassigned |
| QBY-FLOW-014 | Attach Operating Manual Evidence | Super Administrator | As a Super Administrator, I want to track operating manual evidence, so that documentation readiness can be reviewed. | Company profile can store manual reference, version, status, and reviewer notes. | Backlogs | Unassigned |
| QBY-FLOW-015 | Mark Profile for Review | Super Administrator | As a Super Administrator, I want to mark company profile records for review, so that compliance details are verified before production use. | Status supports Draft, Active, For Review, and Archived. | Backlogs | Unassigned |
| QBY-FLOW-016 | Archive Old Profile Evidence | Super Administrator | As a Super Administrator, I want to archive obsolete company profile evidence, so that old compliance records remain traceable. | Archived records are read-only and remain searchable in audit/compliance review. | Backlogs | Unassigned |
| QBY-FLOW-017 | Validate Required Profile Fields | Super Administrator | As a Super Administrator, I want required company fields validated, so that incomplete taxpayer profiles cannot be used. | Save is blocked when TIN, RDO, registered name, address, or PTU data is missing. | Backlogs | Unassigned |

### 4.3 Chart of Accounts and Accounting Setup

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-018 | Create Account | Super Administrator | As a Super Administrator, I want to create accounts, so that transactions can post to the correct accounting classifications. | Account requires code, name, class, normal balance, posting use, active flag, and status. | Backlogs | Unassigned |
| QBY-FLOW-019 | Edit Account Mapping | Super Administrator | As a Super Administrator, I want to edit posting use and tax mappings, so that sales and VAT entries post correctly. | Mapping changes are logged and immediately available to products, taxes, and posting rules. | Backlogs | Unassigned |
| QBY-FLOW-020 | Deactivate Account | Super Administrator | As a Super Administrator, I want to deactivate unused accounts, so that old accounts cannot be selected for new transactions. | Inactive accounts remain visible in history but are blocked from new setup and sales records. | Backlogs | Unassigned |
| QBY-FLOW-021 | Prevent Duplicate Account Code | Super Administrator | As a Super Administrator, I want duplicate account codes blocked, so that ledger posting remains reliable. | System rejects duplicate active account codes and shows a clear validation message. | Backlogs | Unassigned |
| QBY-FLOW-022 | Configure Cash Account | Super Administrator | As a Super Administrator, I want to identify cash accounts, so that cash sales and collections post correctly. | Cash sale posting can map debit line to active Cash on Hand or Bank account. | Backlogs | Unassigned |
| QBY-FLOW-023 | Configure AR Account | Super Administrator | As a Super Administrator, I want to identify Accounts Receivable, so that credit sales post to the correct receivable account. | Credit sale posting uses the configured AR account and keeps source invoice reference. | Backlogs | Unassigned |
| QBY-FLOW-024 | Configure Sales Revenue Account | Super Administrator | As a Super Administrator, I want to map products and services to revenue accounts, so that sales are classified correctly. | Each active product/service has a valid sales revenue account before posting. | Backlogs | Unassigned |
| QBY-FLOW-025 | Configure Output VAT Account | Super Administrator | As a Super Administrator, I want to map output VAT to a liability account, so that VAT reports and journals reconcile. | VAT posting uses the configured Output VAT account for taxable transactions. | Backlogs | Unassigned |
| QBY-FLOW-026 | Configure Discount and Return Accounts | Super Administrator | As a Super Administrator, I want to configure discount and return accounts, so that contra-revenue activity is tracked. | Discount, refund, and return postings use active mapped accounts. | Backlogs | Unassigned |
| QBY-FLOW-027 | View Account Balances | Super Administrator | As a Super Administrator, I want to see account usage and ledger balances, so that account setup can be reviewed. | Account page shows seeded rows, status tabs, search, and preview details. | Backlogs | Unassigned |

### 4.4 Tax Configuration and Discount Rules

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-028 | Create VAT 12 Percent Rule | Super Administrator | As a Super Administrator, I want to create a VAT 12% tax code, so that taxable sales compute output VAT. | Tax code requires rate, treatment, effective date, output VAT account, and active status. | Backlogs | Unassigned |
| QBY-FLOW-029 | Create VAT-Exempt Rule | Super Administrator | As a Super Administrator, I want to create VAT-exempt rules, so that exempt sales and qualified discounts are handled correctly. | VAT-exempt rule is selectable on invoice lines and reflected in VAT reports. | Backlogs | Unassigned |
| QBY-FLOW-030 | Create Zero-Rated Rule | Super Administrator | As a Super Administrator, I want to create zero-rated tax rules, so that zero-rated sales are separated from VATable sales. | Zero-rated totals appear separately in sales and VAT report outputs. | Backlogs | Unassigned |
| QBY-FLOW-031 | Create Non-VAT Rule | Super Administrator | As a Super Administrator, I want to create non-VAT rules, so that non-VAT transactions are reported correctly. | Non-VAT lines calculate zero output VAT and retain tax treatment in reports. | Backlogs | Unassigned |
| QBY-FLOW-032 | Maintain Effective Dates | Super Administrator | As a Super Administrator, I want tax rules to have effective dates, so that historical and current sales use the right tax treatment. | Invoice date determines which active tax configuration applies. | Backlogs | Unassigned |
| QBY-FLOW-033 | Configure Senior Citizen Discount Rule | Super Administrator | As a Super Administrator, I want Senior Citizen discount rules, so that qualified transactions compute discount and VAT effects. | Rule captures beneficiary, ID number, gross, VAT adjustment, discount amount, and approval. | Backlogs | Unassigned |
| QBY-FLOW-034 | Configure PWD Discount Rule | Super Administrator | As a Super Administrator, I want PWD discount rules, so that qualified transactions are reported separately. | PWD discounts appear in discount reports with ID/reference and OR/SI number. | Backlogs | Unassigned |
| QBY-FLOW-035 | Configure Solo Parent Discount Rule | Super Administrator | As a Super Administrator, I want Solo Parent discount rules, so that eligible discounts are tracked for compliance. | Solo Parent discount transactions store beneficiary details and approval status. | Backlogs | Unassigned |
| QBY-FLOW-036 | Configure National Athlete Discount Rule | Super Administrator | As a Super Administrator, I want National Athlete and Coach discount rules, so that mandated discounts are supported. | Discount report identifies National Athlete/Coach transactions separately. | Backlogs | Unassigned |
| QBY-FLOW-037 | Validate Tax Account Mapping | Super Administrator | As a Super Administrator, I want tax rules validated against active accounts, so that sales cannot post with incomplete VAT mapping. | Save or post is blocked when output VAT, discount, or related account mapping is missing. | Backlogs | Unassigned |

### 4.5 Branch, POS Terminal, and Receipt Sequencing

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-038 | Create Branch | Super Administrator | As a Super Administrator, I want to create branches, so that sales and reports are grouped by business location. | Branch requires code, name, RDO, address, PTU number, branch type, and status. | Backlogs | Unassigned |
| QBY-FLOW-039 | Mark Head Office | Super Administrator | As a Super Administrator, I want to identify the head office, so that consolidated reporting can distinguish head office from branches. | One or more branch records can be reported by type while maintaining head office flag. | Backlogs | Unassigned |
| QBY-FLOW-040 | Deactivate Branch | Super Administrator | As a Super Administrator, I want to deactivate training or closed branches, so that they cannot be used for new sales. | Inactive branches remain in history but are excluded from new invoice selection. | Backlogs | Unassigned |
| QBY-FLOW-041 | Create POS Terminal | Super Administrator | As a Super Administrator, I want to create POS terminals, so that each sale is tied to a registered terminal. | Terminal requires terminal number, MIN, serial number, branch, receipt sequence, version, and status. | Backlogs | Unassigned |
| QBY-FLOW-042 | Assign Terminal to Branch | Super Administrator | As a Super Administrator, I want to assign each terminal to a branch, so that receipts and reports use the correct location. | Terminal cannot be active without a valid active branch. | Backlogs | Unassigned |
| QBY-FLOW-043 | Maintain Machine Identification Number | Super Administrator | As a Super Administrator, I want to record MIN and serial number, so that terminal registration data is complete. | MIN and serial number appear in terminal preview and receipt details. | Backlogs | Unassigned |
| QBY-FLOW-044 | Configure SI Sequence | Super Administrator | As a Super Administrator, I want to configure Sales Invoice sequences per terminal, so that BIR numbers are sequential. | Posted invoices consume the next sequence number for the selected terminal. | Backlogs | Unassigned |
| QBY-FLOW-045 | Configure OR Sequence | Super Administrator | As a Super Administrator, I want to configure Official Receipt sequences per terminal, so that OR numbers are sequential. | Official Receipt labels consume the configured OR sequence where applicable. | Backlogs | Unassigned |
| QBY-FLOW-046 | Show Online Offline Indicator | Super Administrator | As a Super Administrator, I want terminals to show online/offline status, so that operations can identify sync risk. | Terminal and receipt preview show current online/offline indicator. | Backlogs | Unassigned |
| QBY-FLOW-047 | Prevent Duplicate Terminal | Super Administrator | As a Super Administrator, I want duplicate terminal numbers blocked per branch, so that receipt sequence ownership is clear. | System prevents active duplicate terminal numbers within the same branch. | Backlogs | Unassigned |
| QBY-FLOW-048 | Review Terminal Compliance Evidence | Super Administrator | As a Super Administrator, I want terminal registration evidence visible, so that BIR readiness can be reviewed. | Terminal page shows PTU/MIN/version/sequence details in table and preview. | Backlogs | Unassigned |

### 4.6 Products, Services, and Customers

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-049 | Create Product | Super Administrator | As a Super Administrator, I want to create products, so that retail items can be sold through the invoice editor. | Product requires SKU, item name, type, price, tax code, sales account, and status. | Backlogs | Unassigned |
| QBY-FLOW-050 | Create Service | Super Administrator | As a Super Administrator, I want to create services, so that non-stock services can be invoiced. | Service records use service type, default price, tax code, sales account, and active status. | Backlogs | Unassigned |
| QBY-FLOW-051 | Maintain Barcode | Super Administrator | As a Super Administrator, I want to store barcode values without a barcode modal, so that item lookup remains simple. | Barcode is an editable field in product/service data and does not open a separate modal. | Backlogs | Unassigned |
| QBY-FLOW-052 | Set Default Price | Super Administrator | As a Super Administrator, I want products and services to have default prices, so that invoice entry is faster. | Selecting an item can populate unit price while allowing authorized override. | Backlogs | Unassigned |
| QBY-FLOW-053 | Set Default Tax Code | Super Administrator | As a Super Administrator, I want items to have default tax codes, so that tax treatment is consistent. | Invoice line inherits default tax code and recalculates totals if changed. | Backlogs | Unassigned |
| QBY-FLOW-054 | Set Default Sales Account | Super Administrator | As a Super Administrator, I want items to have default sales accounts, so that accounting posting is consistent. | Invoice line inherits default account and validates it before posting. | Backlogs | Unassigned |
| QBY-FLOW-055 | Deactivate Product or Service | Super Administrator | As a Super Administrator, I want to deactivate obsolete items, so that they cannot be used in new sales. | Inactive items remain searchable in history but are blocked from new invoice lines. | Backlogs | Unassigned |
| QBY-FLOW-056 | Create Walk-in Customer | Super Administrator | As a Super Administrator, I want a walk-in customer record, so that over-the-counter sales can be created quickly. | Walk-in customer is available by default and does not require TIN for normal cash sales. | Backlogs | Unassigned |
| QBY-FLOW-057 | Create Registered Customer | Super Administrator | As a Super Administrator, I want to create registered customers, so that invoices can show customer TIN and address. | Customer record stores customer number, name, TIN, address, type, credit limit, and AR status. | Backlogs | Unassigned |
| QBY-FLOW-058 | Set Customer Credit Limit | Super Administrator | As a Super Administrator, I want to set customer credit limits, so that credit sale risk is visible. | Credit sale workflow shows customer limit and AR status before posting. | Backlogs | Unassigned |
| QBY-FLOW-059 | Search Customer and Item Masters | Super Administrator | As a Super Administrator, I want to search customers, products, and services, so that setup records are easy to find. | Search filters page-specific fields and keeps status tab filtering intact. | Backlogs | Unassigned |

### 4.7 Sales Invoice and Official Receipt Creation

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-060 | Open Sales Invoice Editor | Super Administrator | As a Super Administrator, I want to open a Xero-style Sales Invoice / OR editor, so that invoice entry is complete and easy to review. | Add Sales Invoice / OR opens a dedicated editor with header, lines, totals, template controls, and preview. | Backlogs | Unassigned |
| QBY-FLOW-061 | Enter Invoice Metadata | Super Administrator | As a Super Administrator, I want to enter invoice number, OR/SI metadata, invoice date, due date, tender, and status, so that the sale is properly documented. | Required metadata validates before save or post. | Backlogs | Unassigned |
| QBY-FLOW-062 | Select Customer Branch Terminal | Super Administrator | As a Super Administrator, I want to select customer, branch, and terminal, so that the sale has correct party and location context. | Customer, branch, and terminal selections appear in preview and saved row summary. | Backlogs | Unassigned |
| QBY-FLOW-063 | Add Line Item | Super Administrator | As a Super Administrator, I want to add line items, so that all sold products or services are listed. | Line item supports SKU, item name, description, quantity, unit price, discount, tax code, and account. | Backlogs | Unassigned |
| QBY-FLOW-064 | Edit Line Description | Super Administrator | As a Super Administrator, I want to edit line descriptions, so that receipts can explain services or products clearly. | Description edits update the live document preview immediately. | Backlogs | Unassigned |
| QBY-FLOW-065 | Edit Quantity | Super Administrator | As a Super Administrator, I want to edit quantity, so that line totals match the sale. | Quantity changes recalculate gross, VAT, discount, and net totals. | Backlogs | Unassigned |
| QBY-FLOW-066 | Edit Unit Price | Super Administrator | As a Super Administrator, I want to edit unit price, so that item pricing can match the actual transaction. | Unit price changes update line total and overall invoice totals. | Backlogs | Unassigned |
| QBY-FLOW-067 | Apply Line Discount | Super Administrator | As a Super Administrator, I want to apply discounts per line, so that qualified reductions are calculated correctly. | Discount amount reduces net total and is visible in totals and preview. | Backlogs | Unassigned |
| QBY-FLOW-068 | Select Line Tax Code | Super Administrator | As a Super Administrator, I want to select tax code per line, so that VATable, exempt, zero-rated, and non-VAT lines are handled correctly. | Changing tax code recalculates VAT and report treatment. | Backlogs | Unassigned |
| QBY-FLOW-069 | Select Line Account | Super Administrator | As a Super Administrator, I want to select account per line, so that accounting entries use correct revenue mapping. | Line account is saved and used by accounting posting preview. | Backlogs | Unassigned |
| QBY-FLOW-070 | Delete Line Item | Super Administrator | As a Super Administrator, I want to delete line items, so that mistaken entries can be removed before posting. | Deleting a line updates totals and preview immediately. | Backlogs | Unassigned |
| QBY-FLOW-071 | Review Live Totals | Super Administrator | As a Super Administrator, I want live totals for gross, discount, VAT, net, paid amount, change, or AR balance, so that I can verify the sale before saving. | Totals update instantly when header, line, tax, or payment inputs change. | Backlogs | Unassigned |
| QBY-FLOW-072 | Review Receipt Preview | Super Administrator | As a Super Administrator, I want a live receipt preview, so that I can inspect the customer-facing document. | Preview shows company, customer, branch, terminal, line items, tax, discount, total, tender, and footer. | Backlogs | Unassigned |
| QBY-FLOW-073 | Customize Document Label | Super Administrator | As a Super Administrator, I want to choose Sales Invoice, Official Receipt, or SI / OR label, so that output matches transaction type. | Changing label updates the preview immediately. | Backlogs | Unassigned |
| QBY-FLOW-074 | Customize Preview Columns | Super Administrator | As a Super Administrator, I want to show or hide SKU, description, account, tax code, and discount columns, so that printed format can be adjusted. | Selected column settings persist locally and affect preview rendering. | Backlogs | Unassigned |
| QBY-FLOW-075 | Customize Header and Footer | Super Administrator | As a Super Administrator, I want to customize header, terms, notes, footer, software version, PTU, and online/offline display, so that receipt output is compliant. | Template fields update preview and save with the invoice record. | Backlogs | Unassigned |
| QBY-FLOW-076 | Save or Post Sale | Super Administrator | As a Super Administrator, I want to save or post the sale, so that it becomes available for payment, accounting, reports, and audit. | Valid sale saves to the table with computed totals, line JSON, template JSON, and posting status. | Backlogs | Unassigned |

### 4.8 Payments and Receipt Review

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-077 | Open Payments Page | Super Administrator | As a Super Administrator, I want to open Payments, so that invoice settlement can be tracked. | Payments page displays payment number, invoice number, tender, reference, amount, change, cashier, and reconciliation status. | Backlogs | Unassigned |
| QBY-FLOW-078 | Record Cash Payment | Super Administrator | As a Super Administrator, I want to record cash payment, so that cash sales are settled and posted correctly. | Cash payment captures amount tendered, amount due, change, cashier, terminal, and source invoice. | Backlogs | Unassigned |
| QBY-FLOW-079 | Record Card Payment | Super Administrator | As a Super Administrator, I want to record card payment, so that card sales include authorization references. | Card payment requires tender type, amount, card/reference number, and reconciliation status. | Backlogs | Unassigned |
| QBY-FLOW-080 | Record E-Wallet Payment | Super Administrator | As a Super Administrator, I want to record e-wallet payment, so that GCash or similar wallet sales are traceable. | E-wallet payment stores provider, reference number, amount, and linked invoice. | Backlogs | Unassigned |
| QBY-FLOW-081 | Record Bank Transfer | Super Administrator | As a Super Administrator, I want to record bank transfer payment, so that bank-settled sales are traceable. | Bank payment stores bank reference, deposit account where available, amount, and status. | Backlogs | Unassigned |
| QBY-FLOW-082 | Record Credit Sale | Super Administrator | As a Super Administrator, I want to mark a sale as credit, so that unpaid amounts become receivables. | Credit sale records AR balance and links customer, invoice, and due date. | Backlogs | Unassigned |
| QBY-FLOW-083 | Record AR Collection | Super Administrator | As a Super Administrator, I want to record collection of receivable, so that customer balances are reduced. | Collection posts debit Cash/Bank and credit Accounts Receivable. | Backlogs | Unassigned |
| QBY-FLOW-084 | Validate Payment Amount | Super Administrator | As a Super Administrator, I want payment amounts validated, so that overpayment, underpayment, and change are clear. | System calculates change for cash overpayment and AR balance for credit or partial payment. | Backlogs | Unassigned |
| QBY-FLOW-085 | Review Receipt After Payment | Super Administrator | As a Super Administrator, I want to review receipt after payment, so that customer output reflects settlement details. | Receipt preview shows payment method, amount, change or AR balance, and reference number. | Backlogs | Unassigned |
| QBY-FLOW-086 | Print Receipt | Super Administrator | As a Super Administrator, I want to print or export receipt output, so that the customer can receive a compliant copy. | Printed or reviewed output preserves SI/OR sequence, terminal, company details, tax, discounts, and payment details. | Backlogs | Unassigned |
| QBY-FLOW-087 | Reconcile Payment | Super Administrator | As a Super Administrator, I want to mark payments as reconciled, so that settlement status is clear. | Payment status supports pending, reconciled, exception, or reviewed states. | Backlogs | Unassigned |

### 4.9 Voids, Refunds, Returns, and Adjustments

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-088 | Open Void Transactions | Super Administrator | As a Super Administrator, I want to open Void Transactions, so that voided sales can be controlled. | Void page shows void number, original OR/SI, cashier, reason, approver, reversal JE, and status. | Backlogs | Unassigned |
| QBY-FLOW-089 | Create Void Request | Super Administrator | As a Super Administrator, I want to create a void request, so that wrong or duplicate transactions can be reversed properly. | Void requires original invoice, reason, approver, timestamp, and remarks. | Backlogs | Unassigned |
| QBY-FLOW-090 | Approve Void | Super Administrator | As a Super Administrator, I want to approve void transactions, so that invalid sales are reversed with authorization. | Approved void preserves original transaction and creates reversal entry reference. | Backlogs | Unassigned |
| QBY-FLOW-091 | Reject Void | Super Administrator | As a Super Administrator, I want to reject invalid void requests, so that legitimate sales are not removed. | Rejected void keeps reason, reviewer, status, and audit trail. | Backlogs | Unassigned |
| QBY-FLOW-092 | Reverse Void Journal | Super Administrator | As a Super Administrator, I want voids to reverse original journal entries, so that accounting books remain balanced. | Void posting creates reversal lines and preserves source JE relationship. | Backlogs | Unassigned |
| QBY-FLOW-093 | Open Refund Transactions | Super Administrator | As a Super Administrator, I want to open Refund Transactions, so that customer refunds are documented. | Refund page shows refund number, original OR/SI, customer, tender, gross refund, VAT reversal, approver, and status. | Backlogs | Unassigned |
| QBY-FLOW-094 | Create Full Refund | Super Administrator | As a Super Administrator, I want to create a full refund, so that returned or cancelled paid sales can be reimbursed. | Refund records original invoice, reason, tender, gross refund, VAT reversal, and approval. | Backlogs | Unassigned |
| QBY-FLOW-095 | Create Partial Refund | Super Administrator | As a Super Administrator, I want to create a partial refund, so that only selected items or amounts are reversed. | Partial refund stores refunded lines, quantities, amounts, and linked return where applicable. | Backlogs | Unassigned |
| QBY-FLOW-096 | Post Refund Accounting | Super Administrator | As a Super Administrator, I want refunds to post accounting entries, so that cash and revenue reversals are recorded. | Refund posting creates Dr Sales Returns, Dr Output VAT, and Cr Cash/Bank as applicable. | Backlogs | Unassigned |
| QBY-FLOW-097 | Open Sales Return | Super Administrator | As a Super Administrator, I want to open Sales Return, so that returned items are tracked separately from refunds. | Sales Return page shows return number, original OR/SI, item, quantity, reason, adjustment amount, refund link, and status. | Backlogs | Unassigned |
| QBY-FLOW-098 | Record Returned Item | Super Administrator | As a Super Administrator, I want to record returned items, so that quantity and reason are traceable. | Return requires original invoice, item, quantity, reason, date, and adjustment amount. | Backlogs | Unassigned |
| QBY-FLOW-099 | Link Return to Refund | Super Administrator | As a Super Administrator, I want to link sales returns to refunds, so that customer reimbursement has source support. | Return can reference a refund transaction and appears in refund preview. | Backlogs | Unassigned |
| QBY-FLOW-100 | Record Adjustment | Super Administrator | As a Super Administrator, I want to record sale adjustments, so that corrections are documented without deleting original records. | Adjustment requires source sale, amount, reason, approver, accounting effect, and audit trail. | Backlogs | Unassigned |
| QBY-FLOW-101 | Report Voids Refunds Returns | Super Administrator | As a Super Administrator, I want voids, refunds, returns, and adjustments reported, so that BIR and management review exceptions clearly. | BIR reports include original OR/SI, reason, approver, amount, VAT effect, and status. | Backlogs | Unassigned |

### 4.10 End-of-Shift X Reading and End-of-Day Z Reading

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-102 | Open X Reading | Super Administrator | As a Super Administrator, I want to open X Reading, so that shift-level sales can be reviewed before day close. | X Reading page shows shift number, cashier, terminal, opening cash, sales, voids, refunds, and accountability. | Backlogs | Unassigned |
| QBY-FLOW-103 | Generate Shift X Reading | Super Administrator | As a Super Administrator, I want to generate X Reading by cashier and terminal, so that current shift totals are visible. | Generated X Reading summarizes cash, non-cash, discounts, voids, refunds, and expected cash. | Backlogs | Unassigned |
| QBY-FLOW-104 | Review Cashier Accountability | Super Administrator | As a Super Administrator, I want to review cashier accountability, so that shortages and overages are visible. | Report calculates expected cash, counted cash, variance, and notes. | Backlogs | Unassigned |
| QBY-FLOW-105 | Keep Business Day Open After X | Super Administrator | As a Super Administrator, I want X Reading to avoid closing the day, so that additional sales can continue. | X Reading does not reset daily counters or lock terminal sales. | Backlogs | Unassigned |
| QBY-FLOW-106 | Open Z Reading | Super Administrator | As a Super Administrator, I want to open Z Reading, so that end-of-day close can be reviewed. | Z Reading page shows Z number, terminal, business date, receipt range, VAT sales, exempt sales, discounts, voids, and reset counter. | Backlogs | Unassigned |
| QBY-FLOW-107 | Generate Daily Z Reading | Super Administrator | As a Super Administrator, I want to generate Z Reading, so that daily sales totals are preserved for BIR compliance. | Z Reading locks daily totals by business date, branch, terminal, and receipt range. | Backlogs | Unassigned |
| QBY-FLOW-108 | Capture Receipt Range | Super Administrator | As a Super Administrator, I want X/Z readings to capture receipt ranges, so that sequence completeness can be reviewed. | Reports show beginning and ending SI/OR numbers and missing/voided references where applicable. | Backlogs | Unassigned |
| QBY-FLOW-109 | Capture VAT Breakdown | Super Administrator | As a Super Administrator, I want X/Z readings to include VATable, exempt, zero-rated, and non-VAT totals, so that tax reporting reconciles. | VAT breakdown matches sales invoice tax treatment totals. | Backlogs | Unassigned |
| QBY-FLOW-110 | Capture Discount Breakdown | Super Administrator | As a Super Administrator, I want X/Z readings to include discount totals, so that mandated discounts are traceable. | Discount totals separate Senior Citizen, PWD, Solo Parent, National Athlete/Coach, and promo discounts. | Backlogs | Unassigned |
| QBY-FLOW-111 | Capture Void and Refund Totals | Super Administrator | As a Super Administrator, I want X/Z readings to include voids and refunds, so that exception activity is visible. | Void and refund totals include count, amount, and source reference summary. | Backlogs | Unassigned |
| QBY-FLOW-112 | Close Offline Sync Day | Super Administrator | As a Super Administrator, I want Z Reading to handle offline-sync close status, so that terminal sync issues are visible. | Z Reading shows online/offline status and sync notes for the terminal. | Backlogs | Unassigned |
| QBY-FLOW-113 | Prevent Edits After Z Close | Super Administrator | As a Super Administrator, I want closed-day records protected after Z Reading, so that compliance totals cannot be changed uncontrolled. | Closed day changes require void, refund, return, or adjustment workflow. | Backlogs | Unassigned |

### 4.11 Accounting Engine, General Journal, and General Ledger

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-114 | Open Accounting Engine | Super Administrator | As a Super Administrator, I want to open Accounting Engine, so that transaction posting batches can be reviewed. | Engine page shows batch number, source type, source document, posting rule, debit total, credit total, and balance status. | Backlogs | Unassigned |
| QBY-FLOW-115 | Generate Cash Sale Posting | Super Administrator | As a Super Administrator, I want cash sales to generate journal entries, so that cash and sales accounts update automatically. | Cash sale posts Dr Cash, Cr Sales, and Cr Output VAT. | Backlogs | Unassigned |
| QBY-FLOW-116 | Generate Credit Sale Posting | Super Administrator | As a Super Administrator, I want credit sales to generate journal entries, so that receivables and sales accounts update automatically. | Credit sale posts Dr Accounts Receivable, Cr Sales, and Cr Output VAT. | Backlogs | Unassigned |
| QBY-FLOW-117 | Generate AR Collection Posting | Super Administrator | As a Super Administrator, I want receivable collections to generate journal entries, so that AR balances are reduced. | Collection posts Dr Cash/Bank and Cr Accounts Receivable. | Backlogs | Unassigned |
| QBY-FLOW-118 | Generate Refund Posting | Super Administrator | As a Super Administrator, I want refunds to generate journal entries, so that cash, VAT, and returns are corrected. | Refund posts Dr Sales Returns, Dr Output VAT, and Cr Cash/Bank. | Backlogs | Unassigned |
| QBY-FLOW-119 | Generate Void Reversal Posting | Super Administrator | As a Super Administrator, I want voids to reverse original journal entries, so that accounting records remain accurate. | Void reversal references the original JE and preserves audit trail. | Backlogs | Unassigned |
| QBY-FLOW-120 | Generate Discount Posting | Super Administrator | As a Super Administrator, I want discounts to record gross sale, discount, VAT impact, and net amount, so that mandated discount accounting is clear. | Discount posting follows configured tax rule and links beneficiary details. | Backlogs | Unassigned |
| QBY-FLOW-121 | Validate Balanced Batch | Super Administrator | As a Super Administrator, I want posting batches to balance, so that invalid accounting entries are blocked. | Debit total must equal credit total before a batch can be posted. | Backlogs | Unassigned |
| QBY-FLOW-122 | Open General Journal | Super Administrator | As a Super Administrator, I want to open General Journal, so that posted and queued journal entries can be reviewed. | Journal page shows JE number, date, source document, account, debit, credit, preparer, and status. | Backlogs | Unassigned |
| QBY-FLOW-123 | Review Journal Source | Super Administrator | As a Super Administrator, I want each journal entry to link to the source document, so that sales, payment, refund, or void origin is traceable. | Journal preview shows source invoice/payment/refund/void reference. | Backlogs | Unassigned |
| QBY-FLOW-124 | Post Journal Entry | Super Administrator | As a Super Administrator, I want to post approved journal entries, so that ledger balances update. | Posted journal entries become read-only except through reversal or adjustment. | Backlogs | Unassigned |
| QBY-FLOW-125 | Open General Ledger | Super Administrator | As a Super Administrator, I want to open General Ledger, so that account balances and activity can be reviewed. | Ledger page shows account code, name, period, opening, debits, credits, ending, and subsidiary source. | Backlogs | Unassigned |
| QBY-FLOW-126 | Update Cash Ledger | Super Administrator | As a Super Administrator, I want cash ledger balances updated from sales and payments, so that cash position is accurate. | Cash ledger includes cash sales, collections, refunds, and void reversals. | Backlogs | Unassigned |
| QBY-FLOW-127 | Update AR Ledger | Super Administrator | As a Super Administrator, I want AR ledger balances updated from credit sales and collections, so that receivables are accurate. | AR ledger includes credit sale debit and collection credit activity. | Backlogs | Unassigned |
| QBY-FLOW-128 | Update Sales and VAT Ledgers | Super Administrator | As a Super Administrator, I want sales and output VAT ledgers updated, so that reports reconcile with journals. | Sales and VAT ledger totals match posted invoice and refund/void activity. | Backlogs | Unassigned |
| QBY-FLOW-129 | Review Ledger by Period | Super Administrator | As a Super Administrator, I want to filter ledgers by period, so that month-end review is efficient. | Period filter updates opening, debit, credit, and ending balances. | Backlogs | Unassigned |

### 4.12 Trial Balance and Financial Statements

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-130 | Open Trial Balance | Super Administrator | As a Super Administrator, I want to open Trial Balance, so that account totals can be reviewed. | Trial Balance page shows run number, period, debit total, credit total, variance, generated by, and status. | Backlogs | Unassigned |
| QBY-FLOW-131 | Generate Trial Balance | Super Administrator | As a Super Administrator, I want to generate a Trial Balance, so that posted ledger balances can be checked. | Generated Trial Balance calculates debit total, credit total, variance, and status. | Backlogs | Unassigned |
| QBY-FLOW-132 | Review Trial Balance Variance | Super Administrator | As a Super Administrator, I want variance investigations flagged, so that unbalanced books are corrected before reporting. | Variance records show amount, period, affected accounts, and review status. | Backlogs | Unassigned |
| QBY-FLOW-133 | Approve Trial Balance | Super Administrator | As a Super Administrator, I want to approve a balanced Trial Balance, so that financial statements can be generated. | Approved Trial Balance is locked and linked to statement runs. | Backlogs | Unassigned |
| QBY-FLOW-134 | Open Financial Statements | Super Administrator | As a Super Administrator, I want to open Financial Statements, so that formal reports can be reviewed. | Statements page shows statement type, period, source TB, amount summary, preparer, and review status. | Backlogs | Unassigned |
| QBY-FLOW-135 | Generate Income Statement | Super Administrator | As a Super Administrator, I want to generate an Income Statement, so that revenue, returns, discounts, and expenses are summarized. | Income Statement totals reconcile to revenue and contra-revenue ledger accounts. | Backlogs | Unassigned |
| QBY-FLOW-136 | Generate Balance Sheet | Super Administrator | As a Super Administrator, I want to generate a Balance Sheet, so that assets, liabilities, and equity are summarized. | Balance Sheet uses approved Trial Balance accounts and shows balanced financial position. | Backlogs | Unassigned |
| QBY-FLOW-137 | Generate Cash Flow Statement | Super Administrator | As a Super Administrator, I want to generate a Cash Flow Statement, so that cash movement is visible. | Cash Flow Statement summarizes operating cash sales, collections, refunds, and related cash activity. | Backlogs | Unassigned |
| QBY-FLOW-138 | Generate Statement of Changes in Equity | Super Administrator | As a Super Administrator, I want to generate Statement of Changes in Equity, so that equity movement is documented. | Statement links opening equity, income effect, adjustments, and ending equity. | Backlogs | Unassigned |

### 4.13 BIR Reports and Compliance Outputs

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-139 | Open BIR Reports | Super Administrator | As a Super Administrator, I want to open BIR Reports, so that compliance outputs can be generated and reviewed. | BIR Reports page shows report type, period/date, branch, terminal, receipt range, totals, generated by, and output status. | Backlogs | Unassigned |
| QBY-FLOW-140 | Generate Sales Summary | Super Administrator | As a Super Administrator, I want to generate Sales Summary, so that sales by period, branch, and terminal are visible. | Sales Summary includes gross, discounts, VAT, net, voids, refunds, and receipt range. | Backlogs | Unassigned |
| QBY-FLOW-141 | Generate Daily Sales Report | Super Administrator | As a Super Administrator, I want to generate Daily Sales Report, so that daily operations can be reviewed. | Daily Sales Report groups sales by business date, branch, terminal, cashier, tender, and tax treatment. | Backlogs | Unassigned |
| QBY-FLOW-142 | Generate VAT Report | Super Administrator | As a Super Administrator, I want to generate VAT Report, so that VATable, exempt, zero-rated, and non-VAT sales reconcile. | VAT Report shows taxable base, output VAT, exempt sales, zero-rated sales, and source OR/SI references. | Backlogs | Unassigned |
| QBY-FLOW-143 | Generate Discount Reports | Super Administrator | As a Super Administrator, I want to generate discount reports, so that mandated discounts are documented. | Discount reports separate Senior Citizen, PWD, Solo Parent, National Athlete/Coach, and promo discounts. | Backlogs | Unassigned |
| QBY-FLOW-144 | Generate Void Report | Super Administrator | As a Super Administrator, I want to generate Void Report, so that cancelled transactions are documented. | Void Report includes original OR/SI, void number, cashier, reason, approver, amount, and reversal JE. | Backlogs | Unassigned |
| QBY-FLOW-145 | Generate Refund Report | Super Administrator | As a Super Administrator, I want to generate Refund Report, so that reimbursed transactions are documented. | Refund Report includes refund number, original OR/SI, tender, amount, VAT reversal, approver, and status. | Backlogs | Unassigned |
| QBY-FLOW-146 | Generate X Reading Output | Super Administrator | As a Super Administrator, I want BIR Reports to include X Reading output, so that shift-level totals can be retrieved. | X Reading output can be filtered by date, branch, terminal, and cashier. | Backlogs | Unassigned |
| QBY-FLOW-147 | Generate Z Reading Output | Super Administrator | As a Super Administrator, I want BIR Reports to include Z Reading output, so that closed-day totals can be retrieved. | Z Reading output includes reset counter, receipt range, daily totals, and terminal details. | Backlogs | Unassigned |
| QBY-FLOW-148 | Export BIR Report | Super Administrator | As a Super Administrator, I want to export BIR reports, so that compliance files can be submitted or archived. | Export records report type, filters, generated by, run date, and output status. | Backlogs | Unassigned |

### 4.14 Audit Trail, Activity Logs, Backup, and Disaster Recovery

| ID | Step | Role | User Story | Acceptance Criteria | Status | Assignee |
|---|---|---|---|---|---|---|
| QBY-FLOW-149 | Open Audit Trail | Super Administrator | As a Super Administrator, I want to open Audit Trail, so that sensitive system activity can be reviewed. | Audit Trail page shows timestamp, user, role, module, activity, old value, new value, IP/terminal, and severity. | Backlogs | Unassigned |
| QBY-FLOW-150 | Log Login Activity | Super Administrator | As a Super Administrator, I want login activity captured, so that access events are traceable. | Successful and failed login attempts record user/email, timestamp, IP or terminal, and result. | Backlogs | Unassigned |
| QBY-FLOW-151 | Log Setup Changes | Super Administrator | As a Super Administrator, I want setup changes logged, so that company, tax, account, branch, terminal, product, and customer changes are traceable. | Audit captures old/new values and user action for setup changes. | Backlogs | Unassigned |
| QBY-FLOW-152 | Log Transaction Changes | Super Administrator | As a Super Administrator, I want transaction changes logged, so that sales, payments, voids, refunds, returns, and postings can be audited. | Audit links action to source document and records status transition. | Backlogs | Unassigned |
| QBY-FLOW-153 | Filter Audit Trail | Super Administrator | As a Super Administrator, I want to filter audit trail by date, user, module, activity, and severity, so that review is efficient. | Filters update audit rows and preserve searchable text. | Backlogs | Unassigned |
| QBY-FLOW-154 | Review Activity Logs | Super Administrator | As a Super Administrator, I want activity logs visible, so that operational events can be monitored. | Activity logs show report generation, backup runs, failed access, restore tests, and system actions. | Backlogs | Unassigned |
| QBY-FLOW-155 | Open Backup and DR | Super Administrator | As a Super Administrator, I want to open Backup & Disaster Recovery, so that data protection status can be reviewed. | Backup page shows job number, backup type, storage target, RPO/RTO, started, completed, restore result, and status. | Backlogs | Unassigned |
| QBY-FLOW-156 | Record Backup Job | Super Administrator | As a Super Administrator, I want backup jobs recorded, so that nightly and weekly backup evidence exists. | Backup job stores schedule, type, target, start/end time, result, and notes. | Backlogs | Unassigned |
| QBY-FLOW-157 | Record Restore Test | Super Administrator | As a Super Administrator, I want restore tests recorded, so that disaster recovery readiness is proven. | Restore test stores scenario, backup source, duration, RTO/RPO result, reviewer, and status. | Backlogs | Unassigned |
| QBY-FLOW-158 | Flag Failed Backup or DR | Super Administrator | As a Super Administrator, I want failed backup or DR events flagged, so that corrective action can be assigned. | Failed status records error, severity, owner/assignee placeholder, and follow-up status. | Backlogs | Unassigned |

## 5. Completion Coverage Matrix

| Process Area | Story IDs |
|---|---|
| 1 Login, Navigation, and Super Administrator Access | QBY-FLOW-001 to QBY-FLOW-008 |
| 2 Company Profile and Compliance Setup | QBY-FLOW-009 to QBY-FLOW-017 |
| 3 Chart of Accounts and Accounting Setup | QBY-FLOW-018 to QBY-FLOW-027 |
| 4 Tax Configuration and Discount Rules | QBY-FLOW-028 to QBY-FLOW-037 |
| 5 Branch, POS Terminal, and Receipt Sequencing | QBY-FLOW-038 to QBY-FLOW-048 |
| 6 Products, Services, and Customers | QBY-FLOW-049 to QBY-FLOW-059 |
| 7 Sales Invoice and Official Receipt Creation | QBY-FLOW-060 to QBY-FLOW-076 |
| 8 Payments and Receipt Review | QBY-FLOW-077 to QBY-FLOW-087 |
| 9 Voids, Refunds, Returns, and Adjustments | QBY-FLOW-088 to QBY-FLOW-101 |
| 10 End-of-Shift X Reading and End-of-Day Z Reading | QBY-FLOW-102 to QBY-FLOW-113 |
| 11 Accounting Engine, General Journal, and General Ledger | QBY-FLOW-114 to QBY-FLOW-129 |
| 12 Trial Balance and Financial Statements | QBY-FLOW-130 to QBY-FLOW-138 |
| 13 BIR Reports and Compliance Outputs | QBY-FLOW-139 to QBY-FLOW-148 |
| 14 Audit Trail, Activity Logs, Backup, and Disaster Recovery | QBY-FLOW-149 to QBY-FLOW-158 |

## 6. Suggested QA Coverage

| Area | Minimum QA Scenarios |
|---|---|
| Login and Access | Seeded Super Administrator login, direct routes, sidebar grouping, breadcrumbs, search, and access guard. |
| Setup | Company profile, COA, tax, branch, terminal, product/service, and customer create/edit/search/status validation. |
| Sales Invoice / OR | Header entry, customer/branch/terminal selection, line items, tax, discount, live totals, template preview, save/post. |
| Payments | Cash, card, e-wallet, bank, credit sale, AR collection, receipt review, change, and reconciliation status. |
| Voids / Refunds / Returns | Void approval/rejection, refund posting, partial return, adjustment, reversal journal, and reports. |
| X/Z Reading | Shift X Reading, cashier accountability, Z Reading close, receipt ranges, VAT/discount/void/refund totals. |
| Accounting | Cash sale, credit sale, collection, refund, void reversal, discount posting, journal, ledger, trial balance, statements. |
| BIR Reports | Sales summary, daily sales, VAT, discount, void, refund, X Reading, Z Reading, filters, and exports. |
| Audit and DR | Audit trail filters, activity logs, backup job records, restore tests, failure flags, and compliance evidence. |
