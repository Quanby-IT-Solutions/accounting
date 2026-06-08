# Quanby BIR-Compliant POS + Accounting Management System

## 1. Executive Summary
Quanby is a cloud-based POS and accounting management system for Philippine businesses that need BIR-compliant receipting, sales reporting, books of accounts, financial statements, audit trails, backup controls, and disaster recovery evidence. The product is similar in operating scope to Xero or QuickBooks, but its transaction flow is designed around Philippine POS accreditation expectations: official receipt or sales invoice generation, sequential numbering, X/Z readings, discount reports, VAT reports, void/refund controls, software name/version visibility, terminal online/offline state, immutable audit trail, and recoverable records.

References considered for compliance framing include BIR POS/CRM accreditation and post-evaluation issuances such as RMO 24-2023, RMO 15-2018, RMC 69-2020, BIR eSales reporting instructions, and the operational checklist items supplied by the project owner. Final legal interpretation and accreditation submission must be validated with the taxpayer's BIR RDO and accredited tax adviser.

## 2. Project Objectives
| Objective | Implementation Outcome |
| --- | --- |
| Whitelabel the product as Quanby | Software name/version visible on login, home, reports, receipt printouts, and audit exports |
| Provide Xero-like setup-to-reporting flow | Sidebar and modules follow Setup, Sales, Books, Reports, Audit and Compliance |
| Support BIR POS requirements | Sequential OR/SI, X Reading, Z Reading, discount, VAT, void, refund, and sales reports |
| Automate accounting | POS transactions create balanced journal entries and update ledgers |
| Preserve auditability | Every sensitive event records date/time, user, module, action, old values, new values, IP, and terminal |
| Support cloud operations | Backup jobs, restore tests, DR plan, online/offline terminal indicator |

## 3. Scope of Work
In scope: company setup, branches, POS terminals, users and roles, chart of accounts, tax configuration, products/services, customers, sales invoice/official receipt, payments, discounts, voids, refunds, returns, X Reading, Z Reading, accounting engine, general journal, general ledger, trial balance, financial statements, BIR reports, audit trail, backup, and disaster recovery.

Out of scope unless separately contracted: BIR production API filing, payment gateway settlement integration, inventory costing beyond POS catalog, payroll, bank feed automation, multi-country tax, and formal accreditation consulting representation.

## 4. Complete Business Process Flow
```mermaid
flowchart TD
  A["Setup: Company Profile"] --> B["Chart of Accounts"]
  A --> C["Tax Configuration"]
  A --> D["Branch Setup"]
  D --> E["POS Terminals"]
  A --> F["Products and Services"]
  A --> G["Customers"]
  A --> H["Users and Roles"]
  B --> I["Create Sales Invoice / OR"]
  C --> I
  E --> I
  F --> I
  G --> I
  H --> I
  I --> J["Apply Discounts"]
  J --> K["Post Sale"]
  K --> L["Generate BIR Sequential OR/SI"]
  L --> M["Receive Payment"]
  M --> N["Print Receipt"]
  K --> O["Auto Journal Entry"]
  O --> P["General Journal"]
  P --> Q["General Ledger"]
  Q --> R["Subsidiary Ledger"]
  R --> S["Trial Balance"]
  S --> T["Financial Statements"]
  K --> U["BIR Reports: X/Z, Daily Sales, VAT, Discounts, Voids, Refunds"]
  U --> V["Audit Trail, Backup, DR Evidence"]
```

## 5. Detailed POS + Accounting Flowchart Description
1. Setup defines taxpayer, branch, terminal, sequence, product, tax, customer, account, and user controls.
2. Cashier creates Sales Invoice/OR from active catalog items.
3. System calculates gross, statutory/promotional discounts, VATable sales, VAT-exempt sales, zero-rated sales, output VAT, net amount, and tender balance.
4. Posting assigns immutable OR/SI number from terminal sequence.
5. Payment records cash, card, e-wallet, bank, check, or credit.
6. Receipt printout displays taxpayer details, TIN, branch, MIN, PTU/accreditation references, OR/SI number, items, discounts, VAT breakdown, totals, cashier, date/time, software name/version, and online/offline indicator.
7. Accounting engine creates journal entry.
8. Books update General Journal, General Ledger, subsidiary ledger, trial balance, and statements.
9. X Reading summarizes cashier shift without reset.
10. Z Reading closes business day and records reset counter.
11. BIR reports and audit logs remain exportable by authorized roles.

## 6. Functional Requirements Per Module
| Module | Purpose | Features | Required Fields | Validation and Business Rules | Tables | API Endpoints |
| --- | --- | --- | --- | --- | --- | --- |
| System Administration | Configure global Quanby settings | Software version, online/offline policy, numbering controls | softwareName, softwareVersion, environment | Version visible on login/home/receipt/report | companies, pos_terminals, audit_logs | `/api/v1/system/settings` |
| Company Profile | Maintain taxpayer identity | TIN, RDO, COR, address, contacts | legalName, tradeName, TIN, branchCode, address | TIN unique; active company required before POS | companies | `/api/v1/company-profile` |
| Branch Management | Manage branch registry | Branch code, RDO, PTU, address | companyId, code, name, address | Branch code unique per company | branches | `/api/v1/branches` |
| POS Terminal Management | Register sales machines | MIN, serial, PTU, accreditation, online status | branchId, terminalCode, MIN | MIN unique; training mode disabled in production | pos_terminals, receipt_sequences | `/api/v1/pos-terminals` |
| User and Role Management | Control access | Role assignment, branch assignment, lockout, MFA | name, email, role | Only allowed roles: Super Administrator, Business Owner, Branch Manager, Cashier, Accountant, Auditor, IT Administrator | users, accounts, sessions, security_events | `/api/v1/users`, `/api/v1/roles` |
| Chart of Accounts | Define posting accounts | Account tree, type, normal balance | accountCode, accountName, type | Posting accounts required for sales, VAT, cash, AR, refunds | chart_of_accounts | `/api/v1/chart-of-accounts` |
| Product and Service Management | Maintain sellable catalog | SKU, barcode, price, tax, sales account | sku, name, type, unitPrice | Only active items sellable; tax/account mapping required | products_services | `/api/v1/products-services` |
| Customer Management | Maintain invoice customers | Customer no., name, TIN, address | customerNo, name | Credit sale requires customer | customers | `/api/v1/customers` |
| Tax Configuration | Configure VAT rules | VATable, VAT-exempt, zero-rated, non-VAT | code, taxType, rate | Default tax one per company; effective date required | tax_configurations | `/api/v1/tax-configurations` |
| Sales Invoice / Official Receipt | Issue BIR documents | Create sale, post, print, sequence | terminal, cashier, lines, receiptNo | Receipt number immutable after post; no reuse | sales_invoices, sales_invoice_lines, receipt_sequences | `/api/v1/sales-invoices` |
| Payments | Record tenders | Cash, card, e-wallet, bank, check, credit | invoiceId, method, amount | Paid amount cannot exceed net unless change tracked | sales_payments | `/api/v1/sales-invoices/{id}/payments` |
| Discounts | Apply discounts | SC, PWD, Solo Parent, National Athletes/Coaches, promo | type, beneficiaryName, idNo, amount | Statutory discounts require ID; VAT impact stored | sales_discounts, discount_configurations | `/api/v1/sales-invoices/{id}/discounts` |
| Void Transactions | Reverse sale | Approval, reason, reversal entry | invoiceId, reason, approver | Preserve original and reverse journal | void_transactions, journal_entries | `/api/v1/voids` |
| Refund Transactions | Refund sale | Refund doc, tender, VAT impact | invoiceId, amount, method, reason | Refund cannot exceed eligible paid amount | refund_transactions | `/api/v1/refunds` |
| Sales Return | Record returned sale | Return doc, reason, approval | invoiceId, returnAmount, reason | Must reference original OR/SI | sales_returns | `/api/v1/sales-returns` |
| End-of-Shift / X Reading | Cashier accountability | Shift totals, receipt range, tenders | shiftId, generatedBy | Does not reset terminal totals | cashier_shifts, x_readings | `/api/v1/x-readings` |
| End-of-Day / Z Reading | Daily POS close | Daily totals, reset counter | terminalId, businessDate | One Z per terminal/day; locks daily totals | z_readings | `/api/v1/z-readings` |
| Accounting Engine | Auto-post transactions | Posting templates, validation, reversals | sourceDocument, lines | Debits must equal credits | journal_entries, journal_entry_lines | `/api/v1/accounting/post` |
| General Journal | Book of original entry | Journal register, source trace | entryNo, date, lines | Posted entries immutable except reversal | journal_entries, journal_entry_lines | `/api/v1/general-journal` |
| General Ledger | Account ledger | Running balances, subsidiary detail | accountId, postingDate | Source-linked journal lines only | general_ledger_postings | `/api/v1/general-ledger` |
| Trial Balance | Validate books | Period balances | periodStart, periodEnd | Total debit must equal total credit | trial_balance_runs | `/api/v1/trial-balance` |
| Financial Statements | Generate statements | IS, BS, CF, Equity | statementType, period | Posted ledger data only | financial_statement_runs | `/api/v1/financial-statements` |
| BIR Reports | Compliance outputs | X, Z, sales, VAT, discounts, voids, refunds | reportType, period | Export must include filters and generated by | bir_report_runs | `/api/v1/bir-reports` |
| Audit Trail | Trace activity | User/action/value logs | userId, module, action, values | Immutable append-only | audit_logs, security_events | `/api/v1/audit-logs` |
| Backup and Disaster Recovery | Operational resilience | Backup job, restore test, RPO/RTO | type, status, path, checksum | Failed backup alerts IT Admin | backup_jobs, disaster_recovery_tests | `/api/v1/backups`, `/api/v1/disaster-recovery-tests` |

## 7. Data Requirements Per Module
Core data requirements are implemented in the database entity list and ERD below. Every transactional table must include created date/time and user where applicable. Every posted financial or BIR document must keep source document references and immutable document numbers.

## 8. Business Rules
| Area | Rule |
| --- | --- |
| Numbering | OR/SI numbers are sequential per terminal/document type and cannot be reused, edited, or skipped without exception log |
| Posting | Posted sales cannot be deleted; corrections use void, refund, return, or adjustment documents |
| Discounts | SC/PWD/Solo Parent/National Athletes and Coaches discounts require beneficiary details and ID number |
| VAT | Store gross sale, discount, VATable sale, VAT-exempt sale, zero-rated sale, output VAT, and net amount |
| Offline | Offline sales use offlineId and sync later without changing original local timestamp or terminal sequence |
| X Reading | Generated per cashier shift and does not reset daily totals |
| Z Reading | One terminal/day final close with reset counter |
| Audit | Sensitive events are append-only and include old/new values |
| Backup | Daily automated backups; restore test evidence recorded at least quarterly |

## 9. Accounting Posting Rules
| Transaction | Debit | Credit | Notes |
| --- | --- | --- | --- |
| Cash Sale | Cash | Sales, Output VAT | Use payment method cash/card/e-wallet/bank mapped account |
| Credit Sale | Accounts Receivable | Sales, Output VAT | Customer required |
| Collection of Receivable | Cash/Bank | Accounts Receivable | Links to original invoice |
| Refund | Sales Returns, Output VAT | Cash/Bank | VAT debit reverses output VAT |
| Void | Reverse original entry | Reverse original entry | Preserve original sale and audit trail |
| Discount | Sales Discounts or discount contra account | Cash/AR impact as configured | Store gross sale, discount, VAT impact, net receivable/payment |

## 10. BIR Compliance Matrix
| Requirement | System Feature | Module | Data Captured | Report/Output | Compliance Notes |
| --- | --- | --- | --- | --- | --- |
| OR/SI generation | Sequential document issue | Sales Invoice / OR | receiptNo, invoiceNo, MIN, cashier, totals | OR/SI printout | Immutable after post |
| Sequential numbering | Receipt sequence per terminal | POS Terminal | prefix, nextNo, endNo | Sequence register | No reuse |
| Sample printout | Receipt template | Sales Invoice / OR | taxpayer, TIN, branch, line items, VAT | Printable receipt | Include Quanby v1.0.0 |
| Void/refund/cancel/return | Controlled documents | Voids, Refunds, Returns | reason, approver, original OR/SI | Void/refund/return reports | Reverse via accounting |
| X Reading | Shift report | X Reading | shift, receipt range, totals | X Reading | No reset |
| Z Reading | Daily close/reset | Z Reading | business date, reset counter | Z Reading | One per terminal/day |
| Sales summary | Aggregated sales | BIR Reports | period, branch, terminal, totals | Sales Summary | Exportable |
| SC discount | Statutory discount report | Discounts | beneficiary, ID, amount, VAT impact | SC Discount Report | ID required |
| PWD discount | Statutory discount report | Discounts | beneficiary, ID, amount, VAT impact | PWD Discount Report | ID required |
| Solo Parent discount | Statutory discount report | Discounts | beneficiary, ID, amount | Solo Parent Report | ID required |
| National Athletes/Coaches | Statutory discount report | Discounts | beneficiary, ID, amount | Athlete/Coach Report | ID required |
| Audit trail | Append-only log | Audit Trail | date/time, user, action, old/new values | Audit Trail Report | Exportable |
| Software name/version | Branding and version fields | System Admin | softwareName, softwareVersion | Login/home/receipt/report | Quanby v1.0.0 |
| Online/offline indicator | Terminal status | POS Terminal | isOnline, lastSyncedAt | POS screen/receipt | Sync log retained |
| Operating manual | Documentation artifact | Compliance | procedure sections | Manual | Maintained per release |
| Backup procedure | Backup job log | Backup | type, status, checksum | Backup Report | Daily schedule |
| DR Plan | Restore test evidence | DR | RPO/RTO, scenario, findings | DR Test Report | Quarterly test |

## 11. User Roles and Permission Matrix
| Module | Super Admin | Owner | Branch Manager | Cashier | Accountant | Auditor | IT Admin |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Company/Profile | CRUD | CRUD | Read | - | Read | Read | Update technical |
| Branch/POS Setup | CRUD | CRUD | CRUD own branch | Read | Read | Read | CRUD |
| Users/Roles | CRUD | Approve | Request | - | - | Read | CRUD |
| COA/Tax | CRUD | Approve | Read | - | CRUD | Read | Read |
| Products/Customers | CRUD | CRUD | CRUD | Read | CRUD | Read | - |
| Sales/Payments/Discounts | CRUD | Read | Approve exceptions | Create | Read | Read | - |
| Voids/Refunds/Returns | CRUD | Approve | Approve | Request | Post/review | Read | - |
| X Reading | Read | Read | Generate/approve | Generate | Read | Read | - |
| Z Reading | Read | Read | Generate | - | Review | Read | - |
| Accounting | CRUD | Read | Read | - | CRUD | Read | - |
| BIR Reports | CRUD | Read | Generate branch | - | Generate | Read | - |
| Audit Trail | Read | Read | Read branch | - | Read | Read/export | Read |
| Backup/DR | CRUD | Read | - | - | Read | Read | CRUD |

## 12. Audit Trail Requirements
Audit logs must capture `createdAt`, `userId`, `userName`, `role`, `module`, `entityName`, `entityId`, `action`, `activity`, `oldValues`, `newValues`, `ipAddress`, `userAgent`, `terminalId`, and `branchId`. Required events include login, failed login, role changes, sequence changes, posted sale, void, refund, return, discount override, X Reading, Z Reading, journal post, report export, backup, and restore test.

## 13. Backup and Disaster Recovery Requirements
| Control | Requirement |
| --- | --- |
| Backup frequency | Automated daily database backup, with manual on-demand backup |
| Retention | 35 daily, 12 monthly, 7 annual, configurable |
| Verification | Checksum captured for every backup |
| Restore testing | Quarterly restore test with RPO/RTO results |
| DR plan | Document failover steps, contacts, data restoration, DNS/app restoration, and post-incident reconciliation |
| Access | IT Administrator executes; Owner, Auditor, Accountant can read evidence |

## 14. Reports List With Filters and Columns
| Report | Filters | Columns |
| --- | --- | --- |
| Income Statement | company, period | revenue, returns, discounts, expenses, net income |
| Balance Sheet | company, asOfDate | assets, liabilities, equity |
| Cash Flow Statement | company, period | operating, investing, financing cash flows |
| Changes in Equity | company, period | opening equity, contributions, income, drawings, closing |
| Daily Sales Report | branch, terminal, date | OR range, gross, discounts, VAT, net, tenders |
| X Reading | cashier, shift, terminal | receipt range, tenders, discounts, voids, refunds, VAT, accountability |
| Z Reading | terminal, businessDate | reset counter, receipt range, daily totals |
| Void Report | branch, date, approver | voidNo, OR/SI, reason, amount, user |
| Refund Report | branch, date, method | refundNo, OR/SI, reason, amount, VAT |
| Discount Reports | type, period, branch | beneficiary, ID, gross, discount, VAT impact, net |
| VAT Report | period, branch | VATable, VAT-exempt, zero-rated, output VAT |
| Audit Trail Report | user, module, action, period | timestamp, user, action, old/new values, IP, terminal |

## 15. Database Entity List
Auth and security: users, accounts, sessions, verifications, two_factors, user_esigns, password_history, security_events.

Setup: companies, branches, pos_terminals, chart_of_accounts, tax_configurations, discount_configurations, products_services, customers, receipt_sequences.

Sales: sales_invoices, sales_invoice_lines, sales_discounts, sales_payments, void_transactions, refund_transactions, sales_returns.

Readings and reports: cashier_shifts, x_readings, z_readings, bir_report_runs.

Accounting: journal_entries, journal_entry_lines, general_ledger_postings, trial_balance_runs, financial_statement_runs.

Compliance: audit_logs, backup_jobs, disaster_recovery_tests.

## 16. Suggested ERD Structure
```mermaid
erDiagram
  companies ||--o{ branches : owns
  branches ||--o{ pos_terminals : has
  pos_terminals ||--o{ receipt_sequences : assigns
  companies ||--o{ chart_of_accounts : maintains
  companies ||--o{ tax_configurations : configures
  companies ||--o{ products_services : sells
  companies ||--o{ customers : serves
  users ||--o{ sales_invoices : creates
  sales_invoices ||--o{ sales_invoice_lines : contains
  sales_invoices ||--o{ sales_discounts : applies
  sales_invoices ||--o{ sales_payments : receives
  sales_invoices ||--o{ void_transactions : may_void
  sales_invoices ||--o{ refund_transactions : may_refund
  sales_invoices ||--o{ sales_returns : may_return
  pos_terminals ||--o{ cashier_shifts : opens
  cashier_shifts ||--o{ x_readings : summarizes
  pos_terminals ||--o{ z_readings : closes
  journal_entries ||--o{ journal_entry_lines : has
  chart_of_accounts ||--o{ journal_entry_lines : posts_to
  journal_entry_lines ||--o{ general_ledger_postings : updates
  companies ||--o{ bir_report_runs : generates
  users ||--o{ audit_logs : performs
  companies ||--o{ backup_jobs : protects
  companies ||--o{ disaster_recovery_tests : tests
```

## 17. API Endpoint List
Use REST-style endpoints under `/api/v1`, backed by Supabase/PostgreSQL RLS-aware services:

`GET/POST/PATCH /company-profile`, `/branches`, `/pos-terminals`, `/users`, `/roles`, `/chart-of-accounts`, `/tax-configurations`, `/discount-configurations`, `/products-services`, `/customers`, `/receipt-sequences`, `/sales-invoices`, `/sales-invoices/{id}/post`, `/sales-invoices/{id}/print`, `/sales-invoices/{id}/payments`, `/sales-invoices/{id}/discounts`, `/voids`, `/refunds`, `/sales-returns`, `/cashier-shifts`, `/x-readings`, `/z-readings`, `/accounting/post`, `/general-journal`, `/general-ledger`, `/trial-balance`, `/financial-statements`, `/bir-reports`, `/audit-logs`, `/backups`, `/disaster-recovery-tests`.

## 18. User Stories
| Role | Story | Acceptance Criteria |
| --- | --- | --- |
| Cashier | As a Cashier, I want to create a Sales Invoice/OR, so that I can issue a BIR-compliant receipt. | Given active terminal setup, when I post a sale, then the system assigns the next OR/SI number and prints totals/VAT/software version. |
| Cashier | As a Cashier, I want to apply SC/PWD/Solo Parent discounts, so that qualified customers receive statutory discounts. | Given a selected discount, when I enter beneficiary details and ID, then the discount and VAT impact are stored. |
| Branch Manager | As a Branch Manager, I want to approve voids/refunds, so that corrections are controlled. | Given a posted sale, when a void/refund is approved, then the original remains and a reversal/refund entry is posted. |
| Accountant | As an Accountant, I want POS sales to create journal entries, so that books stay current. | Given a posted sale, when accounting posts, then debits equal credits and GL updates. |
| Accountant | As an Accountant, I want trial balance and financial statements, so that monthly close is supported. | Given posted ledgers, when I run reports, then outputs show the selected period and balance validation. |
| Auditor | As an Auditor, I want audit trail reports, so that sensitive changes can be reviewed. | Given a date range, when I export audit logs, then date/time, user, action, old values, and new values are included. |
| IT Administrator | As an IT Administrator, I want backups and restore tests, so that recovery evidence is available. | Given a backup job, when it completes, then checksum, status, location, and restore test results are recorded. |
| Business Owner | As a Business Owner, I want BIR report packs, so that compliance outputs are available by period. | Given branch and period filters, when I generate reports, then X/Z, daily sales, discount, VAT, void, refund, and summary outputs are created. |

## 19. Acceptance Criteria
1. Given no company profile, when a user opens POS posting, then posting is blocked until company, branch, terminal, sequence, tax, and accounts are active.
2. Given a posted sale, when a user attempts to edit receipt number, then the system rejects the change and logs the attempt.
3. Given a cash sale, when posted, then the journal entry is Dr Cash, Cr Sales, Cr Output VAT.
4. Given a credit sale, when posted, then the journal entry is Dr Accounts Receivable, Cr Sales, Cr Output VAT.
5. Given a receivable payment, when collected, then the journal entry is Dr Cash/Bank, Cr Accounts Receivable.
6. Given a refund, when approved, then the journal entry is Dr Sales Returns, Dr Output VAT, Cr Cash/Bank.
7. Given a void, when approved, then the system creates reversal journal lines and preserves original source details.
8. Given an X Reading, when generated, then terminal daily reset counter is unchanged.
9. Given a Z Reading, when generated, then the terminal/day is locked for reporting and duplicate Z Reading is blocked.
10. Given any sensitive action, when saved, then audit log captures user, timestamp, action, module, old/new values, IP, and terminal.

## 20. Sprint-Ready Development Tickets
### Epic 1: System Setup
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| SYS-001 | Build Company Profile CRUD | TIN unique, Quanby version visible |
| SYS-002 | Build Branch Setup CRUD | Branch code unique per company |
| SYS-003 | Build POS Terminal CRUD | MIN unique, online/offline status shown |

### Epic 2: Chart of Accounts
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| COA-001 | Implement COA CRUD | Account code unique per company |
| COA-002 | Map default posting accounts | Cash, AR, Sales, Output VAT, Returns, Discounts required |

### Epic 3: Product and Customer Master Data
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| MDM-001 | Products/services CRUD | Active item sellable with tax and sales account |
| MDM-002 | Customer CRUD | Credit sale requires active customer |

### Epic 4: POS Sales
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| POS-001 | Sales invoice cart | Calculates gross, VAT, discounts, net |
| POS-002 | OR/SI sequence posting | Assigns immutable sequential number |
| POS-003 | Receipt print template | Shows taxpayer, TIN, MIN, totals, version |

### Epic 5: Payments
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| PAY-001 | Multi-tender payments | Cash/card/e-wallet/bank/check/credit supported |
| PAY-002 | Receivable collection | Dr Cash/Bank, Cr AR posting |

### Epic 6: Voids and Refunds
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| VR-001 | Void request/approval | Reason, approver, reversal entry |
| VR-002 | Refund processing | Refund doc, VAT reversal, payment method |

### Epic 7: X/Z Reading
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| READ-001 | X Reading | Shift report no reset |
| READ-002 | Z Reading | One terminal/day with reset counter |

### Epic 8: Accounting Engine
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| AE-001 | Posting rule engine | Balanced entries for cash/credit/refund/void |
| AE-002 | Source document trace | Journal links to POS source |

### Epic 9: Ledger and Trial Balance
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| GL-001 | General Ledger postings | Running balances by account |
| TB-001 | Trial Balance run | Debit equals credit validation |

### Epic 10: Financial Statements
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| FS-001 | Income Statement | Period-based revenue/returns/discounts |
| FS-002 | Balance Sheet | Assets/liabilities/equity |
| FS-003 | Cash Flow and Equity | Exportable statements |

### Epic 11: BIR Reports
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| BIR-001 | Daily Sales and Sales Summary | Branch/terminal/period filters |
| BIR-002 | Discount reports | SC/PWD/Solo Parent/Athlete-Coach reports |
| BIR-003 | VAT/Void/Refund reports | Exportable with source references |

### Epic 12: Audit Trail
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| AUD-001 | Audit log service | Captures old/new values |
| AUD-002 | Audit report UI | Filters by user/module/action/date |

### Epic 13: Backup and Disaster Recovery
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| BDR-001 | Backup job log | Status, checksum, path |
| BDR-002 | DR test record | RPO/RTO, actual recovery, findings |

### Epic 14: User Roles and Security
| Ticket | Summary | Acceptance |
| --- | --- | --- |
| SEC-001 | Quanby role matrix | Seven roles only in UI |
| SEC-002 | Login lockout and security events | Failed login/account lock logged |
| SEC-003 | RLS policy design | Supabase policies match role matrix |
