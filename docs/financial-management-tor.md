# Terms of Reference

## Financial Management Information System Platform

### 1. Background

The Financial Management Information System (FMIS) is intended to provide a unified, web-based platform for finance, planning, procurement support, supply monitoring, property accountability, inspection support, approvals, and government-aligned reporting.

This TOR is based on [Financial_TOR.pdf](/Users/tonzxzzz/apps/quanby/pcic_asset/turbo-template/Financial_TOR.pdf) and normalized to the current repository implementation. The repository is the implementation source of truth for delivery planning, module decomposition, and technical realization.

### 2. Objective

The project shall deliver a production-ready platform that:

- Supports LGU and government-office finance workflows across budgeting, allocations, fund releases, collections, expenditures, and audit preparation.
- Preserves and extends existing COA- and GAM-aligned report capabilities already implemented in the platform.
- Provides role-based access for end users, supply personnel, inspection personnel, accounting personnel, and super administrators.
- Improves accountability, traceability, and operational visibility through persistent records, approval workflows, audit logging, and export-ready outputs.

### 3. Scope of Work

The scope covers the following bounded delivery areas.

#### 3.1 FMIS Core Accounting

- General Ledger
- Accounts Payable
- Accounts Receivable
- Finance / Treasury
- Asset Management
- Budgeting and Forecasting
- Tax Management
- Reconciliation
- Business Intelligence and Analytics
- Financial Reporting and Other Reports Generation
- Workflow / Task Management
- User Access and Management
- System Configurability
- Integration Capabilities
- Security and Audit Trail
- Accounts Maintenance
- Project Procurement Management
- Billing and Collections

#### 3.2 Finance Core

- Budget Proposals
- Budget Allocations
- Fund Releases
- Revenue Collections
- Expenditure Reports
- Audit Reports

#### 3.3 Planning and Procurement

- PPMP
- APP
- Purchase Requests
- Obligation Requests
- Purchase Orders
- Delivery Receipts
- Delivery Tracking

#### 3.4 Supply and Inventory

- Inventory item management
- Warehouse and stocking support
- Issued item monitoring
- Batch and expiry monitoring
- Barcode operations
- Picking criteria support

#### 3.5 Asset and Accountability

- Asset acquisition
- Asset issuance
- Asset transfer
- Asset return
- Asset pullout
- Asset disposal
- Asset lifecycle tracking
- Depreciation tracking
- Asset audit trail

#### 3.6 Governance and Shared Services

- User management
- Department management
- Approval sequence management
- Notifications
- Audit trails
- Shared supplier directory
- Settings
- Dashboard and compile-report support

### 4. Functional Requirements

The platform shall:

- Expose first-class accounting FMIS pages for the core modules enumerated in the TOR, including the modules that are currently collection-backed and linked to existing implementation surfaces.
- Provide separate, domain-oriented finance modules instead of a single generic finance record store.
- Persist finance header and detail records using normalized tables.
- Generate reference numbers per module and fiscal year.
- Support draft, review, approval, release, and audit-ready progression where applicable.
- Allow line-item entry with account code, particulars, amount, quarter, fund source, and remarks.
- Support related-document cross references to procurement and supply records.
- Provide list, filter, search, create, edit, preview, and lifecycle actions for finance modules.
- Preserve existing GAM and COA-aligned report pages and their underlying workbench patterns.
- Persist TOR-critical operational pages that were previously placeholder or mock-data only.
- Support downloadable and export-ready document structures where implemented in the platform.

### 5. User Roles

- `enduser`: prepares requests, planning inputs, and operational submissions.
- `supply`: manages receiving, purchase-order execution, inventory, warehouse, and issuance workflows.
- `inspection`: validates procurement, receipt, inspection, and acceptance-related transactions.
- `accounting`: manages finance records, reconciliations, audit preparation, and accountability workflows.
- `superadmin`: manages users, departments, approval sequences, master data, and cross-module visibility.

### 6. Compliance and Reporting Basis

The platform is aligned to the following operational references:

- Government Accounting Manual (GAM) Volume II prescribed forms and reporting structures
- COA Circular No. 2022-004 for semi-expendable property monitoring
- Government-oriented accountability, approval, and audit-document handling

### 7. Non-Functional Requirements

- Responsive web-based interface
- Role-based access control
- Persisted audit trail and activity visibility
- Searchable, filterable, and traceable transaction records
- Modular backend and frontend architecture
- Schema-first persistence for repeating detail rows
- Contract-first API design using validated request/response schemas
- Cloud-ready deployment structure

### 8. Technical Implementation Variance

The source TOR includes procurement-era wording that references PHP and MySQL. The current repository is implemented as a TypeScript monorepo using:

- Next.js for web
- NestJS for backend APIs
- Drizzle ORM for schema management
- PostgreSQL for data persistence

This stack variance is accepted for implementation purposes. The repository architecture is the approved technical delivery baseline for this TOR.

### 9. Deliverables

- Formal TOR-aligned documentation set under `docs/`
- Module catalog with repo status and delivery phasing
- Development-process guide for implementation teams
- Accounting FMIS workspace pages that surface the TOR-listed core accounting modules and connect them to existing platform routes where applicable
- Dedicated finance-core modules for the six finance domains
- Persisted operational pages for obligation requests, purchase orders, inspection purchase orders, and delivery receipts
- Updated seed data, migrations, contracts, backend services, and web module pages

### 10. Exclusions

The following are out of scope for this implementation pass unless separately approved:

- Rewriting the stack to PHP/MySQL
- Rebuilding already-working GAM report modules from scratch
- Mobile-specific finance UI delivery beyond current shared platform support
- External agency integrations not already represented in the repository

### 11. Acceptance Criteria

The implementation shall be accepted when:

- The three documentation artifacts exist and reflect the current repo-backed delivery model.
- The `/accounting` workspace exposes the TOR-listed FMIS accounting modules as navigable pages and links them to existing operational routes where coverage already exists.
- The `/lgu/fms` area no longer depends on the deprecated generic `lguFms` module for primary finance workflows.
- Dedicated finance modules exist for budget proposals, budget allocations, fund releases, revenue collections, expenditure reports, and audit reports.
- Finance modules persist normalized header/detail records and expose typed API contracts.
- Seed data populates the new finance tables and finance master data.
- The placeholder pages for obligation requests, supply purchase orders, inspection purchase orders, and delivery receipts are backed by persistence instead of local mock-only state.
- The web and backend build successfully after the refactor.

### 12. Assumptions

- The current repository is the implementation baseline.
- Existing GAM report modules remain valid and are enhanced only where necessary.
- Cross-module traceability may begin with document-reference linking before deeper foreign-key coupling is introduced.
- Some operational pages continue to use `gam_page_collections` during transitional delivery until they are later normalized into dedicated tables.
