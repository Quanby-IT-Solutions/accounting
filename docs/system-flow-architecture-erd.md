# Quanby E-Invoicing: system flow, architecture and ERD

Updated **8 December 2026** from the `electronic-invoicing` implementation. This guide covers seller and branch workspaces, invoice setup and issuance, the Credit Memo register, offline drafting, and taxpayer exports.

## 1. Client accounts and branch workspaces

A **client is a company account** represented by `companies`. Each client has its own branches, users, customers, configuration and invoices. Clients share one PostgreSQL database and schema; their records are separated by company ownership and application authorization.

| Actor                         | Company access                                                | Branch access                                                      | Main responsibility                                                                            |
| ----------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Platform administrator        | Explicit platform management of clients                       | Authorized selected-client branches                                | Provision/manage client companies; platform authority requires a server-side user-ID allowlist |
| Accounting firm administrator | Active firm home and directly managed active business clients | All active branches of the selected seller, or one selected branch | Select the seller and operate its invoice workspace                                            |
| Client administrator          | Own company                                                   | All own branches for reads, or one selected branch                 | Company setup, numbering, team and invoicing                                                   |
| Staff                         | Own company                                                   | One active assigned branch                                         | Work within assigned page grants and branch                                                    |
| Buyer                         | No staff workspace                                            | Only the invoice authorized by a valid buyer link                  | View/download a shared invoice                                                                 |

An active `accounting_firm` home and the fresh user's `isAdmin` flag authorize firm selection even when the firm itself has a platform parent. The directory counts all invoice statuses per seller and across the eligible portfolio. Selecting a seller scopes the register, documents, branch list and numbering to that company. An ordinary business admin or staff member stays in their home company despite legacy memberships or a stored foreign selection. Staff use one active assigned branch. Administrators select a concrete issuing branch when creating an invoice.

The platform's explicitly authorized root administrator can enter a directly managed active firm and its active business children. Entry leaves existing lifecycle ownership rules in force. Firm admins receive no client provisioning, assignment, archival or deletion privileges from portfolio selection.

The original mapping applied on 4 December 2026 gives Keystar 253 invoices across 28 sellers and Quanby 626 across 58. The 86 sellers include both firm homes. All 879 invoices retain their original seller IDs, branch facts, numbers, payments and document evidence. The explicit portfolio command and review steps are in the [client account guide](invoicing-client-branches.md#restore-the-original-cas-portfolios).

The current stored role labels are `super_administrator` and `accountant`, with a separate `isAdmin` flag. Client administration follows the verified admin flag; a role label alone does not confer platform access. Restored original accounts retain those original flags, password hashes/history and security restrictions.

The sidebar groups **Dashboard**, **Invoice** and **Credit Memo** alongside **Setup**. Setup links depend on the user’s access and cover Company Profile, Invoice Setup, Tax Settings, Branch & Numbering, Terminals, Customers, Products and Services, User Management, and Taxpayer Data Export.

Initial onboarding covers Company, Tax and Invoice Template. A skipped step can still leave required issuing details incomplete. In **Invoice Setup**, users customize the invoice template and inspect its preview. Under **Branch & Numbering**, an administrator uses **Add branch** to register a branch, **Edit branch** to update its registration and **Manage series** to configure its numbering. Head office uses the company series.

## 2. System flow

```mermaid
flowchart TD
    Login[Sign in] --> Tenant[Verify home company and current user]
    Tenant --> Access{Access level}
    Access -->|Firm administrator| Seller[Select home firm or an active direct business client]
    Access -->|Platform administrator| Authorized[Select authorized company]
    Seller --> Admin[All selected seller branches or one branch]
    Authorized --> Admin
    Access -->|Client administrator| Admin
    Access -->|Staff| Staff[One assigned active branch]
    Admin --> Menu[Dashboard / Invoice / Credit Memo / Setup]
    Staff --> Menu
    Menu --> Setup[Configure company, tax, invoice template and branch numbering]
    Menu --> Dashboard[Dashboard: scoped totals, filters and CSV]
    Menu --> Branch[Select authorized issuing branch]
    Branch --> New[Create invoice or upload and review]
    New --> Validate[Validate company, tax, customer, lines and branch identity]
    Validate --> Issue[Lock numbering and post with server Philippine issue date]
    Issue --> Sale{Sales type}
    Sale -->|Cash| Paid[Record cash settlement and paid invoice]
    Sale -->|Charge| Open[Record receivable and unpaid invoice]
    Paid --> Capture[Retain immutable issued snapshot]
    Open --> Capture
    Capture --> PDF[Asynchronous saved PDF preparation]
    PDF --> View[View: invoice document only]
    View --> Download[Download / printed staff QR]
    Capture --> Share[Optional public buyer link or sharing QR]
    Capture --> Email[Optional tracked SMTP submission]
    Menu --> Register[Search and page through Credit Memo register]
    Register -->|New credit memo| Picker[Select original issued invoice]
    Register -->|Open invoice| Source[Source invoice credit workflow]
    Picker --> Source
    Source --> Request[Request a quantity return or price reduction]
    Request --> Decision{Credit review}
    Decision -->|Reject| Rejected[Retain rejected request]
    Decision -->|Approve| Memo[Post separately numbered memo and retain its snapshot]
    Memo --> MemoPdf[Download memo PDF]
    Memo --> Refund[Optional linked refund request, approval and posting]
    Issue -.-> Gate[BIR submission gated]
```

### Normal invoice lifecycle

1. **Prepare:** enter customer, sales type, invoice type, lines, tax treatment and applicable benefit/discount evidence. Upload/OCR assists entry; the extracted information still needs review.
2. **Authorize and validate:** the API reloads the actor, checks page grants and same-company branch access, and validates invoice facts and configuration.
3. **Create and post:** normal online creation auto-posts. Numbering, invoice facts, internal journal/book evidence, cash settlement when applicable, and issued snapshot capture share the financial transaction. Final electronic issue dates are server-controlled Philippine dates; a retry must not allocate another final number or repost the sale.
4. **Prepare the document:** the archive worker renders the saved snapshot to PDF and records storage/integrity evidence. Document preparation can be pending independently of a successfully posted invoice.
5. **Retrieve or share:** existing-record **View** displays the saved invoice PDF and close control, without the old detail panels. Downloads, buyer sharing and SMTP submission are separate actions.
6. Open **Credit Memo** to search the register by memo reference, original invoice number, or customer. The table shows 10 records per page by default within the authorized company and branch scope. **New credit memo** opens the issued-invoice picker. **Open invoice** in a row opens the credit workflow for that memo’s original invoice.
7. Select the original line, enter the returned quantity or agreed price reduction, and give a reason. Pending requests reserve eligible amounts. An authorized user approves or rejects the request. Posting rechecks the remaining credit and original tax allocation, then saves a separately numbered memo and its snapshot. **Download credit memo PDF** renders that snapshot. The current workflow permits the same authorized writer to request, approve and post.
8. **Record a refund when applicable:** request a refund against the posted credit, approve or reject it, then post the approved refund against recorded refundable tender. Posting records the repayment without initiating an external transfer or reversing sales and VAT twice.

Cash sales are recorded as paid on posting. Charge sales retain a receivable. A general charge-collection screen is **not currently mounted**: internal payment providers remain, but the standalone Payments controller and the direct invoice `recordPayment` path are unavailable. Existing payment facts still contribute to balances and reports.

### QR, delivery and document states

| Item                                          | Current behavior                                                                                                      |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| QR printed on the issued invoice              | Opens a public copy through a signed code for ten years; staff scanners still open the authorized workspace invoice. Copies saved before this change keep the staff-only lookup |
| Buyer sharing QR/link                         | Separate bearer link, normally valid for seven days; no buyer staff account required; only the token hash is stored   |
| Invoice payment status                        | Financial state such as unpaid, partially paid or paid; independent of email and PDF preparation                      |
| Saved PDF state                               | `pending`, `processing` or `ready`; saved integrity metadata and retry state are durable                              |
| Email tracking                                | Pending / SMTP accepted / failed submission; acceptance does not establish inbox delivery, opening or bounce handling |
| Repaired or QR-refreshed saved copy           | Separate retained rendition/provenance; original invoice facts and original archived evidence are preserved           |

### Exports

Dashboard CSV uses the selected reporting scope. For a company-wide handoff, a company administrator selects **All branches** and opens **Taxpayer Data Export**. **Download invoice records (JSON)** includes invoice data and document metadata. **Download with archived PDFs** also includes the archived document bytes and requires all expected originals to be available. The browser checks the downloaded bytes against the package digest. The export audit records the operator, scope and digest.

### Offline and downtime flows

```mermaid
flowchart LR
    Device[Prepare device online for the user, company and branch] --> Draft[Local OFF draft]
    Draft --> Online[Reconnect and validate current user, company and branch]
    Online --> Sync[Idempotent synchronization as server draft]
    Sync --> Review[Review and explicitly issue online]
    Paper[Sale already covered by paper invoice] --> Register[Register original paper facts]
    Register --> Copy[Authenticated non-posting source-record PDF]
    Copy --> Original[Paper original remains authoritative]
```

Offline synchronization saves the draft and its provisional reference. Final posting, credits, refunds, buyer delivery and archived PDF retrieval require connectivity. An uncertain response from a live create requires reviewing saved records before creating another invoice. Paper recovery creates no replacement sale, official electronic number, payment or journal. The paper register currently lacks reliable branch attribution, so its source-copy retrieval requires a company administrator in **All branches**. Official offline-number allocation and financial replacement of paper invoices remain gated.

## 3. System architecture

The application is a **modular monolith**: a Next.js frontend calls a NestJS API, with shared TypeScript packages and one PostgreSQL database. OCR is a separate private worker. Each client does not receive its own application service or database.

```mermaid
flowchart TB
    Staff[Client administrators and branch staff] --> Web[Next.js web application]
    Buyer[Buyer with valid public link] --> Public[Public buyer page]
    Public --> Web
    Web <--> Offline[Browser IndexedDB and offline service worker]
    Web --> Proxy[Same-origin proxy and typed API client]
    Proxy --> API[NestJS API /api/v1]
    API --> Auth[Better Auth and fresh actor / page / company / branch checks]
    Auth --> Core[Invoice, credits, reports, setup and team services]
    Auth --> DB[(PostgreSQL: invoicing)]
    Core --> ORM[Shared Drizzle database layer]
    ORM --> DB
    Core --> Posting[Internal journal and settlement providers]
    Posting --> ORM
    Core --> Archive[Durable document archive worker]
    Archive --> DB
    Archive --> Render[Playwright Chromium PDF renderer]
    Render --> Storage[Configured local, S3 or mirrored storage]
    Archive --> Storage
    API --> OCR[Private Python PaddleOCR worker]
    Core --> Mail[Nodemailer and existing SMTP]
    Mail --> Inbox[Buyer email with PDF and link]
    Core -.-> BIR[Code-owned BIR integration gate: closed]
    Contracts[Shared contracts, validation and document templates] -.-> Web
    Contracts -.-> API
```

| Layer                | Responsibilities                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`           | Dashboard, invoice register/create/document view, Credit Memo, branch selection, buyer pages and offline draft UI         |
| `packages/contracts` | Shared API contracts/validation, route catalog, product identity, monetary/document types and invoice rendering templates |
| `packages/auth`      | Better Auth, credential/session storage and trusted session projection                                                    |
| `apps/backend`       | Authorization, invoice validation/numbering/posting, credits, archive access, reports, setup and integrations             |
| `packages/db`        | Drizzle schema/client, migration sources and explicit additive invoice/account import tools                               |
| `apps/ocr-worker`    | Private PaddleOCR HTTP service used through the authenticated backend                                                     |
| PostgreSQL           | Shared tenant records, authentication records, financial dependencies, immutable snapshots and durable archive work state |
| Document storage     | Deployment-configured local files, S3 or mirrored storage; embedded archived PDF bytes provide a fallback when available  |

**Request boundary:** browser → same-origin proxy → authenticated API → fresh user/page/company/branch checks → scoped query or transaction. Ordinary tenant isolation is enforced in the application; individual foreign keys do not prove that a customer, branch and invoice belong to the same company.

**Document processing:** archive work is backed by database rows and leases/retries, not an external message broker. The archive service has its own periodic worker. `BACKGROUND_JOBS_ENABLED` is not a universal stop switch for all workers; the archive worker is independent of that BIR/background-job gate.

**Email processing:** invoice delivery is request-triggered SMTP submission with recorded lifecycle events, not a separate email queue service.

**Product boundary:** internal journals and settlement providers support invoices. Standalone purchasing, general accounting books/reports, payroll, inventory management and tax filing are not exposed as top-level CAS modules. Their legacy schema remains available for compatibility.

**Integration boundary:** approved standalone BIR schema and authorized sandbox access are still missing. The code-owned policy blocks new BIR capture/submission/retry even if environment flags are changed. The BIR tables/adapter shown below describe retained structures, not an active submission channel. Pricing/subscription/offboarding automation is also not active.

## 4. ERD

These three views describe the **25 core invoicing entities**, not every retained legacy CAS table. Names match the database tables. **Solid edges** denote physical foreign-key relationships; **dotted edges** denote application-enforced or retained-provenance relationships without a physical FK. Optional parents reflect nullable references or retained evidence whose operational source may no longer exist. This is a documentation convention for these diagrams.

### 4.1 Client identity and access

```mermaid
erDiagram
    companies o|--o{ companies : manages
    companies ||--o{ branches : owns
    companies o|..o{ users : "home company - logical"
    branches o|..o{ users : "staff assignment - logical"
    users ||--o{ accounts : authenticates
    users ||--o{ sessions : opens
    users ||--o{ password_history : retains
    users ||--o{ user_page_access : receives
    companies o|--o{ sessions : "selected seller"

    companies {
        text id PK
        text legal_name
        text trade_name
        text workspace_status
        text managing_firm_company_id FK
    }
    branches {
        int id PK
        text company_id FK
        text code
        text series_code
        text tin_branch_suffix
        boolean is_head_office
    }
    users {
        text id PK
        text email UK
        text company_id "logical home reference"
        int branch_id "logical staff assignment"
        text role
        boolean isAdmin
    }
    accounts {
        text provider_id PK
        text account_id PK
        text user_id FK
        text password "credential hash"
    }
    sessions {
        text id PK
        text user_id FK
        text active_company_id FK
        timestamp expires_at
    }
    password_history {
        int id PK
        text user_id FK
        text password_hash
        timestamp created_at
    }
    user_page_access {
        text user_id PK, FK
        text route_path PK
        text granted_by_id FK
    }
```

`accounts` has the composite primary key `(provider_id, account_id)`; its `id` column is not its primary key. The nullable `companies.managing_firm_company_id` physically references `companies.id` with `ON DELETE RESTRICT`. Each managed company has one parent and each parent can manage many companies. The resolver checks this relationship with the fresh home company type, admin flag and workspace status. Neither that field nor legacy `company_workspace_memberships` grants an ordinary user cross-client access. `users.company_id` and `users.branch_id` are logical fields, validated by the application rather than physical FKs. General MFA, security-event and audit tables remain supporting structures outside this focused view.

### 4.2 Invoice configuration and financial facts

```mermaid
erDiagram
    companies ||--o{ customers : owns
    companies ||--o{ products_services : owns
    companies ||--o{ tax_configurations : configures
    companies ||--o{ receipt_templates : configures
    companies ||--o{ document_series : configures
    branches o|--o{ document_series : scopes
    companies ||..o{ branch_document_series : "logical company scope"
    branches o|..o{ branch_document_series : "logical branch identity"
    companies ||--o{ sales_invoice : owns
    branches o|--o{ sales_invoice : issues
    customers o|--o{ sales_invoice : billed
    users o|--o{ sales_invoice : cashier
    sales_invoice ||--o{ sales_invoice_line : contains
    tax_configurations o|--o{ products_services : defaults
    products_services o|--o{ sales_invoice_line : describes
    tax_configurations o|--o{ sales_invoice_line : taxes
    sales_invoice o|--o{ sales_payments : settles

    customers {
        int id PK
        text company_id FK
        text name
    }
    products_services {
        int id PK
        text company_id FK
        int tax_config_id FK
    }
    tax_configurations {
        int id PK
        text company_id FK
        text tax_type
    }
    receipt_templates {
        int id PK
        text company_id FK
        text template_type
    }
    document_series {
        int id PK
        text company_id FK
        int branch_id FK
        text document_type
        bigint next_no
    }
    branch_document_series {
        int id PK
        text company_id "logical reference"
        text branch_code
        text document_type
        bigint next_no
    }
    sales_invoice {
        int id PK
        text company_id FK
        int branch_id FK
        int customer_id FK
        text cashier_id FK
        text invoice_no
        text document_type
        text series_branch_code
        bigint series_number
        text status
        numeric net_amount
        numeric balance_due
        int canonical_journal_entry_id "logical journal reference"
    }
    sales_invoice_line {
        int id PK
        int sales_invoice_id FK
        int line_no
        int product_service_id FK
        int tax_config_id FK
        numeric quantity
        numeric net_amount
    }
    sales_payments {
        int id PK
        int sales_invoice_id FK
        numeric amount
        text payment_method
        text status
        int canonical_journal_entry_id "logical journal reference"
    }
```

Numbering resolves the company, document type and branch series under locks. The invoice stores its number and series facts; there is **no invoice `series_id` FK**. Head-office numbering continues the company series; branch series have separate scoped counters. `branch_document_series` uses logical company/branch identity, including a migration-owned `branch_id` field, without an enforced FK. The template is company configuration, not a foreign key on each invoice: issued documents capture the rendering facts in their snapshots.

The nullable `sales_payments.sales_invoice_id` also supports retained unapplied receipts. This does not expose a general collection module. Some POS/terminal, discount-evidence and tax-filing configuration relationships are omitted for readability.

### 4.3 Credits, saved documents, sharing and retained BIR structures

```mermaid
erDiagram
    sales_invoice ||--o{ sales_returns : credits
    sales_invoice_line o|--o{ sales_returns : "optional line credit"
    sales_invoice ||--o{ refund_transactions : refunds
    refund_transactions o|--o{ sales_returns : "linked refund"
    sales_invoice ||--o{ adjustment_documents : "original invoice"
    companies ||--o{ adjustment_documents : owns
    branches o|--o{ adjustment_documents : scopes
    companies ||--o{ transaction_documents : retains
    sales_invoice o|..o{ transaction_documents : "retained invoice provenance"
    transaction_documents ||--o| transaction_document_repairs : "optional replacement storage"
    sales_invoice ||..o{ buyer_invoice_links : "logical sharing reference"
    sales_invoice ||..o{ invoice_delivery_events : "logical delivery reference"
    companies ||--o{ eis_submissions : retains
    sales_invoice o|..o| eis_submissions : "gated certification event"
    eis_submissions ||--o{ eis_submission_attempts : records

    sales_returns {
        int id PK
        int sales_invoice_id FK
        int sales_invoice_line_id FK
        int linked_refund_id FK
        text credit_memo_ref
        numeric return_amount
    }
    refund_transactions {
        int id PK
        int sales_invoice_id FK
        numeric refund_amount
        text refund_method
    }
    adjustment_documents {
        int id PK
        text company_id FK
        int branch_id FK
        int original_sales_invoice_id FK
        text document_no
        text document_type
        text source_module
        text source_record_id
        jsonb adjustment_snapshot
    }
    transaction_documents {
        uuid id PK
        text company_id FK
        int invoice_id "immutable provenance"
        int payment_id "optional provenance"
        jsonb snapshot
        text status
        text storage_key
        text pdf_sha256
        bytea pdf_bytes
    }
    transaction_document_repairs {
        uuid document_id PK, FK
        text storage_key UK
        text pdf_sha256
        int byte_size
    }
    buyer_invoice_links {
        int id PK
        text company_id "logical reference"
        int sales_invoice_id "logical reference"
        text token_hash UK
        timestamp expires_at
    }
    invoice_delivery_events {
        int id PK
        text company_id "logical reference"
        int sales_invoice_id "logical reference"
        text status
        timestamp occurred_at
    }
    eis_submissions {
        uuid id PK
        text company_id FK
        int invoice_id "retained provenance"
        text environment
        text event_type
        text status
    }
    eis_submission_attempts {
        uuid id PK
        uuid submission_id FK
        text company_id FK
        text action
    }
```

There is **no separate `credit_memos` table**. The Credit Memo screen reuses invoice-linked return/refund records and immutable `adjustment_documents`. `credit_memo` is a numbering-series type; it is not a value in the current adjustment-document-type enum. Source module/record fields connect adjustment evidence to its operational workflow.

Archive `invoice_id` and `payment_id` deliberately retain provenance without physical FKs. Repair metadata is at most one row per archived document. QR-refresh renditions can append separate archive records; these are distinct from the one-to-one repair-storage record. Buyer and email relationships are logical references, with same-company/source validation in services.

The retained EIS constraints currently permit one `invoice_posted`/`certification` submission per company/invoice and many attempts. **The gate remains closed.** An EIS table or status is not proof of approved/live BIR acceptance.

### Supporting data outside the 25-entity view

| Structures                                                      | Relationship to invoicing                                                                                                                                                                                                        |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gl_journal_entries` → `gl_journal_entry_lines`                 | Physical one-to-many FK for retained internal posting. Invoice/payment/adjustment canonical-entry and reversal references are logical links in the current schema/catalog. These are not user-facing general accounting modules. |
| `downtime_paper_invoices`                                       | Migration-owned register of original paper facts; logical company ownership and unique company/booklet serial; no reliable branch field. Its PDF copy does not create a new `sales_invoice`.                                     |
| `offline_sync_adjustment_notices`, `offline_sync_notice_series` | Retained synchronization acknowledgement/provenance and notice numbering. Their legacy names do not authorize renumbering issued invoices.                                                                                       |
| `offline_number_blocks`, `offline_number_usage`                 | Retained reservation structures; new official disconnected issuance remains gated.                                                                                                                                               |
| `invoicing_seed_imports`                                        | Completed invoice import, account restoration and portfolio restoration manifests. Separate operation keys make repeat imports/restorations preserve later business/account changes.                                             |
| Legacy CAS module tables                                        | Preserved for compatibility and retained evidence; table presence does not activate a module/controller.                                                                                                                         |

## 5. Source references

| Area                                    | Implementation                                                                                                                                                                                                                                                                                             |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime module boundary                 | [V1 module](../apps/backend/src/modules/v1/v1.module.ts), [application module](../apps/backend/src/app.module.ts)                                                                                                                                                                                          |
| Home-company isolation and branch scope | [Session projection](../packages/auth/src/workspace-session.ts), [fresh actor guard](../apps/backend/src/common/security/fresh-actor.guard.ts), [branch authorization](../apps/backend/src/common/security/company-branch-scope.ts)                                                                        |
| Current navigation                      | [Invoice navigation](../apps/web/core/components/sidebar/invoice-navigation.ts), [route catalog](../packages/contracts/src/app-routes.ts)                                                                                                                                                                  |
| Creation, posting, sharing and email    | [Invoice service](../apps/backend/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service.ts)                                                                                                                                                                                 |
| Saved documents and printed QR          | [Archive service](../apps/backend/src/modules/document-archive/document-archive.service.ts), [QR rendition](../apps/backend/src/modules/document-archive/invoice-qr-rendition.ts), [templates](../packages/contracts/src/receipt-template.ts)                                                              |
| Credit workflow                         | [Invoice credits](../apps/backend/src/modules/v1/invoice-credits/invoice-credits.controller.ts), [refund service](../apps/backend/src/modules/v1/refund-transactions/refund-transactions.service.ts)                                                                                                       |
| Offline and paper                       | [Offline synchronization](../apps/backend/src/modules/v1/workspace-data/offline.ts), [paper-copy access](../apps/backend/src/modules/v1/einvoice-functional/paper-electronic-copy.service.ts)                                                                                                              |
| Integration/storage boundaries          | [BIR gate](../apps/backend/src/modules/bir-eis/eis-standalone-policy.ts), [storage service](../apps/backend/src/modules/s3/s3.service.ts), [OCR worker](../apps/ocr-worker/README.md)                                                                                                                      |
| Core table definitions                  | [Shared schema](../packages/db/src/schema.ts)                                                                                                                                                                                                                                                              |
| Migration-owned fields/tables           | [Branch series](../packages/db/src/migrations/20261130223000_per_branch_sales_invoice_series.sql), [paper/offline structures](../packages/db/src/migrations/20261130180000_offline_serial_reconcile.sql), [archive repairs](../packages/db/src/migrations/20261130180000_transaction_document_repairs.sql) |
| Client model and original-data import   | [Client/branch account model](invoicing-client-branches.md), [CAS invoice and account import](cas-invoice-seed.md)                                                                                                                                                                                         |

This documentation change requires no database push, migration, seed, data rewrite or integration dispatch.
