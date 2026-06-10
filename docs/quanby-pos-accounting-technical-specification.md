# Quanby POS + Accounting Technical Specification

Prepared for Quanby

## 1. Document Purpose

This technical specification defines the implementation structure for the Quanby BIR-compliant POS + Accounting Management System. It is based on the approved flow:

```mermaid
flowchart TD
    A["Login as Super Administrator"] --> B["Open Quanby POS + Accounting"]
    B --> C["Setup"]
    C --> C1["Company Profile"]
    C --> C2["Chart of Accounts"]
    C --> C3["Tax Configuration"]
    C --> C4["Branch Setup"]
    C --> C5["POS Terminals"]
    C --> C6["Products & Services"]
    C --> C7["Customers"]

    C7 --> D["Sales"]
    D --> D1["Create Sales Invoice / OR"]
    D1 --> D2["Select Customer, Branch, Terminal"]
    D2 --> D3["Add Line Items"]
    D3 --> D4["Set Qty, Price, Discount, Tax Code, Account"]
    D4 --> D5["Review Live Totals and Receipt Preview"]
    D5 --> D6["Customize Invoice Template if needed"]
    D6 --> D7["Save / Post Sale"]

    D7 --> E["Payments"]
    E --> E1["Record Cash, Card, E-Wallet, Bank, or Credit Sale"]
    E1 --> E2["Print / Review Receipt"]

    D7 --> F["Accounting Engine"]
    F --> F1["Auto-generate Journal Entry"]
    F1 --> F2["Post to General Journal"]
    F2 --> F3["Update General Ledger"]
    F3 --> F4["Generate Trial Balance"]
    F4 --> F5["Generate Financial Statements"]

    D7 --> G["BIR Reports"]
    G --> G1["X Reading"]
    G --> G2["Z Reading"]
    G --> G3["Daily Sales Report"]
    G --> G4["VAT / Discount / Void / Refund Reports"]

    D7 --> H["Audit & Compliance"]
    H --> H1["Audit Trail"]
    H --> H2["Activity Logs"]
    H --> H3["Backup & Disaster Recovery"]
```

The document is intended for developers, QA, project managers, and implementation reviewers. It complements the TOR and user stories by specifying architecture, data design, API contracts, frontend behavior, posting rules, report generation, audit, backup, and testing requirements.

## 2. Related Documents

| Document | Path | Purpose |
|---|---|---|
| Quanby TOR | `docs/quanby-bir-pos-accounting-tor.md` | Business, compliance, module scope, BIR matrix, reports, ERD, tickets |
| Quanby user stories | `docs/quanby-pos-accounting-user-stories.md` | User stories based on the POS + accounting flow |
| Project-board user stories | `docs/quanby-pos-accounting-complete-user-stories-project-board.md` | 158 board-ready user stories with status and assignee columns |
| Google Docs-compatible project board | `outputs/quanby-pos-accounting-complete-user-stories-project-board.google-docs.docx` | Importable DOCX for project management planning |

## 3. Product Scope

Quanby is a cloud-based POS + Accounting system for Philippine businesses that require BIR-oriented controls, receipt/invoice sequencing, X/Z readings, VAT and discount reporting, journal automation, books of accounts, financial statements, audit logs, and backup evidence.

Version 1 uses a single operational role:

| Role | Access Rule |
|---|---|
| Super Administrator | Can access all Quanby POS + Accounting setup, sales, accounting, reports, audit, backup, and direct URL pages. |

Multi-role permissions may be added later, but the current technical implementation must not block the Super Administrator from any page in sidebar, dashboard, search, or direct route access.

## 4. Technology Stack

| Layer | Technology | Notes |
|---|---|---|
| Web frontend | Next.js App Router, React, TypeScript | Primary Quanby UI |
| UI styling | Tailwind CSS, local UI components | Sidebar, workbench pages, forms, previews |
| API/backend | NestJS / Next.js API proxy where applicable | Versioned `/api/v1` contract |
| Database | PostgreSQL, Supabase-compatible | Drizzle ORM schema and migrations |
| ORM | Drizzle ORM | Strongly typed schema and relations |
| Auth | Better Auth | Current app auth/session pattern |
| Validation | Zod contracts where applicable | Shared frontend/backend validation |
| Package manager | pnpm + Turborepo | Monorepo commands and filtered builds |
| Test automation | Playwright for web E2E, TypeScript build/typecheck | Quanby flow regression coverage |

## 5. Repository Areas

| Area | Path | Responsibility |
|---|---|---|
| Web app | `apps/web` | Next.js routes, sidebar, Quanby accounting pages, forms, invoice editor |
| Backend API | `apps/backend` | Versioned modules, services, controllers, E2E tests |
| Database package | `packages/db` | Drizzle schema, seed, migrations, database client |
| Contracts | `packages/contracts` | Shared schemas/contracts |
| Documentation | `docs` | TOR, user stories, technical specs |
| Document outputs | `outputs` | DOCX/Google Docs-ready outputs |

## 6. Application Architecture

```mermaid
flowchart LR
    Browser["Browser / Next.js UI"] --> WebRoutes["Next.js App Routes"]
    WebRoutes --> Workbench["Quanby Module Workbench"]
    WebRoutes --> InvoiceEditor["Sales Invoice / OR Editor"]
    Workbench --> LocalStore["Versioned Local Workspace Store"]
    InvoiceEditor --> LocalStore
    WebRoutes --> ApiProxy["Next.js API Proxy"]
    ApiProxy --> Backend["NestJS API"]
    Backend --> Services["Domain Services"]
    Services --> Drizzle["Drizzle ORM"]
    Drizzle --> Postgres["PostgreSQL / Supabase"]
    Services --> Audit["Audit Trail Writer"]
    Services --> Reports["Report Generator"]
```

Implementation principle:

1. Current UI can run with seeded frontend/local workspace data.
2. Backend/API and PostgreSQL schema must be designed so local records can later migrate cleanly to database persistence.
3. Posted transactional records must be immutable except through void, refund, return, reversal, or adjustment workflows.
4. Audit logging must be append-only.

## 7. Navigation and Route Structure

The sidebar must use grouped navigation. Parent groups are collapsible. Counts must not appear in the sidebar.

| Group | Routes |
|---|---|
| Setup | `/accounting/company-profile`, `/accounting/chart-of-accounts`, `/accounting/tax-configuration`, `/accounting/branch-setup`, `/accounting/pos-terminals`, `/accounting/products-services`, `/accounting/customers` |
| Sales | `/accounting/sales-invoice-official-receipt`, `/accounting/discounts`, `/accounting/payments`, `/accounting/void-transactions`, `/accounting/refund-transactions`, `/accounting/sales-return` |
| Books | `/accounting/accounting-engine`, `/accounting/general-journal`, `/accounting/general-ledger`, `/accounting/trial-balance`, `/accounting/financial-statements` |
| BIR Reports | `/accounting/x-reading`, `/accounting/z-reading`, `/accounting/bir-reports` |
| Audit & Compliance | `/accounting/audit-trail`, `/accounting/backup-disaster-recovery` |

Breadcrumb format:

```text
Accounting > Setup > Company Profile
Accounting > Sales > Sales Invoice / Official Receipt
Accounting > Books > General Journal
Accounting > BIR Reports > Z Reading
Accounting > Audit & Compliance > Backup & Disaster Recovery
```

Route conflict rule:

| Route | Required Behavior |
|---|---|
| `/accounting/chart-of-accounts` | Must display Quanby Chart of Accounts, not old FMIS page |
| `/accounting/general-journal` | Must display Quanby General Journal, not old FMIS page |
| `/accounting/general-ledger` | Must display Quanby General Ledger, not old FMIS page |

## 8. Module Registry Model

The frontend should use a data-driven module registry.

```ts
type QuanbyModule = {
  slug: string
  group: "Setup" | "Sales" | "Books" | "BIR Reports" | "Audit & Compliance"
  title: string
  description: string
  formVariant?: "generic" | "salesInvoice"
  statusTabs: string[]
  columns: QuanbyColumn[]
  formFields: QuanbyFormField[]
  metrics: QuanbyMetric[]
  previewSections: QuanbyPreviewSection[]
  defaultRows: QuanbyRecord[]
}
```

Required status tabs:

| Group | Tabs |
|---|---|
| Setup | Draft, Active, For Review, Archived |
| Sales | Draft, Posted, Paid, Voided, Refunded |
| Books | Queued, Posted, Reviewed, Closed |
| BIR Reports | Generated, Reviewed, Filed, Exported |
| Audit & Compliance | Scheduled, Completed, Failed, Reviewed |

Versioned local storage keys must be used so stale generic rows do not reappear.

```text
quanby:v2:accounting:<module-slug>:rows
quanby:v2:accounting:sales-invoice-official-receipt:template
```

## 9. Core Data Entities

```mermaid
erDiagram
    companies ||--o{ branches : owns
    branches ||--o{ pos_terminals : has
    pos_terminals ||--o{ receipt_sequences : controls
    companies ||--o{ chart_of_accounts : defines
    companies ||--o{ tax_configurations : defines
    companies ||--o{ products_services : sells
    companies ||--o{ customers : serves
    customers ||--o{ sales_invoices : receives
    branches ||--o{ sales_invoices : issues
    pos_terminals ||--o{ sales_invoices : issues
    sales_invoices ||--o{ sales_invoice_lines : contains
    sales_invoices ||--o{ sales_payments : paid_by
    sales_invoices ||--o{ sales_discounts : discounted_by
    sales_invoices ||--o{ void_transactions : voided_by
    sales_invoices ||--o{ refund_transactions : refunded_by
    sales_invoices ||--o{ sales_returns : returned_by
    sales_invoices ||--o{ journal_entries : posts
    journal_entries ||--o{ journal_entry_lines : contains
    chart_of_accounts ||--o{ journal_entry_lines : used_by
    journal_entries ||--o{ general_ledger_postings : creates
    pos_terminals ||--o{ x_readings : generates
    pos_terminals ||--o{ z_readings : closes
    companies ||--o{ bir_report_runs : generates
    companies ||--o{ audit_logs : records
    companies ||--o{ backup_jobs : protects
```

## 10. Database Tables

| Table | Purpose | Key Fields |
|---|---|---|
| `companies` | Taxpayer/company profile | id, registered_name, trade_name, tin, rdo, business_style, address, ptu_no, software_name, software_version, status |
| `branches` | Branch registry | id, company_id, branch_code, branch_name, rdo, address, ptu_no, branch_type, status |
| `pos_terminals` | Registered POS devices | id, branch_id, terminal_no, min, serial_no, software_version, online_status, status |
| `receipt_sequences` | Sequential OR/SI control | id, terminal_id, document_type, prefix, current_no, next_no, reset_counter, status |
| `chart_of_accounts` | Posting account master | id, company_id, account_code, account_name, class, normal_balance, posting_use, tax_mapping, is_active |
| `tax_configurations` | VAT/tax rules | id, company_id, tax_code, rate, treatment, effective_date, output_vat_account_id, discount_vat_rule, status |
| `products_services` | Sellable catalog | id, company_id, sku, barcode, name, type, unit_price, tax_code_id, sales_account_id, status |
| `customers` | Customer master | id, company_id, customer_no, name, tin, address, customer_type, credit_limit, ar_status |
| `sales_invoices` | SI/OR header | id, company_id, branch_id, terminal_id, customer_id, document_type, document_no, invoice_date, due_date, gross_amount, discount_amount, vat_amount, net_amount, status |
| `sales_invoice_lines` | SI/OR lines | id, invoice_id, product_service_id, sku, description, quantity, unit_price, discount_amount, tax_code_id, account_id, line_total |
| `sales_payments` | Payment records | id, invoice_id, payment_no, method, reference_no, amount, change_amount, cashier_id, reconciliation_status |
| `sales_discounts` | Discount evidence | id, invoice_id, discount_type, beneficiary_name, beneficiary_id_no, gross_base, vat_adjustment, discount_amount, approval_status |
| `void_transactions` | Voided sales | id, invoice_id, void_no, reason, approver_id, reversal_journal_entry_id, status |
| `refund_transactions` | Refunds | id, invoice_id, refund_no, tender_method, gross_refund, vat_reversal, approver_id, status |
| `sales_returns` | Returned items/services | id, invoice_id, return_no, item_id, quantity, reason, adjustment_amount, refund_id, status |
| `journal_entries` | General journal headers | id, company_id, entry_no, entry_date, source_type, source_id, debit_total, credit_total, status |
| `journal_entry_lines` | Journal debit/credit lines | id, journal_entry_id, account_id, debit, credit, description |
| `general_ledger_postings` | Ledger postings | id, account_id, journal_entry_line_id, posting_date, debit, credit, running_balance |
| `trial_balance_runs` | TB snapshots | id, company_id, period_start, period_end, debit_total, credit_total, variance, generated_by, status |
| `financial_statement_runs` | Statement outputs | id, company_id, statement_type, period_start, period_end, source_trial_balance_id, amount_summary_json, status |
| `x_readings` | Shift reading | id, terminal_id, shift_no, cashier_id, opening_cash, cash_sales, non_cash_sales, voids, refunds, accountability_status |
| `z_readings` | End-of-day reading | id, terminal_id, business_date, z_no, receipt_from, receipt_to, vat_sales, exempt_sales, discounts, voids, refunds, reset_counter |
| `bir_report_runs` | Compliance report runs | id, company_id, report_type, period_start, period_end, branch_id, terminal_id, totals_json, output_status |
| `audit_logs` | Append-only audit trail | id, user_id, role, module, record_id, action, old_value_json, new_value_json, ip_address, terminal_id, severity, created_at |
| `activity_logs` | User/session activity | id, user_id, event_type, module, route, metadata_json, created_at |
| `backup_jobs` | Backup evidence | id, job_no, backup_type, storage_target, rpo, rto, started_at, completed_at, restore_result, status |
| `disaster_recovery_tests` | DR test evidence | id, test_no, scenario, rpo_result, rto_result, started_at, completed_at, reviewer, status |

All tables must include `created_at`, `updated_at`, and relevant `created_by` / `updated_by` fields unless the table is intentionally append-only.

## 11. API Design

API base:

```text
/api/v1
```

Standard response shape:

```json
{
  "data": {},
  "meta": {
    "requestId": "req_123",
    "timestamp": "2026-06-10T00:00:00.000Z"
  }
}
```

Standard error shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A readable validation message.",
    "details": {}
  }
}
```

## 12. API Endpoints

| Module | Method | Endpoint | Purpose |
|---|---:|---|---|
| Company Profile | GET | `/api/v1/company-profile` | Read company profile |
| Company Profile | POST | `/api/v1/company-profile` | Create company profile |
| Company Profile | PATCH | `/api/v1/company-profile/:id` | Update company profile |
| Chart of Accounts | GET | `/api/v1/chart-of-accounts` | List accounts |
| Chart of Accounts | POST | `/api/v1/chart-of-accounts` | Create account |
| Chart of Accounts | PATCH | `/api/v1/chart-of-accounts/:id` | Update account |
| Tax Configuration | GET | `/api/v1/tax-configurations` | List tax rules |
| Tax Configuration | POST | `/api/v1/tax-configurations` | Create tax rule |
| Branch Setup | GET | `/api/v1/branches` | List branches |
| Branch Setup | POST | `/api/v1/branches` | Create branch |
| POS Terminals | GET | `/api/v1/pos-terminals` | List terminals |
| POS Terminals | POST | `/api/v1/pos-terminals` | Register terminal |
| Products & Services | GET | `/api/v1/products-services` | List catalog items |
| Products & Services | POST | `/api/v1/products-services` | Create catalog item |
| Customers | GET | `/api/v1/customers` | List customers |
| Customers | POST | `/api/v1/customers` | Create customer |
| Sales Invoice / OR | GET | `/api/v1/sales-invoices` | List invoices |
| Sales Invoice / OR | POST | `/api/v1/sales-invoices` | Save draft invoice |
| Sales Invoice / OR | POST | `/api/v1/sales-invoices/:id/post` | Post invoice and assign sequence |
| Sales Invoice / OR | GET | `/api/v1/sales-invoices/:id/preview` | Build print preview |
| Payments | POST | `/api/v1/sales-invoices/:id/payments` | Record payment |
| Discounts | POST | `/api/v1/sales-invoices/:id/discounts` | Record discount |
| Void Transactions | POST | `/api/v1/voids` | Create void request |
| Void Transactions | POST | `/api/v1/voids/:id/approve` | Approve void and reverse JE |
| Refund Transactions | POST | `/api/v1/refunds` | Create refund |
| Sales Return | POST | `/api/v1/sales-returns` | Create sales return |
| X Reading | POST | `/api/v1/x-readings` | Generate shift reading |
| Z Reading | POST | `/api/v1/z-readings` | Generate end-of-day reading |
| Accounting Engine | POST | `/api/v1/accounting/post` | Generate and post journal entries |
| General Journal | GET | `/api/v1/general-journal` | List journal entries |
| General Ledger | GET | `/api/v1/general-ledger` | List ledger postings |
| Trial Balance | POST | `/api/v1/trial-balance/runs` | Generate TB |
| Financial Statements | POST | `/api/v1/financial-statements/runs` | Generate statements |
| BIR Reports | POST | `/api/v1/bir-reports/runs` | Generate BIR report |
| Audit Trail | GET | `/api/v1/audit-logs` | Search audit trail |
| Activity Logs | GET | `/api/v1/activity-logs` | Search activity logs |
| Backup & DR | GET | `/api/v1/backups` | List backup jobs |
| Backup & DR | POST | `/api/v1/backups` | Record backup job |
| Backup & DR | POST | `/api/v1/disaster-recovery-tests` | Record DR test |

## 13. Sales Invoice / OR Editor Specification

The Sales Invoice / Official Receipt page must use a dedicated editor instead of a generic two-column form.

Header fields:

| Field | Type | Required | Notes |
|---|---|---:|---|
| documentType | select | Yes | Sales Invoice, Official Receipt, SI / OR |
| documentNo | text | On post | Assigned from terminal sequence |
| customerId | select | Yes | Walk-in or registered customer |
| branchId | select | Yes | Active branch only |
| terminalId | select | Yes | Active terminal only |
| invoiceDate | date | Yes | Business date |
| dueDate | date | Conditional | Required for credit sale |
| tenderType | select | Yes | Cash, Card, E-Wallet, Bank, Credit |
| status | select | Yes | Draft, Posted, Paid, Voided, Refunded |

Line fields:

| Field | Type | Required | Rule |
|---|---|---:|---|
| productServiceId | select | Yes | Active product/service only |
| sku | text | No | Auto-filled from product/service |
| description | text | Yes | Editable |
| quantity | number | Yes | Must be greater than 0 |
| unitPrice | money | Yes | Must be 0 or greater |
| discountAmount | money | No | Cannot exceed gross line amount |
| taxCodeId | select | Yes | Active tax code |
| accountId | select | Yes | Active sales account |
| lineTotal | computed | Yes | quantity * unitPrice - discount + VAT rule impact |

Template settings:

| Setting | Type | Default |
|---|---|---|
| showSku | boolean | true |
| showDescription | boolean | true |
| showAccount | boolean | false |
| showTaxCode | boolean | true |
| showDiscount | boolean | true |
| documentLabel | select | SI / OR |
| headerText | text | Company profile header |
| footerText | text | Thank you / BIR footer |
| showSoftwareVersion | boolean | true |
| showOnlineOffline | boolean | true |
| showPtuDetails | boolean | true |

Computed totals:

```ts
grossAmount = sum(quantity * unitPrice)
discountAmount = sum(line.discountAmount)
vatAmount = sum(line VAT based on tax rule)
netAmount = grossAmount - discountAmount + vatAmountAdjustment
changeAmount = max(amountPaid - netAmount, 0)
arBalance = creditSale ? netAmount - amountPaid : 0
```

## 14. Accounting Posting Rules

| Scenario | Debit | Credit | Trigger |
|---|---|---|---|
| Cash sale | Cash / Bank / Tender Clearing | Sales, Output VAT | Posted paid sale |
| Credit sale | Accounts Receivable | Sales, Output VAT | Posted credit sale |
| Collection of receivable | Cash / Bank | Accounts Receivable | Payment against AR |
| Refund | Sales Returns, Output VAT | Cash / Bank | Approved refund |
| Void | Reverse original debit lines | Reverse original credit lines | Approved void |
| Discount | Sales Discounts / statutory discount account | Cash or AR impact as configured | Discounted sale posting |

Journal validation:

1. Every journal entry must balance.
2. Every line must reference an active posting account.
3. Posted journal entries are immutable.
4. Voids and refunds create new reversal entries; they do not edit the original journal.
5. Source document reference is required for every automated journal.

## 15. Receipt Sequencing

Receipt and invoice numbering must be transaction-safe.

Required behavior:

1. Sequence is scoped by terminal and document type.
2. Drafts do not consume official numbers unless configured otherwise.
3. Posting consumes the next number.
4. A consumed number cannot be reused.
5. Voids preserve the original number.
6. Gaps require exception/audit evidence.

Suggested server-side transaction:

```sql
BEGIN;
SELECT * FROM receipt_sequences
WHERE terminal_id = $1 AND document_type = $2
FOR UPDATE;
UPDATE receipt_sequences
SET current_no = next_no,
    next_no = next_no + 1,
    updated_at = now()
WHERE id = $sequence_id;
INSERT INTO sales_invoices (... document_no ...)
VALUES (... $assigned_no ...);
COMMIT;
```

## 16. BIR Report Specifications

| Report | Source | Required Filters | Required Columns |
|---|---|---|---|
| X Reading | sales, payments, voids, refunds, shift | date, branch, terminal, cashier | shift no, opening cash, cash sales, non-cash sales, voids, refunds, expected cash, actual cash, variance |
| Z Reading | sales, payments, voids, refunds, terminal day close | business date, branch, terminal | z no, receipt range, gross sales, VATable sales, exempt sales, output VAT, discounts, voids, refunds, reset counter |
| Daily Sales Report | posted invoices | date, branch, terminal | OR/SI no, customer, gross, discount, VAT, net, tender, status |
| VAT Report | invoice lines and tax rules | period, branch, tax code | VATable sales, exempt sales, zero-rated sales, output VAT |
| Discount Report | discounts | period, branch, discount type | OR/SI no, beneficiary, ID no, gross, VAT adjustment, discount amount |
| Void Report | void transactions | period, branch, terminal | void no, original OR/SI, reason, approver, reversal JE, status |
| Refund Report | refund transactions | period, branch, terminal | refund no, original OR/SI, tender, gross refund, VAT reversal, approver, status |
| Sales Summary | posted invoices and payments | period, branch, terminal | gross, discount, VAT, net, tender breakdown, voids, refunds |

## 17. Audit Trail Requirements

Audit logs must be append-only.

Required fields:

| Field | Description |
|---|---|
| timestamp | Server timestamp |
| userId | Acting user |
| userName | Display name at time of action |
| role | Super Administrator for current version |
| module | Source module |
| recordId | Affected record |
| action | create, update, post, approve, void, refund, export, login, failed-access |
| oldValue | JSON before sensitive change |
| newValue | JSON after sensitive change |
| ipAddress | Request IP |
| terminalId | POS terminal where applicable |
| severity | info, warning, critical |

Events requiring audit:

1. Login and logout.
2. Failed login and failed direct-route access.
3. Company, branch, terminal, tax, account, product, and customer changes.
4. Sales invoice creation, edit, post, print, export.
5. Payment creation and reconciliation.
6. Discount application.
7. Void, refund, return, and adjustment.
8. Journal generation and posting.
9. Report generation/export.
10. Backup, restore, and DR test.

## 18. Backup and Disaster Recovery

| Requirement | Technical Rule |
|---|---|
| Backup frequency | Daily incremental and weekly full backup |
| Backup metadata | job no, type, storage target, checksum, started/completed timestamps, status |
| RPO | Configurable target, default 24 hours |
| RTO | Configurable target, default 4 hours |
| Restore testing | At least quarterly test record |
| Failed backups | Must create failed status and visible compliance item |
| Audit | Backup and restore activities must write audit logs |

## 19. Frontend Requirements

Global requirements:

1. Sidebar uses main groups and collapsible subitems.
2. Sidebar must not show module counts.
3. Breadcrumbs display group and page.
4. All Quanby pages load for Super Administrator.
5. No visible generic labels such as `FINANCIAL MANAGEMENT INFORMATION SYSTEM`, `gam_page_collections`, `Restore TOR Samples`, or stale placeholder rows.
6. Generic module pages use page-specific columns, forms, metrics, preview sections, and seeded data.
7. Sales Invoice / OR uses the dedicated invoice editor.
8. Forms use grouped sections rather than one long flat generic form.
9. Search works against page-specific fields.
10. Status tabs filter the current module rows.

## 20. Validation Rules

| Area | Rule |
|---|---|
| Company | TIN, RDO, registered name, address, PTU/accreditation details required before production posting |
| COA | Account code unique; posting account required for sales, VAT, AR, cash, discounts, returns |
| Tax | Tax code unique by effective date; output VAT account required for VATable rules |
| Branch | Branch code unique; active branch required for terminal and sales |
| Terminal | Terminal no unique by branch; sequence required before posting |
| Product/Service | Active tax code and sales account required before use in invoice line |
| Customer | Credit sale requires registered customer or approved customer record |
| Invoice | Must have customer, branch, terminal, at least one line, valid totals |
| Payment | Amount must be greater than 0; cash overpayment creates change; credit sale creates AR balance |
| Void | Original posted invoice, reason, approver, and reversal entry required |
| Refund | Cannot exceed refundable paid amount |
| Journal | Debit total must equal credit total |
| Report | Generated report must store filters, generated by, generated at, and source period |

## 21. Security Requirements

Current version:

1. Super Administrator has full access.
2. Session must be required for protected pages.
3. Direct URL access must succeed for Super Administrator and be logged.
4. Sensitive actions require audit entries.
5. Exports must be logged.

Future-ready design:

1. Add role/capability mapping without changing module routing.
2. Add branch and terminal scoping.
3. Add approval requirements for voids/refunds if business owner later requests separation of duties.

## 22. E2E Test Coverage

Required Playwright tests:

| Test | Expected Result |
|---|---|
| Super Administrator dashboard | Dashboard opens and shows Quanby accounting access |
| Sidebar groups | Setup, Sales, Books, BIR Reports, Audit & Compliance are visible and collapsible |
| Direct routes | All Quanby routes load without panic or access denial |
| Company Profile | Page shows specific columns and seeded data |
| Chart of Accounts | Route displays Quanby COA page |
| Sales Invoice editor | Add invoice opens dedicated Xero-style editor |
| Invoice line totals | Qty, price, discount, tax changes update totals |
| Invoice preview | Template toggles update preview |
| Save invoice | Saved invoice appears in table with computed totals |
| Payments page | Payment records show tender-specific fields |
| General Journal | Route displays Quanby General Journal page |
| General Ledger | Route displays Quanby General Ledger page |
| BIR reports | Report page shows X/Z, daily sales, VAT/discount/void/refund outputs |
| Audit Trail | Audit page has date/user/module/action/value columns |
| Backup & DR | Backup page shows RPO/RTO, backup status, restore result |
| Text cleanup | No visible HSI, FMIS, `gam_page_collections`, or failed persistence message on Quanby pages |

Build checks:

```bash
pnpm --filter @repo/contracts build
pnpm --filter @repo/web typecheck
pnpm --filter @repo/web build
pnpm --filter @repo/web test:e2e
```

## 23. Implementation Milestones

| Milestone | Output |
|---|---|
| M1 Setup shell | Sidebar, breadcrumbs, one-role access, module registry |
| M2 Seeded module pages | All Setup, Sales, Books, Reports, Audit pages show detailed data |
| M3 Sales Invoice editor | Xero-style invoice form, line items, totals, preview, template settings |
| M4 Posting engine | Journal generation, GL posting, trial balance linkage |
| M5 BIR reports | X/Z, daily sales, VAT, discount, void, refund, sales summary |
| M6 Audit and backup | Audit logs, activity logs, backup/DR evidence |
| M7 Database persistence | PostgreSQL schema, migrations, services, API endpoints |
| M8 E2E coverage | Full flow tests and regression checks |

## 24. Open Implementation Notes

1. Current sample/demo persistence may remain frontend-local until database persistence is scheduled.
2. Database schema should not be migrated casually during UI-only passes.
3. Receipt sequence locking must be implemented server-side before production posting.
4. BIR accreditation output should be validated with the taxpayer's BIR RDO and tax adviser before live filing or accreditation submission.
5. Payment gateway, bank feed, and formal eSales filing integrations are out of scope unless separately approved.

