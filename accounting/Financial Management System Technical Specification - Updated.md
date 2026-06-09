# Financial Management System
# Technical Specification and Terms of Reference

Prepared based on the existing `Financial Management System Technical Specification.pdf`, the accounting reference manuals in `accounting/`, and the current repository modules.

## 1. System Overview

The Financial Management System (FMS) is a centralized, web-based platform for government financial operations. It supports planning, budgeting, fund utilization, revenue collection, procurement-linked obligations, expenditure monitoring, treasury operations, accounting, property accountability, approvals, audit trail, and financial reporting in one secure environment.

The system is designed for Local Government Units (LGUs), government offices, and public-sector operating units that need better control over public funds, complete transaction traceability, and report-ready financial records. It supports day-to-day finance work as well as management monitoring, statutory reporting, audit preparation, and future integration with external government or banking systems.

## 2. Reference Documents Reviewed

This updated specification was checked against the following files:

- `Financial Management System Technical Specification.pdf`
- `bot-accounting-codes.pdf`
- `Budget-Operations-Manual-for-LGUs-2023-Edition.pdf`
- `Budget-Treasury-Managment-System.pdf`
- `FINANCIAL_ACCOUNTING.pdf`
- `Manual-on-Financial-Management-System.pdf`
- `financial-management-system-tor-and-tech-specs.md`
- Repository module references under `docs/`, `apps/web/`, `apps/backend/`, `packages/contracts/`, and `packages/db/`

## 3. Compliance and Design Basis

The FMS shall be aligned with the following public financial management principles and system controls:

- LGU budget cycle covering budget preparation, authorization, review, execution, and accountability.
- Participatory budgeting, policy-based budgeting, performance-informed budgeting, and cash budgeting principles.
- Budget utilization controls from appropriation to allotment, obligation, disbursement, payment, and reporting.
- BTMS-style transaction control with maker, reviewer, and approver workflow.
- Real-time validation of budget, allotment, obligation, cash availability, and approval status.
- COA chart of accounts, object codes, responsibility center coding, and financial statement mapping.
- Responsibility accounting by office, department, program, project, activity, and accountable manager.
- Cash advance, liquidation, petty cash, and accountable officer controls.
- Property, plant and equipment, supplies, inventory, transfer, disposal, and accountability controls.
- Audit trail and accountability requirements for all financial and property-related transactions.

## 4. Project Objectives

The project shall deliver an FMS that can:

1. Improve visibility of budgets, releases, collections, obligations, disbursements, cash balances, and accountability records.
2. Reduce manual encoding, duplicate work, paper-based routing, and spreadsheet-dependent reporting.
3. Speed up review and approval cycles through configurable digital workflows.
4. Enforce budget and cash controls before transactions are approved or posted.
5. Maintain a reliable audit trail for user actions, transaction status, approvals, postings, reversals, and exports.
6. Generate management-ready, audit-ready, and statutory financial reports.
7. Connect finance, procurement, supply, property, inspection, and reporting workflows.
8. Support phased expansion into a complete LGU or government office FMIS.

## 5. Solution Summary

The proposed FMS is an integrated platform with:

- Web-based access through modern desktop, laptop, tablet, and mobile browsers.
- Centralized records for finance, budget, treasury, accounting, procurement, supply, property, and reporting activities.
- Role-based access control for end users, supply, inspection, accounting, treasury, approvers, auditors, and administrators.
- Dashboard-based monitoring of budgets, fund releases, collections, expenditures, assets, pending approvals, and exceptions.
- Configurable approval sequences and document routing.
- Export-ready reports in PDF, Excel, CSV, and print-ready formats where supported.
- Modular architecture for phased delivery and future integrations.

## 6. Current Repository-Backed Coverage

The current system already contains or references the following FMS-related areas:

- LGU FMS hub and modules for budget planning and preparation, fund release and disbursement, revenue collection, audit and reconciliation, monitoring and reporting, and year-end closing.
- Accounting workspace for finance, treasury, chart of accounts, general journal, general ledger, accounts payable, accounts receivable, billing and collections, tax management, reconciliation, task management, BI analytics, and reports.
- Supply, procurement, and end-user modules for PPMP, APP, purchase requests, obligation requests, purchase orders, delivery receipts, delivery tracking, issued items, inventory items, warehouse operations, and barcode operations.
- Asset and property modules for acquisition, issuance, transfer, return, pullout, disposal, lifecycle, depreciation, classification, and audit trail.
- Report pages for COA/GAM-oriented supply, property, inventory, inspection, semi-expendable property, and accountability forms.
- Governance modules for users, departments, approval sequence, audit trails, notifications, shared suppliers, settings, dashboards, and compile reports.

## 7. Core Functional Modules

### 7.1 Executive Dashboard

The dashboard shall provide management with a consolidated view of:

- Approved budget, utilized budget, and remaining balance.
- Appropriations, allotments, obligations, disbursements, and balances.
- Fund releases by office, fund source, program, project, or activity.
- Revenue collections by source and period.
- Expenditure trends and budget utilization.
- Cash position, bank balances, outstanding checks, and disbursement plans.
- Pending approvals, returned transactions, overdue liquidations, and audit exceptions.
- Property, inventory, and accountability indicators.

### 7.2 Budget Planning and Preparation

The system shall support annual and supplemental budget preparation, including:

- Budget call setup, fiscal year setup, calendar, instructions, and deadlines.
- Department or office budget proposal encoding.
- Proposed appropriations by fund, office, program, project, activity, expense class, object code, and responsibility center.
- Revenue estimates by source.
- Annual Investment Program and procurement planning linkage.
- Performance-informed budgeting fields such as output, target, indicator, and expected result.
- Consolidation of departmental proposals.
- Version tracking of draft, submitted, returned, revised, and approved budget proposals.

### 7.3 Budget Authorization, Review, and Enactment

The system shall support:

- Encoding and tracking of annual and supplemental appropriation ordinances.
- Review workflow for local budget authorization and budget review.
- Executive approval, veto, override, and reenacted budget tagging where applicable.
- Comparison of proposed, authorized, reviewed, and executable budgets.
- Tracking of amendments, reductions, realignments, savings, and augmentations.
- Review status, review dates, supporting documents, and action history.

### 7.4 Budget Allocation and Control

The system shall maintain budget control by:

- Fiscal year
- Fund
- Office or responsibility center
- Program, project, or activity
- Expense class
- Object of expenditure
- Appropriation
- Allotment
- Obligation
- Disbursement
- Cash availability

The system shall prevent over-allocation, over-obligation, over-disbursement, or unauthorized use of restricted funds unless a controlled exception workflow is configured and approved.

### 7.5 Fund Release Management

The system shall track fund releases from request to completion:

- Fund release request preparation.
- Source of fund, purpose, office, program, project, and amount.
- Review, approval, release, and completion status.
- Linkage to budget allocation, obligation request, procurement record, disbursement, and expenditure report.
- Fund release history by office, fund source, project, and fiscal year.

### 7.6 Commitment and Obligation Management

The system shall support the transaction lifecycle from commitment to obligation:

- Purchase request.
- Procurement plan reference.
- Obligation request.
- Purchase order or contract reference.
- Adjustment, cancellation, and reversal.
- Obligation balance monitoring.

The system shall validate budget availability before obligation and shall update obligation registries upon approval or posting.

### 7.7 Procurement and Planning Linkage

The system shall connect finance controls with procurement records by supporting:

- PPMP and APP reference.
- Purchase request linkage.
- Procurement mode.
- Supplier or contractor master data.
- Purchase order linkage.
- Contract amount and approved budget for the contract.
- Delivery, inspection, acceptance, and invoice references.
- Matching of purchase order, delivery, acceptance, invoice, obligation, and disbursement voucher.

The system shall prevent payment above approved contract, purchase order, or accepted delivery amount.

### 7.8 Disbursement Voucher and Payment Management

The system shall support:

- Disbursement voucher preparation, review, approval, and posting.
- Payee, supplier, employee, or accountable officer validation.
- Tax and withholding computation or recording.
- Check, cash, bank transfer, and other payment method tracking.
- Check register and report of checks issued.
- Payment release history.
- Remittance of withheld taxes and other liabilities.
- Payment without obligation where allowed by policy and properly configured.
- Cancellation, stale check, replacement, correction, and reversal.

### 7.9 Revenue Collection Monitoring

The system shall support:

- Revenue source setup.
- Billing, assessment, receivable, and collection recording where applicable.
- Official receipt or collection document reference.
- Cash, check, bank, and electronic collection tracking.
- Deposit and bank validation.
- Refunds of cash advances.
- Sale of bid documents.
- Other receipts and revenue voucher generation.
- Collection performance reports by period, source, office, and accountable officer.

### 7.10 Cash Advance, Liquidation, and Petty Cash

The system shall enforce cash advance policies and controls:

- Cash advance purpose, amount, accountable officer, bond status, fund, PPA, and object code.
- No additional cash advance unless previous advances are liquidated or properly accounted for, subject to policy configuration.
- Liquidation deadline by cash advance type.
- Liquidation report submission, review, approval, and posting.
- Refund of unused balance.
- Reimbursement of valid excess expenses.
- Petty cash establishment, replenishment, liquidation, and closure.
- Aging report for outstanding, overdue, liquidated, partially liquidated, and disallowed cash advances.

### 7.11 Treasury and Cash Management

The system shall support:

- Bank account master records.
- Cash position monitoring by bank, fund, office, and fiscal period.
- Cash allocation and cash program monitoring.
- Bank reconciliation.
- Daily cash reports.
- Collection and deposit reconciliation.
- Check and electronic payment registers.
- Cash forecast and disbursement plan monitoring.
- Treasury dashboards for cash inflows, outflows, balances, commitments, and outstanding items.

### 7.12 General Ledger and Accounting

The system shall provide accounting functions for:

- General journal.
- Cash receipts journal.
- Cash disbursements journal.
- Check disbursement records.
- Journal entry vouchers.
- General ledger and subsidiary ledgers.
- Trial balance.
- Adjusting entries.
- Closing entries.
- Period lock and year-end close.
- Reversals and corrections with audit trail.
- Automatic accounting entries from approved source transactions where configured.
- Manual journal entry workflow for authorized adjustments.

### 7.13 Chart of Accounts and Financial Coding

The system shall maintain:

- Account codes and account titles.
- Account class, normal balance, posting use, and active status.
- Object of expenditure mapping.
- Fund source mapping.
- Responsibility center code mapping.
- Financial statement line mapping.
- Budget, collection, expenditure, and accounting transaction coding.

The system shall prevent unauthorized changes to codes used in posted transactions.

### 7.14 Responsibility Accounting

The system shall assign financial transactions to the correct responsibility center and shall support:

- Revenue and expense monitoring by office, department, manager, program, project, and activity.
- Budget-versus-actual reporting by responsibility center.
- Controllable and non-controllable cost classification where required.
- Accountability reports for department heads and program managers.

### 7.15 Accounts Payable

The accounts payable module shall support:

- Supplier invoice recording.
- Purchase order and delivery matching.
- Discrepancy notes.
- Payable aging.
- Payment readiness review.
- Withholding tax and deduction tracking.
- Linkage to disbursement voucher, treasury, and general ledger.

### 7.16 Accounts Receivable, Billing, and Collections

The accounts receivable and billing modules shall support:

- Invoice or billing record preparation.
- Receivable recognition.
- Payment application.
- Credit memo or adjustment.
- Overdue tracking.
- Aging reports.
- Linkage to revenue collection, treasury, reconciliation, and general ledger.

### 7.17 Property, Plant, Equipment, Supplies, and Inventory

The system shall support:

- Property, plant, and equipment registry.
- Supplies and inventory ledger.
- Property number assignment.
- Acquisition, receipt, inspection, and acceptance records.
- Issuance, transfer, return, repair, pullout, disposal, loss, write-off, and adjustment.
- Custodian and accountability tracking.
- Depreciation and useful life monitoring.
- Physical count and inventory reporting.
- Reconciliation between property records and accounting records.

### 7.18 Reports and Analytics

The system shall provide standard reports, configurable reports, dashboards, and export facilities.

Required report groups include:

- Budget proposal reports.
- Budget allocation and fund release summaries.
- Registry of appropriations, allotments, obligations, disbursements, and balances.
- Revenue collection reports.
- Expenditure monitoring reports.
- Budget utilization reports.
- Statement of receipts and expenditures.
- Cash position and bank reconciliation reports.
- Cash advance liquidation and aging reports.
- General ledger, subsidiary ledger, journal, and trial balance reports.
- Financial statements.
- Responsibility center reports.
- Property, inventory, and semi-expendable property reports.
- Audit preparation and audit trail reports.
- Pending approval and workflow reports.

Reports shall be filterable by fiscal year, period, fund, office, responsibility center, PPA, object code, account code, supplier, payee, status, and document type.

## 8. COA/GAM-Oriented Report Coverage

The current platform includes report surfaces for:

- Purchase Request (PR)
- Requisition and Issue Slip (RIS)
- Stock Card
- Property Card
- Inspection and Acceptance Report (IAR)
- Inventory Custodian Slip (ICS)
- Property Acknowledgement Receipt (PAR)
- Report of Supplies and Materials Issued
- Waste Material Report
- Report of Lost, Stolen, Damaged or Destroyed Property
- Property Transfer Report
- Inventory and Inspection Report of Unserviceable Property
- Property, Plant and Equipment Ledger Card
- Report on the Physical Count of Inventories
- Report on the Physical Count of Property, Plant and Equipment
- Semi-Expendable Property Card
- Semi-Expendable Property Ledger Card
- Registry of Semi-Expendable Property Issued
- Inventory Transfer Report
- Receipt of Returned Semi-Expendable Property
- Report of Semi-Expendable Property Issued
- Report on the Physical Count of Semi-Expendable Property
- Report of Lost, Stolen, Damaged or Destroyed Semi-Expendable Property
- Inventory and Inspection Report of Unserviceable Semi-Expendable Property
- Compile Reports

These reports support property accountability, inventory monitoring, inspection, issuance, transfer, disposal, audit preparation, and physical count validation.

## 9. Workflow and Internal Control

The FMS shall implement role-based workflows with at least the following user responsibilities:

- Requestor or maker
- Reviewer
- Budget officer
- Accountant
- Treasurer or cashier
- Procurement officer
- Property or supply officer
- Department head
- Approver
- Auditor or read-only oversight user
- System administrator

Workflow controls shall include:

- Maker-checker-approver segregation.
- Configurable approval sequence by transaction type, office, amount, fund, and role.
- Real-time transaction status.
- Return-for-correction workflow.
- Required remarks for rejection, return, cancellation, reversal, and override.
- Approval history with user, role, date, time, action, and comments.
- Prevention of self-approval where policy requires segregation of duties.

## 10. Technical Specifications

### 10.1 System Type

The FMS shall be a web-based, centralized, multi-user application accessible through modern browsers.

### 10.2 Current Technical Baseline

The current repository implementation uses:

- Next.js for the web application.
- NestJS for backend APIs.
- TypeScript monorepo structure.
- Drizzle ORM for schema management.
- PostgreSQL for data persistence.
- Contract-first API schemas.
- Role-based route and module access.
- Web, backend, database, contracts, and mobile application workspaces.

### 10.3 Deployment

The system shall support cloud-ready or on-premise deployment depending on client preference. Deployment planning shall define:

- Application server requirements.
- Database server requirements.
- Storage and attachment handling.
- Backup storage.
- SSL/TLS certificate requirements.
- Network and bandwidth requirements.
- Production, staging, and testing environments.
- Disaster recovery and restore procedures.

### 10.4 Database and Data Integrity

The database shall:

- Enforce referential integrity.
- Support normalized header and line-item records.
- Support transaction-safe posting.
- Maintain historical records.
- Support audit trail tables.
- Support period lock and year-end close.
- Support backup, restore, and reconciliation procedures.
- Store attachments through secure file references or controlled object storage.

### 10.5 Security

The system shall provide:

- Secure login.
- Unique user accounts.
- Role-based access control.
- Password policy.
- Password reset support.
- Multi-factor authentication structure where available.
- Session timeout.
- Account lockout after repeated failed logins.
- Granular access by module, action, office, fund, and report.
- HTTPS/TLS encrypted communication.
- Audit logs for login, failed login, data changes, approvals, postings, exports, and administrative changes.

### 10.6 Audit Trail

The system shall maintain audit logs for:

- Master data changes.
- Transaction creation and update.
- Workflow actions.
- Approval, return, rejection, cancellation, and posting.
- Reversal and adjustment.
- Report generation and export.
- User and permission changes.
- Configuration changes.

Audit logs shall be searchable and exportable by authorized users.

### 10.7 Performance

Minimum expected performance:

- Standard transaction pages load within 3 seconds for normal user activity.
- Standard reports generate within 10 seconds for common filters.
- Large annual reports may be queued and generated asynchronously.
- Posting operations shall not create partial accounting or budget updates.
- The system shall support concurrent users based on final implementation sizing.

### 10.8 Backup and Recovery

The system shall provide:

- Scheduled database backup.
- Configurable backup retention.
- Manual backup before major upgrades.
- Restore testing during implementation.
- Documented recovery procedure.
- Uptime target to be proposed by the supplier, preferably 99.5 percent or better for hosted deployments.

### 10.9 Integration Readiness

The system shall support API or import/export integration with:

- Procurement systems.
- Payroll or HRIS.
- Banking or electronic payment systems.
- Revenue collection systems.
- Document management systems.
- eSRE or other government reporting platforms where required.
- Data warehouse or business intelligence tools.

At minimum, the system shall support CSV, XLSX, and PDF export, and CSV/XLSX import for selected master data and migration activities.

## 11. Key Validation Rules

The FMS shall enforce the following non-negotiable controls:

- No transaction without valid fiscal year, fund, office, and account coding.
- No obligation beyond available appropriation or allotment.
- No disbursement beyond valid obligation and cash availability unless configured as an approved exception.
- No payment without approved disbursement voucher.
- No purchase order without approved purchase request where applicable.
- No payment above approved contract, purchase order, or accepted delivery amount.
- No additional cash advance without liquidation or proper accounting of previous cash advance, subject to policy configuration.
- No posting to closed accounting periods.
- No deletion of posted transactions.
- All reversals and adjustments must be separately recorded and approved.
- All approvals, postings, exports, and configuration changes must be audit logged.

## 12. Data Migration

The supplier shall migrate or assist in migrating:

- Chart of accounts.
- Fund codes and fund sources.
- Offices, departments, and responsibility centers.
- Programs, projects, activities, and object codes.
- Supplier, payee, employee, and accountable officer records.
- Opening budgets, appropriations, allotments, obligations, disbursements, and balances.
- Opening cash and bank balances.
- Outstanding payables and receivables.
- Outstanding cash advances.
- Property, inventory, and accountability records.
- Prior year comparative balances needed for reporting.

Migration shall include validation, reconciliation, exception reporting, and sign-off.

## 13. Implementation Scope

The implementation package shall include:

- Project kickoff and implementation planning.
- Requirements validation workshop.
- Business process mapping.
- Master data configuration.
- Chart of accounts and code structure configuration.
- Workflow and approval matrix configuration.
- Report configuration.
- Data migration support.
- Integration setup where applicable.
- User acceptance testing.
- Administrator and end-user training.
- Go-live support.
- Warranty and post-implementation support.

## 14. Deliverables

Required deliverables:

- Inception report and project plan.
- Requirements validation report.
- Business process maps.
- System configuration document.
- Master data templates.
- Data migration plan and reconciliation report.
- Configured FMS instance.
- User roles and workflow matrix.
- Test scripts and test results.
- User acceptance testing sign-off.
- Administrator manual.
- User manual.
- Technical administration manual.
- Backup and recovery procedure.
- Training materials.
- Go-live readiness report.
- Final implementation report.

## 15. Training

Training shall be role-based and shall cover:

- Budget users.
- Accounting users.
- Treasury users.
- Procurement users.
- Supply and property users.
- Inspection users.
- Department requestors.
- Approvers.
- Report users.
- System administrators.

Training shall include hands-on exercises for budget preparation, fund release, obligation, disbursement, payment, receipt, cash advance liquidation, journal entry, report generation, and audit trail review.

## 16. Acceptance Criteria

The system shall be accepted when:

1. Required modules are configured and accessible.
2. User roles and workflows are tested and approved.
3. Budget controls prevent over-obligation and over-disbursement.
4. Purchase-to-payment workflow validates approved prior documents.
5. Cash advance controls and liquidation monitoring are operational.
6. Accounting entries are generated or posted correctly.
7. Reports reconcile with migrated balances and test transactions.
8. Audit trails are complete and searchable.
9. Data migration is reconciled and signed off.
10. Users complete training.
11. Critical and high UAT issues are resolved.
12. Backup and restore procedures are demonstrated.

## 17. Recommended Phasing

Recommended rollout sequence:

1. Master data, users, roles, departments, chart of accounts, fund codes, responsibility centers.
2. Budget planning, budget preparation, budget allocation, and approved budget loading.
3. Fund releases, obligation requests, purchase request linkage, purchase orders, and disbursement controls.
4. Treasury, receipts, collections, payments, cash advances, and liquidations.
5. General ledger, subsidiary ledgers, AP, AR, reconciliation, and financial reporting.
6. Property, supplies, inventory, asset accountability, depreciation, and COA/GAM reports.
7. Dashboards, BI analytics, integrations, advanced reporting, and management monitoring.

## 18. Business Benefits

The FMS will provide:

- Better control over budgets, funds, cash, spending, and property.
- Faster approval and review processes.
- Improved visibility of financial performance and budget utilization.
- Less dependence on manual spreadsheets and paper records.
- Stronger accountability and audit readiness.
- More professional, consistent, and organized reporting.
- Better support for planning, management review, and compliance.
- Traceability from budget to procurement, obligation, payment, accounting, and reporting.

## 19. Positioning Statement

The Financial Management System is a modern, secure, and government-ready platform that helps LGUs and public-sector offices plan budgets, control fund utilization, monitor collections, manage obligations and disbursements, track property accountability, route approvals, and generate reliable reports from one centralized system. It is designed to strengthen transparency, internal control, audit readiness, and management visibility without making daily financial work unnecessarily complicated for users.

