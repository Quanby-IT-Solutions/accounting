# Financial Management System
# Missing Feature and Module Tickets

Prepared from:

- `accounting/Financial Management System Technical Specification - Updated.md`
- `accounting/Financial Management System Complete User Stories.md`
- `docs/financial-management-modules.md`
- Current route/module structure under `apps/web`, `apps/backend`, `packages/contracts`, and `packages/db`

## 1. Scope Rule

This ticket backlog includes only features or modules that are not fully implemented yet.

Excluded from this backlog:

- Modules marked as `existing` in `docs/financial-management-modules.md` unless a major missing workflow is required by the new user stories.
- COA/GAM report pages that already have data-backed report modules.
- User, department, suppliers, approval sequence, notifications, settings, and audit-trail basics that already exist.

Included in this backlog:

- Missing standalone modules required by the new FMS technical specification.
- Existing routes that are still local-state, mock-data, collection-backed, or generic and need real persistence/workflow depth.
- Partial modules that need budget, cash, accounting, approval, audit, or reporting controls to satisfy the user stories.

## 2. Existing Pattern to Follow

Use the same structure already used in the repo.

### 2.1 Route Pattern

Finance-core and LGU FMS modules:

```txt
apps/web/app/(site)/lgu/fms/{module}/page.tsx
apps/web/features/{feature-name}/api/use-{feature-name}.ts
apps/web/features/{feature-name}/components/{feature-name}-workbench.tsx
```

Accounting modules:

```txt
apps/web/app/(site)/accounting/{module}/page.tsx
apps/web/app/(site)/accounting/{module}/components/record-modal.tsx
apps/web/app/(site)/accounting/{module}/components/{module}-workbench.tsx
apps/web/features/{module}/api/use-{module}.ts
```

Procurement, supply, and inspection modules:

```txt
apps/web/app/(site)/enduser/{module}/page.tsx
apps/web/app/(site)/supply/{module}/page.tsx
apps/web/app/(site)/inspection/{module}/page.tsx
apps/web/features/gam/{module}/api/use-{module}.ts
```

Shared platform API structure:

```txt
packages/contracts/src/modules/v1/{module}/{module}.schema.ts
packages/contracts/src/modules/v1/{module}/{module}.contract.ts
apps/backend/src/modules/v1/{module}/{module}.module.ts
apps/backend/src/modules/v1/{module}/{module}.controller.ts
apps/backend/src/modules/v1/{module}/{module}.service.ts
packages/db/src/migrations/{timestamp}_add_{module}_tables.sql
```

For subdomains, follow the existing grouped pattern:

```txt
apps/backend/src/modules/v1/finance-core/{module}/...
apps/backend/src/modules/v1/procurement-ops/{module}/...
apps/backend/src/modules/v1/gam-documents/{module}/...
```

## 3. Ticket Summary

| Ticket | Module / Feature Gap | Current Status | Suggested Route |
|---|---|---|---|
| FMS-TKT-001 | Budget Call, Submission Calendar, and Performance-Informed Budget Fields | Partial | `/lgu/fms/budget-planning-preparation` and `/lgu/fms/budget-proposals` |
| FMS-TKT-002 | Budget Authorization, Review, Enactment, Veto, Override, and Reenacted Budget | Missing standalone | `/lgu/fms/budget-authorization-review` |
| FMS-TKT-003 | Budget Control Registry, Allotment Release, Savings, Augmentation, and Restricted Fund Controls | Partial | `/lgu/fms/budget-control-registry` |
| FMS-TKT-004 | Disbursement Voucher and Payment Management | Missing standalone / only local-state inside AP | `/accounting/disbursement-vouchers` |
| FMS-TKT-005 | Cash Advance, Liquidation, and Petty Cash | Missing | `/accounting/cash-advances` |
| FMS-TKT-006 | Treasury Cash Program, Check Register, and Daily Cash Reports | Partial | `/accounting/treasury/cash-program` |
| FMS-TKT-007 | Responsibility Accounting and Cost Center Performance | Missing | `/accounting/responsibility-accounting` |
| FMS-TKT-008 | Financial Statement, Trial Balance, and Statement Mapping Report Pack | Partial | `/accounting/financial-statements` |
| FMS-TKT-009 | Chart of Accounts Object/Fund/Responsibility Mapping and Historical Code Audit | Partial | `/accounting/chart-of-accounts/mapping` |
| FMS-TKT-010 | Accounts Payable Persistence, Invoice Matching, Discrepancy Resolution, and Payment Readiness | UI local-state / partial backend | `/accounting/accounts-payable` |
| FMS-TKT-011 | Accounts Receivable Persistence, Billing, Payment Application, Credit Memo, and Aging | UI local-state / partial backend | `/accounting/accounts-receivable` |
| FMS-TKT-012 | Revenue Deposit, Official Receipt Reference, and Collection-to-Bank Reconciliation | Partial | `/lgu/fms/revenue-collection` and `/accounting/billing-collections` |
| FMS-TKT-013 | Procurement-to-Payment Traceability Workbench | Partial | `/accounting/procurement-traceability` |
| FMS-TKT-014 | Obligation Request Budget Validation and Adjustment Workflow | Data-backed but shallow controls | `/enduser/obligation-requests` and `/lgu/fms/obligation-requests` |
| FMS-TKT-015 | Purchase Order Contract Control and Payment Ceiling Validation | Data-backed but shallow controls | `/supply/purchase-order` |
| FMS-TKT-016 | Delivery Receipt, Inspection, and Acceptance Matching for Payment | Data-backed but shallow controls | `/supply/delivery-receipts` and `/inspection/receipt-approval` |
| FMS-TKT-017 | Supply Stocking Persistence and Replenishment Workflow | Placeholder/mock | `/supply/supply-stocking` |
| FMS-TKT-018 | Asset-to-Accounting Reconciliation and PPE Subsidiary Ledger | Partial | `/asset/asset-lifecycle` and `/accounting/property-reconciliation` |
| FMS-TKT-019 | Cash Advance and Audit Exception Reporting Pack | Missing report pack | `/reports/cash-advance-aging` and `/reports/audit-exceptions` |
| FMS-TKT-020 | Data Migration, Import/Export, Backup, Restore, and Integration Evidence Workbench | Partial | `/superadmin/data-operations` |

## 4. Detailed Tickets

### FMS-TKT-001: Budget Call, Submission Calendar, and Performance-Informed Budget Fields

**Status:** Partial. Budget proposal module exists, but budget call, submission calendar, versioned submissions, and performance-informed fields are not fully implemented.

**Mapped user stories:** `FMS-BUDPREP-001`, `FMS-BUDPREP-003`, `FMS-BUDPREP-007`, `FMS-BUDPREP-008`, `FMS-BUDPREP-009`

**Suggested routes:**

- Enhance `/lgu/fms/budget-planning-preparation`
- Enhance `/lgu/fms/budget-proposals`

**Suggested structure:**

```txt
apps/web/features/budget-planning/api/use-budget-call.ts
apps/web/features/budget-planning/components/budget-call-workbench.tsx
apps/web/features/budget-planning/components/proposal-submission-calendar.tsx
apps/web/features/budget-planning/components/performance-target-fields.tsx
packages/contracts/src/modules/v1/budget-call/budget-call.schema.ts
packages/contracts/src/modules/v1/budget-call/budget-call.contract.ts
apps/backend/src/modules/v1/budget-call/budget-call.module.ts
apps/backend/src/modules/v1/budget-call/budget-call.controller.ts
apps/backend/src/modules/v1/budget-call/budget-call.service.ts
packages/db/src/migrations/{timestamp}_add_budget_call_tables.sql
```

**Data model suggestion:**

- `budget_calls`
- `budget_call_departments`
- `budget_proposal_versions`
- `budget_performance_targets`
- `budget_planning_links`

**Acceptance criteria:**

1. Budget officer can create and publish a budget call with fiscal year, start date, deadline, instructions, and required fields.
2. Departments can submit only during the active submission window unless allowed by override.
3. Budget proposals can capture output, target, indicator, expected result, AIP, PPMP, and APP references.
4. Returned and revised proposals preserve version history.
5. All submission, return, revision, and approval actions are logged.

### FMS-TKT-002: Budget Authorization, Review, Enactment, Veto, Override, and Reenacted Budget

**Status:** Missing standalone module.

**Mapped user stories:** `FMS-BUDREV-001` to `FMS-BUDREV-006`

**Suggested route:**

- `/lgu/fms/budget-authorization-review`

**Suggested structure:**

```txt
apps/web/app/(site)/lgu/fms/budget-authorization-review/page.tsx
apps/web/features/budget-authorization/api/use-budget-authorization.ts
apps/web/features/budget-authorization/components/budget-authorization-workbench.tsx
apps/web/features/budget-authorization/components/ordinance-form.tsx
apps/web/features/budget-authorization/components/budget-version-compare.tsx
packages/contracts/src/modules/v1/budget-authorization/budget-authorization.schema.ts
packages/contracts/src/modules/v1/budget-authorization/budget-authorization.contract.ts
apps/backend/src/modules/v1/finance-core/budget-authorization/...
packages/db/src/migrations/{timestamp}_add_budget_authorization_tables.sql
```

**Data model suggestion:**

- `budget_ordinances`
- `budget_ordinance_line_items`
- `budget_review_actions`
- `budget_authorization_versions`
- `budget_veto_actions`
- `reenacted_budget_records`

**Acceptance criteria:**

1. Budget officer can encode annual and supplemental appropriation ordinances.
2. Reviewer can compare proposed, authorized, reviewed, and executable budget versions.
3. Approver can approve, veto, override, or mark reenacted budget status with remarks.
4. Review period, review result, attachment, and action history are visible.
5. Approved executable budget becomes the basis for allocation and control.

### FMS-TKT-003: Budget Control Registry, Allotment Release, Savings, Augmentation, and Restricted Fund Controls

**Status:** Partial. Budget allocation exists, but registry-level controls and allotment/savings/augmentation/restricted-fund rules are not complete.

**Mapped user stories:** `FMS-BUDCTRL-001` to `FMS-BUDCTRL-007`

**Suggested route:**

- `/lgu/fms/budget-control-registry`

**Suggested structure:**

```txt
apps/web/app/(site)/lgu/fms/budget-control-registry/page.tsx
apps/web/features/budget-control/api/use-budget-control.ts
apps/web/features/budget-control/components/budget-control-workbench.tsx
apps/web/features/budget-control/components/allotment-release-form.tsx
apps/web/features/budget-control/components/raod-registry-table.tsx
packages/contracts/src/modules/v1/budget-control/budget-control.schema.ts
packages/contracts/src/modules/v1/budget-control/budget-control.contract.ts
apps/backend/src/modules/v1/finance-core/budget-control/...
packages/db/src/migrations/{timestamp}_add_budget_control_tables.sql
```

**Data model suggestion:**

- `budget_control_balances`
- `allotment_releases`
- `allotment_release_lines`
- `budget_control_transactions`
- `restricted_fund_rules`
- `savings_augmentation_actions`

**Acceptance criteria:**

1. System computes appropriation, allotment, obligation, disbursement, and remaining balance by fiscal year, fund, office, PPA, expense class, and object code.
2. Allotment releases reduce available allocation and update registry balances.
3. Obligation and DV submissions validate against available budget and allotment.
4. Restricted funds allow only configured PPAs, object codes, and transaction types.
5. RAOD-style registry exports reconcile to source records.

### FMS-TKT-004: Disbursement Voucher and Payment Management

**Status:** Missing standalone module. DV exists only as local state inside `/accounting/accounts-payable`.

**Mapped user stories:** `FMS-DV-001` to `FMS-DV-008`

**Suggested route:**

- `/accounting/disbursement-vouchers`

**Suggested structure:**

```txt
apps/web/app/(site)/accounting/disbursement-vouchers/page.tsx
apps/web/features/disbursement-vouchers/api/use-disbursement-vouchers.ts
apps/web/features/disbursement-vouchers/components/disbursement-voucher-workbench.tsx
apps/web/features/disbursement-vouchers/components/dv-form.tsx
apps/web/features/disbursement-vouchers/components/payment-form.tsx
apps/web/features/disbursement-vouchers/components/check-register-table.tsx
packages/contracts/src/modules/v1/disbursement-vouchers/disbursement-vouchers.schema.ts
packages/contracts/src/modules/v1/disbursement-vouchers/disbursement-vouchers.contract.ts
apps/backend/src/modules/v1/disbursement-vouchers/...
packages/db/src/migrations/{timestamp}_add_disbursement_voucher_tables.sql
```

**Data model suggestion:**

- `disbursement_vouchers`
- `disbursement_voucher_lines`
- `disbursement_voucher_deductions`
- `payment_releases`
- `check_register_entries`
- `payment_reversals`

**Acceptance criteria:**

1. Accountant can create DV from obligation, AP invoice, payable, or allowed payment-without-obligation type.
2. System computes gross, deductions, withholdings, and net amount.
3. DV validation checks obligation balance, budget balance, and cash availability.
4. Treasurer can record check, cash, bank transfer, cancellation, replacement, and stale check actions.
5. Posted payment generates or queues accounting entries where configured.
6. Check register and report of checks issued are exportable.

### FMS-TKT-005: Cash Advance, Liquidation, and Petty Cash

**Status:** Missing module.

**Mapped user stories:** `FMS-CA-001` to `FMS-CA-008`

**Suggested route:**

- `/accounting/cash-advances`

**Suggested structure:**

```txt
apps/web/app/(site)/accounting/cash-advances/page.tsx
apps/web/features/cash-advances/api/use-cash-advances.ts
apps/web/features/cash-advances/components/cash-advance-workbench.tsx
apps/web/features/cash-advances/components/cash-advance-request-form.tsx
apps/web/features/cash-advances/components/liquidation-form.tsx
apps/web/features/cash-advances/components/petty-cash-form.tsx
packages/contracts/src/modules/v1/cash-advances/cash-advances.schema.ts
packages/contracts/src/modules/v1/cash-advances/cash-advances.contract.ts
apps/backend/src/modules/v1/cash-advances/...
packages/db/src/migrations/{timestamp}_add_cash_advance_tables.sql
```

**Data model suggestion:**

- `cash_advance_requests`
- `cash_advance_releases`
- `cash_advance_liquidations`
- `cash_advance_liquidation_lines`
- `petty_cash_funds`
- `petty_cash_replenishments`

**Acceptance criteria:**

1. Accountable officer can request cash advance by purpose, fund, PPA, object code, amount, and due date.
2. System blocks or flags additional cash advance when prior advance is unliquidated according to policy.
3. Treasurer can release approved cash advance and record payment details.
4. Accountable officer can submit liquidation with expenses, attachments, refunds, or reimbursement claim.
5. Accountant can approve, return, partially accept, or disallow liquidation lines.
6. Aging report groups advances by accountable officer, due date, status, and days outstanding.
7. Petty cash establishment, replenishment, liquidation, and closure are supported.

### FMS-TKT-006: Treasury Cash Program, Check Register, and Daily Cash Reports

**Status:** Partial. Treasury bank account and bank transaction modules exist, but cash program/check register/daily cash reporting are not complete.

**Mapped user stories:** `FMS-TREAS-003`, `FMS-TREAS-006`, `FMS-DV-006`, `FMS-DV-008`

**Suggested route:**

- `/accounting/treasury/cash-program`
- Keep `/accounting/treasury` as hub.

**Suggested structure:**

```txt
apps/web/app/(site)/accounting/treasury/cash-program/page.tsx
apps/web/features/treasury/components/cash-program-workbench.tsx
apps/web/features/treasury/components/check-register-workbench.tsx
packages/contracts/src/modules/v1/treasury-cash-program/...
apps/backend/src/modules/v1/treasury/cash-program/...
packages/db/src/migrations/{timestamp}_add_treasury_cash_program_tables.sql
```

**Data model suggestion:**

- `cash_programs`
- `cash_program_lines`
- `daily_cash_reports`
- `check_register_entries`

**Acceptance criteria:**

1. Treasurer can prepare cash program by period, fund, office, and planned disbursement.
2. Approved DVs and fund releases can be selected as cash requirements.
3. Check register shows issued, cancelled, replaced, stale, and cleared checks.
4. Daily cash report shows beginning balance, collections, deposits, payments, adjustments, and ending balance.

### FMS-TKT-007: Responsibility Accounting and Cost Center Performance

**Status:** Missing standalone module.

**Mapped user stories:** `FMS-RESP-001` to `FMS-RESP-005`

**Suggested route:**

- `/accounting/responsibility-accounting`

**Suggested structure:**

```txt
apps/web/app/(site)/accounting/responsibility-accounting/page.tsx
apps/web/features/responsibility-accounting/api/use-responsibility-accounting.ts
apps/web/features/responsibility-accounting/components/responsibility-accounting-workbench.tsx
apps/web/features/responsibility-accounting/components/responsibility-center-form.tsx
apps/web/features/responsibility-accounting/components/budget-vs-actual-table.tsx
packages/contracts/src/modules/v1/responsibility-accounting/...
apps/backend/src/modules/v1/responsibility-accounting/...
packages/db/src/migrations/{timestamp}_add_responsibility_accounting_tables.sql
```

**Data model suggestion:**

- `responsibility_centers`
- `responsibility_center_assignments`
- `responsibility_cost_snapshots`
- `responsibility_budget_actuals`

**Acceptance criteria:**

1. Admin can create responsibility centers and assign offices, users, and managers.
2. Budget and transaction records can be charged to a responsibility center.
3. Reports show revenue, expense, budget, obligation, disbursement, balance, variance, and utilization rate by center.
4. Department head can view only assigned responsibility center data unless granted wider access.

### FMS-TKT-008: Financial Statement, Trial Balance, and Statement Mapping Report Pack

**Status:** Partial. GL exists, but statement mapping and report pack are not yet a dedicated module.

**Mapped user stories:** `FMS-GL-005`, `FMS-GL-008`, `FMS-RPT-003`

**Suggested route:**

- `/accounting/financial-statements`

**Suggested structure:**

```txt
apps/web/app/(site)/accounting/financial-statements/page.tsx
apps/web/features/financial-statements/api/use-financial-statements.ts
apps/web/features/financial-statements/components/financial-statements-workbench.tsx
apps/web/features/financial-statements/components/trial-balance-report.tsx
apps/web/features/financial-statements/components/statement-mapping-table.tsx
packages/contracts/src/modules/v1/financial-statements/...
apps/backend/src/modules/v1/financial-statements/...
packages/db/src/migrations/{timestamp}_add_financial_statement_mapping_tables.sql
```

**Data model suggestion:**

- `financial_statement_templates`
- `financial_statement_lines`
- `financial_statement_account_mappings`
- `generated_financial_statement_runs`

**Acceptance criteria:**

1. Accountant can generate trial balance by fiscal year, period, fund, and account class.
2. Statement lines map to chart of accounts and produce statement totals.
3. Reports include drill-down to GL source entries.
4. Exports are available in PDF, Excel, and CSV.

### FMS-TKT-009: Chart of Accounts Object/Fund/Responsibility Mapping and Historical Code Audit

**Status:** Partial. Chart of accounts exists, but object code, fund source, responsibility center, and statement line mapping needs depth.

**Mapped user stories:** `FMS-COA-001` to `FMS-COA-005`

**Suggested route:**

- `/accounting/chart-of-accounts/mapping`

**Suggested structure:**

```txt
apps/web/app/(site)/accounting/chart-of-accounts/mapping/page.tsx
apps/web/features/chart-of-accounts/components/account-mapping-workbench.tsx
packages/contracts/src/modules/v1/account-mappings/...
apps/backend/src/modules/v1/account-mappings/...
packages/db/src/migrations/{timestamp}_add_account_mapping_tables.sql
```

**Data model suggestion:**

- `object_codes`
- `account_object_mappings`
- `account_fund_mappings`
- `account_responsibility_mappings`
- `account_change_history`

**Acceptance criteria:**

1. Accountant can map accounts to object codes, fund sources, responsibility centers, and statement lines.
2. Inactive or invalid codes cannot be selected on new budget or transaction records.
3. Code changes preserve old values, new values, user, timestamp, and remarks.

### FMS-TKT-010: Accounts Payable Persistence, Invoice Matching, Discrepancy Resolution, and Payment Readiness

**Status:** UI exists but currently uses local state in `/accounting/accounts-payable`; contracts/backend exist and should be wired into the page.

**Mapped user stories:** `FMS-AP-001` to `FMS-AP-006`

**Suggested route:**

- Enhance `/accounting/accounts-payable`

**Suggested structure:**

```txt
apps/web/features/accounts-payable/api/use-accounts-payable.ts
apps/web/app/(site)/accounting/accounts-payable/components/ap-workbench.tsx
apps/web/app/(site)/accounting/accounts-payable/components/invoice-match-table.tsx
apps/web/app/(site)/accounting/accounts-payable/components/discrepancy-resolution-panel.tsx
packages/contracts/src/modules/v1/accounts-payable/*
apps/backend/src/modules/v1/accounts-payable/*
packages/db/src/migrations/{timestamp}_enhance_accounts_payable_tables.sql
```

**Data model suggestion:**

- `ap_supplier_invoices`
- `ap_invoice_lines`
- `ap_invoice_matches`
- `ap_discrepancy_notes`
- `ap_payment_readiness`

**Acceptance criteria:**

1. AP records persist after page refresh.
2. Invoice matching compares PO, delivery/acceptance, invoice amount, quantity, and payee.
3. Discrepancy records can be assigned, resolved, and reviewed.
4. Approved payables can be marked payment-ready and selected by DV module.
5. Payable aging report is generated from persisted records.

### FMS-TKT-011: Accounts Receivable Persistence, Billing, Payment Application, Credit Memo, and Aging

**Status:** UI exists but currently uses local state in `/accounting/accounts-receivable`; contracts/backend exist and should be wired into the page.

**Mapped user stories:** `FMS-AR-001` to `FMS-AR-006`

**Suggested route:**

- Enhance `/accounting/accounts-receivable`

**Suggested structure:**

```txt
apps/web/features/accounts-receivable/api/use-accounts-receivable.ts
apps/web/app/(site)/accounting/accounts-receivable/components/accounts-receivable-workbench.tsx
apps/web/app/(site)/accounting/accounts-receivable/components/payment-application-panel.tsx
apps/web/app/(site)/accounting/accounts-receivable/components/ar-aging-report.tsx
packages/contracts/src/modules/v1/accounts-receivable/*
apps/backend/src/modules/v1/accounts-receivable/*
packages/db/src/migrations/{timestamp}_enhance_accounts_receivable_tables.sql
```

**Data model suggestion:**

- `ar_invoices`
- `ar_invoice_lines`
- `ar_payments`
- `ar_credit_memos`
- `ar_aging_snapshots`

**Acceptance criteria:**

1. AR invoices, payments, credit memos, and overdue records persist after page refresh.
2. Payments apply to receivable balances.
3. Credit memo approval changes receivable balance and logs audit trail.
4. AR aging groups records by payer, due date, source, status, and aging bucket.
5. Revenue collection and GL links are visible.

### FMS-TKT-012: Revenue Deposit, Official Receipt Reference, and Collection-to-Bank Reconciliation

**Status:** Partial. Revenue collection exists, but OR reference, deposit linkage, and bank reconciliation depth need implementation.

**Mapped user stories:** `FMS-REV-001` to `FMS-REV-006`

**Suggested routes:**

- Enhance `/lgu/fms/revenue-collection`
- Enhance `/accounting/billing-collections`

**Suggested structure:**

```txt
apps/web/features/revenue-collections/components/deposit-linking-panel.tsx
apps/web/features/revenue-collections/components/or-reference-form.tsx
packages/contracts/src/modules/v1/revenue-deposits/...
apps/backend/src/modules/v1/revenue-deposits/...
packages/db/src/migrations/{timestamp}_add_revenue_deposit_tables.sql
```

**Data model suggestion:**

- `official_receipt_sequences`
- `collection_receipts`
- `collection_deposits`
- `collection_deposit_lines`

**Acceptance criteria:**

1. Collection records require OR or configured collection document reference.
2. Deposits can select posted collections and mark them deposited.
3. Collection reports reconcile posted collections, deposits, and bank transactions.
4. Refunds of cash advances and other receipts are classifiable.

### FMS-TKT-013: Procurement-to-Payment Traceability Workbench

**Status:** Partial. Source modules exist, but there is no single traceability view across PPMP, APP, PR, obligation, PO, delivery, acceptance, invoice, DV, payment, GL, and reports.

**Mapped user stories:** `FMS-PROC-001` to `FMS-PROC-006`

**Suggested route:**

- `/accounting/procurement-traceability`

**Suggested structure:**

```txt
apps/web/app/(site)/accounting/procurement-traceability/page.tsx
apps/web/features/procurement-traceability/api/use-procurement-traceability.ts
apps/web/features/procurement-traceability/components/procurement-traceability-workbench.tsx
apps/web/features/procurement-traceability/components/source-document-timeline.tsx
packages/contracts/src/modules/v1/procurement-traceability/...
apps/backend/src/modules/v1/procurement-traceability/...
```

**Acceptance criteria:**

1. User can search by PR, obligation, PO, delivery, invoice, DV, payment, or supplier reference.
2. Timeline shows linked documents from planning through payment.
3. Gaps or mismatches are flagged.
4. Auditor can open each source document in read-only mode.

### FMS-TKT-014: Obligation Request Budget Validation and Adjustment Workflow

**Status:** Data-backed, but budget certification, obligation registry posting, adjustment, cancellation, and reversal controls are shallow.

**Mapped user stories:** `FMS-OBL-001` to `FMS-OBL-006`

**Suggested routes:**

- Enhance `/enduser/obligation-requests`
- Add finance view `/lgu/fms/obligation-requests`

**Suggested structure:**

```txt
apps/web/app/(site)/lgu/fms/obligation-requests/page.tsx
apps/web/features/gam/obligation-requests/components/budget-certification-panel.tsx
apps/web/features/gam/obligation-requests/components/obligation-adjustment-modal.tsx
packages/contracts/src/modules/v1/obligation-requests/*
apps/backend/src/modules/v1/procurement-ops/obligation-requests/*
packages/db/src/migrations/{timestamp}_enhance_obligation_request_controls.sql
```

**Acceptance criteria:**

1. Obligation request validates available allotment before approval.
2. Budget officer can certify availability.
3. Approved obligation posts to obligation registry.
4. Adjustment, cancellation, and reversal require approval and preserve original record.
5. Obligation trace view shows budget, PR, attachments, approvals, and balance impact.

### FMS-TKT-015: Purchase Order Contract Control and Payment Ceiling Validation

**Status:** Data-backed but needs contract ceiling and payment validation depth.

**Mapped user stories:** `FMS-PROC-002`, `FMS-PROC-003`, `FMS-PROC-005`

**Suggested route:**

- Enhance `/supply/purchase-order`

**Suggested structure:**

```txt
apps/web/features/gam/supply-purchase-orders/components/contract-control-panel.tsx
apps/web/features/gam/supply-purchase-orders/components/payment-ceiling-indicator.tsx
packages/contracts/src/modules/v1/supply-purchase-orders/*
apps/backend/src/modules/v1/procurement-ops/supply-purchase-orders/*
packages/db/src/migrations/{timestamp}_enhance_purchase_order_contract_controls.sql
```

**Acceptance criteria:**

1. PO must link to approved PR and obligation where required.
2. PO amount cannot exceed approved obligation or contract ceiling without approved exception.
3. Supplier, procurement mode, expected delivery, contract amount, and source fund are required.
4. Downstream DV and invoice matching can consume PO ceiling and accepted delivery balances.

### FMS-TKT-016: Delivery Receipt, Inspection, and Acceptance Matching for Payment

**Status:** Data-backed but needs deeper matching with PO, accepted quantity/amount, and DV/AP eligibility.

**Mapped user stories:** `FMS-PROC-004`, `FMS-PROC-005`, `FMS-ASSET-001`

**Suggested routes:**

- Enhance `/supply/delivery-receipts`
- Enhance `/inspection/receipt-approval`

**Suggested structure:**

```txt
apps/web/features/gam/delivery-receipts/components/acceptance-matching-panel.tsx
apps/web/features/gam/inspection-and-acceptance-reports/components/payment-eligibility-panel.tsx
packages/contracts/src/modules/v1/delivery-receipts/*
packages/contracts/src/modules/v1/inspection-and-acceptance-reports/*
apps/backend/src/modules/v1/procurement-ops/delivery-receipts/*
apps/backend/src/modules/v1/gam-documents/inspection-and-acceptance-reports/*
packages/db/src/migrations/{timestamp}_enhance_delivery_acceptance_matching.sql
```

**Acceptance criteria:**

1. Delivery receipt links to PO line items.
2. Inspection officer records accepted/rejected quantity, condition, and recommendation.
3. Accepted quantities and amounts become eligible for AP/DV matching.
4. Asset acquisition can be created from accepted PPE deliveries.

### FMS-TKT-017: Supply Stocking Persistence and Replenishment Workflow

**Status:** Placeholder/mock. Current page uses empty mock data.

**Mapped user stories:** `FMS-ASSET-003`, `FMS-ASSET-004`, `FMS-GAM-002`

**Suggested route:**

- Enhance `/supply/supply-stocking`

**Suggested structure:**

```txt
apps/web/features/supply-stocking/api/use-supply-stocking.ts
apps/web/features/supply-stocking/components/supply-stocking-workbench.tsx
apps/web/features/supply-stocking/components/replenishment-form.tsx
apps/web/features/supply-stocking/components/stock-movement-ledger.tsx
packages/contracts/src/modules/v1/supply-stocking/...
apps/backend/src/modules/v1/supply-stocking/...
packages/db/src/migrations/{timestamp}_add_supply_stocking_tables.sql
```

**Data model suggestion:**

- `stocking_batches`
- `stock_movements`
- `replenishment_requests`
- `stocking_receipts`

**Acceptance criteria:**

1. Stocking records persist after refresh.
2. Replenishment request links to item catalog, warehouse, fund, and source document.
3. Stock movement ledger updates running quantity and value.
4. RSMI and inventory count reports reconcile to stock movements.

### FMS-TKT-018: Asset-to-Accounting Reconciliation and PPE Subsidiary Ledger

**Status:** Partial. Asset modules exist, but accounting reconciliation and PPE subsidiary ledger linkage need implementation.

**Mapped user stories:** `FMS-ASSET-001`, `FMS-ASSET-009`, `FMS-ASSET-010`, `FMS-GAM-003`

**Suggested routes:**

- `/accounting/property-reconciliation`
- Enhance `/asset/asset-lifecycle`

**Suggested structure:**

```txt
apps/web/app/(site)/accounting/property-reconciliation/page.tsx
apps/web/features/assets/components/property-reconciliation-workbench.tsx
apps/web/features/assets/components/ppe-subsidiary-ledger.tsx
packages/contracts/src/modules/v1/property-reconciliation/...
apps/backend/src/modules/v1/property-reconciliation/...
packages/db/src/migrations/{timestamp}_add_property_accounting_reconciliation.sql
```

**Data model suggestion:**

- `ppe_subsidiary_ledger_entries`
- `asset_accounting_mappings`
- `asset_reconciliation_sessions`
- `asset_reconciliation_items`

**Acceptance criteria:**

1. PPE acquisitions can be matched to accounting entries and property records.
2. Depreciation updates accounting-facing accumulated depreciation and book value.
3. Reconciliation flags asset records without accounting entry and accounting entries without property record.
4. PPELC and asset audit trail can drill down to linked accounting source.

### FMS-TKT-019: Cash Advance and Audit Exception Reporting Pack

**Status:** Missing report pack.

**Mapped user stories:** `FMS-CA-007`, `FMS-RPT-004`, `FMS-GAM-006`, `FMS-WF-006`

**Suggested routes:**

- `/reports/cash-advance-aging`
- `/reports/audit-exceptions`

**Suggested structure:**

```txt
apps/web/app/(site)/reports/cash-advance-aging/page.tsx
apps/web/app/(site)/reports/audit-exceptions/page.tsx
apps/web/features/reporting/components/cash-advance-aging-report.tsx
apps/web/features/reporting/components/audit-exceptions-report.tsx
packages/contracts/src/modules/v1/audit-exception-reports/...
apps/backend/src/modules/v1/audit-exception-reports/...
```

**Acceptance criteria:**

1. Cash advance aging report groups records by accountable officer, due date, status, and days outstanding.
2. Audit exception report includes returned, rejected, reversed, cancelled, overdue, over-budget, unmatched, and unresolved items.
3. Each report line links to source transaction and workflow history.
4. Export actions are logged.

### FMS-TKT-020: Data Migration, Import/Export, Backup, Restore, and Integration Evidence Workbench

**Status:** Partial. Integration capabilities exist, but operational data-migration and recovery evidence workflows are not complete.

**Mapped user stories:** `FMS-INT-001` to `FMS-INT-007`

**Suggested route:**

- `/superadmin/data-operations`

**Suggested structure:**

```txt
apps/web/app/(site)/superadmin/data-operations/page.tsx
apps/web/features/data-operations/api/use-data-operations.ts
apps/web/features/data-operations/components/import-template-workbench.tsx
apps/web/features/data-operations/components/migration-run-workbench.tsx
apps/web/features/data-operations/components/backup-restore-workbench.tsx
packages/contracts/src/modules/v1/data-operations/...
apps/backend/src/modules/v1/data-operations/...
packages/db/src/migrations/{timestamp}_add_data_operations_tables.sql
```

**Data model suggestion:**

- `data_import_templates`
- `data_import_runs`
- `data_import_errors`
- `migration_reconciliation_runs`
- `backup_jobs`
- `restore_tests`
- `integration_connection_tests`

**Acceptance criteria:**

1. Admin can download import templates for chart of accounts, funds, offices, suppliers, payees, opening balances, cash advances, and property records.
2. Import runs validate required fields and show error rows.
3. Migration reconciliation can be marked as signed off.
4. Backup jobs and restore tests record status, timestamp, location, dataset, result, and operator.
5. Import, export, backup, restore, and integration tests appear in audit logs.

## 5. Suggested Navigation Additions

### LGU FMS

Add these to the LGU FMS hub:

```txt
/lgu/fms/budget-authorization-review
/lgu/fms/budget-control-registry
/lgu/fms/obligation-requests
```

### Accounting

Add these to Accounting workspace:

```txt
/accounting/disbursement-vouchers
/accounting/cash-advances
/accounting/responsibility-accounting
/accounting/financial-statements
/accounting/chart-of-accounts/mapping
/accounting/procurement-traceability
/accounting/property-reconciliation
```

### Treasury

Add treasury sub-route:

```txt
/accounting/treasury/cash-program
```

### Reports

Add reports:

```txt
/reports/cash-advance-aging
/reports/audit-exceptions
```

### Superadmin

Add admin operations:

```txt
/superadmin/data-operations
```

## 6. Suggested Implementation Order

1. `FMS-TKT-002` Budget Authorization and Review
2. `FMS-TKT-003` Budget Control Registry
3. `FMS-TKT-014` Obligation Request Controls
4. `FMS-TKT-004` Disbursement Voucher and Payment Management
5. `FMS-TKT-005` Cash Advance and Liquidation
6. `FMS-TKT-006` Treasury Cash Program and Check Register
7. `FMS-TKT-010` AP Persistence and Matching
8. `FMS-TKT-011` AR Persistence and Aging
9. `FMS-TKT-007` Responsibility Accounting
10. `FMS-TKT-008` Financial Statement Report Pack
11. `FMS-TKT-013` Procurement-to-Payment Traceability
12. `FMS-TKT-017` Supply Stocking Persistence
13. `FMS-TKT-018` Asset-to-Accounting Reconciliation
14. `FMS-TKT-020` Data Operations

