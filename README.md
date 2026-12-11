# invoices.ph

The customer-facing app is **invoices.ph — Version 1** (`1.0.0`), powered by Quanby Solutions Inc. **Quanby E-Invoicing — Version 1** remains the registered software identity on tax documents. The rebrand does not change API versions, BIR payload profiles, or identities captured on issued documents.

The `electronic-invoicing` branch runs the invoice workspace against the existing shared database.

The app opens directly to invoices. It retains invoice creation, posting, PDF preview/download, public buyer QR and links, OCR, and offline draft capture and reconciliation. Invoice-linked credit memos, recorded tender refunds, filtered reports and authenticated non-posting paper-source copies are embedded in that workflow. Company details, branches, terminals, tax configuration, invoice templates, customers, products/services, staff access, and workspace selection support it. BIR integration remains gated until the approved standalone schema and authorized sandbox access are available.

Standalone purchasing, payments, accounting books, general financial reports, tax filing, payroll, inventory management, and legacy adjustment modules are not registered in this app. Internal posting, settlement and invoice-linked adjustment services remain where invoicing depends on them. Recorded refunds do not initiate an external bank payment.

Unused legacy CAS application files and contracts have also been physically removed. See the [source cleanup record](docs/invoicing-source-cleanup.md) for the removal scope, retained dependencies and verification.

The sidebar contains **Dashboard**, **Invoice**, and **Credit Memo**. Credit Memo (`/accounting/credit-memo`) selects an authorized issued invoice and reuses its existing linked credit/refund workflow. Supporting setup and downtime pages remain available through header search and existing direct links; their permissions and records are preserved.

The **Dashboard** menu opens the dedicated `/dashboard` page for invoice totals, status counts, period/branch/email filters and CSV export. Sales Invoice keeps the invoice register and its actions; the report container is no longer embedded there. Dashboard figures use the existing invoice access and company/branch scope.

See the current [system flow, architecture and ERD](docs/system-flow-architecture-erd.md) for client accounts, branch workspaces, invoice processing and the core data relationships.

See the [implementation tickets](docs/e-invoicing-tickets.md), [Version 1 demonstration evidence](docs/e-invoicing-demo-evidence.md) and [demonstration checklist](docs/e-invoicing-demo-checklist.md). The evidence pack distinguishes source and synthetic checks from an actual deployment, approved BIR integration, IP filing and operational recovery proof. The November 29 CAS demonstration artifacts are historical.

The [commercial decision packet](docs/e-invoicing-commercial-decisions.md) records the unconfirmed pricing, buyer/subscriber access and offboarding terms. It activates no subscription billing, commercial termination, notification or deletion policy.

## Shared database

The application retains the shared schema and legacy CAS structures while using the configured `invoicing` database. Client/branch support and additive original-data imports have been applied through explicitly authorized operations; routine startup does not initialize, reset or reseed the database. See the [client/branch model](docs/invoicing-client-branches.md) and [invoice/account import guide](docs/cas-invoice-seed.md) for those separate operations.

Historical module grants are ignored by this app and remain stored in the shared database. Editing invoice page permissions updates only this app's active grants.

## Development

Use the Node.js and pnpm versions specified in `package.json`. Keep the existing local environment files and database connection.

```sh
pnpm --filter @repo/contracts build
pnpm dev
```

The web app uses port 3001; the NestJS backend uses port 3000. The private OCR worker uses port 8001. See [OCR setup](apps/ocr-worker/README.md) for its configuration.

Invoice PDF previews and downloads require Playwright's Chromium browser. Production images already include it; for local development:

```sh
pnpm --filter @repo/backend exec playwright install chromium
```

## Verification

These checks compile code or use mocked data; they do not modify the shared database:

```sh
pnpm --filter @repo/contracts typecheck
pnpm --filter @repo/backend typecheck
pnpm --filter @repo/web exec next typegen
pnpm --filter @repo/web typecheck
node --test scripts/__tests__/electronic-invoicing-scope.test.mjs scripts/__tests__/user-route-access.test.mjs scripts/__tests__/setup-onboarding.test.mjs scripts/__tests__/offline-invoice-shell.test.mjs
pnpm --filter @repo/backend exec jest --runInBand --runTestsByPath src/modules/v1/setup/setup-invoice-scope.spec.ts src/modules/v1/users/users-invoice-scope.spec.ts
```

The database schema and shared contracts retain historical structures for compatibility with the other application. Unregistered backend services and contract definitions do not expose standalone modules in this branch.
