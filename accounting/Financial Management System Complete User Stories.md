# Financial Management System
# Complete User Stories by Role and Module

Prepared from `Financial Management System Technical Specification - Updated.md`.

## 1. Purpose

This document converts the updated technical specification into implementation-ready user stories. It is organized by system/module and includes the primary role, user story, and acceptance criteria for each workflow. The stories are intended for backlog planning, sprint breakdown, QA test case preparation, UAT, and client scope validation.

## 2. Roles Covered

| Role | Main responsibility |
|---|---|
| Executive / Management User | Monitors financial position, budget utilization, cash position, pending approvals, and performance indicators. |
| Department Requestor / End User | Prepares budget inputs, PPMP/APP inputs, purchase requests, operational requests, and supporting documents. |
| Department Head | Reviews office submissions, certifies requests, monitors office budget and accountability. |
| Budget Officer | Manages budget call, proposals, allocations, allotments, budget controls, budget reports, and budget availability validation. |
| Budget Reviewer | Reviews authorized budgets, amendments, supplemental budgets, and compliance with budget rules. |
| Approver / Authorized Signatory | Approves transactions, returns records for correction, and authorizes controlled exceptions. |
| Accountant | Manages accounting entries, journals, ledgers, AP, AR, chart of accounts, financial statements, and accounting reports. |
| Treasurer / Cashier | Manages collections, deposits, bank accounts, cash position, payments, checks, cash advances, and liquidations. |
| Procurement Officer | Manages procurement references, supplier linkage, purchase order references, contract data, and procurement-to-payment traceability. |
| Supply / Property Officer | Manages inventory, supplies, PPE, asset accountability, issuance, transfer, return, disposal, and physical count records. |
| Inspection Officer | Records and validates inspection, delivery, acceptance, and unserviceable property findings. |
| Auditor / Oversight User | Reviews audit trail, reports, exceptions, supporting documents, and compliance records. |
| Report User / Planning Officer | Generates, filters, exports, and packages statutory, management, budget, financial, and COA/GAM reports. |
| System Administrator | Manages users, roles, permissions, master data, configuration, workflows, security, integration setup, and backups. |

## 3. Global Acceptance Rules

These rules apply across all modules unless a module-specific exception is approved.

1. Every transaction must have fiscal year, fund, office, account code, status, creator, date/time, and audit trail.
2. Posted transactions cannot be deleted; corrections must use reversal, cancellation, or adjustment workflows.
3. Approval, return, rejection, cancellation, reversal, and override actions must require a user, timestamp, role, and remarks.
4. The system must prevent posting to closed periods.
5. Budget and cash validations must run before obligation, disbursement, and payment posting.
6. Users must only see modules, offices, funds, actions, and reports allowed by their assigned permissions.
7. Reports must support filtering by fiscal year, period, fund, office, responsibility center, status, and document type where applicable.
8. Exports must be logged in the audit trail when they contain financial, accounting, payroll-linked, or accountability data.

## 4. User Stories by Module

### 4.1 Executive Dashboard

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-DASH-001 | Executive / Management User | As an Executive, I want to see total approved budget, utilized budget, obligated amount, disbursed amount, and remaining balance, so that I can monitor overall financial condition. | Given approved and posted records exist, when I open the dashboard, then the summary cards show reconciled totals by fiscal year and fund. |
| FMS-DASH-002 | Executive / Management User | As an Executive, I want to filter dashboard data by fiscal year, fund, office, program, project, and period, so that I can review specific financial areas. | Given filter options are available, when I apply filters, then all dashboard cards, tables, and charts update consistently. |
| FMS-DASH-003 | Executive / Management User | As an Executive, I want to see pending approvals and overdue transactions, so that I can identify bottlenecks. | Given transactions are pending or overdue, when I view the dashboard, then the system lists the count, age, responsible office, and next action. |
| FMS-DASH-004 | Executive / Management User | As an Executive, I want to see cash position and outstanding disbursement items, so that I can assess liquidity before approving spending. | Given treasury records exist, when I view cash widgets, then bank balances, outstanding checks, expected disbursements, and available cash are shown. |
| FMS-DASH-005 | Executive / Management User | As an Executive, I want alerts for budget overrun risks, overdue liquidations, and audit exceptions, so that I can act before issues escalate. | Given configured thresholds are breached, when I open the dashboard, then alerts appear with drill-down links to the source records. |
| FMS-DASH-006 | Report User / Planning Officer | As a Report User, I want dashboard figures to drill down to detailed transaction lists, so that summary numbers can be verified. | Given I click a dashboard amount, when the detail view opens, then it shows the source records included in the total. |

### 4.2 Budget Planning and Preparation

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-BUDPREP-001 | Budget Officer | As a Budget Officer, I want to configure the budget call, fiscal year, deadlines, and instructions, so that departments submit budget proposals in a controlled cycle. | Given a new budget year is created, when I publish the budget call, then departments can submit only within the configured period. |
| FMS-BUDPREP-002 | Department Requestor / End User | As a Department Requestor, I want to encode annual budget proposal line items by office, fund, PPA, expense class, object code, and responsibility center, so that my office request is complete. | Given required coding tables are active, when I save a proposal line, then the system validates all required fields and computes totals. |
| FMS-BUDPREP-003 | Department Requestor / End User | As a Department Requestor, I want to attach supporting documents and remarks to budget proposals, so that reviewers can verify the basis of the request. | Given a proposal is in draft or returned status, when I upload files, then they are linked to the proposal and visible to reviewers. |
| FMS-BUDPREP-004 | Department Head | As a Department Head, I want to review and certify my office budget proposal before submission to budget office, so that accountability stays with the requesting office. | Given a proposal is submitted by staff, when I approve it, then the status changes to submitted to budget office and my approval is logged. |
| FMS-BUDPREP-005 | Budget Officer | As a Budget Officer, I want to consolidate departmental proposals, so that I can prepare the executive budget package. | Given departments have submitted proposals, when I consolidate, then totals are grouped by fund, office, PPA, expense class, and object code. |
| FMS-BUDPREP-006 | Budget Officer | As a Budget Officer, I want to record revenue estimates by source, so that appropriations can be checked against estimated funding. | Given revenue sources are configured, when I enter estimates, then the system includes them in budget availability and funding reports. |
| FMS-BUDPREP-007 | Budget Officer | As a Budget Officer, I want to include performance targets, outputs, indicators, and expected results, so that the budget is performance-informed. | Given a budget line is entered, when performance fields are required, then the proposal cannot be submitted until those fields are complete. |
| FMS-BUDPREP-008 | Budget Officer | As a Budget Officer, I want to link budget proposal lines to AIP, PPMP, or APP references, so that planning and procurement are traceable. | Given a valid planning reference exists, when I link it to a budget line, then the proposal shows the related planning record. |
| FMS-BUDPREP-009 | Budget Officer | As a Budget Officer, I want version history for draft, submitted, returned, revised, and approved budget proposals, so that changes are auditable. | Given a proposal changes status or content, when I view history, then old and new values, user, timestamp, and remarks are shown. |

### 4.3 Budget Authorization, Review, and Enactment

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-BUDREV-001 | Budget Officer | As a Budget Officer, I want to encode annual and supplemental appropriation ordinances, so that approved budget authority is recorded. | Given an ordinance is approved, when I encode it, then it creates an authorized budget baseline subject to review. |
| FMS-BUDREV-002 | Budget Reviewer | As a Budget Reviewer, I want to compare proposed, authorized, reviewed, and executable budget versions, so that amendments are visible. | Given multiple budget versions exist, when I open comparison view, then differences in amount, office, PPA, and object code are highlighted. |
| FMS-BUDREV-003 | Budget Reviewer | As a Budget Reviewer, I want to record review status, review action, review date, and supporting notes, so that budget review is documented. | Given a budget is under review, when I save review action, then the system records status, user, date/time, and remarks. |
| FMS-BUDREV-004 | Approver / Authorized Signatory | As an Approver, I want to approve, veto, override, or mark a budget as reenacted where applicable, so that legal budget status is reflected in the system. | Given I have authority, when I select an action and provide remarks, then the system changes the budget status and logs the action. |
| FMS-BUDREV-005 | Budget Officer | As a Budget Officer, I want to track reductions, realignments, savings, augmentations, and supplemental budgets, so that budget movements are controlled. | Given a budget change is submitted, when approved, then the system updates the budget baseline or adjustment ledger according to the configured rule. |
| FMS-BUDREV-006 | Auditor / Oversight User | As an Auditor, I want to view the full authorization and review history, so that I can confirm the approved legal basis for budget execution. | Given I open a budget record, then all ordinances, attachments, review actions, and approval logs are visible in read-only mode. |

### 4.4 Budget Allocation and Control

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-BUDCTRL-001 | Budget Officer | As a Budget Officer, I want to load approved budget allocations by fund, office, PPA, expense class, and object code, so that budget execution uses the correct limits. | Given an executable budget exists, when I load allocations, then balances are initialized and available for validation. |
| FMS-BUDCTRL-002 | Budget Officer | As a Budget Officer, I want to release allotments by office, fund, PPA, and object code, so that departments can incur obligations within authorized limits. | Given an allocation has available balance, when I release an allotment, then the allotment registry and available balance are updated. |
| FMS-BUDCTRL-003 | Department Head | As a Department Head, I want to see my office budget availability before submitting requests, so that I avoid unfunded transactions. | Given I have office access, when I view budget availability, then I see allocation, allotment, obligated, disbursed, and remaining balances. |
| FMS-BUDCTRL-004 | Budget Officer | As a Budget Officer, I want automatic validation before obligation, disbursement, and payment, so that spending cannot exceed budget authority. | Given a transaction exceeds available balance, when it is submitted, then the system blocks it or routes it to an authorized exception workflow. |
| FMS-BUDCTRL-005 | Budget Officer | As a Budget Officer, I want to tag restricted funds, special funds, trust funds, and continuing appropriations, so that usage rules are enforced. | Given a restricted fund is used, when a transaction is created, then only allowed PPAs, object codes, and transaction types are accepted. |
| FMS-BUDCTRL-006 | Approver / Authorized Signatory | As an Approver, I want to approve controlled budget exceptions only with justification, so that exceptional transactions are accountable. | Given an exception is routed to me, when I approve or reject it, then remarks are required and the exception decision is logged. |
| FMS-BUDCTRL-007 | Report User / Planning Officer | As a Report User, I want registries of appropriations, allotments, obligations, disbursements, and balances, so that budget execution can be monitored. | Given budget transactions exist, when I generate the registry, then the report reconciles by fund, office, PPA, and object code. |

### 4.5 Fund Release Management

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-FUND-001 | Department Requestor / End User | As a Department Requestor, I want to prepare fund release requests for approved programs, projects, or activities, so that implementation can proceed. | Given an approved budget line exists, when I create a release request, then the system links it to the budget and validates available balance. |
| FMS-FUND-002 | Budget Officer | As a Budget Officer, I want to review fund release requests against allocation and allotment balances, so that releases are funded. | Given a release request is submitted, when I review it, then the system shows budget availability and prior releases. |
| FMS-FUND-003 | Approver / Authorized Signatory | As an Approver, I want to approve or return fund release requests, so that only valid releases proceed. | Given a request is for approval, when I approve or return it, then the status and remarks are recorded. |
| FMS-FUND-004 | Treasurer / Cashier | As a Treasurer, I want to see approved fund releases and cash requirements, so that I can plan disbursements. | Given approved releases exist, when I view treasury planning, then release amount, office, due date, and fund source are visible. |
| FMS-FUND-005 | Accountant | As an Accountant, I want fund releases linked to obligations, disbursements, and expenditure reports, so that accounting traceability is complete. | Given transactions are posted, when I open a fund release, then related obligation, DV, payment, and report records are displayed. |

### 4.6 Commitment and Obligation Management

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-OBL-001 | Department Requestor / End User | As a Department Requestor, I want to create a purchase or obligation request from an approved budget line, so that funds are reserved for a valid purpose. | Given budget is available, when I submit the request, then the system validates coding and routes it for review. |
| FMS-OBL-002 | Budget Officer | As a Budget Officer, I want to certify availability of allotment before obligation approval, so that obligations do not exceed authorized balance. | Given an obligation request is under review, when I certify availability, then the available allotment is reduced or reserved according to the configured rule. |
| FMS-OBL-003 | Accountant | As an Accountant, I want approved obligations to update the obligation registry, so that reports show committed funds. | Given an obligation is approved, when it posts, then the registry records obligation amount, reference, payee, PPA, object code, and balance. |
| FMS-OBL-004 | Procurement Officer | As a Procurement Officer, I want obligation requests linked to purchase requests and procurement references, so that procurement and finance records match. | Given a PR exists, when I create an obligation, then the system displays the linked PR and procurement details. |
| FMS-OBL-005 | Budget Officer | As a Budget Officer, I want to adjust, cancel, or reverse obligations through approval workflow, so that balances remain accurate. | Given an obligation needs correction, when an adjustment is approved, then the original remains visible and the adjustment updates balances. |
| FMS-OBL-006 | Auditor / Oversight User | As an Auditor, I want to trace each obligation to budget source, approving user, and supporting documents, so that obligation validity can be reviewed. | Given I open an obligation, then linked budget, PR, attachments, approvals, and status history are visible. |

### 4.7 Procurement and Planning Linkage

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-PROC-001 | Department Requestor / End User | As a Department Requestor, I want to link purchase requests to PPMP or APP items, so that procurement follows approved planning. | Given PPMP/APP records exist, when I create a PR, then I can select the related planning item and the link is saved. |
| FMS-PROC-002 | Procurement Officer | As a Procurement Officer, I want to maintain procurement mode, supplier, contract, and purchase order details, so that finance can validate downstream payments. | Given a procurement record is created, when required details are missing, then the system prevents submission for payment linkage. |
| FMS-PROC-003 | Procurement Officer | As a Procurement Officer, I want to link purchase orders to approved purchase requests and obligations, so that PO amounts are controlled. | Given an approved PR and obligation exist, when I create a PO, then the PO cannot exceed approved amount unless an exception is approved. |
| FMS-PROC-004 | Inspection Officer | As an Inspection Officer, I want delivery and acceptance records linked to purchase orders, so that payments are based on accepted goods or services. | Given a PO exists, when I record inspection and acceptance, then accepted quantity and amount become available for invoice and DV matching. |
| FMS-PROC-005 | Accountant | As an Accountant, I want three-way matching between PO, delivery/acceptance, and invoice or DV, so that invalid payment claims are detected. | Given related records exist, when a DV is prepared, then the system flags amount, quantity, payee, or reference mismatches. |
| FMS-PROC-006 | Auditor / Oversight User | As an Auditor, I want to view procurement-to-payment traceability, so that each payment can be traced to planning, request, obligation, PO, delivery, and acceptance. | Given a payment is selected, when I open traceability view, then all linked procurement records are shown in sequence. |

### 4.8 Disbursement Voucher and Payment Management

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-DV-001 | Accountant | As an Accountant, I want to prepare disbursement vouchers from approved obligations or payable records, so that payment requests are properly documented. | Given an approved source record exists, when I create a DV, then the system copies relevant payee, fund, account, amount, and reference details. |
| FMS-DV-002 | Accountant | As an Accountant, I want to compute or record taxes, withholdings, and deductions, so that payments and remittances are correct. | Given tax rules or manual deduction fields are available, when I enter DV details, then net payable is computed and stored. |
| FMS-DV-003 | Budget Officer | As a Budget Officer, I want the DV checked against obligation and budget balances, so that disbursement does not exceed authority. | Given a DV is submitted, when validation runs, then excess amounts are blocked or routed to exception workflow. |
| FMS-DV-004 | Approver / Authorized Signatory | As an Approver, I want to approve or return DVs with remarks, so that payment approval is controlled. | Given a DV is routed to me, when I act on it, then the status, user, timestamp, and remarks are logged. |
| FMS-DV-005 | Treasurer / Cashier | As a Treasurer, I want to process approved DVs for check, cash, bank transfer, or other allowed payment method, so that payments are released accurately. | Given a DV is approved and cash is available, when I record payment, then payment reference, date, amount, method, and status are saved. |
| FMS-DV-006 | Treasurer / Cashier | As a Cashier, I want a check register and report of checks issued, so that check accountability is maintained. | Given checks are issued or cancelled, when I generate the register, then check number, payee, date, amount, status, and DV reference are shown. |
| FMS-DV-007 | Accountant | As an Accountant, I want payment posting to generate accounting entries where configured, so that ledgers stay current. | Given a payment is posted, when accounting rules are configured, then the system creates balanced accounting entries and updates ledgers. |
| FMS-DV-008 | Treasurer / Cashier | As a Treasurer, I want to cancel, replace, or mark checks stale through controlled workflow, so that payment records remain accurate. | Given a payment instrument needs correction, when a cancellation or replacement is approved, then the original record remains and the new action is logged. |

### 4.9 Revenue Collection Monitoring

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-REV-001 | Treasurer / Cashier | As a Cashier, I want to record collections by source, payer, amount, payment method, and date, so that revenue is captured accurately. | Given revenue source codes exist, when I save a collection, then the system validates required fields and assigns a reference number. |
| FMS-REV-002 | Treasurer / Cashier | As a Cashier, I want to record official receipt or collection document references, so that collection records are auditable. | Given a collection is entered, when a receipt reference is required, then the system prevents posting without the reference. |
| FMS-REV-003 | Treasurer / Cashier | As a Treasurer, I want to record deposits and link them to collections, so that collections reconcile with bank deposits. | Given collections are posted, when I create a deposit record, then selected collections are marked deposited and linked to the deposit. |
| FMS-REV-004 | Accountant | As an Accountant, I want revenue collections to generate accounting entries where configured, so that income recognition is timely. | Given a collection is posted, when the revenue source has account mapping, then accounting entries are created or queued for review. |
| FMS-REV-005 | Report User / Planning Officer | As a Report User, I want collection reports by source, office, accountable officer, and period, so that revenue performance can be monitored. | Given collection records exist, when I generate the report, then totals reconcile with posted collections and deposits. |
| FMS-REV-006 | Treasurer / Cashier | As a Treasurer, I want to record refunds of cash advances and other receipts, so that non-tax or non-service receipts are captured. | Given receipt type is configured, when I enter refund or other receipt, then it is classified and included in cash and revenue reports. |

### 4.10 Cash Advance, Liquidation, and Petty Cash

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-CA-001 | Department Requestor / End User | As an Accountable Officer, I want to request a cash advance for a specific legal purpose, so that approved field, travel, or petty operating expenses can be funded. | Given I have authority, when I submit a cash advance request, then purpose, amount, fund, PPA, object code, and liquidation due date are required. |
| FMS-CA-002 | Accountant | As an Accountant, I want to block additional cash advances when previous advances are unliquidated, so that cash advance rules are enforced. | Given a user has outstanding advances, when a new request is submitted, then the system blocks or flags it according to policy. |
| FMS-CA-003 | Treasurer / Cashier | As a Cashier, I want to release approved cash advances and record payment details, so that accountability starts from actual release. | Given a cash advance is approved, when I release funds, then amount, date, method, and accountable officer are recorded. |
| FMS-CA-004 | Department Requestor / End User | As an Accountable Officer, I want to submit liquidation documents and expenses, so that my cash advance can be cleared. | Given an advance is released, when I submit liquidation, then expense lines, attachments, refund, or reimbursement details are captured. |
| FMS-CA-005 | Accountant | As an Accountant, I want to review liquidation against approved purpose, amount, and supporting documents, so that only valid expenses are accepted. | Given liquidation is submitted, when I review, then I can approve, return, partially accept, or disallow items with remarks. |
| FMS-CA-006 | Treasurer / Cashier | As a Treasurer, I want to record refund of unused cash advance balance, so that cash and accountability balances are updated. | Given liquidation has unused balance, when refund is recorded, then cash records and outstanding advance amount are updated. |
| FMS-CA-007 | Accountant | As an Accountant, I want cash advance aging reports, so that overdue advances can be followed up. | Given cash advances exist, when I generate aging, then records are grouped by accountable officer, due date, status, and days outstanding. |
| FMS-CA-008 | Treasurer / Cashier | As a Cashier, I want to establish, replenish, liquidate, and close petty cash funds, so that petty operating expenses are controlled. | Given petty cash is configured, when transactions are posted, then fund balance, replenishment history, and supporting documents are updated. |

### 4.11 Treasury and Cash Management

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-TREAS-001 | Treasurer / Cashier | As a Treasurer, I want to maintain bank account master records, so that cash transactions are recorded against valid accounts. | Given I have permission, when I create or update a bank account, then required bank details and active status are saved and logged. |
| FMS-TREAS-002 | Treasurer / Cashier | As a Treasurer, I want to monitor cash position by bank, fund, office, and period, so that liquidity is visible. | Given cash records exist, when I open cash position, then balances include collections, deposits, payments, and outstanding items. |
| FMS-TREAS-003 | Treasurer / Cashier | As a Treasurer, I want to prepare cash allocation or cash program records, so that disbursements are planned against available cash. | Given fund release or payment needs exist, when I create cash program entries, then planned cash requirements are tracked. |
| FMS-TREAS-004 | Treasurer / Cashier | As a Treasurer, I want to reconcile bank statements with collections, deposits, and payments, so that bank balances match books. | Given bank statement data is imported or encoded, when I match items, then cleared, unmatched, and exception items are identified. |
| FMS-TREAS-005 | Accountant | As an Accountant, I want reconciliation exceptions routed for correction, so that books and bank records can be adjusted. | Given unmatched items exist, when an exception is assigned, then responsible users receive a task and audit history is recorded. |
| FMS-TREAS-006 | Report User / Planning Officer | As a Report User, I want daily cash reports and cash forecast reports, so that management can plan spending. | Given cash data exists, when I generate reports, then beginning balance, inflows, outflows, ending balance, and forecasts are shown. |

### 4.12 General Ledger and Accounting

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-GL-001 | Accountant | As an Accountant, I want source transactions to generate accounting entries where configured, so that postings are consistent and timely. | Given accounting rules exist, when source transactions are posted, then balanced entries are generated with source references. |
| FMS-GL-002 | Accountant | As an Accountant, I want to create journal entry vouchers for authorized adjustments, so that corrections and adjustments are documented. | Given I have permission, when I submit a JEV, then debit and credit totals must balance before approval. |
| FMS-GL-003 | Approver / Authorized Signatory | As an Accounting Approver, I want to review and approve journal entries, so that manual accounting entries are controlled. | Given a JEV is submitted, when I approve it, then it posts to ledger and records approval history. |
| FMS-GL-004 | Accountant | As an Accountant, I want general ledger and subsidiary ledger views, so that I can inspect account balances and transaction details. | Given posted entries exist, when I open a ledger, then entries are filterable by account, fund, period, office, and source document. |
| FMS-GL-005 | Accountant | As an Accountant, I want to generate trial balance, so that I can validate debits, credits, and account balances. | Given posted ledger entries exist, when I generate trial balance, then debits and credits balance or exceptions are clearly shown. |
| FMS-GL-006 | Accountant | As an Accountant, I want to close accounting periods and fiscal years, so that closed records cannot be changed. | Given period close is approved, when the period is locked, then new postings or edits are blocked for that period. |
| FMS-GL-007 | Accountant | As an Accountant, I want reversals and corrections to preserve original entries, so that audit history remains complete. | Given an entry needs correction, when a reversal is posted, then the original remains visible and the reversal references it. |
| FMS-GL-008 | Report User / Planning Officer | As a Report User, I want financial statements generated from posted ledgers, so that reports are consistent with books. | Given ledger balances exist, when I generate statements, then amounts map to configured statement lines. |

### 4.13 Chart of Accounts and Financial Coding

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-COA-001 | Accountant | As an Accountant, I want to maintain account codes, titles, classes, normal balances, and posting rules, so that transactions use consistent coding. | Given I have permission, when I create or update an account, then required fields are validated and changes are logged. |
| FMS-COA-002 | Accountant | As an Accountant, I want to map account codes to object codes, fund sources, and financial statement lines, so that reporting is automated. | Given mappings are configured, when a transaction is posted, then reports classify it correctly. |
| FMS-COA-003 | Budget Officer | As a Budget Officer, I want budget lines to use active object and account codes only, so that invalid codes are not used in execution. | Given inactive codes exist, when a user encodes a budget line, then inactive codes are unavailable or rejected. |
| FMS-COA-004 | System Administrator | As a System Administrator, I want to control who can edit financial coding tables, so that master data is protected. | Given permissions are configured, when unauthorized users access coding maintenance, then edit actions are hidden or blocked. |
| FMS-COA-005 | Auditor / Oversight User | As an Auditor, I want to view historical account code changes, so that master data changes can be reviewed. | Given account codes changed over time, when I view history, then old values, new values, user, timestamp, and remarks are shown. |

### 4.14 Responsibility Accounting

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-RESP-001 | System Administrator | As a System Administrator, I want to maintain responsibility centers and assign them to offices and users, so that transactions are accountable. | Given an office exists, when I create a responsibility center, then it can be selected in budget and transaction records. |
| FMS-RESP-002 | Department Head | As a Department Head, I want transactions charged to my responsibility center, so that I can monitor office performance. | Given my office has transactions, when I open responsibility reports, then revenues, costs, budgets, obligations, and balances are shown. |
| FMS-RESP-003 | Accountant | As an Accountant, I want revenue and expense reports by responsibility center, so that costs and revenues are attributed correctly. | Given posted entries exist, when I generate the report, then records group by responsibility center and account class. |
| FMS-RESP-004 | Budget Officer | As a Budget Officer, I want budget-versus-actual reports by responsibility center, so that office utilization can be reviewed. | Given budget and actual records exist, when I generate the report, then variance, utilization rate, and remaining balance are shown. |
| FMS-RESP-005 | Executive / Management User | As an Executive, I want to compare responsibility centers, so that management can identify underutilization, overspending risk, and performance gaps. | Given multiple centers exist, when I view comparison, then metrics are ranked and filterable by period and fund. |

### 4.15 Accounts Payable

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-AP-001 | Accountant | As an Accountant, I want to record supplier invoices with PO, delivery, and acceptance references, so that payables are supported. | Given supplier and source records exist, when I save an invoice, then the system validates payee, amount, date, and references. |
| FMS-AP-002 | Accountant | As an Accountant, I want invoice matching against PO and accepted delivery, so that overbilling or mismatch is detected. | Given PO and acceptance records exist, when invoice amount or quantity differs, then discrepancy is flagged. |
| FMS-AP-003 | Procurement Officer | As a Procurement Officer, I want to resolve procurement-related AP discrepancies, so that payment can proceed only after correction. | Given a discrepancy is assigned to procurement, when I update resolution notes, then AP reviewers see the resolution status. |
| FMS-AP-004 | Accountant | As an Accountant, I want payable aging reports, so that unpaid obligations can be monitored. | Given payables exist, when I generate aging, then records group by supplier, due date, aging bucket, fund, and status. |
| FMS-AP-005 | Treasurer / Cashier | As a Treasurer, I want approved payables to become payment-ready, so that disbursement processing is accurate. | Given AP approval is complete, when payment readiness is marked, then the payable can be selected for DV or payment processing. |
| FMS-AP-006 | Accountant | As an Accountant, I want withholdings and deductions captured in AP, so that payment and remittance records are complete. | Given a payable is prepared, when deductions are applied, then gross, deductions, and net payable are stored. |

### 4.16 Accounts Receivable, Billing, and Collections

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-AR-001 | Accountant | As an Accountant, I want to prepare billing or invoice records, so that receivables are recognized and tracked. | Given customer or payer data exists, when I create billing, then amount, due date, revenue source, and account mapping are required. |
| FMS-AR-002 | Treasurer / Cashier | As a Cashier, I want to apply collections to receivables, so that outstanding balances are updated. | Given a receivable exists, when payment is recorded, then the balance and collection status update. |
| FMS-AR-003 | Accountant | As an Accountant, I want credit memo or adjustment workflow, so that receivable corrections are controlled. | Given a receivable requires adjustment, when a credit memo is approved, then the balance changes and audit trail is recorded. |
| FMS-AR-004 | Report User / Planning Officer | As a Report User, I want AR aging reports, so that overdue receivables can be monitored. | Given receivables exist, when I generate aging, then records group by payer, due date, aging bucket, source, and status. |
| FMS-AR-005 | Treasurer / Cashier | As a Treasurer, I want collection reminders or status indicators for overdue accounts, so that follow-up can be prioritized. | Given receivables are overdue, when I view the AR dashboard, then overdue records are flagged by age and amount. |
| FMS-AR-006 | Accountant | As an Accountant, I want AR linked to revenue collection, reconciliation, and GL, so that income and receivable records are consistent. | Given AR and collection records are posted, when I trace a receivable, then linked collection, reconciliation, and ledger entries are visible. |

### 4.17 Property, Plant, Equipment, Supplies, and Inventory

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-ASSET-001 | Supply / Property Officer | As a Property Officer, I want to record asset acquisition from accepted deliveries, so that PPE records begin from valid receipt. | Given inspection and acceptance are complete, when I create an asset record, then PO, supplier, cost, fund, date, and property number are stored. |
| FMS-ASSET-002 | Supply / Property Officer | As a Property Officer, I want the system to assign or validate property numbers, so that assets are uniquely identified. | Given an asset is created, when property number is generated or entered, then duplicates are rejected. |
| FMS-ASSET-003 | Supply / Property Officer | As a Supply Officer, I want to maintain supplies and inventory ledgers, so that stock balances are accurate. | Given receipts and issuances are posted, when I view stock ledger, then running quantity and value balances are shown. |
| FMS-ASSET-004 | Department Requestor / End User | As an End User, I want to request item issuance from available stock, so that office requirements are documented. | Given stock is available, when I submit a request, then the system routes it for approval and supply processing. |
| FMS-ASSET-005 | Supply / Property Officer | As a Property Officer, I want to issue assets or inventory to custodians, so that accountability is recorded. | Given an issuance is approved, when I post issuance, then custodian, office, date, item, and accountability document are recorded. |
| FMS-ASSET-006 | Supply / Property Officer | As a Property Officer, I want to process asset transfer between custodians or offices, so that custody changes are traceable. | Given an asset is active, when transfer is approved, then old and new custodian, date, and approval history are saved. |
| FMS-ASSET-007 | Supply / Property Officer | As a Property Officer, I want to record returns, pullouts, repairs, and disposals, so that the asset lifecycle is complete. | Given an asset action is submitted, when approved, then asset status and history update without deleting prior custody records. |
| FMS-ASSET-008 | Inspection Officer | As an Inspection Officer, I want to record inspection findings for damaged, lost, returned, or unserviceable property, so that disposal or accountability action is supported. | Given an inspection task exists, when I enter findings, then condition, recommendation, attachments, and signatories are stored. |
| FMS-ASSET-009 | Accountant | As an Accountant, I want depreciation and useful life tracking, so that asset book values can be monitored. | Given an asset has cost and useful life, when depreciation is calculated, then accumulated depreciation and book value are updated. |
| FMS-ASSET-010 | Auditor / Oversight User | As an Auditor, I want asset audit trail and physical count reports, so that property accountability can be reviewed. | Given asset records exist, when I view audit trail or count reports, then acquisition, issuance, transfer, return, disposal, and count history are visible. |

### 4.18 COA/GAM-Oriented Reports

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-GAM-001 | Report User / Planning Officer | As a Report User, I want to generate Purchase Request, RIS, Stock Card, Property Card, IAR, ICS, and PAR outputs, so that prescribed accountability documents are available. | Given source records exist, when I generate a report, then the output uses the correct data fields, signatories, and document reference. |
| FMS-GAM-002 | Supply / Property Officer | As a Supply Officer, I want RSMI and inventory count reports, so that supply issuances and stock balances can be reported. | Given inventory records exist, when I generate the report, then quantities and values reconcile with stock ledgers. |
| FMS-GAM-003 | Supply / Property Officer | As a Property Officer, I want PPELC, RPCPPE, PTR, WMR, and unserviceable property reports, so that PPE movements and conditions are documented. | Given PPE records exist, when I generate reports, then acquisition, transfer, disposal, count, and condition details are shown. |
| FMS-GAM-004 | Supply / Property Officer | As a Property Officer, I want semi-expendable property reports, so that items below the configured threshold remain accountable. | Given semi-expendable records exist, when I generate SPC, SPLC, RegSPI, RSPI, RPCSP, RRSP, RLSDDSP, or IIRUSP, then report data reconciles with property records. |
| FMS-GAM-005 | Report User / Planning Officer | As a Report User, I want to compile report packages, so that multiple related outputs can be reviewed and submitted together. | Given selected reports are available, when I compile a package, then the system groups them by period, office, report type, and status. |
| FMS-GAM-006 | Auditor / Oversight User | As an Auditor, I want each report to link back to source records, so that report figures and accountable documents can be verified. | Given a generated report is opened, when I inspect a line or reference, then source transaction links are available where applicable. |

### 4.19 Reports and Analytics

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-RPT-001 | Report User / Planning Officer | As a Report User, I want budget proposal, allocation, fund release, and utilization reports, so that budget status can be monitored. | Given budget records exist, when I generate reports, then totals reconcile with approved budget and transaction balances. |
| FMS-RPT-002 | Report User / Planning Officer | As a Report User, I want revenue, expenditure, cash position, and bank reconciliation reports, so that operating performance can be reviewed. | Given posted records exist, when I run reports, then outputs are filterable by period, fund, office, and status. |
| FMS-RPT-003 | Accountant | As an Accountant, I want GL, subsidiary ledger, journal, trial balance, and financial statement reports, so that accounting close is supported. | Given posted entries exist, when I generate accounting reports, then amounts reconcile to ledger balances. |
| FMS-RPT-004 | Auditor / Oversight User | As an Auditor, I want audit preparation, exception, and activity reports, so that review work is supported. | Given audit records and logs exist, when I generate audit reports, then user, action, timestamp, module, and source references are included. |
| FMS-RPT-005 | Executive / Management User | As an Executive, I want charts and analytics by fund, office, PPA, source, and period, so that management can identify financial trends. | Given data exists, when I view analytics, then charts reflect filtered totals and allow drill-down to detail records. |
| FMS-RPT-006 | Report User / Planning Officer | As a Report User, I want PDF, Excel, CSV, and print-ready exports, so that reports can be submitted or reviewed outside the system. | Given a report is generated, when I export it, then the output respects filters and the export action is logged. |

### 4.20 Workflow, Tasks, Approvals, and Notifications

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-WF-001 | System Administrator | As a System Administrator, I want to configure approval sequences by module, office, amount, fund, and role, so that routing matches policy. | Given a workflow is configured, when a transaction is submitted, then it routes to the correct reviewer or approver. |
| FMS-WF-002 | Approver / Authorized Signatory | As an Approver, I want a queue of transactions requiring my action, so that approvals are easy to manage. | Given transactions are assigned to me, when I open my task list, then pending items show status, age, amount, source office, and required action. |
| FMS-WF-003 | Approver / Authorized Signatory | As an Approver, I want to return records for correction with required remarks, so that requestors know what to fix. | Given a transaction is under review, when I return it, then remarks are required and the requestor is notified. |
| FMS-WF-004 | Department Requestor / End User | As a Requestor, I want to receive notifications when my transaction is approved, returned, rejected, or posted, so that I can follow up promptly. | Given a status change occurs, when notification rules apply, then I receive an in-system notice. |
| FMS-WF-005 | System Administrator | As a System Administrator, I want to prevent self-approval where segregation of duties is required, so that internal controls are enforced. | Given self-approval is disabled, when a maker attempts to approve the same transaction, then the action is blocked. |
| FMS-WF-006 | Auditor / Oversight User | As an Auditor, I want to view workflow history for each transaction, so that accountability can be verified. | Given a transaction has workflow actions, when I open history, then all routing, approvals, returns, and remarks are shown chronologically. |

### 4.21 Security, User Access, and System Administration

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-SEC-001 | System Administrator | As a System Administrator, I want to create and manage user accounts, so that authorized personnel can access the system. | Given user data is entered, when I create an account, then role, office, status, and permissions are saved. |
| FMS-SEC-002 | System Administrator | As a System Administrator, I want to assign roles and permissions by module, action, fund, office, and report, so that users only access their authorized scope. | Given permissions are configured, when a user logs in, then navigation and actions match assigned access. |
| FMS-SEC-003 | System Administrator | As a System Administrator, I want password policy, session timeout, account lockout, and MFA structure, so that access is protected. | Given security settings are configured, when login behavior violates policy, then the system enforces the configured restriction. |
| FMS-SEC-004 | Auditor / Oversight User | As an Auditor, I want user access reports, so that active, inactive, locked, and privileged accounts can be reviewed. | Given accounts exist, when I generate access reports, then users are grouped by role, office, status, and last activity. |
| FMS-SEC-005 | System Administrator | As a System Administrator, I want to manage departments, offices, fund codes, fiscal years, and reference tables, so that transactions use controlled master data. | Given master data is updated, when users create transactions, then only active valid references are selectable. |
| FMS-SEC-006 | Auditor / Oversight User | As an Auditor, I want audit logs for login, failed login, data changes, approvals, postings, exports, and configuration changes, so that sensitive actions are traceable. | Given activity occurs, when I search audit logs, then user, role, module, action, old/new values, timestamp, and reference are available. |

### 4.22 Integration, Data Migration, Backup, and Recovery

| ID | Role | User Story | Acceptance Criteria |
|---|---|---|---|
| FMS-INT-001 | System Administrator | As a System Administrator, I want import templates for chart of accounts, funds, offices, suppliers, payees, opening balances, and property records, so that migration is structured. | Given a template is downloaded, when data is imported, then required fields and formats are validated. |
| FMS-INT-002 | Accountant | As an Accountant, I want migrated opening balances reconciled to source documents, so that go-live data is reliable. | Given migrated balances are loaded, when reconciliation runs, then exceptions are listed and sign-off status is recorded. |
| FMS-INT-003 | System Administrator | As a System Administrator, I want CSV/XLSX import and export for selected master data and transaction migration, so that data can be managed efficiently. | Given I have permission, when I import or export data, then the action is logged and validation results are shown. |
| FMS-INT-004 | System Administrator | As a System Administrator, I want API readiness for procurement, payroll, banking, revenue, document management, eSRE, and BI systems, so that future integration is possible. | Given integration endpoints are configured, when a connection test runs, then status, errors, and timestamps are recorded. |
| FMS-INT-005 | System Administrator | As a System Administrator, I want scheduled backups and configurable retention, so that data can be recovered. | Given backup settings are active, when a backup job runs, then status, date/time, location, and retention information are recorded. |
| FMS-INT-006 | System Administrator | As a System Administrator, I want restore testing before acceptance, so that recovery procedures are proven. | Given a backup exists, when restore test is performed, then result, duration, dataset, and sign-off are documented. |
| FMS-INT-007 | Auditor / Oversight User | As an Auditor, I want backup, restore, import, export, and integration activity logged, so that technical operations are auditable. | Given technical activity occurs, when I view audit logs, then operation type, user, timestamp, status, and affected dataset are shown. |

## 5. User Stories by Role

This section groups the same scope by role for UAT planning.

### 5.1 Executive / Management User

| Story ID | Module | Summary |
|---|---|---|
| FMS-DASH-001 | Executive Dashboard | View approved, utilized, obligated, disbursed, and remaining balances. |
| FMS-DASH-002 | Executive Dashboard | Filter dashboard by fiscal year, fund, office, program, project, and period. |
| FMS-DASH-003 | Executive Dashboard | Monitor pending approvals and overdue transactions. |
| FMS-DASH-004 | Executive Dashboard | Review cash position and outstanding disbursement items. |
| FMS-DASH-005 | Executive Dashboard | Receive alerts for budget risks, overdue liquidations, and audit exceptions. |
| FMS-RESP-005 | Responsibility Accounting | Compare responsibility centers by performance and utilization. |
| FMS-RPT-005 | Reports and Analytics | View charts and analytics with drill-down. |

### 5.2 Department Requestor / End User

| Story ID | Module | Summary |
|---|---|---|
| FMS-BUDPREP-002 | Budget Planning | Encode budget proposal line items. |
| FMS-BUDPREP-003 | Budget Planning | Attach supporting documents to budget proposals. |
| FMS-FUND-001 | Fund Release | Prepare fund release requests. |
| FMS-OBL-001 | Obligation | Create purchase or obligation requests from approved budget lines. |
| FMS-PROC-001 | Procurement Linkage | Link purchase requests to PPMP or APP items. |
| FMS-CA-001 | Cash Advance | Request cash advance for specific legal purpose. |
| FMS-CA-004 | Cash Advance | Submit liquidation documents and expense lines. |
| FMS-ASSET-004 | Inventory | Request item issuance from available stock. |
| FMS-WF-004 | Notifications | Receive notices for status changes. |

### 5.3 Department Head

| Story ID | Module | Summary |
|---|---|---|
| FMS-BUDPREP-004 | Budget Planning | Review and certify office budget proposals. |
| FMS-BUDCTRL-003 | Budget Control | View office budget availability. |
| FMS-RESP-002 | Responsibility Accounting | Monitor transactions charged to office responsibility center. |

### 5.4 Budget Officer

| Story ID | Module | Summary |
|---|---|---|
| FMS-BUDPREP-001 | Budget Planning | Configure budget call and fiscal year cycle. |
| FMS-BUDPREP-005 | Budget Planning | Consolidate departmental proposals. |
| FMS-BUDPREP-006 | Budget Planning | Record revenue estimates. |
| FMS-BUDPREP-007 | Budget Planning | Capture performance-informed budgeting details. |
| FMS-BUDPREP-008 | Budget Planning | Link proposals to AIP, PPMP, or APP references. |
| FMS-BUDPREP-009 | Budget Planning | Maintain budget version history. |
| FMS-BUDREV-001 | Budget Authorization | Encode appropriation ordinances. |
| FMS-BUDREV-005 | Budget Authorization | Track reductions, realignments, savings, augmentations, and supplemental budgets. |
| FMS-BUDCTRL-001 | Budget Control | Load approved budget allocations. |
| FMS-BUDCTRL-002 | Budget Control | Release allotments. |
| FMS-BUDCTRL-004 | Budget Control | Validate budget before obligations, disbursements, and payments. |
| FMS-BUDCTRL-005 | Budget Control | Tag and control restricted funds. |
| FMS-FUND-002 | Fund Release | Review release requests against available budget. |
| FMS-OBL-002 | Obligation | Certify allotment availability. |
| FMS-OBL-005 | Obligation | Adjust, cancel, or reverse obligations through workflow. |
| FMS-COA-003 | Financial Coding | Ensure budget uses active account and object codes. |
| FMS-RESP-004 | Responsibility Accounting | Generate budget-versus-actual by responsibility center. |

### 5.5 Budget Reviewer

| Story ID | Module | Summary |
|---|---|---|
| FMS-BUDREV-002 | Budget Review | Compare proposed, authorized, reviewed, and executable budgets. |
| FMS-BUDREV-003 | Budget Review | Record review status and action history. |

### 5.6 Approver / Authorized Signatory

| Story ID | Module | Summary |
|---|---|---|
| FMS-BUDREV-004 | Budget Authorization | Approve, veto, override, or mark reenacted budgets. |
| FMS-BUDCTRL-006 | Budget Control | Approve controlled budget exceptions. |
| FMS-FUND-003 | Fund Release | Approve or return fund release requests. |
| FMS-DV-004 | Disbursement | Approve or return disbursement vouchers. |
| FMS-GL-003 | General Ledger | Approve journal entries. |
| FMS-WF-002 | Workflow | Manage assigned approval queue. |
| FMS-WF-003 | Workflow | Return records for correction with remarks. |

### 5.7 Accountant

| Story ID | Module | Summary |
|---|---|---|
| FMS-FUND-005 | Fund Release | Link releases to obligations, disbursements, and reports. |
| FMS-OBL-003 | Obligation | Post approved obligations to registry. |
| FMS-PROC-005 | Procurement Linkage | Perform PO, acceptance, and invoice or DV matching. |
| FMS-DV-001 | Disbursement | Prepare disbursement vouchers. |
| FMS-DV-002 | Disbursement | Record taxes, withholdings, and deductions. |
| FMS-DV-007 | Disbursement | Generate accounting entries from payments. |
| FMS-REV-004 | Revenue | Generate accounting entries from collections. |
| FMS-CA-002 | Cash Advance | Block additional cash advances based on outstanding balances. |
| FMS-CA-005 | Cash Advance | Review liquidation and supporting documents. |
| FMS-CA-007 | Cash Advance | Generate cash advance aging reports. |
| FMS-TREAS-005 | Treasury | Route reconciliation exceptions for correction. |
| FMS-GL-001 | General Ledger | Generate entries from source transactions. |
| FMS-GL-002 | General Ledger | Create journal entry vouchers. |
| FMS-GL-004 | General Ledger | View GL and subsidiary ledgers. |
| FMS-GL-005 | General Ledger | Generate trial balance. |
| FMS-GL-006 | General Ledger | Close periods and fiscal years. |
| FMS-GL-007 | General Ledger | Process reversals and corrections. |
| FMS-COA-001 | Chart of Accounts | Maintain account codes and posting rules. |
| FMS-COA-002 | Chart of Accounts | Map codes to reporting lines. |
| FMS-RESP-003 | Responsibility Accounting | Generate revenue and expense reports by responsibility center. |
| FMS-AP-001 | Accounts Payable | Record supplier invoices. |
| FMS-AP-002 | Accounts Payable | Match invoices against PO and accepted delivery. |
| FMS-AP-004 | Accounts Payable | Generate payable aging. |
| FMS-AP-006 | Accounts Payable | Capture withholdings and deductions. |
| FMS-AR-001 | Accounts Receivable | Prepare billing or invoice records. |
| FMS-AR-003 | Accounts Receivable | Process credit memo or adjustment. |
| FMS-AR-006 | Accounts Receivable | Trace AR to collection, reconciliation, and GL. |
| FMS-ASSET-009 | Asset Accounting | Monitor depreciation and useful life. |
| FMS-RPT-003 | Reports | Generate accounting reports and financial statements. |
| FMS-INT-002 | Data Migration | Reconcile migrated opening balances. |

### 5.8 Treasurer / Cashier

| Story ID | Module | Summary |
|---|---|---|
| FMS-FUND-004 | Fund Release | View approved releases and cash requirements. |
| FMS-DV-005 | Disbursement | Process approved DVs for payment. |
| FMS-DV-006 | Disbursement | Generate check register and report of checks issued. |
| FMS-DV-008 | Disbursement | Cancel, replace, or mark checks stale. |
| FMS-REV-001 | Revenue | Record collections. |
| FMS-REV-002 | Revenue | Record OR or collection document references. |
| FMS-REV-003 | Revenue | Record deposits linked to collections. |
| FMS-REV-006 | Revenue | Record refunds of cash advances and other receipts. |
| FMS-CA-003 | Cash Advance | Release approved cash advances. |
| FMS-CA-006 | Cash Advance | Record refund of unused cash advance balance. |
| FMS-CA-008 | Petty Cash | Establish, replenish, liquidate, and close petty cash. |
| FMS-TREAS-001 | Treasury | Maintain bank account master records. |
| FMS-TREAS-002 | Treasury | Monitor cash position. |
| FMS-TREAS-003 | Treasury | Prepare cash allocation or cash program records. |
| FMS-TREAS-004 | Treasury | Reconcile bank statements. |
| FMS-TREAS-006 | Treasury | Generate daily cash and cash forecast reports. |
| FMS-AP-005 | Accounts Payable | Mark approved payables as payment-ready. |
| FMS-AR-002 | Accounts Receivable | Apply collections to receivables. |
| FMS-AR-005 | Accounts Receivable | Monitor overdue collection indicators. |

### 5.9 Procurement Officer

| Story ID | Module | Summary |
|---|---|---|
| FMS-OBL-004 | Obligation | Link obligations to PR and procurement references. |
| FMS-PROC-002 | Procurement Linkage | Maintain procurement mode, supplier, contract, and PO details. |
| FMS-PROC-003 | Procurement Linkage | Link POs to PRs and obligations. |
| FMS-AP-003 | Accounts Payable | Resolve procurement-related AP discrepancies. |

### 5.10 Supply / Property Officer

| Story ID | Module | Summary |
|---|---|---|
| FMS-ASSET-001 | Asset | Record asset acquisition from accepted deliveries. |
| FMS-ASSET-002 | Asset | Assign or validate property numbers. |
| FMS-ASSET-003 | Inventory | Maintain supplies and inventory ledgers. |
| FMS-ASSET-005 | Accountability | Issue assets or inventory to custodians. |
| FMS-ASSET-006 | Accountability | Process asset transfer. |
| FMS-ASSET-007 | Asset Lifecycle | Record returns, pullouts, repairs, and disposals. |
| FMS-GAM-002 | COA/GAM Reports | Generate RSMI and inventory count reports. |
| FMS-GAM-003 | COA/GAM Reports | Generate PPE reports. |
| FMS-GAM-004 | COA/GAM Reports | Generate semi-expendable property reports. |

### 5.11 Inspection Officer

| Story ID | Module | Summary |
|---|---|---|
| FMS-PROC-004 | Procurement Linkage | Link delivery and acceptance records to POs. |
| FMS-ASSET-008 | Asset Inspection | Record findings for damaged, lost, returned, or unserviceable property. |

### 5.12 Auditor / Oversight User

| Story ID | Module | Summary |
|---|---|---|
| FMS-BUDREV-006 | Budget Authorization | View full authorization and review history. |
| FMS-OBL-006 | Obligation | Trace obligations to budget source and approvals. |
| FMS-PROC-006 | Procurement Linkage | View procurement-to-payment traceability. |
| FMS-ASSET-010 | Asset | Review asset audit trail and physical count reports. |
| FMS-GAM-006 | COA/GAM Reports | Trace reports back to source records. |
| FMS-RPT-004 | Reports | Generate audit preparation and activity reports. |
| FMS-WF-006 | Workflow | View workflow history. |
| FMS-COA-005 | Chart of Accounts | Review account code change history. |
| FMS-SEC-004 | Security | Generate user access reports. |
| FMS-SEC-006 | Audit Trail | Review logs for sensitive actions. |
| FMS-INT-007 | Technical Audit | Review backup, restore, import, export, and integration logs. |

### 5.13 Report User / Planning Officer

| Story ID | Module | Summary |
|---|---|---|
| FMS-DASH-006 | Dashboard | Drill down from summary figures to source transactions. |
| FMS-BUDCTRL-007 | Budget Control | Generate RAOD-style budget registries. |
| FMS-REV-005 | Revenue | Generate collection reports. |
| FMS-TREAS-006 | Treasury | Generate daily cash and forecast reports. |
| FMS-GL-008 | General Ledger | Generate financial statements. |
| FMS-AR-004 | Accounts Receivable | Generate AR aging reports. |
| FMS-GAM-001 | COA/GAM Reports | Generate accountability report outputs. |
| FMS-GAM-005 | COA/GAM Reports | Compile report packages. |
| FMS-RPT-001 | Reports | Generate budget reports. |
| FMS-RPT-002 | Reports | Generate revenue, expenditure, cash, and reconciliation reports. |
| FMS-RPT-006 | Reports | Export reports to PDF, Excel, CSV, and print-ready formats. |

### 5.14 System Administrator

| Story ID | Module | Summary |
|---|---|---|
| FMS-RESP-001 | Responsibility Accounting | Maintain responsibility centers. |
| FMS-COA-004 | Financial Coding | Control edit access to financial coding tables. |
| FMS-WF-001 | Workflow | Configure approval sequences. |
| FMS-WF-005 | Workflow | Prevent self-approval where required. |
| FMS-SEC-001 | Security | Create and manage user accounts. |
| FMS-SEC-002 | Security | Assign roles and permissions. |
| FMS-SEC-003 | Security | Configure password, session, lockout, and MFA settings. |
| FMS-SEC-005 | Administration | Manage departments, offices, funds, fiscal years, and reference tables. |
| FMS-INT-001 | Data Migration | Provide import templates. |
| FMS-INT-003 | Data Migration | Import and export selected data. |
| FMS-INT-004 | Integration | Configure integration readiness and connection tests. |
| FMS-INT-005 | Backup | Configure scheduled backups and retention. |
| FMS-INT-006 | Recovery | Perform restore testing. |

## 6. Module Completion Checklist

Use this checklist when validating each module.

| Checklist Item | Required |
|---|---|
| Role-based page access is enforced. | Yes |
| Create, view, edit, submit, review, approve, return, cancel, and export actions are permission-controlled where applicable. | Yes |
| Required fields are validated before save or submit. | Yes |
| Source-document links are retained. | Yes |
| Attachments are supported where supporting documents are required. | Yes |
| Budget, allotment, obligation, cash, and account-code validations run where applicable. | Yes |
| Status history and approval history are visible. | Yes |
| Posted records cannot be deleted. | Yes |
| Reports reconcile with posted records. | Yes |
| Audit trail records sensitive activity. | Yes |
| UAT test cases exist for normal flow, returned flow, rejection, exception, and reporting. | Yes |

